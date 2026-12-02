/**
 * Stores one byte array as several values. Durable Object storage limits the
 * size of a single value (128 KiB on the key-value API), so the document is
 * split into chunks below that limit.
 *
 * Each save writes its chunks under a new generation, then writes the `meta`
 * record that points to that generation, then deletes the previous generation.
 * A crash part-way through leaves the old, complete copy readable.
 */

/** Chunk size in bytes. Kept well under the 128 KiB value limit. */
export const CHUNK_BYTES = 96 * 1024;

/** The part of `DurableObjectStorage` used here. */
export interface ChunkStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put<T>(entries: Record<string, T>): Promise<void>;
  delete(keys: string[]): Promise<number>;
}

interface Meta {
  generation: number;
  chunks: number;
  bytes: number;
}

const META_KEY = "doc:meta";
// Storage accepts at most 128 keys per put or delete.
const BATCH = 100;

function chunkKey(generation: number, index: number): string {
  return `doc:${generation}:${index}`;
}

export async function saveChunked(
  storage: ChunkStorage,
  data: Uint8Array,
  chunkBytes: number = CHUNK_BYTES,
): Promise<void> {
  const previous = await storage.get<Meta>(META_KEY);
  const generation = (previous?.generation ?? 0) + 1;
  const chunks = Math.max(1, Math.ceil(data.length / chunkBytes));

  for (let start = 0; start < chunks; start += BATCH) {
    const entries: Record<string, Uint8Array> = {};
    for (let i = start; i < Math.min(start + BATCH, chunks); i++) {
      // slice() copies, so the stored value is independent of `data`.
      entries[chunkKey(generation, i)] = data.slice(
        i * chunkBytes,
        (i + 1) * chunkBytes,
      );
    }
    await storage.put(entries);
  }

  const meta: Meta = { generation, chunks, bytes: data.length };
  await storage.put({ [META_KEY]: meta });

  if (previous) await deleteGeneration(storage, previous);
}

async function deleteGeneration(
  storage: ChunkStorage,
  meta: Meta,
): Promise<void> {
  const keys: string[] = [];
  for (let i = 0; i < meta.chunks; i++) keys.push(chunkKey(meta.generation, i));
  for (let start = 0; start < keys.length; start += BATCH) {
    await storage.delete(keys.slice(start, start + BATCH));
  }
}

/** Returns the stored bytes, or null when nothing has been saved. */
export async function loadChunked(
  storage: ChunkStorage,
): Promise<Uint8Array | null> {
  const meta = await storage.get<Meta>(META_KEY);
  if (!meta) return null;
  const out = new Uint8Array(meta.bytes);
  let offset = 0;
  for (let i = 0; i < meta.chunks; i++) {
    const chunk = await storage.get<Uint8Array>(chunkKey(meta.generation, i));
    if (!chunk) {
      throw new Error(`Missing chunk ${i} of ${meta.chunks} in stored document`);
    }
    out.set(chunk, offset);
    offset += chunk.length;
  }
  if (offset !== meta.bytes) {
    throw new Error(`Stored document is ${offset} bytes, expected ${meta.bytes}`);
  }
  return out;
}
