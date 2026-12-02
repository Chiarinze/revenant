/**
 * Property 1: Offline then sync converges.
 *
 * 2-3 spaces make random edits while disconnected, then a random sequence of
 * connects, disconnects and edits runs against a room that delays, reorders,
 * drops and duplicates deliveries. After everything reconnects and all
 * messages are delivered, every space and the room hold identical data, and
 * after a final confirmation no space has pending records.
 *
 * Validates: Requirements 2.1, 2.2
 */
import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import * as Y from 'yjs';
import { IDBFactory } from 'fake-indexeddb';
import { defineSchema } from '../schema/define-schema.js';
import { collection } from '../schema/collection.js';
import { value, counter, text } from '../schema/kinds.js';
import { openSpace, type Space } from '../space/open-space.js';
import { generateSpaceId } from './space-id.js';
import { FakeRoom, type FakeTransport } from './fake-room.js';

const fields = {
  name: value<string>(),
  unit: value<string>(),
  stock: counter(),
  notes: text(),
};

const schema = defineSchema({
  items: collection(fields),
  // Natural key: records created with the same name collide on purpose.
  products: collection(fields, { key: (p) => p.name }),
});

type TestSpace = Space<typeof schema.collections>;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

const words = ['a', 'b', 'c'] as const;

const editArb = fc.record({
  kind: fc.constant('edit' as const),
  space: fc.nat(2),
  coll: fc.constantFrom('items' as const, 'products' as const),
  action: fc.constantFrom(
    'create' as const,
    'update' as const,
    'increment' as const,
    'decrement' as const,
    'editText' as const,
    'remove' as const,
  ),
  pick: fc.nat(1000),
  at: fc.nat(1000),
  n: fc.integer({ min: 1, max: 5 }),
  word: fc.constantFrom(...words),
});

type Edit = typeof editArb extends fc.Arbitrary<infer T> ? T : never;

const spaceStep = <K extends string>(kind: K) =>
  fc.record({ kind: fc.constant(kind), space: fc.nat(2) });
const queueStep = <K extends string>(kind: K) =>
  fc.record({ kind: fc.constant(kind), index: fc.nat(1000) });

// Weighted so that "connect, edit, confirm, then newest-first deliveries"
// (a confirmation overtaking an upload) comes up often.
const stepArb = fc.oneof(
  { arbitrary: editArb, weight: 3 },
  { arbitrary: spaceStep('connect'), weight: 2 },
  { arbitrary: spaceStep('disconnect'), weight: 1 },
  { arbitrary: spaceStep('confirm'), weight: 3 },
  { arbitrary: queueStep('deliver'), weight: 3 },
  { arbitrary: queueStep('deliverNewest'), weight: 3 },
  { arbitrary: queueStep('duplicate'), weight: 1 },
  { arbitrary: queueStep('drop'), weight: 1 },
);

/** The record an edit touched, if any. */
interface RecordRef {
  collection: 'items' | 'products';
  id: string;
}

function applyEdit(space: TestSpace, edit: Edit): RecordRef | undefined {
  const handle = space.collection(edit.coll);
  const records = handle.all();
  const target = records.length > 0 ? records[edit.pick % records.length] : undefined;
  if (edit.action === 'create') {
    const id = handle.create({ name: edit.word, unit: `u${edit.n}` });
    return { collection: edit.coll, id };
  }
  if (target === undefined) return undefined;
  const ref: RecordRef = { collection: edit.coll, id: target.id };
  switch (edit.action) {
    case 'update':
      // A natural key cannot change, so products only update `unit`.
      handle.update(
        target.id,
        edit.coll === 'items'
          ? { name: edit.word, unit: `u${edit.n}` }
          : { unit: `u${edit.n}` },
      );
      break;
    case 'increment':
      handle.increment(target.id, 'stock', edit.n);
      break;
    case 'decrement':
      handle.decrement(target.id, 'stock', edit.n);
      break;
    case 'editText': {
      const length = target.notes.length;
      const del = Math.min(edit.n % 3, length);
      const index = edit.at % (length - del + 1);
      handle.editText(target.id, 'notes', { index, delete: del, insert: edit.word });
      break;
    }
    case 'remove':
      handle.remove(target.id);
      break;
  }
  return ref;
}

/** A space's state vector (client ID to number of changes held). */
function stateVectorOf(space: TestSpace): Map<number, number> {
  return Y.decodeStateVector(Y.encodeStateVectorFromUpdate(space.encodeState()));
}

/**
 * Remembers, per space, the clock of the latest local change to each record.
 * The local client is the only one whose clock grows during an edit, so it is
 * found by comparing state vectors before and after. Nothing is added to the
 * public API.
 */
class LocalChangeLog {
  private clientId: number | null = null;
  private readonly clocks = new Map<string, { ref: RecordRef; clock: number }>();

  edit(space: TestSpace, edit: Edit): void {
    const before = stateVectorOf(space);
    const ref = applyEdit(space, edit);
    if (ref === undefined) return;
    const after = stateVectorOf(space);
    for (const [client, clock] of after) {
      if (clock <= (before.get(client) ?? 0)) continue;
      this.clientId = client;
      this.clocks.set(`${ref.collection}/${ref.id}`, { ref, clock });
    }
  }

