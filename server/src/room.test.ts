import * as Y from "yjs";
import { describe, expect, it, vi } from "vitest";
import { parseConfirmReply } from "../../packages/core/src/sync/connect";
import { CHUNK_BYTES, type ChunkStorage } from "./chunk-storage";
import { rejectInvalidRoom } from "./index";
import { RevenantRoom } from "./room";

/** In-memory stand-in for DurableObjectStorage, enforcing the 128 KiB value limit. */
class FakeStorage implements ChunkStorage {
  readonly map = new Map<string, unknown>();
  async get<T = unknown>(key: string): Promise<T | undefined> {
    return this.map.get(key) as T | undefined;
  }
  async put<T>(entries: Record<string, T>): Promise<void> {
    const keys = Object.keys(entries);
    if (keys.length > 128) throw new Error("too many keys in one put");
    for (const [key, value] of Object.entries(entries)) {
      if (value instanceof Uint8Array && value.length > 128 * 1024) {
        throw new Error(`value for ${key} exceeds 128 KiB`);
      }
      this.map.set(key, value);
    }
  }
  async delete(keys: string[]): Promise<number> {
    let n = 0;
    for (const key of keys) if (this.map.delete(key)) n++;
    return n;
  }
}

function makeRoom(storage: FakeStorage, env: Record<string, string> = {}) {
  const ctx = { storage, id: { name: "room-name-0123456789" } };
  return new RevenantRoom(ctx as never, env as never);
}

function fakeConnection() {
  return {
    readyState: 1,
    send: vi.fn(),
    close: vi.fn(),
  };
}

/** Random bytes so the Yjs update does not compress below the limit. */
function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i += 65536) {
    crypto.getRandomValues(out.subarray(i, Math.min(i + 65536, length)));
  }
  return out;
}

describe("RevenantRoom storage", () => {
  it("onSave persists the document and onLoad restores it", async () => {
    const storage = new FakeStorage();
    const first = makeRoom(storage);
    first.document.getMap("m").set("k", "v");
    await first.onSave();

    const second = makeRoom(storage);
    await second.onLoad();
    expect(second.document.getMap("m").get("k")).toBe("v");
  });

  it("onLoad on empty storage leaves the document empty", async () => {
    const room = makeRoom(new FakeStorage());
    await room.onLoad();
    expect(room.document.share.size).toBe(0);
  });

  it("round-trips a document larger than 128 KiB in chunks", async () => {
    const storage = new FakeStorage();
    const first = makeRoom(storage);
    const payload = randomBytes(400 * 1024);
    first.document.getMap("m").set("blob", payload);
    expect(Y.encodeStateAsUpdate(first.document).length).toBeGreaterThan(
      128 * 1024,
    );
    await first.onSave();

    const chunkKeys = [...storage.map.keys()].filter((k) => k !== "doc:meta");
    expect(chunkKeys.length).toBeGreaterThan(1);
    for (const key of chunkKeys) {
      expect((storage.map.get(key) as Uint8Array).length).toBeLessThanOrEqual(
        CHUNK_BYTES,
      );
    }

    const second = makeRoom(storage);
    await second.onLoad();
    expect(second.document.getMap("m").get("blob")).toEqual(payload);
  });

  it("a second save replaces the first and removes old chunks", async () => {
    const storage = new FakeStorage();
    const room = makeRoom(storage);
    room.document.getMap("m").set("blob", randomBytes(300 * 1024));
    await room.onSave();
    room.document.getMap("m").set("blob", randomBytes(10));
    await room.onSave();
    expect(storage.map.size).toBeLessThanOrEqual(3);

    const other = makeRoom(storage);
    await other.onLoad();
    expect((other.document.getMap("m").get("blob") as Uint8Array).length).toBe(
      10,
    );
  });

  it("uses a debounced save configuration", () => {
    expect(RevenantRoom.callbackOptions.debounceWait).toBeGreaterThan(0);
    expect(RevenantRoom.callbackOptions.debounceMaxWait).toBeGreaterThan(0);
  });
});

