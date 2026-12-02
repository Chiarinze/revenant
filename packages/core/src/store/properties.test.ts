/**
 * Property-based tests for the core store layer.
 *
 * Uses fast-check to generate random inputs and asserts invariants that must
 * hold for ANY valid sequence of operations, including arbitrary ordering,
 * grouping, and duplication of Yjs state updates.
 *
 * Requirements: 2.3, 3.4, 3.6, 3.7, 5.1, 5.2, 5.3, 5.6
 */
import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import * as Y from 'yjs';
import { IDBFactory } from 'fake-indexeddb';

import { defineSchema } from '../schema/define-schema.js';
import { collection } from '../schema/collection.js';
import { value, counter, text } from '../schema/kinds.js';
import { CollectionHandle } from './collection.js';
import { naturalKeyId } from './id.js';
import { openSpace } from '../space/open-space.js';

// ---------------------------------------------------------------------------
// Shared schema / descriptor fixtures
// ---------------------------------------------------------------------------

const fields = {
  name: value<string>(),
  unit: value<string>(),
  stock: counter(),
  notes: text(),
};

/** Random-ID collection. */
const itemDescriptor = collection(fields);

/** Natural-key collection: the key is the name. */
const productDescriptor = collection(fields, { key: (p) => p.name });

const schema = defineSchema({
  items: itemDescriptor,
  products: productDescriptor,
});

type Handle = CollectionHandle<typeof fields>;
type CollName = 'items' | 'products';

interface Handles {
  items: Handle;
  products: Handle;
}

function makeDocs(n: number): Y.Doc[] {
  return Array.from({ length: n }, () => new Y.Doc());
}

function makeHandles(doc: Y.Doc): Handles {
  return {
    items: new CollectionHandle('items', itemDescriptor, doc),
    products: new CollectionHandle('products', productDescriptor, doc),
  };
}

/** A single-collection handle, used by the simpler properties. */
function makeHandle(doc: Y.Doc, keyed = false): Handle {
  return new CollectionHandle('items', keyed ? productDescriptor : itemDescriptor, doc);
}

/** Exchange full state between all docs, in both directions. */
function syncAll(docs: Y.Doc[]): void {
  for (const docA of docs) {
    for (const docB of docs) {
      if (docA !== docB) {
        Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));
      }
    }
  }
}

function readAll(h: Handles) {
  return { items: h.items.all(), products: h.products.all() };
}

// ---------------------------------------------------------------------------
// Arbitrary helpers
// ---------------------------------------------------------------------------

/** Non-empty printable ASCII string. */
const asciiStringArb = fc.stringOf(fc.char(), { minLength: 1, maxLength: 20 });

/**
 * Names that normalise to the same natural key within a group:
 * "Rice" / "RICE" / "rice!" / " rice " all become "k:rice".
 */
const KEYED_NAMES = ['Rice', 'RICE', 'rice!', ' rice ', 'Beans', 'BEANS', 'beans (kg)', 'Beans-kg'];

/** One generated operation. Fields not needed by a given kind are ignored. */
interface Op {
  doc: number;
  coll: CollName;
  kind: 'create' | 'update' | 'increment' | 'decrement' | 'editText' | 'remove' | 'sync';
  pick: number;
  nameIdx: number;
  amount: number;
  pos: number;
  del: number;
  other: number;
  str: string;
}

const opArb: fc.Arbitrary<Op> = fc.record({
  doc: fc.nat({ max: 3 }),
  coll: fc.constantFrom<CollName>('items', 'products'),
  kind: fc.constantFrom<Op['kind']>(
    'create',
    'create',
    'update',
    'increment',
    'decrement',
    'editText',
    'editText',
    'remove',
    'sync',
  ),
  pick: fc.nat({ max: 1000 }),
  nameIdx: fc.nat({ max: 1000 }),
  amount: fc.integer({ min: 1, max: 100 }),
  pos: fc.nat({ max: 1000 }),
  del: fc.nat({ max: 1000 }),
  other: fc.nat({ max: 1000 }),
  str: fc.string({ maxLength: 6 }),
});

