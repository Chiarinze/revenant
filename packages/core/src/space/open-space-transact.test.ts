/**
 * `space.transact` groups writes into one Yjs transaction, so they count as
 * one pending change and travel as one update.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import * as Y from 'yjs';
import { IDBFactory } from 'fake-indexeddb';
import { defineSchema } from '../schema/define-schema.js';
import { collection } from '../schema/collection.js';
import { counter, value } from '../schema/kinds.js';
import { generateSpaceId } from '../sync/space-id.js';
import { FakeRoom } from '../sync/fake-room.js';
import { openSpace } from './open-space.js';

const schema = defineSchema({
  items: collection({ name: value<string>(), stock: counter() }),
  logs: collection({ note: value<string>() }),
});

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

async function open() {
  const roomSpace = await openSpace({ id: generateSpaceId(), schema });
  const room = new FakeRoom(roomSpace);
  const transport = room.createTransport();
  const space = await openSpace({
    id: generateSpaceId(),
    schema,
    sync: { host: 'fake' },
    _transport: transport,
  });
  transport.attach(space);
  transport.disconnect();
  return { roomSpace, room, transport, space };
}

describe('space.transact', () => {
  it('counts writes to several records as one pending change', async () => {
    const { roomSpace, space } = await open();
    try {
      const itemId = space.collection('items').create({ name: 'a' });
      expect(space.pendingCount).toBe(1);

      space.transact(() => {
        space.collection('items').increment(itemId, 'stock', 2);
        space.collection('logs').create({ note: 'x' });
      });
      // The new change replaces the item's earlier one, so two records now share one clock.
      expect(space.pendingCount).toBe(1);

      space.collection('logs').create({ note: 'y' });
      expect(space.pendingCount).toBe(2);
    } finally {
      await space.close();
      await roomSpace.close();
    }
  });

  it('without transact the same writes count separately', async () => {
    const { roomSpace, space } = await open();
    try {
      const itemId = space.collection('items').create({ name: 'a' });
      space.collection('items').increment(itemId, 'stock', 2);
      space.collection('logs').create({ note: 'x' });
      expect(space.pendingCount).toBe(2);
    } finally {
      await space.close();
      await roomSpace.close();
    }
  });

  it('returns the value of fn and fires one doc update', async () => {
    const { roomSpace, room, transport, space } = await open();
    try {
      transport.connect();
      room.deliverAll();
      expect(room.queued).toBe(0);
      const logId = space.transact(() => {
        const id = space.collection('logs').create({ note: 'x' });
        space.collection('items').create({ name: 'b' });
        return id;
      });
      expect(space.collection('logs').get(logId)?.note).toBe('x');
      // One update means one upload.
      expect(room.queued).toBe(1);
    } finally {
      await space.close();
      await roomSpace.close();
    }
  });

  it('records stay local until the room has the change, then clear together', async () => {
    const { roomSpace, room, transport, space } = await open();
    try {
      const [logId, itemId] = space.transact(() => [
        space.collection('logs').create({ note: 'x' }),
        space.collection('items').create({ name: 'b' }),
      ]) as [string, string];
      expect(space.recordStatus('logs', logId)).toBe('local');
      expect(space.recordStatus('items', itemId)).toBe('local');

      transport.connect();
      room.deliverAll();
      transport.requestConfirm();
      room.deliverAll();

      expect(roomSpace.collection('logs').get(logId)?.note).toBe('x');
      expect(roomSpace.collection('items').get(itemId)?.name).toBe('b');
      expect(space.recordStatus('logs', logId)).toBe('synced');
      expect(space.recordStatus('items', itemId)).toBe('synced');
      expect(space.pendingCount).toBe(0);
    } finally {
      await space.close();
      await roomSpace.close();
    }
  });

  it('merges with another copy like separate writes do', async () => {
    const { roomSpace, space } = await open();
    try {
      space.transact(() => {
        space.collection('logs').create({ note: 'x' });
        space.collection('items').create({ name: 'b' });
      });
      const copy = new Y.Doc();
      Y.applyUpdate(copy, space.encodeState());
      const again = new Y.Doc();
      Y.applyUpdate(again, space.encodeState());
      Y.applyUpdate(again, space.encodeState());
      expect(Y.encodeStateAsUpdate(again)).toEqual(Y.encodeStateAsUpdate(copy));
    } finally {
      await space.close();
      await roomSpace.close();
    }
  });

  it('throws on a closed space', async () => {
    const { roomSpace, space } = await open();
    await space.close();
    expect(() => space.transact(() => 1)).toThrow(/closed/);
    await roomSpace.close();
  });
});
