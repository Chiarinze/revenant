// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { SyncStatus } from "@revenant/core";
import { NoTeamBar, StatusBar } from "./status-bar";
import { SyncBadge } from "./sync-badge";
import { App } from "../../App";

afterEach(cleanup);

describe("StatusBar", () => {
  const words: [SyncStatus, string][] = [
    ["offline", "Offline"],
    ["connecting", "Connecting"],
    ["syncing", "Syncing"],
    ["synced", "Synced"],
  ];
  it.each(words)("shows the word for %s", (status, word) => {
    render(<StatusBar status={status} pending={0} />);
    expect(screen.getByRole("status").textContent).toContain(word);
  });

  it("shows how many records are waiting", () => {
    render(<StatusBar status="offline" pending={3} />);
    expect(screen.getByText("3 waiting to sync")).toBeTruthy();
  });

  it("says nothing is waiting when the count is zero", () => {
    render(<StatusBar status="synced" pending={0} />);
    expect(screen.getByText("Nothing waiting to sync")).toBeTruthy();
  });
});

describe("NoTeamBar", () => {
  it("shows the message and no sync status", () => {
    render(<NoTeamBar message="No team on this device yet" />);
    expect(screen.getByText("No team on this device yet")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText("Offline")).toBeNull();
    expect(screen.queryByText(/waiting to sync/)).toBeNull();
  });
});

describe("setup and loading screens", () => {
  it("show only 'No team on this device yet' and no sync status", async () => {
    localStorage.clear();
    render(<App hash="" />);
    expect(await screen.findByRole("button", { name: "Start a team" })).toBeTruthy();
    expect(screen.getByText("No team on this device yet")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText(/waiting to sync/)).toBeNull();
  });
});

describe("SyncBadge", () => {
  it("says 'on this device only' for local records", () => {
    render(<SyncBadge status="local" />);
    expect(screen.getByText("on this device only")).toBeTruthy();
  });

  it("says 'synced' for synced records", () => {
    render(<SyncBadge status="synced" />);
    expect(screen.getByText("synced")).toBeTruthy();
  });
  it("shows a hidden icon beside the text, and the text alone is the name", () => {
    const local = render(<SyncBadge status="local" />);
    const localIcon = local.container.querySelector("svg");
    expect(localIcon?.getAttribute("aria-hidden")).toBe("true");
    expect(localIcon?.getAttribute("class")).toContain("lucide-monitor-smartphone");
    expect(local.container.textContent).toBe("on this device only");
    local.unmount();
    const synced = render(<SyncBadge status="synced" />);
    const syncedIcon = synced.container.querySelector("svg");
    expect(syncedIcon?.getAttribute("aria-hidden")).toBe("true");
    expect(syncedIcon?.getAttribute("class")).toContain("lucide-cloud-check");
    expect(synced.container.textContent).toBe("synced");
  });
});
