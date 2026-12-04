import { describe, it, expect, vi, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { createPendingStore } from './pending-store.js';
import { PendingTracker } from './pending.js';
import type { SerializedPending } from './pending.js';
let counter = 0;
const freshId = (): string => `store-test-${Date.now()}-${counter++}`;
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
/** Order-independent form for comparing lists (rows come back sorted by key). */
function normalize(list: SerializedPending): SerializedPending {
  return list
    .map((r) => ({
      ...r,
      entries: [...r.entries].sort((a, b) => a.clientId - b.clientId),
    }))
    .sort((a, b) =>
      `${a.collection}/${a.recordId}`.localeCompare(`${b.collection}/${b.recordId}`),
    );
}
const sv = (pairs: Array<[number, number]>): Map<number, number> => new Map(pairs);
// ---------------------------------------------------------------------------
// 4.2 Property 4: Pending survives restart
// ---------------------------------------------------------------------------
describe('Property 4 — Pending survives restart', () => {
  const markArb = fc.record({
    collection: fc.constantFrom('products', 'sales', 'visits'),
    recordId: fc.constantFrom('a', 'b', 'k:rice', 'c-d', 'e f', 'x/y'),
    client: fc.integer({ min: 1, max: 2 ** 31 }),
    clock: fc.integer({ min: 1, max: 1000 }),
  });
  it('restores the same list after close and reopen, and a covering confirmation clears it', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(markArb, { maxLength: 15 }), async (marks) => {
        const tracker = new PendingTracker();
        const id = freshId();
        const first = createPendingStore(id, { debounceMs: 1 });
        const writes: Array<Promise<void>> = [];
        for (const m of marks) {
          tracker.markLocal(m.collection, m.recordId, m.client, m.clock);
          writes.push(first.markLocal(m.collection, m.recordId, m.client, m.clock));
        }
        await Promise.all(writes);
        await first.close();
        const second = createPendingStore(id, { debounceMs: 1 });
        const loaded = await second.load();
        expect(normalize(loaded)).toEqual(normalize(tracker.serialize()));
        const restored = new PendingTracker();
        restored.restore(loaded);
        expect(normalize(restored.serialize())).toEqual(normalize(tracker.serialize()));
        const covering = new Map<number, number>();
        for (const item of loaded) {
          for (const e of item.entries) {
            covering.set(e.clientId, Math.max(covering.get(e.clientId) ?? 0, e.clock));
          }
        }
        restored.confirm(covering);
        expect(restored.count()).toBe(0);
        await second.confirm(covering);
        await second.close();
        const third = createPendingStore(id);
        expect(await third.load()).toEqual([]);
        await third.close();
      }),
      { numRuns: 40 },
    );
  });
});
// ---------------------------------------------------------------------------
// Two tabs sharing one store
// ---------------------------------------------------------------------------
describe('two tabs sharing one pending store', () => {
  it('neither tab loses the other tab\'s entries after a reopen', async () => {
    const id = freshId();
    const tabA = createPendingStore(id, { debounceMs: 1 });
    const tabB = createPendingStore(id, { debounceMs: 1 });
    const trackerA = new PendingTracker();
    const trackerB = new PendingTracker();
    // Different records, and the same record from different clients.
    const writes = [
      tabA.markLocal('p', 'one', 100, 5),
      tabA.markLocal('p', 'shared', 100, 7),
      tabB.markLocal('p', 'two', 200, 3),
      tabB.markLocal('p', 'shared', 200, 4),
    ];
    trackerA.markLocal('p', 'one', 100, 5);
    trackerA.markLocal('p', 'shared', 100, 7);
    trackerB.markLocal('p', 'two', 200, 3);
    trackerB.markLocal('p', 'shared', 200, 4);
    await Promise.all(writes);
    // A later write by A must not wipe B's rows (the old whole-list save did).
    await tabA.markLocal('p', 'three', 100, 8);
    await tabA.close();
    await tabB.close();
    const reopened = createPendingStore(id);
    const loaded = normalize(await reopened.load());
    await reopened.close();
    expect(loaded).toEqual(
      normalize([
        { collection: 'p', recordId: 'one', entries: [{ clientId: 100, clock: 5 }] },
        { collection: 'p', recordId: 'three', entries: [{ clientId: 100, clock: 8 }] },
        { collection: 'p', recordId: 'two', entries: [{ clientId: 200, clock: 3 }] },
        {
          collection: 'p',
          recordId: 'shared',
          entries: [
            { clientId: 100, clock: 7 },
            { clientId: 200, clock: 4 },
          ],
        },
      ]),
    );
    // Restoring a tracker from the store sees both tabs' records as local.
    const restored = new PendingTracker();
    restored.restore(loaded);
    // Five distinct (client, clock) pairs: 100@5, 100@7, 100@8, 200@3, 200@4.
    expect(restored.count()).toBe(5);
  });
  it('a confirmation from one tab deletes only covered rows and keeps the rest', async () => {
    const id = freshId();
    const tabA = createPendingStore(id, { debounceMs: 1 });
    const tabB = createPendingStore(id, { debounceMs: 1 });
    await Promise.all([
      tabA.markLocal('p', 'one', 100, 5),
      tabB.markLocal('p', 'two', 200, 3),
      tabB.markLocal('p', 'shared', 100, 9),
      tabB.markLocal('p', 'shared', 200, 4),
    ]);
    // The server has A's client up to 5 and B's client up to 3.
    await tabA.confirm(sv([[100, 5], [200, 3]]));
    await tabA.close();
    await tabB.close();
    const reopened = createPendingStore(id);
    const loaded = normalize(await reopened.load());
    await reopened.close();
    expect(loaded).toEqual(
      normalize([
        {
          collection: 'p',
          recordId: 'shared',
          entries: [
            { clientId: 100, clock: 9 },
            { clientId: 200, clock: 4 },
          ],
        },
      ]),
    );
  });
  it('keeps the larger clock when a lower one is written later', async () => {
    const id = freshId();
    const a = createPendingStore(id, { debounceMs: 1 });
    const b = createPendingStore(id, { debounceMs: 1 });
    await a.markLocal('p', 'r', 1, 10);
    await b.markLocal('p', 'r', 1, 4);
    await a.close();
    await b.close();
    const c = createPendingStore(id);
    expect(await c.load()).toEqual([
      { collection: 'p', recordId: 'r', entries: [{ clientId: 1, clock: 10 }] },
    ]);
    await c.close();
  });
});
// ---------------------------------------------------------------------------
// Unit tests
// ---------------------------------------------------------------------------
describe('pending store', () => {
  it('loads an empty list when nothing was saved', async () => {
    const store = createPendingStore(freshId());
    expect(await store.load()).toEqual([]);
    await store.close();
  });
  it('close flushes a change that has not been written yet', async () => {
    const id = freshId();
    const a = createPendingStore(id, { debounceMs: 10_000 });
    void a.markLocal('p', 'a', 1, 2);
    await a.close();
    const b = createPendingStore(id);
    expect(await b.load()).toEqual([
      { collection: 'p', recordId: 'a', entries: [{ clientId: 1, clock: 2 }] },
    ]);
    await b.close();
  });
  it('batches rapid changes and applies them in order', async () => {
    const id = freshId();
    const a = createPendingStore(id, { debounceMs: 5 });
    await Promise.all([
      a.markLocal('p', 'a', 1, 1),
      a.markLocal('p', 'a', 1, 3),
      a.confirm(sv([[1, 3]])),
      a.markLocal('p', 'b', 1, 4),
    ]);
    await a.close();
    const b = createPendingStore(id);
    expect(await b.load()).toEqual([
      { collection: 'p', recordId: 'b', entries: [{ clientId: 1, clock: 4 }] },
    ]);
    await b.close();
  });
  it('keeps separate lists per space id', async () => {
    const idA = freshId();
    const idB = freshId();
    const a = createPendingStore(idA, { debounceMs: 1 });
    await a.markLocal('p', 'a', 1, 2);
    await a.close();
    const b = createPendingStore(idB);
    expect(await b.load()).toEqual([]);
    await b.close();
  });
});
// ---------------------------------------------------------------------------
// 4.3 Fallback
// ---------------------------------------------------------------------------
describe('pending store fallback', () => {
  const expected: SerializedPending = [
    { collection: 'p', recordId: 'a', entries: [{ clientId: 1, clock: 2 }] },
  ];
  it('uses memory and warns when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = createPendingStore(freshId(), { debounceMs: 1 });
    expect(await store.load()).toEqual([]);
    await store.markLocal('p', 'a', 1, 2);
    await store.markLocal('p', 'gone', 1, 1);
    await store.markLocal('p', 'gone', 1, 1);
    await store.confirm(sv([[1, 1]]));
    expect(await store.load()).toEqual(expected);
    await store.close();
    expect(warn).toHaveBeenCalledTimes(1);
  });
  it('uses memory and warns when opening the database fails', async () => {
    const failing = {
      open() {
        const request: Record<string, unknown> = { error: new Error('denied') };
        queueMicrotask(() => (request.onerror as (() => void) | undefined)?.());
        return request;
      },
    };
    vi.stubGlobal('indexedDB', failing);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = createPendingStore(freshId(), { debounceMs: 1 });
    await store.markLocal('p', 'a', 1, 2);
    expect(await store.load()).toEqual(expected);
    await store.close();
    expect(warn).toHaveBeenCalled();
  });
});
