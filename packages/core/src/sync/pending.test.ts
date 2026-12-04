import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import * as Y from 'yjs';
import {
  PendingTracker,
  extractTouchedRecords,
  trackLocalChanges,
} from './pending.js';
import {
  setRecord,
  setValue,
  addTally,
  getOrCreateText,
} from '../store/doc-keys.js';

const sv = (entries: Array<[number, number]>): Map<number, number> =>
  new Map(entries);

/** Runs `fn` and returns the records touched by the transactions it caused. */
function touchedBy(doc: Y.Doc, fn: () => void): string[] {
  const out: string[] = [];
  const handler = (t: Y.Transaction): void => {
    for (const r of extractTouchedRecords(t)) {
      out.push(`${r.collection}/${r.recordId}`);
    }
  };
  doc.on('afterTransaction', handler);
  fn();
  doc.off('afterTransaction', handler);
  return out;
}

// ---------------------------------------------------------------------------
// 3.5 Unit tests
// ---------------------------------------------------------------------------

describe('PendingTracker', () => {
  it('starts empty and reports synced', () => {
    const t = new PendingTracker();
    expect(t.count()).toBe(0);
    expect(t.statusOf('products', 'a')).toBe('synced');
  });

  it('replaces an older entry for the same record and client', () => {
    const t = new PendingTracker();
    t.markLocal('products', 'a', 1, 5);
    t.markLocal('products', 'a', 1, 9);
    expect(t.count()).toBe(1);
    expect(t.serialize()[0]?.entries).toEqual([{ clientId: 1, clock: 9 }]);
    t.confirm(sv([[1, 8]]));
    expect(t.statusOf('products', 'a')).toBe('local');
    t.confirm(sv([[1, 9]]));
    expect(t.statusOf('products', 'a')).toBe('synced');
  });

  it('keeps entries from other clients', () => {
    const t = new PendingTracker();
    t.markLocal('products', 'a', 1, 5);
    t.markLocal('products', 'a', 2, 3);
    expect(t.serialize()[0]?.entries).toHaveLength(2);
  });

  it('clears only when every client entry is covered', () => {
    const t = new PendingTracker();
    t.markLocal('products', 'a', 1, 5);
    t.markLocal('products', 'a', 2, 3);
    expect(t.confirm(sv([[1, 5]]))).toBe(0);
    expect(t.statusOf('products', 'a')).toBe('local');
    expect(t.confirm(sv([[1, 5], [2, 3]]))).toBe(1);
    expect(t.statusOf('products', 'a')).toBe('synced');
  });

  it('treats a client missing from the state vector as clock 0', () => {
    const t = new PendingTracker();
    t.markLocal('products', 'a', 1, 1);
    t.confirm(sv([]));
    expect(t.count()).toBe(1);
  });

  it('tracks records independently across collections', () => {
    const t = new PendingTracker();
    t.markLocal('products', 'a', 1, 1);
    t.markLocal('sales', 'a', 1, 2);
    t.confirm(sv([[1, 1]]));
    expect(t.statusOf('products', 'a')).toBe('synced');
    expect(t.statusOf('sales', 'a')).toBe('local');
  });

  it('round-trips through serialize and restore', () => {
    const t = new PendingTracker();
    t.markLocal('products', 'a', 1, 5);
    t.markLocal('sales', 'b', 2, 7);
    const copy = new PendingTracker();
    copy.restore(JSON.parse(JSON.stringify(t.serialize())));
    expect(copy.serialize()).toEqual(t.serialize());
  });
});

