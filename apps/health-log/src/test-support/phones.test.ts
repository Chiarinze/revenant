import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { closePhones, createRoom, openPhones, resetIndexedDb, syncAll, type Phone } from "./phones";
import type { FakeRoom } from "../../../../packages/core/src/sync/fake-room";

let room: FakeRoom;
let closeRoom: () => Promise<void>;
let phones: Phone[];

beforeEach(async () => {
  resetIndexedDb();
  ({ room, close: closeRoom } = await createRoom());
  phones = await openPhones(room, 2);
});

afterEach(async () => {
  await closePhones(phones);
  await closeRoom();
});

describe("test phones", () => {
  it("converge on a simple write", () => {
    const [a, b] = phones as [Phone, Phone];
    a.space.collection("team").create({ name: "Clinic" });
    syncAll(room, phones);
    expect(b.space.getSnapshot().team.map((t) => t.name)).toEqual(["Clinic"]);
    expect(a.space.getSnapshot()).toEqual(b.space.getSnapshot());
  });
});