  /**
   * Honesty: a record shown as synced must already be covered by the room.
   * (Records whose local edit wrote nothing, such as re-creating an existing
   * natural key, are not logged.)
   */
  assertHonest(space: TestSpace, room: FakeRoom, label: string): void {
    if (this.clientId === null) return;
    const roomClock = room.stateVector().get(this.clientId) ?? 0;
    for (const { ref, clock } of this.clocks.values()) {
      if (space.recordStatus(ref.collection, ref.id) !== 'synced') continue;
      expect(
        roomClock,
        `${label}: ${ref.collection}/${ref.id} is synced but the room holds ${roomClock} of ${clock}`,
      ).toBeGreaterThanOrEqual(clock);
    }
  }
}

/** Collection order is not part of the data, so sort by id. */
function normalise(space: TestSpace): unknown {
  const snapshot = space.getSnapshot();
  return {
    items: [...snapshot.items].sort((x, y) => (x.id < y.id ? -1 : 1)),
    products: [...snapshot.products].sort((x, y) => (x.id < y.id ? -1 : 1)),
  };
}

// ---------------------------------------------------------------------------
// Property
// ---------------------------------------------------------------------------

describe('Property 1: offline then sync converges', () => {
  it('all spaces and the room end identical, with nothing pending', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 3 }),
        fc.array(editArb, { minLength: 0, maxLength: 12 }),
        // A floor on length: fast-check otherwise favours very short runs
        // that rarely get a space connected.
        fc.array(stepArb, { minLength: 20, maxLength: 60 }),
        async (count, offlineEdits, steps) => {
          globalThis.indexedDB = new IDBFactory();
          const roomSpace = await openSpace({ id: generateSpaceId(), schema });
          const room = new FakeRoom(roomSpace);
          const spaces: TestSpace[] = [];
          const transports: FakeTransport[] = [];
          try {
            for (let i = 0; i < count; i++) {
              const transport = room.createTransport();
              const space = await openSpace({
                id: generateSpaceId(),
                schema,
                sync: { host: 'fake' },
                _transport: transport,
              });
              transport.attach(space);
              // openSpace connects at once. Start disconnected instead.
              transport.disconnect();
              spaces.push(space);
              transports.push(transport);
            }
            const spaceAt = (n: number): TestSpace => spaces[n % count] as TestSpace;
            const transportAt = (n: number): FakeTransport =>
              transports[n % count] as FakeTransport;

            const logs = spaces.map(() => new LocalChangeLog());
            const checkHonesty = (label: string): void => {
              spaces.forEach((space, i) =>
                (logs[i] as LocalChangeLog).assertHonest(space, room, `${label}, space ${i}`),
              );
            };
            const editAt = (n: number, edit: Edit): void =>
              (logs[n % count] as LocalChangeLog).edit(spaceAt(n), edit);

            // Phase 1: edits while disconnected.
            for (const edit of offlineEdits) {
              editAt(edit.space, edit);
              checkHonesty('offline edit');
            }

            // Phase 2: random connections and a lossy network.
            for (const step of steps) {
              switch (step.kind) {
                case 'edit':
                  editAt(step.space, step);
                  break;
                case 'connect':
                  transportAt(step.space).connect();
                  break;
                case 'disconnect':
                  transportAt(step.space).disconnect();
                  break;
                case 'confirm':
                  transportAt(step.space).requestConfirm();
                  break;
                case 'deliver':
                  room.deliver(step.index);
                  break;
                case 'deliverNewest':
                  // Last in, first out: lets a confirmation overtake uploads.
                  if (room.queued > 0) room.deliver(room.queued - 1);
                  break;
                case 'duplicate':
                  room.deliver(step.index, true);
                  break;
                case 'drop':
                  room.drop(step.index);
                  break;
              }
              checkHonesty(`after ${step.kind}`);
            }

            // Phase 3: reconnect everything (a fresh handshake heals any
            // dropped message), deliver all, then confirm.
            for (const transport of transports) {
              transport.disconnect();
              transport.connect();
            }
            room.deliverAll();
            checkHonesty('after reconnect');
            for (const transport of transports) transport.requestConfirm();
            room.deliverAll();
            checkHonesty('after final confirmation');

            const expected = normalise(roomSpace);
            for (const space of spaces) {
              expect(normalise(space)).toEqual(expected);
              expect(space.pendingCount).toBe(0);
              expect(space.status).toBe('synced');
            }
          } finally {
            for (const space of spaces) await space.close();
            await roomSpace.close();
          }
        },
      ),
      { numRuns: 100 },
    );
  }, 120_000);

  it('honesty: a confirmation that overtakes the upload does not mark the record synced', async () => {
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
    try {
      room.deliverAll(); // handshake
      expect(space.status).toBe('synced');
      const log = new LocalChangeLog();
      log.edit(space, {
        kind: 'edit', space: 0, coll: 'items', action: 'create',
        pick: 0, at: 0, n: 1, word: 'a',
      });
      // The upload is queued. Ask for confirmation, then deliver the request
      // and its reply ahead of the upload.
      transport.requestConfirm();
      expect(room.queued).toBeGreaterThanOrEqual(2);
      room.deliver(room.queued - 1); // confirm request
      room.deliver(room.queued - 1); // confirm reply
      log.assertHonest(space, room, 'overtaken upload');
      expect(space.pendingCount).toBe(1);
      room.deliverAll();
      transport.requestConfirm();
      room.deliverAll();
      log.assertHonest(space, room, 'after upload');
      expect(space.pendingCount).toBe(0);
    } finally {
      await space.close();
      await roomSpace.close();
    }
  });
});
