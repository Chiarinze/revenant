// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { generateSpaceId } from "@revenant/core";
import {
  changeWorkerName,
  currentWorkerName,
  DEFAULT_SYNC_HOST,
  joinTeam,
  openSavedTeam,
  startNewTeam,
  syncHost,
  type Team,
} from "./open-team";
import { parseJoinLink } from "./join-link";
import { getTeamId, getWorkerName, setTeamId } from "./team-store";
import { createRoom, openPhone, resetIndexedDb } from "../test-support/phones";
import type { FakeRoom } from "../../../../packages/core/src/sync/fake-room";

let room: FakeRoom;
let closeRoom: () => Promise<void>;
const opened: Team[] = [];

beforeEach(async () => {
  localStorage.clear();
  resetIndexedDb();
  ({ room, close: closeRoom } = await createRoom());
});

afterEach(async () => {
  for (const space of opened.splice(0)) await space.close();
  await closeRoom();
});

async function start(teamName = "Clinic", worker = "Ada") {
  const result = await startNewTeam(teamName, worker, { transport: room.createTransport() });
  if (!result.ok) throw new Error(result.error);
  opened.push(result.value.space);
  return result.value;
}

describe("syncHost", () => {
  it("falls back to the default host when VITE_SYNC_HOST is not set", () => {
    expect(syncHost()).toBe(DEFAULT_SYNC_HOST);
  });
});

describe("startNewTeam", () => {
  it("opens a new team, writes the team name and remembers the team and worker", async () => {
    const { spaceId, space } = await start("Ikorodu Clinic", "Ada");
    expect(spaceId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(getTeamId()).toBe(spaceId);
    expect(getWorkerName()).toBe("Ada");
    expect(space.getSnapshot().team.map((t) => t.name)).toEqual(["Ikorodu Clinic"]);
  });
  it("makes a different team every time", async () => {
    const a = await start();
    const b = await start();
    expect(a.spaceId).not.toBe(b.spaceId);
  });
  it("needs a team name and a worker name, and saves nothing without them", async () => {
    const noTeam = await startNewTeam("  ", "Ada", { transport: room.createTransport() });
    expect(noTeam.ok).toBe(false);
    const noWorker = await startNewTeam("Clinic", " ", { transport: room.createTransport() });
    expect(noWorker.ok).toBe(false);
    expect(getTeamId()).toBeNull();
    expect(getWorkerName()).toBeNull();
  });
  it("works offline: records can be written before any network message arrives", async () => {
    const { space } = await start();
    const id = space.collection("patients").create({
      fullName: "Demo: Amina Bello",
      sex: "female",
      birthDate: null,
      birthYear: 1990,
      ageEstimated: true,
      village: "Demo Village A",
      phone: null,
      registeredBy: "Ada",
      registeredOn: "2026-06-15",
    });
    expect(space.collection("patients").get(id)?.fullName).toBe("Demo: Amina Bello");
  });
});

describe("joinTeam", () => {
  it("opens the team named by the link and remembers it and the worker", async () => {
    const id = generateSpaceId();
    const parsed = parseJoinLink(`https://health.example.com/#team=${id}`);
    if (!parsed.ok) throw new Error(parsed.reason);
    const result = await joinTeam(parsed, "Bola", { transport: room.createTransport() });
    if (!result.ok) throw new Error(result.error);
    opened.push(result.value.space);
    expect(result.value.spaceId).toBe(id);
    expect(getTeamId()).toBe(id);
    expect(getWorkerName()).toBe("Bola");
  });
  it("needs a worker name", async () => {
    const parsed = parseJoinLink(generateSpaceId());
    if (!parsed.ok) throw new Error(parsed.reason);
    const result = await joinTeam(parsed, "", { transport: room.createTransport() });
    expect(result.ok).toBe(false);
    expect(getTeamId()).toBeNull();
  });
  it("receives the team name another phone wrote, through sync", async () => {
    const a = await openPhone(room);
    const b = await openPhone(room);
    opened.push(a.space, b.space);
    a.space.collection("team").create({ name: "Clinic" });
    a.transport.connect();
    b.transport.connect();
    room.deliverAll();
    expect(b.space.getSnapshot().team.map((t) => t.name)).toEqual(["Clinic"]);
  });
});

describe("openSavedTeam", () => {
  it("returns null when no team is saved", async () => {
    expect(await openSavedTeam()).toBeNull();
  });
  it("reopens the saved team with its local data", async () => {
    const first = await start("Clinic");
    await first.space.close();
    opened.pop();
    const again = await openSavedTeam({ transport: room.createTransport() });
    expect(again).not.toBeNull();
    if (again === null) return;
    opened.push(again.space);
    expect(again.spaceId).toBe(first.spaceId);
    expect(again.space.getSnapshot().team.map((t) => t.name)).toEqual(["Clinic"]);
  });
  it("forgets a saved ID that is not valid", async () => {
    setTeamId("bad id");
    expect(await openSavedTeam()).toBeNull();
    expect(getTeamId()).toBeNull();
  });
});

describe("changeWorkerName", () => {
  it("saves the new name", () => {
    expect(changeWorkerName("  Chidi ")).toEqual({ ok: true, value: "Chidi" });
    expect(currentWorkerName()).toBe("Chidi");
  });
  it("refuses an empty name and keeps the old one", () => {
    changeWorkerName("Ada");
    expect(changeWorkerName("   ").ok).toBe(false);
    expect(currentWorkerName()).toBe("Ada");
  });
});