describe('extractTouchedRecords', () => {
  it('maps c:records keys', () => {
    const doc = new Y.Doc();
    expect(
      touchedBy(doc, () => setRecord(doc, 'products', 'r1', { createdAt: 0 })),
    ).toEqual(['products/r1']);
  });

  it('maps c:values keys recordId/field', () => {
    const doc = new Y.Doc();
    expect(
      touchedBy(doc, () => setValue(doc, 'products', 'r1', 'name', 'Rice')),
    ).toEqual(['products/r1']);
  });

  it('maps c:tallies keys recordId/field/clientId', () => {
    const doc = new Y.Doc();
    expect(
      touchedBy(doc, () =>
        addTally(doc, 'products', 'r1', 'qty', doc.clientID, {
          inc: 1,
          dec: 0,
        }),
      ),
    ).toEqual(['products/r1']);
  });

  it('maps text names c:text:recordId/field', () => {
    const doc = new Y.Doc();
    expect(
      touchedBy(doc, () =>
        getOrCreateText(doc, 'visits', 'v1', 'notes').insert(0, 'hi'),
      ),
    ).toEqual(['visits/v1']);
  });

  it('keeps a natural-key record id that contains a colon and a hyphen', () => {
    const doc = new Y.Doc();
    const out = touchedBy(doc, () => {
      setValue(doc, 'products', 'k:a-b', 'name', 'x');
      addTally(doc, 'products', 'k:a-b', 'qty', 7, { inc: 1, dec: 0 });
    });
    expect(out).toEqual(['products/k:a-b', 'products/k:a-b']);
  });

  it('returns each record once per transaction', () => {
    const doc = new Y.Doc();
    let refs = 0;
    doc.on('afterTransaction', (t: Y.Transaction) => {
      refs += extractTouchedRecords(t).length;
    });
    doc.transact(() => {
      setValue(doc, 'products', 'r1', 'name', 'a');
      setValue(doc, 'products', 'r1', 'price', 1);
      setRecord(doc, 'products', 'r1', { createdAt: 0 });
    });
    expect(refs).toBe(1);
  });
});

