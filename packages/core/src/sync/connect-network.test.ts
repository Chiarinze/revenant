/**
 * Browser `online` and `offline` events drive the connection status at once,
 * using a fake event target and the fake room.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { defineSchema } from '../schema/define-schema.js';
import { collection } from '../schema/collection.js';
import { value } from '../schema/kinds.js';
import { openSpace, type Space } from '../space/open-space.js';
import { generateSpaceId } from './space-id.js';
import { FakeRoom, type FakeTransport } from './fake-room.js';
import { createConnection, type NetworkEventTarget, type SyncStatus } from './connect.js';

const schema = defineSchema({
  items: collection({ name: value<string>() }),
});

type TestSpace = Space<typeof schema.collections>;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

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
  get listenerCount(): number {
    let n = 0;
    for (const set of this.listeners.values()) n += set.size;
    return n;
  }
}

interface Setup {
  room: FakeRoom;
  roomSpace: TestSpace;
  space: TestSpace;
  transport: FakeTransport;
  network: FakeNetwork;
  statuses: SyncStatus[];
}

async function setup(): Promise<Setup> {
  const roomSpace = await openSpace({ id: generateSpaceId(), schema });
  const room = new FakeRoom(roomSpace);
  const transport = room.createTransport();
  const network = new FakeNetwork();
  const space = await openSpace({
    id: generateSpaceId(),
    schema,
    sync: { host: 'fake' },
    _transport: transport,
    _networkEvents: network,
  });
  transport.attach(space);
  const statuses: SyncStatus[] = [];
  space.subscribe(() => {
    if (statuses[statuses.length - 1] !== space.status) statuses.push(space.status);
  });
  return { room, roomSpace, space, transport, network, statuses };
}

async function teardown(s: Setup): Promise<void> {
  await s.space.close();
  await s.roomSpace.close();
}

describe('network events', () => {
  it('offline makes the status offline at once and closes the connection', async () => {
    const s = await setup();
    try {
      s.room.deliverAll();
      expect(s.space.status).toBe('synced');
      s.network.fire('offline');
      expect(s.space.status).toBe('offline');
      expect(s.transport.state).toBe('disconnected');
    } finally {
      await teardown(s);
    }
  });

  it('online makes the status connecting at once, then it reaches synced', async () => {
    const s = await setup();
    try {
      s.room.deliverAll();
      s.statuses.length = 0;
      s.statuses.push(s.space.status);
      s.network.fire('offline');
      s.network.fire('online');
      expect(s.space.status).toBe('connecting');
      s.room.deliverAll();
      expect(s.space.status).toBe('synced');
      expect(s.statuses).toEqual(['synced', 'offline', 'connecting', 'syncing', 'synced']);
    } finally {
      await teardown(s);
    }
  });

  it('reconnects without waiting for any timer', async () => {
    const s = await setup();
    try {
      s.room.deliverAll();
      s.network.fire('offline');
      s.network.fire('online');
      // One open request is already queued, with no timer advanced.
      expect(s.room.queued).toBe(1);
    } finally {
      await teardown(s);
    }
  });

  it('repeated offline and online flips leave one connection', async () => {
    const s = await setup();
    try {
      s.room.deliverAll();
      for (let i = 0; i < 5; i++) {
        s.network.fire('offline');
        s.network.fire('offline');
        s.network.fire('online');
        s.network.fire('online');
      }
      // Exactly one open request waits in the room.
      expect(s.room.queued).toBe(1);
      s.room.deliverAll();
      expect(s.space.status).toBe('synced');
      expect(s.transport.state).toBe('connected');
      // An extra online event while connected changes nothing.
      s.network.fire('online');
      expect(s.space.status).toBe('synced');
      expect(s.room.queued).toBe(0);
      // Ends offline: nothing is left open or queued.
      s.network.fire('offline');
      expect(s.room.queued).toBe(0);
      expect(s.transport.state).toBe('disconnected');
      expect(s.space.status).toBe('offline');
    } finally {
      await teardown(s);
    }
  });

  it('online does not reconnect before connect() or after disconnect()', () => {
    const roomSpace = { encodeState: () => new Uint8Array(), applyUpdate: () => {} };
    const room = new FakeRoom(roomSpace);
    const transport = room.createTransport();
    const network = new FakeNetwork();
    const conn = createConnection({
      transport,
      onConfirm: () => {},
      networkEvents: network,
    });
    network.fire('online');
    expect(conn.status).toBe('offline');
    expect(room.queued).toBe(0);

    conn.connect();
    expect(room.queued).toBe(1);
    conn.disconnect();
    network.fire('online');
    expect(conn.status).toBe('offline');
    expect(room.queued).toBe(0);
    conn.destroy();
  });

  it('without a network event source the connection still works', () => {
    const roomSpace = { encodeState: () => new Uint8Array(), applyUpdate: () => {} };
    const room = new FakeRoom(roomSpace);
    const transport = room.createTransport();
    const conn = createConnection({ transport, onConfirm: () => {}, networkEvents: null });
    conn.connect();
    expect(conn.status).toBe('connecting');
    conn.destroy();
  });

  it('removes its listeners when the space closes', async () => {
    const s = await setup();
    expect(s.network.listenerCount).toBe(2);
    await teardown(s);
    expect(s.network.listenerCount).toBe(0);
  });

  it('honesty: records stay local while offline and become synced only after the room has them', async () => {
    const s = await setup();
    try {
      s.room.deliverAll();
      s.network.fire('offline');
      const id = s.space.collection('items').create({ name: 'a' });
      expect(s.space.recordStatus('items', id)).toBe('local');
      expect(s.space.pendingCount).toBe(1);

      s.network.fire('online');
      expect(s.space.status).toBe('connecting');
      expect(s.space.recordStatus('items', id)).toBe('local');

      s.room.deliverAll();
      expect(s.space.status).toBe('synced');
      expect(s.roomSpace.collection('items').get(id)?.name).toBe('a');
      s.transport.requestConfirm();
      s.room.deliverAll();
      expect(s.space.recordStatus('items', id)).toBe('synced');
      expect(s.space.pendingCount).toBe(0);

      // A flip with a new edit never reports synced before the room confirms.
      s.network.fire('offline');
      const id2 = s.space.collection('items').create({ name: 'b' });
      s.network.fire('online');
      s.room.deliverAll();
      s.transport.requestConfirm();
      s.room.deliverAll();
      expect(s.roomSpace.collection('items').get(id2)?.name).toBe('b');
      expect(s.space.recordStatus('items', id2)).toBe('synced');
    } finally {
      await teardown(s);
    }
  });
});
