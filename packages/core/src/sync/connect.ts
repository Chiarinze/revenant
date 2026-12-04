import * as Y from 'yjs';
import YProvider from 'y-partyserver/provider';

/** Connection status shown to the user. */
export type SyncStatus = 'offline' | 'connecting' | 'syncing' | 'synced';

/** Socket-level state reported by a transport. */
export type TransportConnection = 'connecting' | 'connected' | 'disconnected';

export interface TransportHandlers {
  /** The socket is connecting, open, or closed. */
  onConnection(state: TransportConnection): void;
  /** The initial Yjs sync with the server finished (true) or was lost (false). */
  onSynced(synced: boolean): void;
  /** A custom string message arrived from the server. */
  onMessage(message: string): void;
}

/**
 * The small surface `connect.ts` needs from the network. The real
 * implementation wraps `YProvider`; tests inject a fake room.
 */
export interface SyncTransport {
  connect(): void;
  disconnect(): void;
  destroy(): void;
  /** Sends a custom string message to the server. Never throws. */
  send(message: string): void;
  /** Registers handlers. Returns a function that removes them. */
  subscribe(handlers: TransportHandlers): () => void;
}

/** The request sent to the server. */
export const CONFIRM_REQUEST = JSON.stringify({ action: 'confirm' });

/** Delay before a confirmation request follows a local change. */
export const CONFIRM_DEBOUNCE_MS = 300;

/** A connect attempt still "connecting" after this long is replaced. */
export const CONNECT_WATCHDOG_MS = 4000;

/** Waits before the 1st, 2nd and later retries after a hung attempt. The last one repeats. */
export const RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000];

function defaultIsOnline(): boolean {
  const nav = (globalThis as { navigator?: { onLine?: boolean } }).navigator;
  return nav?.onLine !== false;
}

// ---------------------------------------------------------------------------
// Real transport (y-partyserver)
// ---------------------------------------------------------------------------

/**
 * Wraps `YProvider` from `y-partyserver/provider`. The provider handles the
 * Yjs sync protocol, cross-tab sync (BroadcastChannel stays on) and
 * reconnection with exponential backoff.
 */