describe('trackLocalChanges', () => {
  it('marks a local edit with the clock after the transaction', () => {
    const doc = new Y.Doc();
    const t = new PendingTracker();
    let calls = 0;
    trackLocalChanges(doc, t, () => calls++);
    setValue(doc, 'products', 'r1', 'name', 'Rice');
    expect(t.statusOf('products', 'r1')).toBe('local');
    expect(calls).toBe(1);
    const entry = t.serialize()[0]?.entries[0];
    expect(entry?.clientId).toBe(doc.clientID);
    expect(entry?.clock).toBe(Y.getState(doc.store, doc.clientID));
    // A server that has everything clears it.
    t.confirm(Y.decodeStateVector(Y.encodeStateVector(doc)));
    expect(t.count()).toBe(0);
  });

  it('stops tracking after unsubscribe', () => {
    const doc = new Y.Doc();
    const t = new PendingTracker();
    const off = trackLocalChanges(doc, t, () => {});
    off();
    setValue(doc, 'products', 'r1', 'name', 'Rice');
    expect(t.count()).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 3.3 Property 2: Pending clears exactly when confirmed
// ---------------------------------------------------------------------------

describe('Property 2 — Pending clears exactly when confirmed', () => {
  type Op =
    | { kind: 'mark'; record: number; client: number; clock: number }
    | { kind: 'confirm'; vector: Array<[number, number]> };

  const opArb: fc.Arbitrary<Op> = fc.oneof(
    fc.record({
      kind: fc.constant('mark' as const),
      record: fc.integer({ min: 0, max: 3 }),
      client: fc.integer({ min: 1, max: 3 }),
      clock: fc.integer({ min: 1, max: 20 }),
    }),
    fc.record({
      kind: fc.constant('confirm' as const),
      vector: fc.array(
        fc.tuple(
          fc.integer({ min: 1, max: 3 }),
          fc.integer({ min: 0, max: 20 }),
        ),
        { maxLength: 3 },
      ),
    }),
  );

  it('a record is synced iff the state vector covers every pending clock', () => {
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 40 }), (ops) => {
        const tracker = new PendingTracker();
        // Reference model: every mark since the record last cleared.
        const model = new Map<number, Array<{ client: number; clock: number }>>();

        for (const op of ops) {
          if (op.kind === 'mark') {
            tracker.markLocal('c', `r${op.record}`, op.client, op.clock);
            const list = model.get(op.record) ?? [];
            list.push({ client: op.client, clock: op.clock });
            model.set(op.record, list);
          } else {
            const vector = new Map(op.vector);
            tracker.confirm(vector);
            // A server state vector only grows, so covered marks stay
            // confirmed; a record is synced once no uncovered mark is left.
            for (const [record, list] of model) {
              const rest = list.filter(
                (m) => (vector.get(m.client) ?? 0) < m.clock,
              );
              if (rest.length === 0) model.delete(record);
              else model.set(record, rest);
            }
          }
          for (let r = 0; r < 4; r++) {
            const expected = model.has(r) ? 'local' : 'synced';
            if (tracker.statusOf('c', `r${r}`) !== expected) return false;
          }
          // The count is the number of distinct (client, clock) pairs among
          // the newest uncovered mark of each client on each record.
          const newest = new Map<string, number>();
          for (const [record, list] of model) {
            for (const m of list) {
              const key = `${record}/${m.client}`;
              newest.set(key, Math.max(newest.get(key) ?? 0, m.clock));
            }
          }
          const pairs = new Set<string>();
          for (const [key, clock] of newest) {
            pairs.add(`${key.split('/')[1]}:${clock}`);
          }
          if (tracker.count() !== pairs.size) return false;
        }
        return true;
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// 3.4 Property 3: Remote changes never become pending
// ---------------------------------------------------------------------------

describe('Property 3 — Remote changes never become pending', () => {
  type Edit =
    | { kind: 'value'; record: number; v: string }
    | { kind: 'tally'; record: number; n: number }
    | { kind: 'text'; record: number; s: string }
    | { kind: 'record'; record: number };

  const editArb: fc.Arbitrary<Edit> = fc.oneof(
    fc.record({
      kind: fc.constant('value' as const),
      record: fc.integer({ min: 0, max: 3 }),
      v: fc.string({ maxLength: 5 }),
    }),
    fc.record({
      kind: fc.constant('tally' as const),
      record: fc.integer({ min: 0, max: 3 }),
      n: fc.integer({ min: 1, max: 9 }),
    }),
    fc.record({
      kind: fc.constant('text' as const),
      record: fc.integer({ min: 0, max: 3 }),
      s: fc.string({ minLength: 1, maxLength: 5 }),
    }),
    fc.record({
      kind: fc.constant('record' as const),
      record: fc.integer({ min: 0, max: 3 }),
    }),
  );

  function applyEdit(doc: Y.Doc, e: Edit): void {
    const id = `r${e.record}`;
    switch (e.kind) {
      case 'value':
        setValue(doc, 'c', id, 'name', e.v);
        break;
      case 'tally':
        addTally(doc, 'c', id, 'qty', doc.clientID, { inc: e.n, dec: 0 });
        break;
      case 'text':
        getOrCreateText(doc, 'c', id, 'notes').insert(0, e.s);
        break;
      case 'record':
        setRecord(doc, 'c', id, { createdAt: 0 });
        break;
    }
  }

  const originArb = fc.constantFrom<unknown>(
    'provider',
    'tab',
    'indexeddb',
    null,
  );

  it('updates from the room, another tab or storage are never pending, while local edits are', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(editArb, originArb), { maxLength: 20 }),
        editArb,
        (remote, localEdit) => {
          const local = new Y.Doc();
          const other = new Y.Doc();
          const tracker = new PendingTracker();
          trackLocalChanges(local, tracker, () => {});

          for (const [edit, origin] of remote) {
            applyEdit(other, edit);
            Y.applyUpdate(local, Y.encodeStateAsUpdate(other), origin);
          }
          if (tracker.count() !== 0) return false;
          for (let r = 0; r < 4; r++) {
            if (tracker.statusOf('c', `r${r}`) !== 'synced') return false;
          }

          applyEdit(local, localEdit);
          return tracker.statusOf('c', `r${localEdit.record}`) === 'local';
        },
      ),
    );
  });
});
