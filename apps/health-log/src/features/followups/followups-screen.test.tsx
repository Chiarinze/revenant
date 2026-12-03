// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FollowUpsScreen, overdueText } from "./followups-screen";
import { registerPatient } from "../patients/actions";
import { recordVisit } from "../visits/actions";
import { withTeam } from "../../test-support/with-team";
import type { Team } from "../../space/open-team";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(cleanup);

function patient(team: Team, name: string, village: string): string {
  const r = registerPatient(team, { fullName: name, village, worker: "Ada", today: "2026-06-15" });
  if (!r.ok) throw new Error(r.error);
  return r.value;
}
function visit(team: Team, patientId: string, visitDate: string, followUpOn: string | null): void {
  const r = recordVisit(team, { patientId, place: "home", visitDate, followUpOn, worker: "Ada" });
  if (!r.ok) throw new Error(r.error);
}

describe("overdueText", () => {
  it("handles today, one day and many days", () => {
    expect(overdueText(0)).toBe("due today");
    expect(overdueText(1)).toBe("1 day overdue");
    expect(overdueText(5)).toBe("5 days overdue");
  });
});

describe("FollowUpsScreen", () => {
  it("shows an empty state", async () => {
    await withTeam((team) => {
      render(<FollowUpsScreen space={team} onOpenPatient={vi.fn()} day="2026-06-15" />);
      expect(screen.getByText(/No follow-ups are due/)).toBeTruthy();
    });
  });

  it("lists patients with name, village and days overdue, most overdue first", async () => {
    await withTeam((team) => {
      const a = patient(team, "Amina Bello", "Gwale");
      const b = patient(team, "Musa Ibrahim", "Kano");
      const c = patient(team, "Future Patient", "Dala");
      visit(team, a, "2026-06-01", "2026-06-12");
      visit(team, b, "2026-06-01", "2026-06-10");
      visit(team, c, "2026-06-01", "2026-06-20");
      render(<FollowUpsScreen space={team} onOpenPatient={vi.fn()} day="2026-06-15" />);
      const rows = screen.getAllByRole("button");
      expect(rows).toHaveLength(2);
      expect(rows[0]?.textContent).toContain("Musa Ibrahim");
      expect(rows[0]?.textContent).toContain("Kano");
      expect(rows[0]?.textContent).toContain("5 days overdue");
      expect(rows[1]?.textContent).toContain("Amina Bello");
      expect(rows[1]?.textContent).toContain("3 days overdue");
    });
  });

  it("shows the follow-up date as '12 Jun 2026'", async () => {
    await withTeam((team) => {
      const a = patient(team, "Amina Bello", "Gwale");
      visit(team, a, "2026-06-01", "2026-06-12");
      render(<FollowUpsScreen space={team} onOpenPatient={vi.fn()} day="2026-06-15" />);
      const text = screen.getByRole("button", { name: /Amina Bello/ }).textContent;
      expect(text).toContain("follow-up was 12 Jun 2026");
      expect(text).not.toContain("2026-06-12");
    });
  });

  it("opens the patient when tapped", async () => {
    await withTeam((team) => {
      const a = patient(team, "Amina Bello", "Gwale");
      visit(team, a, "2026-06-01", "2026-06-12");
      const onOpen = vi.fn();
      render(<FollowUpsScreen space={team} onOpenPatient={onOpen} day="2026-06-15" />);
      fireEvent.click(screen.getByRole("button", { name: /Amina Bello/ }));
      expect(onOpen).toHaveBeenCalledWith(a);
    });
  });

  it("drops a patient after a newer visit with no follow-up date", async () => {
    await withTeam((team) => {
      const a = patient(team, "Amina Bello", "Gwale");
      visit(team, a, "2026-06-01", "2026-06-12");
      const view = render(<FollowUpsScreen space={team} onOpenPatient={vi.fn()} day="2026-06-15" />);
      expect(screen.getByRole("button", { name: /Amina Bello/ })).toBeTruthy();
      view.unmount();
      visit(team, a, "2026-06-14", null);
      render(<FollowUpsScreen space={team} onOpenPatient={vi.fn()} day="2026-06-15" />);
      expect(screen.queryByRole("button", { name: /Amina Bello/ })).toBeNull();
      expect(screen.getByText(/No follow-ups are due/)).toBeTruthy();
    });
  });
});