export function createProviderTransport(
  host: string,
  room: string,
  doc: Y.Doc,
): SyncTransport {
  // `connect: false`: nothing happens until `connect()` is called.
  const provider = new YProvider(host, room, doc, {
    connect: false,
    // Matches the server's `RevenantRoom` binding (kebab-case). The provider default is "main".
    party: 'revenant-room',
  });
  return {
    connect() {
      provider.connect().catch((err: unknown) => {
        console.warn('Revenant: could not start sync connection', err);
      });
    },
    disconnect() {
      provider.disconnect();
    },
    destroy() {
      // Closes the socket, removes the doc and window listeners, and drops all
      // provider event handlers, so a late event from the old socket does nothing.
      provider.destroy();
      try {
        // Each provider makes its own awareness. Release it so recreating leaks nothing.
        provider.awareness.destroy();
      } catch {
        // Already released.
      }
    },
    send(message) {
      try {
        provider.sendMessage(message);
      } catch {
        // Socket not open. The confirmation is retried on the next trigger.
      }
    },
    subscribe(handlers) {
      const onStatus = (event: { status: string }): void => {
        if (event.status === 'connecting') handlers.onConnection('connecting');
        else if (event.status === 'connected') handlers.onConnection('connected');
        else if (event.status === 'disconnected') handlers.onConnection('disconnected');
      };
      // The provider emits no "status" event when a connection attempt fails,
      // so a close also means offline.
      const onClose = (): void => handlers.onConnection('disconnected');
      const onSynced = (synced: boolean): void => handlers.onSynced(synced);
      const onMessage = (message: string): void => handlers.onMessage(message);
      provider.on('status', onStatus);
      provider.on('connection-close', onClose);
      provider.on('synced', onSynced);
      provider.on('custom-message', onMessage);
      return () => {
        provider.off('status', onStatus);
        provider.off('connection-close', onClose);
        provider.off('synced', onSynced);
        provider.off('custom-message', onMessage);
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Confirmation reply parsing
// ---------------------------------------------------------------------------

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

function base64ToBytes(text: string): Uint8Array | null {
  if (text.length % 4 !== 0 || !BASE64.test(text)) return null;
  try {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Parses a custom message as a confirmation reply:
 * `{"action":"confirm","stateVector":"<base64>"}`.
 * Returns null for anything else or anything malformed, so the caller keeps
 * records pending.
 */
export function parseConfirmReply(message: string): Map<number, number> | null {
  let data: unknown;
  try {
    data = JSON.parse(message);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const { action, stateVector } = data as Record<string, unknown>;
  if (action !== 'confirm' || typeof stateVector !== 'string') return null;
  const bytes = base64ToBytes(stateVector);
  if (bytes === null) return null;
  try {
    const decoded = Y.decodeStateVector(bytes);
    // Re-encoding must give the same bytes. This rejects truncated or padded input.
    const again = Y.encodeStateVector(decoded);
    if (again.length !== bytes.length) return null;
    for (let i = 0; i < bytes.length; i++) {
      if (again[i] !== bytes[i]) return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------

/** The part of `window` the connection uses to learn about network changes. */
export interface NetworkEventTarget {
  addEventListener(type: 'online' | 'offline', listener: () => void): void;
  removeEventListener(type: 'online' | 'offline', listener: () => void): void;
}

/** `window` when it exists, otherwise null (Node, workers, tests). */
function defaultNetworkEvents(): NetworkEventTarget | null {
  // `globalThis` keeps this compiling without the DOM lib, since core is not a DOM package.
  const win = (globalThis as { window?: Partial<NetworkEventTarget> }).window;
  if (win === undefined || win === null) return null;
  if (typeof win.addEventListener !== 'function') return null;
  if (typeof win.removeEventListener !== 'function') return null;
  return win as NetworkEventTarget;
}

export interface ConnectionOptions {
  /** Called with the server's state vector after each valid confirmation reply. */
  onConfirm(stateVector: Map<number, number>): void;
  /**
   * A fixed network layer. It is reused for every attempt, so a stuck socket
   * cannot be replaced. Give `createTransport` instead where that matters.
   */
  transport?: SyncTransport | undefined;
  /**
   * Makes a new network layer. The connection calls it once at the start and
   * again to recover: on `online` after a drop, and when a connect attempt
   * hangs. The old layer is destroyed first, so at most one is ever live.
   */
  createTransport?: (() => SyncTransport) | undefined;
  /** Debounce for confirmation requests. Default 300 ms. */
  confirmDebounceMs?: number;
  /** Whether the browser reports a network. Default: `navigator.onLine` (true when unknown). */
  isOnline?: (() => boolean) | undefined;
  /**
   * Source of the browser `online` and `offline` events. Defaults to `window`
   * when it exists. Pass `null` to ignore network events. Without events the
   * status still follows the transport, only more slowly.
   */
  networkEvents?: NetworkEventTarget | null | undefined;
}

export interface Connection {
  readonly status: SyncStatus;
  /** Calls the listener when the status changes. Returns an unsubscribe function. */
  onStatusChange(listener: (status: SyncStatus) => void): () => void;
  connect(): void;
  disconnect(): void;
  /** Tells the connection a local change happened, so it can request confirmation. */
  notifyLocalChange(): void;
  /** Stops everything and releases the transport. Safe to call twice. */
  destroy(): void;
}

/**
 * Maps transport events to a `SyncStatus` and runs the confirmation round
 * trip. The doc stays usable whatever the status is.
 *
 * Requirements: 1.1, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 4.1, 5.2
 */
export function createConnection(options: ConnectionOptions): Connection {
  const { onConfirm } = options;
  const first = options.transport ?? options.createTransport?.();
  if (first === undefined) {
    throw new Error('createConnection: give a transport or createTransport');
  }
  let transport: SyncTransport = first;
  const isOnline = options.isOnline ?? defaultIsOnline;
  const debounceMs = options.confirmDebounceMs ?? CONFIRM_DEBOUNCE_MS;
  const listeners = new Set<(status: SyncStatus) => void>();

  let connection: TransportConnection = 'disconnected';
  let synced = false;
  let status: SyncStatus = 'offline';
  let timer: ReturnType<typeof setTimeout> | null = null;
  let destroyed = false;
  /** True between `connect()` and `disconnect()`. Network events only act while it is set. */
  let wanted = false;
  /** Fires when an attempt is still "connecting" after `CONNECT_WATCHDOG_MS`. */
  let watchdog: ReturnType<typeof setTimeout> | null = null;
  /** Waits out the retry delay before the next attempt. */
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  /** Failed attempts since the last success. Picks the retry delay. */
  let failedAttempts = 0;

  const clearWatchdog = (): void => {
    if (watchdog !== null) {
      clearTimeout(watchdog);
      watchdog = null;
    }
  };

  const clearRetry = (): void => {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const computeStatus = (): SyncStatus => {
    if (connection === 'disconnected') return 'offline';
    if (connection === 'connecting') return 'connecting';
    return synced ? 'synced' : 'syncing';
  };

  const update = (): void => {
    const next = computeStatus();
    if (next === status) return;
    status = next;
    for (const listener of [...listeners]) listener(next);
  };

  const clearTimer = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const scheduleConfirm = (): void => {
    if (destroyed || connection !== 'connected') return;
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      if (destroyed || connection !== 'connected') return;
      transport.send(CONFIRM_REQUEST);
    }, debounceMs);
  };

  /** The single place `connection` changes, so the watchdog follows it. */
  const setConnection = (state: TransportConnection): void => {
    connection = state;
    if (state === 'connecting') {
      // Count from the start of the attempt. Repeated "connecting" events do not restart it.
      if (watchdog === null) {
        watchdog = setTimeout(onWatchdog, CONNECT_WATCHDOG_MS);
      }
    } else {
      clearWatchdog();
    }
    if (state === 'connected') failedAttempts = 0;
  };

  /**
   * Handlers for one transport. Events from a transport that has since been
   * replaced are ignored, whatever the transport does after `destroy()`.
   */
  const handlersFor = (owner: SyncTransport): TransportHandlers => ({
    onConnection(state) {
      if (destroyed || owner !== transport) return;
      setConnection(state);
      if (state !== 'connected') {
        synced = false;
        clearTimer();
      }
      update();
    },
    onSynced(value) {
      if (destroyed || owner !== transport) return;
      synced = value;
      update();
      // Initial sync and every reconnect end here, so this covers both.
      if (value) scheduleConfirm();
    },
    onMessage(message) {
      if (destroyed || owner !== transport) return;
      const stateVector = parseConfirmReply(message);
      if (stateVector !== null) onConfirm(stateVector);
    },
  });

  let unsubscribe = transport.subscribe(handlersFor(transport));

  /**
   * Gives the next attempt a clean transport. With `createTransport` the old
   * one is detached and destroyed before the new one exists, so at most one
   * is live and the old one's late events are dropped. With a fixed
   * transport it is only disconnected.
   */
  const replaceTransport = (): void => {
    const create = options.createTransport;
    if (create === undefined || options.transport !== undefined) {
      transport.disconnect();
      return;
    }
    const old = transport;
    unsubscribe();
    try {
      old.destroy();
    } catch (err) {
      console.warn('Revenant: could not close the old connection', err);
    }
    transport = create();
    unsubscribe = transport.subscribe(handlersFor(transport));
  };

  /** Starts one connect attempt. `fresh` replaces the transport first. */
  const startAttempt = (fresh: boolean): void => {
    clearRetry();
    clearWatchdog();
    clearTimer();
    if (fresh) replaceTransport();
    synced = false;
    setConnection('connecting');
    update();
    transport.connect();
  };

  /** The attempt hung. Replace the transport now and try again after a growing delay. */
  function onWatchdog(): void {
    watchdog = null;
    if (destroyed || !wanted || connection !== 'connecting') return;
    const delay =
      RETRY_DELAYS_MS[Math.min(failedAttempts, RETRY_DELAYS_MS.length - 1)] ??
      RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1] ??
      0;
    failedAttempts++;
    // Kill the stuck socket now. Status stays "connecting" while we wait.
    replaceTransport();
    clearWatchdog();
    clearRetry();
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (destroyed || !wanted) return;
      if (!isOnline()) {
        // The `online` event restarts the attempts.
        setConnection('disconnected');
        synced = false;
        update();
        return;
      }
      startAttempt(false);
    }, delay);
  }

  const goOffline = (): void => {
    // Set our state first so the transport's own events cannot flash "syncing".
    clearRetry();
    setConnection('disconnected');
    synced = false;
    clearTimer();
    transport.disconnect();
    update();
  };

  // The browser says the network dropped: show offline at once and close the
  // socket instead of waiting for it to time out.
  const onNetworkOffline = (): void => {
    if (destroyed || !wanted) return;
    goOffline();
  };

  // The network is back: drop the old transport, which may be stuck on a dead
  // socket, and connect a fresh one now. Does nothing while a connection is
  // up. Repeated events replace the transport each time, never adding one.
  const onNetworkOnline = (): void => {
    if (destroyed || !wanted || connection === 'connected') return;
    failedAttempts = 0;
    startAttempt(true);
  };

  const networkEvents =
    options.networkEvents === undefined
      ? defaultNetworkEvents()
      : options.networkEvents;
  networkEvents?.addEventListener('offline', onNetworkOffline);
  networkEvents?.addEventListener('online', onNetworkOnline);

  return {
    get status() {
      return status;
    },
    onStatusChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    connect() {
      if (destroyed) return;
      wanted = true;
      failedAttempts = 0;
      transport.connect();
    },
    disconnect() {
      if (destroyed) return;
      wanted = false;
      goOffline();
    },
    notifyLocalChange() {
      scheduleConfirm();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      wanted = false;
      clearTimer();
      clearWatchdog();
      clearRetry();
      networkEvents?.removeEventListener('offline', onNetworkOffline);
      networkEvents?.removeEventListener('online', onNetworkOnline);
      unsubscribe();
      listeners.clear();
      transport.destroy();
    },
  };
}

/** Creates a connection to a y-partyserver room named after the space ID. */
export function connectToSpace(
  doc: Y.Doc,
  spaceId: string,
  host: string,
  onConfirm: (stateVector: Map<number, number>) => void,
): Connection {
  return createConnection({
    onConfirm,
    // A fresh provider for each recovery: the old socket may be stuck closing.
    createTransport: () => createProviderTransport(host, spaceId, doc),
  });
}
