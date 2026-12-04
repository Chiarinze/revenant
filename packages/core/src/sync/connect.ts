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
      provider.destroy();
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
  /** The network layer. Required. */
  transport: SyncTransport;
  /** Debounce for confirmation requests. Default 300 ms. */
  confirmDebounceMs?: number;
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
  const { transport, onConfirm } = options;
  const debounceMs = options.confirmDebounceMs ?? CONFIRM_DEBOUNCE_MS;
  const listeners = new Set<(status: SyncStatus) => void>();

  let connection: TransportConnection = 'disconnected';
  let synced = false;
  let status: SyncStatus = 'offline';
  let timer: ReturnType<typeof setTimeout> | null = null;
  let destroyed = false;
  /** True between `connect()` and `disconnect()`. Network events only act while it is set. */
  let wanted = false;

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

  const unsubscribe = transport.subscribe({
    onConnection(state) {
      if (destroyed) return;
      connection = state;
      if (state !== 'connected') {
        synced = false;
        clearTimer();
      }
      update();
    },
    onSynced(value) {
      if (destroyed) return;
      synced = value;
      update();
      // Initial sync and every reconnect end here, so this covers both.
      if (value) scheduleConfirm();
    },
    onMessage(message) {
      if (destroyed) return;
      const stateVector = parseConfirmReply(message);
      if (stateVector !== null) onConfirm(stateVector);
    },
  });

  const goOffline = (): void => {
    // Set our state first so the transport's own events cannot flash "syncing".
    connection = 'disconnected';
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

  // The network is back: connect now instead of waiting for the provider's
  // backoff timer. Does nothing while a connection is already up or starting,
  // so repeated events never open a second one.
  const onNetworkOnline = (): void => {
    if (destroyed || !wanted || connection !== 'disconnected') return;
    connection = 'connecting';
    synced = false;
    update();
    transport.connect();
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
    transport: createProviderTransport(host, spaceId, doc),
  });
}