/**
 * Applies one generated op to a doc's handles. Every op is guarded against
 * missing or deleted records by choosing its target from the records that
 * are currently visible on this copy.
 */
function applyOp(h: Handles, op: Op): void {
  const handle = h[op.coll];
  const visible = handle.all();
  const rec = visible.length > 0 ? visible[op.pick % visible.length] : undefined;

  switch (op.kind) {
    case 'create': {
      // Keyed collection: names that normalise to the same key collide on purpose.
      const name =
        op.coll === 'products'
          ? (KEYED_NAMES[op.nameIdx % KEYED_NAMES.length] as string)
          : op.str;
      handle.create({ name, unit: 'u' });
      return;
    }
    case 'update': {
      if (rec === undefined) return;
      if (op.coll === 'items') {
        handle.update(rec.id, { name: op.str, unit: op.str });
        return;
      }
      // Keyed: the natural key must not change. Rename only to a variant that
      // normalises to this record's id, otherwise patch the unit alone.
      const variants = KEYED_NAMES.filter((n) => naturalKeyId(n) === rec.id);
      if (variants.length > 0) {
        handle.update(rec.id, {
          name: variants[op.nameIdx % variants.length] as string,
          unit: op.str,
        });
      } else {
        handle.update(rec.id, { unit: op.str });
      }
      return;
    }
    case 'increment':
      if (rec !== undefined) handle.increment(rec.id, 'stock', op.amount);
      return;
    case 'decrement':
      if (rec !== undefined) handle.decrement(rec.id, 'stock', op.amount);
      return;
    case 'editText': {
      if (rec === undefined) return;
      const len = rec.notes.length;
      const index = op.pos % (len + 1);
      const delLen = op.del % (len - index + 1); // 0..(len - index): always in bounds
      const edit: { index: number; insert?: string; delete?: number } = { index };
      if (op.str.length > 0) edit.insert = op.str;
      if (delLen > 0) edit.delete = delLen;
      if (edit.insert === undefined && edit.delete === undefined) return;
      handle.editText(rec.id, 'notes', edit);
      return;
    }
    case 'remove':
      if (rec !== undefined) handle.remove(rec.id);
      return;
    case 'sync':
      return; // handled by the caller, which has access to the other docs
  }
}

