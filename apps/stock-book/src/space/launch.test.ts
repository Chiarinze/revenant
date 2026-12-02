// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { generateSpaceId } from "@revenant/core";
import { launch } from "./launch";
import { buildJoinLink } from "./join-link";
import { getShopId, setShopId } from "./shop-store";
import { resetIndexedDb } from "../test-support/phones";
import type { Shop } from "./open-shop";

const opened: Shop[] = [];

beforeEach(() => {
  localStorage.clear();
  resetIndexedDb();
});

afterEach(async () => {
  for (const shop of opened.splice(0)) await shop.close();
});

// An unreachable host: opening must not wait for the network.
const options = { host: "127.0.0.1:1" };

describe("launch", () => {
  it("goes to setup when there is no link and no saved shop", async () => {
    expect(await launch("", options)).toEqual({ kind: "setup" });
  });

  it("opens the saved shop", async () => {
    const id = generateSpaceId();
    setShopId(id);
    const result = await launch("", options);
    expect(result.kind).toBe("open");
    if (result.kind === "open") {
      opened.push(result.opened.space);
      expect(result.opened.spaceId).toBe(id);
    }
  });

  it("joins the shop in a join link and remembers it", async () => {
    const id = generateSpaceId();
    const hash = new URL(buildJoinLink("https://stock.example", id)).hash;
    const result = await launch(hash, options);
    expect(result.kind).toBe("open");
    if (result.kind === "open") opened.push(result.opened.space);
    expect(getShopId()).toBe(id);
  });

  it("goes to setup with a reason for a bad join link", async () => {
    const result = await launch("#shop=bad", options);
    expect(result.kind).toBe("setup");
    if (result.kind === "setup") expect(result.error).toContain("shop code looks wrong");
  });
});