describe("RevenantRoom confirm", () => {
  it("replies with a message that parseConfirmReply decodes to the state vector", async () => {
    const room = makeRoom(new FakeStorage());
    const remote = new Y.Doc();
    remote.getMap("m").set("a", 1);
    remote.getMap("m").set("b", 2);
    Y.applyUpdate(room.document, Y.encodeStateAsUpdate(remote));

    const conn = fakeConnection();
    await room.onCustomMessage(
      conn as never,
      JSON.stringify({ action: "confirm" }),
    );

    expect(conn.send).toHaveBeenCalledTimes(1);
    const sent = conn.send.mock.calls[0]?.[0] as string;
    expect(sent.startsWith("__YPS:")).toBe(true);
    const reply = sent.slice("__YPS:".length);

    const parsed = JSON.parse(reply) as Record<string, unknown>;
    expect(Object.keys(parsed)).toEqual(["action", "stateVector"]);
    expect(parsed["action"]).toBe("confirm");

    const vector = parseConfirmReply(reply);
    expect(vector).not.toBeNull();
    expect(vector).toEqual(Y.decodeStateVector(Y.encodeStateVector(room.document)));
    expect(vector?.get(remote.clientID)).toBe(2);
  });

  it("replies for an empty document", async () => {
    const room = makeRoom(new FakeStorage());
    const conn = fakeConnection();
    await room.onCustomMessage(conn as never, '{"action":"confirm"}');
    const reply = (conn.send.mock.calls[0]?.[0] as string).slice(6);
    expect(parseConfirmReply(reply)?.size).toBe(0);
  });

  it("ignores other and malformed custom messages", async () => {
    const room = makeRoom(new FakeStorage());
    const conn = fakeConnection();
    await room.onCustomMessage(conn as never, "not json");
    await room.onCustomMessage(conn as never, '{"action":"other"}');
    expect(conn.send).not.toHaveBeenCalled();
  });

  it("sends the reply only after the save has completed", async () => {
    const storage = new FakeStorage();
    let releasePut: () => void = () => {};
    const gate = new Promise<void>((resolve) => (releasePut = resolve));
    const realPut = storage.put.bind(storage);
    let putsFinished = 0;
    storage.put = async (entries) => {
      await gate;
      await realPut(entries);
      putsFinished++;
    };

    const room = makeRoom(storage);
    room.document.getMap("m").set("k", "v");
    const conn = fakeConnection();
    const pending = room.onCustomMessage(conn as never, '{"action":"confirm"}');

    // The save is blocked, so nothing may have been sent yet.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(conn.send).not.toHaveBeenCalled();

    releasePut();
    await pending;
    expect(putsFinished).toBeGreaterThan(0);
    expect(conn.send).toHaveBeenCalledTimes(1);

    // What was reported is what a fresh room loads from storage.
    const reply = (conn.send.mock.calls[0]?.[0] as string).slice(6);
    const reloaded = makeRoom(storage);
    await reloaded.onLoad();
    expect(parseConfirmReply(reply)).toEqual(
      Y.decodeStateVector(Y.encodeStateVector(reloaded.document)),
    );
  });

  it("reports only the saved state when an update arrives during the save", async () => {
    const storage = new FakeStorage();
    let releasePut: () => void = () => {};
    const gate = new Promise<void>((resolve) => (releasePut = resolve));
    const realPut = storage.put.bind(storage);
    storage.put = async (entries) => {
      await gate;
      await realPut(entries);
    };

    const room = makeRoom(storage);
    room.document.getMap("m").set("a", 1);
    const conn = fakeConnection();
    const pending = room.onCustomMessage(conn as never, '{"action":"confirm"}');
    await new Promise((resolve) => setTimeout(resolve, 5));
    room.document.getMap("m").set("b", 2); // arrives mid-save
    releasePut();
    await pending;

    const reply = (conn.send.mock.calls[0]?.[0] as string).slice(6);
    const reported = parseConfirmReply(reply);
    const current = Y.decodeStateVector(Y.encodeStateVector(room.document));
    expect(reported?.get(room.document.clientID)).toBe(1);
    expect(current.get(room.document.clientID)).toBe(2);
  });

  it("sends no reply when the save fails", async () => {
    const storage = new FakeStorage();
    storage.put = async () => {
      throw new Error("disk full");
    };
    const room = makeRoom(storage);
    room.document.getMap("m").set("k", "v");
    const conn = fakeConnection();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await room.onCustomMessage(conn as never, '{"action":"confirm"}');
    errors.mockRestore();
    expect(conn.send).not.toHaveBeenCalled();
  });
});

describe("RevenantRoom message size cap", () => {
  it("closes a connection that sends a message above the cap", () => {
    const room = makeRoom(new FakeStorage(), { MAX_MESSAGE_BYTES: "100" });
    const conn = fakeConnection();
    room.onMessage(conn as never, "x".repeat(101));
    expect(conn.close).toHaveBeenCalledWith(1009, "Message too big");
  });

  it("closes on an oversized binary message", () => {
    const room = makeRoom(new FakeStorage(), { MAX_MESSAGE_BYTES: "100" });
    const conn = fakeConnection();
    room.onMessage(conn as never, new Uint8Array(101));
    expect(conn.close).toHaveBeenCalled();
  });

  it("passes a message at the cap through to the document handler", () => {
    const room = makeRoom(new FakeStorage(), { MAX_MESSAGE_BYTES: "100" });
    const conn = fakeConnection();
    room.onMessage(conn as never, "__YPS:" + "x".repeat(94));
    expect(conn.close).not.toHaveBeenCalled();
  });
});

describe("room name check before connecting", () => {
  const valid = "a".repeat(22);

  it("returns 400 for an invalid room name", () => {
    for (const name of ["short", "a".repeat(65), "bad name bad name!!", "%E0%A4%A"]) {
      const res = rejectInvalidRoom(
        new Request(`https://x.test/parties/revenant-room/${name}`),
      );
      expect(res?.status).toBe(400);
    }
  });

  it("lets a valid room name through", () => {
    const res = rejectInvalidRoom(
      new Request(`https://x.test/parties/revenant-room/${valid}`),
    );
    expect(res).toBeUndefined();
  });
});
