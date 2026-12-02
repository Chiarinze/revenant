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

// ---------------------------------------------------------------------------
// 4.2 Property 4: Pending survives restart
// ---------------------------------------------------------------------------

describe('Property 4 — Pending survives restart', () => {
  const markArb = fc.record({
    collection: fc.constantFrom('products', 'sales', 'visits'),
    recordId: fc.constantFrom('a', 'b', 'k:rice', 'c-d', 'e f'),
    client: fc.integer({ min: 1, max: 2 ** 31 }),
    clock: fc.integer({ min: 1, max: 1000 }),
  });

  it('restores the same list after close and reopen, and a covering confirmation clears it', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(markArb, { maxLength: 15 }), async (marks) => {
        const tracker = new PendingTracker();
        for (const m of marks) {
          tracker.markLocal(m.collection, m.recordId, m.client, m.clock);
        }
        const saved = tracker.serialize();
        const id = freshId();

        const first = createPendingStore(id, { debounceMs: 1 });
        await first.save(saved);
        await first.close();

        const second = createPendingStore(id);
        const loaded = await second.load();
        await second.close();
        expect(loaded).toEqual(saved);

        const restored = new PendingTracker();
        restored.restore(loaded);
        expect(restored.serialize()).toEqual(saved);

        const covering = new Map<number, number>();
        for (const item of loaded) {
          for (const e of item.entries) {
            covering.set(e.clientId, Math.max(covering.get(e.clientId) ?? 0, e.clock));
          }
        }
        restored.confirm(covering);
        expect(restored.count()).toBe(0);
      }),
      { numRuns: 40 },
    );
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

  it('close flushes a save that has not been written yet', async () => {
    const id = freshId();
    const list: SerializedPending = [
      { collection: 'p', recordId: 'a', entries: [{ clientId: 1, clock: 2 }] },
    ];
    const a = createPendingStore(id, { debounceMs: 10_000 });
    void a.save(list);
    await a.close();
    const b = createPendingStore(id);
    expect(await b.load()).toEqual(list);
    await b.close();
  });

  it('coalesces rapid saves into the latest value', async () => {
    const id = freshId();
    const a = createPendingStore(id, { debounceMs: 5 });
    const mk = (n: number): SerializedPending => [
      { collection: 'p', recordId: 'a', entries: [{ clientId: 1, clock: n }] },
    ];
    await Promise.all([a.save(mk(1)), a.save(mk(2)), a.save(mk(3))]);
    await a.close();
    const b = createPendingStore(id);
    expect(await b.load()).toEqual(mk(3));
    await b.close();
  });

  it('keeps separate lists per space id', async () => {
    const idA = freshId();
    const idB = freshId();
    const list: SerializedPending = [
      { collection: 'p', recordId: 'a', entries: [{ clientId: 1, clock: 2 }] },
    ];
    const a = createPendingStore(idA, { debounceMs: 1 });
    await a.save(list);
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
  const list: SerializedPending = [
    { collection: 'p', recordId: 'a', entries: [{ clientId: 1, clock: 2 }] },
  ];

  it('uses memory and warns when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = createPendingStore(freshId(), { debounceMs: 1 });
    expect(await store.load()).toEqual([]);
    await store.save(list);
    expect(await store.load()).toEqual(list);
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
    await store.save(list);
    expect(await store.load()).toEqual(list);
    await store.close();
    expect(warn).toHaveBeenCalled();
  });
});
