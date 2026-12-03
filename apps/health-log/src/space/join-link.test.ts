import { describe, it, expect } from "vitest";
import { generateSpaceId } from "@revenant/core";
import { buildJoinLink, parseJoinLink } from "./join-link";

const ID = "Abc123_-Abc123_-Abc123";

describe("buildJoinLink", () => {
  it("puts the team ID in the hash", () => {
    expect(buildJoinLink("https://health.example.com", ID)).toBe(`https://health.example.com/#team=${ID}`);
  });
  it("ignores a trailing slash on the origin", () => {
    expect(buildJoinLink("https://health.example.com/", ID)).toBe(`https://health.example.com/#team=${ID}`);
  });
  it("refuses an invalid team ID", () => {
    expect(() => buildJoinLink("https://x.test", "short")).toThrow();
  });
});

describe("parseJoinLink", () => {
  it("accepts a full link, a bare hash and a bare ID", () => {
    expect(parseJoinLink(`https://health.example.com/#team=${ID}`)).toEqual({ ok: true, spaceId: ID });
    expect(parseJoinLink(`#team=${ID}`)).toEqual({ ok: true, spaceId: ID });
    expect(parseJoinLink(ID)).toEqual({ ok: true, spaceId: ID });
  });
  it("trims whitespace around pasted text", () => {
    expect(parseJoinLink(`  \n${ID}\n `)).toEqual({ ok: true, spaceId: ID });
  });
  it("round-trips a generated ID", () => {
    const id = generateSpaceId();
    expect(parseJoinLink(buildJoinLink("https://a.test", id))).toEqual({ ok: true, spaceId: id });
  });
  it("rejects empty input", () => {
    expect(parseJoinLink("   ").ok).toBe(false);
  });
  it("rejects a link with no team, including a stock book shop link", () => {
    expect(parseJoinLink("https://health.example.com/").ok).toBe(false);
    expect(parseJoinLink("https://health.example.com/#other=1").ok).toBe(false);
    expect(parseJoinLink(`#shop=${ID}`).ok).toBe(false);
    expect(parseJoinLink("#").ok).toBe(false);
  });
  it("rejects a team ID that is too short, too long or has bad characters", () => {
    expect(parseJoinLink("#team=abc").ok).toBe(false);
    expect(parseJoinLink(`#team=${"a".repeat(65)}`).ok).toBe(false);
    expect(parseJoinLink("#team=has spaces in it here!").ok).toBe(false);
    expect(parseJoinLink("not a team code!!").ok).toBe(false);
  });
  it("rejects a URL with no hash even if a path looks like an ID", () => {
    expect(parseJoinLink(`https://health.example.com/${ID}`).ok).toBe(false);
  });
  it("gives a reason when it rejects", () => {
    const result = parseJoinLink("#team=abc");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason.length).toBeGreaterThan(0);
  });
});
