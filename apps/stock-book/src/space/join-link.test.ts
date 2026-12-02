import { describe, it, expect } from "vitest";
import { generateSpaceId } from "@revenant/core";
import { buildJoinLink, parseJoinLink } from "./join-link";

const ID = "Abc123_-Abc123_-Abc123";

describe("buildJoinLink", () => {
  it("puts the shop ID in the hash", () => {
    expect(buildJoinLink("https://stock.example.com", ID)).toBe(
      `https://stock.example.com/#shop=${ID}`,
    );
  });
  it("ignores a trailing slash on the origin", () => {
    expect(buildJoinLink("https://stock.example.com/", ID)).toBe(
      `https://stock.example.com/#shop=${ID}`,
    );
  });
  it("refuses an invalid shop ID", () => {
    expect(() => buildJoinLink("https://x.test", "short")).toThrow();
  });
});

describe("parseJoinLink", () => {
  it("accepts a full link", () => {
    expect(parseJoinLink(`https://stock.example.com/#shop=${ID}`)).toEqual({
      ok: true,
      spaceId: ID,
    });
  });
  it("accepts a bare hash", () => {
    expect(parseJoinLink(`#shop=${ID}`)).toEqual({ ok: true, spaceId: ID });
  });
  it("accepts a bare shop ID", () => {
    expect(parseJoinLink(ID)).toEqual({ ok: true, spaceId: ID });
  });
  it("trims whitespace around pasted text", () => {
    expect(parseJoinLink(`  \n${ID}\n `)).toEqual({ ok: true, spaceId: ID });
  });
  it("round-trips a generated ID through a link", () => {
    const id = generateSpaceId();
    expect(parseJoinLink(buildJoinLink("https://a.test", id))).toEqual({
      ok: true,
      spaceId: id,
    });
  });
  it("rejects empty input", () => {
    const result = parseJoinLink("   ");
    expect(result.ok).toBe(false);
  });
  it("rejects a link with no shop", () => {
    expect(parseJoinLink("https://stock.example.com/").ok).toBe(false);
    expect(parseJoinLink("https://stock.example.com/#other=1").ok).toBe(false);
    expect(parseJoinLink("#").ok).toBe(false);
  });
  it("rejects a shop ID that is too short, too long or has bad characters", () => {
    expect(parseJoinLink("#shop=abc").ok).toBe(false);
    expect(parseJoinLink(`#shop=${"a".repeat(65)}`).ok).toBe(false);
    expect(parseJoinLink("#shop=has spaces in it here!").ok).toBe(false);
    expect(parseJoinLink("not a shop code!!").ok).toBe(false);
  });
  it("rejects a URL with no hash even if a path looks like an ID", () => {
    expect(parseJoinLink(`https://stock.example.com/${ID}`).ok).toBe(false);
  });
  it("gives a reason when it rejects", () => {
    const result = parseJoinLink("#shop=abc");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason.length).toBeGreaterThan(0);
  });
});
