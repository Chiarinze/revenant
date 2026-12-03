// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { CalendarClock, QrCode, Send, Users } from "lucide-react";
import { AppLayout } from "./app-layout";
import { StatusBar } from "../status/status-bar";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Makes `window.matchMedia` answer "(min-width: Npx)" from a fixed window width. */
function setWidth(width: number) {
  vi.stubGlobal("matchMedia", (query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query);
    return {
      matches: min !== null && width >= Number(min[1]),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
  });
}

const TABS = [
  { id: "patients", label: "Patients", icon: Users },
  { id: "followups", label: "Follow-ups", icon: CalendarClock },
  { id: "referrals", label: "Referrals", icon: Send },
  { id: "team", label: "Team", icon: QrCode },
] as const;

/** Each tab has one hidden icon before its label, and the label is its name. */
function expectIconTabs(nav: HTMLElement) {
  for (const { label } of TABS) {
    const button = within(nav).getByRole("button", { name: label });
    const svgs = button.querySelectorAll("svg");
    expect(svgs).toHaveLength(1);
    expect(svgs[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(button.firstElementChild).toBe(svgs[0]);
    expect(button.textContent).toBe(label);
  }
}

function renderLayout(onSelect: (id: string) => void = () => undefined) {
  return render(
    <AppLayout
      appName="Health Log"
      tabs={TABS}
      active="followups"
      onSelect={onSelect}
      topStatus={<StatusBar status="offline" pending={2} />}
      sidebarStatus={<StatusBar status="offline" pending={2} variant="sidebar" />}
    >
      <p>Main content</p>
    </AppLayout>,
  );
}

describe("AppLayout", () => {
  it("shows the sidebar at a wide width", () => {
    setWidth(1024);
    const onSelect = vi.fn();
    renderLayout(onSelect);
    const aside = screen.getByRole("complementary");
    expect(within(aside).getByText("Health Log")).toBeTruthy();
    const nav = within(aside).getByRole("navigation", { name: "Main" });
    expect(within(nav).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Patients",
      "Follow-ups",
      "Referrals",
      "Team",
    ]);
    expect(within(nav).getByRole("button", { name: "Follow-ups" }).getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("button", { name: "Patients" }).getAttribute("aria-current")).toBeNull();
    // Status and pending count sit in the sidebar, and there is no top bar.
    expect(within(aside).getByRole("status").textContent).toContain("Offline");
    expect(within(aside).getByText("2 waiting to sync")).toBeTruthy();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByText("Main content")).toBeTruthy();
    fireEvent.click(within(nav).getByRole("button", { name: "Team" }));
    expect(onSelect).toHaveBeenCalledWith("team");
  });

  it("puts each sidebar icon left of its label", () => {
    setWidth(1024);
    renderLayout();
    const nav = within(screen.getByRole("complementary")).getByRole("navigation", { name: "Main" });
    expectIconTabs(nav);
    for (const button of within(nav).getAllByRole("button")) {
      expect(button.className).toContain("items-center gap-3");
      expect(button.className).not.toContain("flex-col");
    }
    const classes = within(nav).getAllByRole("button").map((b) => b.querySelector("svg")?.getAttribute("class"));
    expect(classes[0]).toContain("lucide-users");
    expect(classes[1]).toContain("lucide-calendar-clock");
    expect(classes[2]).toContain("lucide-send");
    expect(classes[3]).toContain("lucide-qr-code");
  });

  it("puts each bottom-tab icon above its label", () => {
    setWidth(390);
    renderLayout();
    const nav = screen.getByRole("navigation", { name: "Main" });
    expectIconTabs(nav);
    for (const button of within(nav).getAllByRole("button")) {
      expect(button.className).toContain("flex-col");
    }
  });

  it("shows the bottom tabs at a narrow width", () => {
    setWidth(390);
    renderLayout();
    expect(screen.queryByRole("complementary")).toBeNull();
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(nav.className).toContain("fixed bottom-0");
    expect(within(nav).getAllByRole("button")).toHaveLength(4);
    expect(within(nav).getByRole("button", { name: "Follow-ups" }).getAttribute("aria-current")).toBe("page");
    // The status is the bar across the top.
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByText("2 waiting to sync")).toBeTruthy();
    expect(screen.getByText("Main content")).toBeTruthy();
  });

  it("uses the bottom tabs when matchMedia is missing", () => {
    vi.stubGlobal("matchMedia", undefined);
    renderLayout();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.getByRole("navigation", { name: "Main" })).toBeTruthy();
  });
});
