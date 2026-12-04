/**
 * Recovery after the network returns or a connect attempt hangs: the old
 * transport is destroyed and a fresh one made, with retry delays of 1 s, 2 s
 * and then 4 s, and no more than one live transport at any time.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fc from 'fast-check';
import { IDBFactory } from 'fake-indexeddb';
import { defineSchema } from '../schema/define-schema.js';
import { collection } from '../schema/collection.js';
import { value } from '../schema/kinds.js';
import { openSpace, type Space } from '../space/open-space.js';
import { generateSpaceId } from './space-id.js';
import { FakeRoom, type FakeTransport } from './fake-room.js';
import {
  CONNECT_WATCHDOG_MS,
  RETRY_DELAYS_MS,
  createConnection,
  type Connection,
  type NetworkEventTarget,
  type SyncTransport,
  type TransportConnection,
  type TransportHandlers,
} from './connect.js';

const FAKE_TIMERS: { toFake: Array<'setTimeout' | 'clearTimeout' | 'Date'> } = {
  toFake: ['setTimeout', 'clearTimeout', 'Date'],
};

class FakeNetwork implements NetworkEventTarget {
  private readonly listeners = new Map<string, Set<() => void>>();
  addEventListener(type: 'online' | 'offline', listener: () => void): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }
  removeEventListener(type: 'online' | 'offline', listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }
  fire(type: 'online' | 'offline'): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener();
  }
}

/** A transport that only records what the connection asks of it. */
class StubTransport implements SyncTransport {
  handlers: TransportHandlers | null = null;
  /** Kept after destroy, to simulate late events from the old socket. */
  readonly lateHandlers: TransportHandlers;
  connectTimes: number[] = [];
  disconnectCalls = 0;
  destroyed = false;
  private readonly all: TransportHandlers[] = [];
  constructor() {
    this.lateHandlers = {
      onConnection: (s) => this.all.forEach((h) => h.onConnection(s)),
      onSynced: (s) => this.all.forEach((h) => h.onSynced(s)),
      onMessage: (m) => this.all.forEach((h) => h.onMessage(m)),
    };
  }
  connect(): void {
    this.connectTimes.push(Date.now());
  }
  disconnect(): void {
    this.disconnectCalls++;
  }
  destroy(): void {
    this.destroyed = true;
    this.handlers = null;
  }
  send(): void {}
  subscribe(handlers: TransportHandlers): () => void {
    this.handlers = handlers;
    this.all.push(handlers);
    return () => {
      this.handlers = null;
    };
  }
}

const EMPTY_REPLY = JSON.stringify({ action: 'confirm', stateVector: btoa(String.fromCharCode(0)) });

