// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import {
  clearTeamId,
  clearWorkerName,
  getTeamId,
  getWorkerName,
  setTeamId,
  setWorkerName,
} from "./team-store";

beforeEach(() => {
  localStorage.clear();
});

describe("team store", () => {
  it("returns null when nothing is saved", () => {
    expect(getTeamId()).toBeNull();
    expect(getWorkerName()).toBeNull();
  });
  it("saves, replaces and clears the team ID", () => {
    expect(setTeamId("Abc123_-Abc123_-Abc123")).toBe(true);
    expect(getTeamId()).toBe("Abc123_-Abc123_-Abc123");
    setTeamId("second-second-second");
    expect(getTeamId()).toBe("second-second-second");
    clearTeamId();
    expect(getTeamId()).toBeNull();
  });
  it("saves, changes and clears the worker name separately from the team", () => {
    setTeamId("Abc123_-Abc123_-Abc123");
    setWorkerName("Ada");
    expect(getWorkerName()).toBe("Ada");
    setWorkerName("Bola");
    expect(getWorkerName()).toBe("Bola");
    clearWorkerName();
    expect(getWorkerName()).toBeNull();
    expect(getTeamId()).toBe("Abc123_-Abc123_-Abc123");
  });
  it("treats an empty stored value as nothing saved", () => {
    localStorage.setItem("revenant:health-log:team", "");
    expect(getTeamId()).toBeNull();
  });
  it("does not use the stock book's key", () => {
    localStorage.setItem("revenant:stock-book:shop", "Abc123_-Abc123_-Abc123");
    expect(getTeamId()).toBeNull();
  });
  it("does not throw when storage is blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    } as unknown as Storage;
    expect(getTeamId(blocked)).toBeNull();
    expect(setTeamId("x", blocked)).toBe(false);
    expect(getWorkerName(blocked)).toBeNull();
    expect(setWorkerName("x", blocked)).toBe(false);
    expect(() => clearTeamId(blocked)).not.toThrow();
    expect(() => clearWorkerName(blocked)).not.toThrow();
  });
  it("reports that nothing was saved when there is no storage", () => {
    expect(getTeamId(null)).toBeNull();
    expect(setTeamId("x", null)).toBe(false);
    expect(setWorkerName("x", null)).toBe(false);
  });
});
