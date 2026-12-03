// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { generateSpaceId } from "@revenant/core";
import { launch } from "./launch";
import { getTeamId, setTeamId, setWorkerName } from "./team-store";
import { resetIndexedDb } from "../test-support/phones";

// Nothing listens here, so the team opens offline.
const offline = { host: "127.0.0.1:1" };

const opened: { space: { close(): Promise<void> } }[] = [];
beforeEach(() => {
  localStorage.clear();
  resetIndexedDb();
});
afterEach(async () => {
  for (const o of opened.splice(0)) await o.space.close();
});

describe("launch", () => {
  it("goes to setup with no link and no saved team", async () => {
    expect(await launch("", offline)).toEqual({ kind: "setup" });
  });

  it("opens the saved team", async () => {
    setTeamId(generateSpaceId());
    const result = await launch("", offline);
    expect(result.kind).toBe("open");
    if (result.kind === "open") opened.push(result.opened);
  });

  it("joins the team in the link when the worker's name is known", async () => {
    const id = generateSpaceId();
    setWorkerName("Ada");
    const result = await launch(`#team=${id}`, offline);
    expect(result.kind).toBe("open");
    if (result.kind === "open") opened.push(result.opened);
    expect(getTeamId()).toBe(id);
  });

  it("asks for the name when the worker's name is not known", async () => {
    const id = generateSpaceId();
    expect(await launch(`#team=${id}`, offline)).toEqual({ kind: "setup", joinText: id });
    expect(getTeamId()).toBeNull();
  });

  it("goes to setup with the reason for a bad link", async () => {
    const result = await launch("#team=bad", offline);
    expect(result.kind).toBe("setup");
    if (result.kind === "setup") expect(result.error).toContain("team code looks wrong");
  });
});