describe('connection recovery', () => {
  let made: StubTransport[];
  let net: FakeNetwork;
  let conn: Connection;
  let confirms: number;
  let online: boolean;

  const live = (): StubTransport[] => made.filter((t) => !t.destroyed);
  const current = (): StubTransport => made[made.length - 1]!;

  beforeEach(() => {
    vi.useFakeTimers(FAKE_TIMERS);
    vi.setSystemTime(0);
    made = [];
    net = new FakeNetwork();
    confirms = 0;
    online = true;
    conn = createConnection({
      createTransport: () => {
        const t = new StubTransport();
        made.push(t);
        return t;
      },
      onConfirm: () => {
        confirms++;
      },
      networkEvents: net,
      isOnline: () => online,
    });
  });

  afterEach(() => {
    conn.destroy();
    vi.useRealTimers();
  });

  it('online replaces the transport, and the old one cannot affect the status', () => {
    conn.connect();
    const first = current();
    first.handlers!.onConnection('connected');
    first.handlers!.onSynced(true);
    expect(conn.status).toBe('synced');

    net.fire('offline');
    expect(conn.status).toBe('offline');
    expect(first.disconnectCalls).toBe(1);

    net.fire('online');
    expect(made).toHaveLength(2);
    expect(first.destroyed).toBe(true);
    expect(live()).toHaveLength(1);
    expect(conn.status).toBe('connecting');
    expect(current().connectTimes).toHaveLength(1);

    // Late events from the old socket are ignored.
    first.lateHandlers.onConnection('connected');
    first.lateHandlers.onSynced(true);
    first.lateHandlers.onMessage(EMPTY_REPLY);
    first.lateHandlers.onConnection('disconnected');
    expect(conn.status).toBe('connecting');
    expect(confirms).toBe(0);

    current().handlers!.onConnection('connected');
    expect(conn.status).toBe('syncing');
    current().handlers!.onSynced(true);
    expect(conn.status).toBe('synced');
    current().handlers!.onMessage(EMPTY_REPLY);
    expect(confirms).toBe(1);
  });

  it('online while connected does nothing', () => {
    conn.connect();
    current().handlers!.onConnection('connected');
    current().handlers!.onSynced(true);
    net.fire('online');
    expect(made).toHaveLength(1);
    expect(conn.status).toBe('synced');
  });

  it('online while an attempt hangs replaces it at once', () => {
    conn.connect();
    current().handlers!.onConnection('connecting');
    vi.advanceTimersByTime(2000);
    net.fire('online');
    expect(made).toHaveLength(2);
    expect(made[0]!.destroyed).toBe(true);
    expect(current().connectTimes).toEqual([2000]);
    // The 4 s window restarts from the new attempt.
    vi.advanceTimersByTime(CONNECT_WATCHDOG_MS - 1);
    expect(made).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(made).toHaveLength(3);
  });

  it('a hung attempt is replaced after 4 s and retried after 1 s', () => {
    conn.connect();
    current().handlers!.onConnection('connecting');
    vi.advanceTimersByTime(CONNECT_WATCHDOG_MS - 1);
    expect(made).toHaveLength(1);
    expect(made[0]!.destroyed).toBe(false);

    vi.advanceTimersByTime(1);
    expect(made[0]!.destroyed).toBe(true);
    expect(made).toHaveLength(2);
    expect(live()).toHaveLength(1);
    expect(conn.status).toBe('connecting');
    expect(current().connectTimes).toEqual([]);

    vi.advanceTimersByTime(999);
    expect(current().connectTimes).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(current().connectTimes).toEqual([CONNECT_WATCHDOG_MS + 1000]);
    expect(live()).toHaveLength(1);

    current().handlers!.onConnection('connected');
    current().handlers!.onSynced(true);
    expect(conn.status).toBe('synced');
    // Connected in time: nothing else is scheduled to replace it.
    vi.advanceTimersByTime(60_000);
    expect(made).toHaveLength(2);
  });

  it('retry delays grow 1 s, 2 s, 4 s, stay at 4 s, and reset after a success', () => {
    expect(RETRY_DELAYS_MS).toEqual([1000, 2000, 4000]);
    conn.connect();
    current().handlers!.onConnection('connecting');

    // Every attempt hangs. Each new attempt starts one retry delay after the
    // previous one's 4 s watchdog: 4+1, 4+2, 4+4, 4+4 seconds apart.
    for (let second = 0; second < 27; second++) {
      vi.advanceTimersByTime(1000);
      expect(live().length).toBeLessThanOrEqual(1);
    }
    expect(made.flatMap((t) => t.connectTimes)).toEqual([0, 5000, 11000, 19000, 27000]);
    expect(conn.status).toBe('connecting');

    // A success resets the delay to 1 s.
    const h = current().handlers!;
    h.onConnection('connected');
    h.onSynced(true);
    h.onConnection('disconnected');
    h.onConnection('connecting');
    const hungAt = Date.now();
    vi.advanceTimersByTime(CONNECT_WATCHDOG_MS);
    expect(current().connectTimes).toEqual([]);
    vi.advanceTimersByTime(999);
    expect(current().connectTimes).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(current().connectTimes).toEqual([hungAt + CONNECT_WATCHDOG_MS + 1000]);
  });

  it('does not retry while the browser reports offline, and online restarts it', () => {
    conn.connect();
    current().handlers!.onConnection('connecting');
    online = false;
    vi.advanceTimersByTime(CONNECT_WATCHDOG_MS + 1000);
    expect(conn.status).toBe('offline');
    expect(current().connectTimes).toEqual([]);
    vi.advanceTimersByTime(60_000);
    expect(current().connectTimes).toEqual([]);

    online = true;
    net.fire('online');
    expect(conn.status).toBe('connecting');
    expect(live()).toHaveLength(1);
    expect(current().connectTimes).toHaveLength(1);
  });

  it('a user disconnect stops all retrying', () => {
    conn.connect();
    current().handlers!.onConnection('connecting');
    vi.advanceTimersByTime(CONNECT_WATCHDOG_MS);
    conn.disconnect();
    vi.advanceTimersByTime(60_000);
    net.fire('online');
    expect(conn.status).toBe('offline');
    expect(current().connectTimes).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('destroy cancels the watchdog and retries', () => {
    conn.connect();
    current().handlers!.onConnection('connecting');
    vi.advanceTimersByTime(CONNECT_WATCHDOG_MS);
    conn.destroy();
    expect(vi.getTimerCount()).toBe(0);
    expect(live()).toHaveLength(0);
  });

  it('never has two live transports, whatever happens and in any order', () => {
    const stepArb = fc.constantFrom(
      'offline',
      'online',
      'tick1s',
      'tick5s',
      'connecting',
      'connected',
      'synced',
      'disconnected',
      'lateOld',
    ) as fc.Arbitrary<
      | 'offline'
      | 'online'
      | 'tick1s'
      | 'tick5s'
      | 'synced'
      | 'lateOld'
      | TransportConnection
    >;
    fc.assert(
      fc.property(fc.array(stepArb, { maxLength: 60 }), (steps) => {
        // This run has its own transports and network, apart from the shared `conn`.
        const own: StubTransport[] = [];
        const ownNet = new FakeNetwork();
        const local = createConnection({
          createTransport: () => {
            const t = new StubTransport();
            own.push(t);
            return t;
          },
          onConfirm: () => {},
          networkEvents: ownNet,
          isOnline: () => true,
        });
        try {
          local.connect();
          for (const step of steps) {
            const cur = own[own.length - 1]!;
            const old = own.length > 1 ? own[own.length - 2]! : null;
            if (step === 'offline') ownNet.fire('offline');
            else if (step === 'online') ownNet.fire('online');
            else if (step === 'tick1s') vi.advanceTimersByTime(1000);
            else if (step === 'tick5s') vi.advanceTimersByTime(5000);
            else if (step === 'lateOld') old?.lateHandlers.onConnection('connected');
            else if (step === 'synced') cur.handlers?.onSynced(true);
            else cur.handlers?.onConnection(step);
            if (own.filter((t) => !t.destroyed).length > 1) return false;
          }
          return true;
        } finally {
          local.destroy();
          vi.clearAllTimers();
        }
      }),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// With the fake room: recovery keeps the honesty rules
// ---------------------------------------------------------------------------

const schema = defineSchema({
  items: collection({ name: value<string>() }),
});

type TestSpace = Space<typeof schema.collections>;

describe('recovery with the fake room', () => {
  let roomSpace: TestSpace;
  let space: TestSpace;
  let room: FakeRoom;
  let net: FakeNetwork;
  let transports: FakeTransport[];

  const live = (): FakeTransport[] => transports.filter((t) => t.state !== 'disconnected');

  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    roomSpace = await openSpace({ id: generateSpaceId(), schema });
    room = new FakeRoom(roomSpace);
    net = new FakeNetwork();
    transports = [];
    let spaceRef: TestSpace | null = null;
    space = await openSpace({
      id: generateSpaceId(),
      schema,
      sync: { host: 'fake' },
      _createTransport: () => {
        const t = room.createTransport();
        if (spaceRef !== null) t.attach(spaceRef);
        transports.push(t);
        return t;
      },
      _networkEvents: net,
    });
    spaceRef = space;
    transports[0]!.attach(space);
    vi.useFakeTimers(FAKE_TIMERS);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await space.close();
    await roomSpace.close();
  });

  it('online makes a fresh transport, keeps the pending list, and syncs only on confirmation', async () => {
    room.deliverAll();
    expect(space.status).toBe('synced');

    net.fire('offline');
    const id = space.collection('items').create({ name: 'a' });
    expect(space.status).toBe('offline');
    expect(space.pendingCount).toBe(1);

    net.fire('online');
    expect(transports).toHaveLength(2);
    expect(live()).toHaveLength(1);
    expect(space.status).toBe('connecting');
    // Recreating the transport did not touch the pending list.
    expect(space.pendingCount).toBe(1);
    expect(space.recordStatus('items', id)).toBe('local');

    room.deliverAll();
    expect(space.status).toBe('synced');
    // Connected is not confirmed: the record is still local.
    expect(roomSpace.collection('items').get(id)?.name).toBe('a');
    expect(space.recordStatus('items', id)).toBe('local');
    expect(space.pendingCount).toBe(1);

    // The confirmation request goes out by itself after the sync.
    vi.advanceTimersByTime(300);
    room.deliverAll();
    expect(space.recordStatus('items', id)).toBe('synced');
    expect(space.pendingCount).toBe(0);
  });

  it('a hung connect is retried with a fresh transport and still ends honest', () => {
    room.deliverAll();
    net.fire('offline');
    const id = space.collection('items').create({ name: 'b' });
    net.fire('online');
    // The room never answers this attempt.
    expect(room.queued).toBe(1);

    vi.advanceTimersByTime(CONNECT_WATCHDOG_MS);
    expect(transports).toHaveLength(3);
    expect(live().length).toBeLessThanOrEqual(1);
    expect(space.status).toBe('connecting');
    // The stuck attempt's queued message went with its transport.
    expect(room.queued).toBe(0);
    expect(space.recordStatus('items', id)).toBe('local');

    vi.advanceTimersByTime(1000);
    expect(live()).toHaveLength(1);
    expect(room.queued).toBe(1);
    room.deliverAll();
    expect(space.status).toBe('synced');
    expect(space.recordStatus('items', id)).toBe('local');

    vi.advanceTimersByTime(300);
    room.deliverAll();
    expect(roomSpace.collection('items').get(id)?.name).toBe('b');
    expect(space.recordStatus('items', id)).toBe('synced');
    expect(space.pendingCount).toBe(0);
  });
});