/** Deterministic Fisher-Yates driven by generated integers. */
function shuffle<T>(arr: T[], rnd: number[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = (rnd[i % rnd.length] as number) % (i + 1);
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

// ---------------------------------------------------------------------------
// Property 1 — Convergence
// Requirement 5.1
//
// 2-4 copies apply random create / update / increment / decrement / editText /
// remove ops on both a random-ID and a natural-key collection, with occasional
// partial syncs in between. Every update any copy emitted is then delivered to
// every copy in a random order, in random groupings, with duplicates.
// All copies must end with identical data.
// ---------------------------------------------------------------------------

describe('Property 1 — Convergence', () => {
  it('any order, grouping and duplicates of updates produce identical data', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 4 }),
        fc.array(opArb, { minLength: 1, maxLength: 40 }),
        fc.array(fc.nat({ max: 10_000 }), { minLength: 64, maxLength: 64 }),
        fc.array(fc.boolean(), { minLength: 64, maxLength: 64 }),
        (numDocs, ops, rnd, dups) => {
          const docs = makeDocs(numDocs);
          const handles = docs.map(makeHandles);

          // Every update any copy emits (local writes and applied updates).
          const log: Uint8Array[] = [];
          for (const d of docs) d.on('update', (u: Uint8Array) => log.push(u));

          for (const op of ops) {
            const i = op.doc % numDocs;
            if (op.kind === 'sync') {
              const j = op.other % numDocs;
              if (j !== i) Y.applyUpdate(docs[j]!, Y.encodeStateAsUpdate(docs[i]!));
            } else {
              applyOp(handles[i]!, op);
            }
          }

          // Deliver the whole log to every copy: duplicated, shuffled, grouped.
          docs.forEach((doc, d) => {
            const withDups = log.flatMap((u, k) => (dups[(k + d) % dups.length] ? [u, u] : [u]));
            const order = shuffle(withDups, rnd.map((r) => r + d));
            let k = 0;
            while (k < order.length) {
              const size = 1 + ((rnd[(k + d) % rnd.length] as number) % 3);
              const group = order.slice(k, k + size);
              Y.applyUpdate(doc, group.length === 1 ? group[0]! : Y.mergeUpdates(group));
              k += size;
            }
          });

          const ref = readAll(handles[0]!);
          for (let i = 1; i < numDocs; i++) {
            expect(readAll(handles[i]!)).toEqual(ref);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 2 — Counter sum
// Requirements 3.4, 5.2
// ---------------------------------------------------------------------------

describe('Property 2 — Counter sum', () => {
  it('counter value after sync equals total increments minus total decrements', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 4 }),
        fc.array(
          fc.record({
            docIndex: fc.integer({ min: 0, max: 3 }),
            kind: fc.constantFrom('inc', 'dec') as fc.Arbitrary<'inc' | 'dec'>,
            amount: fc.integer({ min: 1, max: 100 }),
          }),
          { minLength: 1, maxLength: 30 },
        ),
        (numDocs, ops) => {
          const docs = makeDocs(numDocs);
          const handles = docs.map((d) => makeHandle(d));

          const id = handles[0]!.create({ name: 'shared', unit: 'u' });
          syncAll(docs);

          let totalInc = 0;
          let totalDec = 0;

          for (const op of ops) {
            const handle = handles[op.docIndex % numDocs]!;
            if (op.kind === 'inc') {
              handle.increment(id, 'stock', op.amount);
              totalInc += op.amount;
            } else {
              handle.decrement(id, 'stock', op.amount);
              totalDec += op.amount;
            }
          }

          syncAll(docs);

          const expected = totalInc - totalDec;
          return handles.every((h) => h.get(id)?.stock === expected);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 3 — No lost tab writes
// Requirement 5.3
//
// Two docs stand in for two tabs on one device: same data, distinct clientIDs.
// ---------------------------------------------------------------------------

describe('Property 3 — No lost tab writes', () => {
  it('concurrent counter writes from two tabs are both preserved after sync', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 50 }),
        fc.integer({ min: 1, max: 50 }),
        (amountA, amountB) => {
          const docA = new Y.Doc();
          const docB = new Y.Doc();
          expect(docA.clientID).not.toBe(docB.clientID);

          const handleA = makeHandle(docA);
          const handleB = makeHandle(docB);

          const id = handleA.create({ name: 'tab-item', unit: 'u' });
          Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

          handleA.increment(id, 'stock', amountA);
          handleB.increment(id, 'stock', amountB);

          Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));
          Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB));

          const expected = amountA + amountB;
          return handleA.get(id)?.stock === expected && handleB.get(id)?.stock === expected;
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 4 — Natural-key merge
// Requirements 3.7, 5.6
// ---------------------------------------------------------------------------

describe('Property 4 — Natural-key merge', () => {
  it('two docs creating the same natural-key record merge counter and text', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 50 }),
        fc.integer({ min: 1, max: 50 }),
        fc.string({ minLength: 1, maxLength: 10 }).filter((s) => /[a-z0-9]/i.test(s)),
        fc.string({ minLength: 1, maxLength: 10 }).filter((s) => /[a-z0-9]/i.test(s)),
        (incA, incB, textA, textB) => {
          const docA = new Y.Doc();
          const docB = new Y.Doc();
          const handleA = makeHandle(docA, true);
          const handleB = makeHandle(docB, true);

          // Each copy creates the record independently (offline): different
          // spellings, same normalised key.
          const idA = handleA.create({ name: 'Rice', unit: 'kg' });
          const idB = handleB.create({ name: 'rice!', unit: 'kg' });
          expect(idB).toBe(idA);

          handleA.increment(idA, 'stock', incA);
          handleB.increment(idB, 'stock', incB);
          handleA.editText(idA, 'notes', { index: 0, insert: textA });
          handleB.editText(idB, 'notes', { index: 0, insert: textB });

          syncAll([docA, docB]);

          const recA = handleA.get(idA);
          const recB = handleB.get(idB);
          if (recA === undefined || recB === undefined) return false;

          return (
            handleA.all().length === 1 &&
            recA.stock === incA + incB &&
            recB.stock === incA + incB &&
            recA.notes.includes(textA) &&
            recA.notes.includes(textB) &&
            recA.notes === recB.notes
          );
        },
      ),
      { numRuns: 50 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 5 — Idempotence
// Requirement 5.1
// ---------------------------------------------------------------------------

describe('Property 5 — Idempotence', () => {
  it('applying the same update twice equals applying it once', () => {
    fc.assert(
      fc.property(fc.array(opArb, { minLength: 1, maxLength: 30 }), (ops) => {
        const src = new Y.Doc();
        const srcHandles = makeHandles(src);
        for (const op of ops) {
          if (op.kind !== 'sync') applyOp(srcHandles, op);
        }

        const update = Y.encodeStateAsUpdate(src);

        const once = new Y.Doc();
        Y.applyUpdate(once, update);

        const twice = new Y.Doc();
        Y.applyUpdate(twice, update);
        Y.applyUpdate(twice, update);

        expect(readAll(makeHandles(twice))).toEqual(readAll(makeHandles(once)));
      }),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 6 — Delete exclusion
// Requirement 3.6
// ---------------------------------------------------------------------------

describe('Property 6 — Delete exclusion', () => {
  it('deleted records are absent from all() on every doc after sync', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 4 }),
        fc.array(asciiStringArb, { minLength: 1, maxLength: 10 }),
        fc.array(fc.boolean(), { minLength: 1, maxLength: 10 }),
        (numDocs, names, shouldDelete) => {
          const docs = makeDocs(numDocs);
          const handles = docs.map((d) => makeHandle(d));
          const deletedIds = new Set<string>();

          const ids = names.map((name) => handles[0]!.create({ name, unit: 'u' }));
          syncAll(docs);

          for (let i = 0; i < ids.length; i++) {
            if (shouldDelete[i % shouldDelete.length]) {
              const id = ids[i]!;
              const h = handles[i % numDocs]!;
              if (h.get(id) !== undefined) {
                h.remove(id);
                deletedIds.add(id);
              }
            }
          }

          syncAll(docs);

          for (const handle of handles) {
            const allIds = new Set(handle.all().map((r) => r.id));
            for (const deletedId of deletedIds) {
              if (allIds.has(deletedId)) return false;
            }
          }
          return true;
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 7 — Persistence round-trip
// Requirement 2.3
//
// Random operation sequences on a space backed by fake-indexeddb. After
// close() and reopening with the same id, the snapshot must be identical.
// ---------------------------------------------------------------------------

describe('Property 7 — Persistence round-trip', () => {
  it('snapshot after close and reopen equals the snapshot before close', async () => {
    let run = 0;
    await fc.assert(
      fc.asyncProperty(fc.array(opArb, { maxLength: 30 }), async (ops) => {
        // Fresh database per run so runs cannot see each other's data.
        globalThis.indexedDB = new IDBFactory();
        const id = `persist-${++run}`;

        const space1 = await openSpace({ id, schema });
        const h: Handles = {
          items: space1.collection('items'),
          products: space1.collection('products'),
        };
        for (const op of ops) {
          if (op.kind !== 'sync') applyOp(h, op);
        }
        const before = space1.getSnapshot();
        await space1.close();

        const space2 = await openSpace({ id, schema });
        const after = space2.getSnapshot();
        await space2.close();

        expect(after).toEqual(before);
      }),
      { numRuns: 30 },
    );
  });
});
