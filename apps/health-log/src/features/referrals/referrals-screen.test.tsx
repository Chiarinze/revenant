// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ReferralsScreen } from "./referrals-screen";
import { createReferral, linkArrival } from "./actions";
import { registerPatient } from "../patients/actions";
import { recordVisit } from "../visits/actions";
import { withTeam } from "../../test-support/with-team";
import type { Team } from "../../space/open-team";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(cleanup);

function patient(team: Team, name: string): string {
  const r = registerPatient(team, { fullName: name, village: "V", worker: "Ada", today: "2026-06-15" });
  if (!r.ok) throw new Error(r.error);
  return r.value;
}
function refer(team: Team, patientId: string, reason: string, urgency: "routine" | "urgent", today: string): string {
  const r = createReferral(team, { patientId, reason, urgency, worker: "Ada", today });
  if (!r.ok) throw new Error(r.error);
  return r.value;
}
// A role query computes accessible names for every element, which is slow in jsdom
// when the whole workspace runs in parallel. The aria-label lookup is the same check, cheaper.
function card(name: string): HTMLElement {
  const found = Array.from(document.querySelectorAll<HTMLElement>("article")).find(
    (el) => el.getAttribute("aria-label") === `Referral for ${name}`,
  );
  if (!found) throw new Error(`No referral card for ${name}`);
  return found;
}
// Opening a real space and rendering many times is slow under load.
const SLOW_TEST_MS = 30_000;

describe("ReferralsScreen", () => {
  it("shows an empty state", async () => {
    await withTeam((team) => {
      render(<ReferralsScreen space={team} worker="Ada" onOpenPatient={vi.fn()} />);
      expect(screen.getByText(/No referrals yet/)).toBeTruthy();
    });
  });

  it("orders waiting referrals first, urgent before routine, then oldest", async () => {
    await withTeam((team) => {
      const a = patient(team, "Aa Routine Old");
      const b = patient(team, "Bb Urgent");
      const c = patient(team, "Cc Routine New");
      const d = patient(team, "Dd Cancelled");
      refer(team, c, "Check", "routine", "2026-06-12");
      refer(team, a, "Check", "routine", "2026-06-10");
      refer(team, b, "Chest pain", "urgent", "2026-06-14");
      const cancelled = refer(team, d, "Check", "urgent", "2026-06-01");
      render(<ReferralsScreen space={team} worker="Ada" onOpenPatient={vi.fn()} />);
      // cancel the last one through the screen
      fireEvent.click(within(card("Dd Cancelled")).getByRole("button", { name: "Cancel referral" }));
      fireEvent.change(within(card("Dd Cancelled")).getByLabelText("Why is it cancelled?"), { target: { value: "Moved" } });
      fireEvent.click(within(card("Dd Cancelled")).getByRole("button", { name: "Confirm cancel" }));
      expect(team.collection("referrals").get(cancelled)?.cancelledBy).toBe("Ada");
      const names = Array.from(document.querySelectorAll("article")).map((el) => el.getAttribute("aria-label"));
      expect(names).toEqual([
        "Referral for Bb Urgent",
        "Referral for Aa Routine Old",
        "Referral for Cc Routine New",
        "Referral for Dd Cancelled",
      ]);
    });
  }, SLOW_TEST_MS);

  it("shows status chips, urgency, reason and sync badge", async () => {
    await withTeam((team) => {
      const a = patient(team, "Amina");
      const b = patient(team, "Musa");
      const open = refer(team, a, "Fever for 3 days", "urgent", "2026-06-14");
      const arrivedRef = refer(team, b, "Delivery", "routine", "2026-06-13");
      const v = recordVisit(team, { patientId: b, place: "facility", visitDate: "2026-06-15", worker: "Ada" });
      if (!v.ok) throw new Error(v.error);
      linkArrival(team, v.value, arrivedRef);
      render(<ReferralsScreen space={team} worker="Ada" onOpenPatient={vi.fn()} />);
      const openCard = card("Amina");
      expect(within(openCard).getByText("Open")).toBeTruthy();
      expect(within(openCard).getByText("Urgent")).toBeTruthy();
      expect(within(openCard).getByText("Fever for 3 days")).toBeTruthy();
      expect(within(openCard).getByText("on this device only")).toBeTruthy();
      expect(within(card("Musa")).getByText("Arrived")).toBeTruthy();
      expect(within(card("Musa")).queryByRole("button", { name: "Acknowledge" })).toBeNull();
      expect(team.collection("referrals").get(open)).toBeTruthy();
    });
  });

  it("shows the referral date as '14 Jun 2026'", async () => {
    await withTeam((team) => {
      const a = patient(team, "Amina");
      refer(team, a, "Fever", "routine", "2026-06-14");
      render(<ReferralsScreen space={team} worker="Ada" onOpenPatient={vi.fn()} />);
      expect(card("Amina").textContent).toContain("Referred 14 Jun 2026 by Ada");
      expect(card("Amina").textContent).not.toContain("2026-06-14");
    });
  });

  it("acknowledges an open referral", async () => {
    await withTeam((team) => {
      const a = patient(team, "Amina");
      const id = refer(team, a, "Fever", "routine", "2026-06-14");
      render(<ReferralsScreen space={team} worker="Bola" onOpenPatient={vi.fn()} />);
      fireEvent.click(screen.getByRole("button", { name: "Acknowledge" }));
      expect(team.collection("referrals").get(id)?.acknowledgedBy).toBe("Bola");
      expect(within(card("Amina")).getByText("Acknowledged")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Acknowledge" })).toBeNull();
      expect(screen.getByRole("button", { name: "Cancel referral" })).toBeTruthy();
    });
  });

  it("requires a reason to cancel, then shows Cancelled", async () => {
    await withTeam((team) => {
      const a = patient(team, "Amina");
      const id = refer(team, a, "Fever", "routine", "2026-06-14");
      render(<ReferralsScreen space={team} worker="Bola" onOpenPatient={vi.fn()} />);
      fireEvent.click(screen.getByRole("button", { name: "Cancel referral" }));
      fireEvent.click(screen.getByRole("button", { name: "Confirm cancel" }));
      expect(screen.getByRole("alert").textContent).toContain("Say why");
      expect(team.collection("referrals").get(id)?.cancelledBy).toBeNull();
      fireEvent.change(screen.getByLabelText("Why is it cancelled?"), { target: { value: "Patient recovered" } });
      fireEvent.click(screen.getByRole("button", { name: "Confirm cancel" }));
      expect(team.collection("referrals").get(id)).toMatchObject({ cancelledBy: "Bola", cancelReason: "Patient recovered" });
      expect(within(card("Amina")).getByText("Cancelled")).toBeTruthy();
      expect(card("Amina").textContent).toContain("Patient recovered");
    });
  }, SLOW_TEST_MS);

  it("opens the patient from a referral", async () => {
    await withTeam((team) => {
      const a = patient(team, "Amina");
      refer(team, a, "Fever", "routine", "2026-06-14");
      const onOpen = vi.fn();
      render(<ReferralsScreen space={team} worker="Bola" onOpenPatient={onOpen} />);
      fireEvent.click(screen.getByRole("button", { name: "Amina" }));
      expect(onOpen).toHaveBeenCalledWith(a);
    });
  });
});
