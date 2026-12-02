/**
 * Tests for openSpace sync behaviour, using a fake transport.
 *
 * Requirements: 1.2, 1.4, 4.1, 4.2, 4.3, 5.4
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as Y from 'yjs';
import { IDBFactory } from 'fake-indexeddb';
import { defineSchema } from '../schema/define-schema.js';
import { collection } from '../schema/collection.js';
import { value } from '../schema/kinds.js';
import { generateSpaceId } from '../sync/space-id.js';
import type { SyncTransport, TransportHandlers } from '../sync/connect.js';
import { openSpace } from './open-space.js';

const schema = defineSchema({
  items: collection({ name: value<string>() }),
});

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

class FakeTransport implements SyncTransport {
  handlers: TransportHandlers | null = null;
  sent: string[] = [];
  connectCalls = 0;
  destroyed = false;
  connect(): void {
    this.connectCalls++;
  }
  disconnect(): void {}
  destroy(): void {
    this.destroyed = true;
  }
  send(message: string): void {
    this.sent.push(message);
  }
  subscribe(handlers: TransportHandlers): () => void {
    this.handlers = handlers;
    return () => {
      this.handlers = null;
    };
  }
  /** Simulates the connection coming up and the initial sync finishing. */
  goOnline(): void {
    this.handlers?.onConnection('connecting');
    this.handlers?.onConnection('connected');
    this.handlers?.onSynced(true);
  }
  /** Replies to a confirmation request with the given state vector. */
  reply(vector: Uint8Array): void {
    this.handlers?.onMessage(
      JSON.stringify({
        action: 'confirm',
        stateVector: btoa(String.fromCharCode(...vector)),
      }),
    );
  }
}

function sv(doc: Y.Doc): Uint8Array {
  return Y.encodeStateVector(doc);
}

describe('openSpace without sync', () => {
  it('stays offline and still works', async () => {
    const space = await openSpace({ id: generateSpaceId(), schema });
    expect(space.status).toBe('offline');
    const recId = space.collection('items').create({ name: 'a' });
    expect(space.collection('items').get(recId)?.name).toBe('a');
    await space.close();
  });
});

describe('openSpace with sync', () => {
  it('rejects an invalid space id', async () => {
    await expect(
      openSpace({ id: 'short', schema, sync: { host: 'localhost:1999' } }),
    ).rejects.toThrow(/valid space id/);
  });

  it('connects without waiting for the network', async () => {
    const transport = new FakeTransport();
    const space = await openSpace({
      id: generateSpaceId(),
      schema,
      sync: { host: 'h' },
      _transport: transport,
    });
    expect(transport.connectCalls).toBe(1);
    expect(space.status).toBe('offline');
    await space.close();
  });

  it('tracks status changes and notifies with a new snapshot', async () => {
    const transport = new FakeTransport();
    const space = await openSpace({
      id: generateSpaceId(),
      schema,
      sync: { host: 'h' },
      _transport: transport,
    });
    const cb = vi.fn();
    space.subscribe(cb);
    const before = space.getSnapshot();

    transport.handlers?.onConnection('connecting');
    expect(space.status).toBe('connecting');
    expect(cb).toHaveBeenCalledTimes(1);
    const second = space.getSnapshot();
    expect(second).not.toBe(before);

    transport.handlers?.onConnection('connected');
    expect(space.status).toBe('syncing');
    transport.handlers?.onSynced(true);
    expect(space.status).toBe('synced');
    expect(cb).toHaveBeenCalledTimes(3);
    expect(space.getSnapshot()).not.toBe(second);
    await space.close();
  });

  it('marks records local, then synced after a confirmation', async () => {
    const transport = new FakeTransport();
    const space = await openSpace({
      id: generateSpaceId(),
      schema,
      sync: { host: 'h' },
      _transport: transport,
    });
    const rec = { id: space.collection('items').create({ name: 'a' }) };
    expect(space.pendingCount).toBe(1);
    expect(space.recordStatus('items', rec.id)).toBe('local');

    const cb = vi.fn();
    space.subscribe(cb);
    const before = space.getSnapshot();
    // The server has everything this device wrote.
    transport.reply(Y.encodeStateVectorFromUpdate(space.encodeState()));
    expect(space.pendingCount).toBe(0);
    expect(space.recordStatus('items', rec.id)).toBe('synced');
    expect(cb).toHaveBeenCalledTimes(1);
    expect(space.getSnapshot()).not.toBe(before);
    await space.close();
  });

  it('does not mark remote updates as pending', async () => {
    const space = await openSpace({
      id: generateSpaceId(),
      schema,
      sync: { host: 'h' },
      _transport: new FakeTransport(),
    });
    const other = await openSpace({ id: generateSpaceId(), schema });
    other.collection('items').create({ name: 'remote' });
    space.applyUpdate(other.encodeState());
    expect(space.pendingCount).toBe(0);
    await space.close();
    await other.close();
  });

  it('clears pending restored from a previous session after the first confirmation', async () => {
    const id = generateSpaceId();
    const first = new FakeTransport();
    const a = await openSpace({ id, schema, sync: { host: 'h' }, _transport: first });
    const rec = { id: a.collection('items').create({ name: 'a' }) };
    const state = a.encodeState();
    await a.close();

    const second = new FakeTransport();
    const b = await openSpace({ id, schema, sync: { host: 'h' }, _transport: second });
    expect(b.pendingCount).toBe(1);
    expect(b.recordStatus('items', rec.id)).toBe('local');

    const server = new Y.Doc();
    Y.applyUpdate(server, state);
    second.goOnline();
    second.reply(sv(server));
    expect(b.pendingCount).toBe(0);
    await b.close();

    // The cleared state was persisted too.
    const c = await openSpace({ id, schema, sync: { host: 'h' }, _transport: new FakeTransport() });
    expect(c.pendingCount).toBe(0);
    await c.close();
  });

  it('requests a confirmation after the initial sync', async () => {
    const transport = new FakeTransport();
    const space = await openSpace({
      id: generateSpaceId(),
      schema,
      sync: { host: 'h' },
      _transport: transport,
    });
    transport.goOnline();
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(transport.sent).toHaveLength(1);
    await space.close();
  });

  it('close() destroys the transport', async () => {
    const transport = new FakeTransport();
    const space = await openSpace({
      id: generateSpaceId(),
      schema,
      sync: { host: 'h' },
      _transport: transport,
    });
    await space.close();
    expect(transport.destroyed).toBe(true);
  });
});
