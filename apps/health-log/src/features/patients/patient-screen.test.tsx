// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PatientScreen } from "./patient-screen";
import { registerPatient } from "./actions";
import { addAllergy, markAllergyInError } from "../allergies/actions";
import { createReferral } from "../referrals/actions";
import { markVisitInError, recordVisit } from "../visits/actions";
import { withTeam } from "../../test-support/with-team";
import type { Team } from "../../space/open-team";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(cleanup);

function patient(team: Team): string {
  const r = registerPatient(team, { fullName: "Amina Bello", village: "Gwale", worker: "Ada", ageYears: 30 });
  if (!r.ok) throw new Error(r.error);
  return r.value;
}
function visit(team: Team, patientId: string, date: string, extra: Record<string, unknown> = {}): string {
  const r = recordVisit(team, { patientId, place: "home", visitDate: date, worker: "Ada", ...extra });
  if (!r.ok) throw new Error(r.error);
  return r.value;
}
function show(team: Team, patientId: string, handlers: { onOpenVisit?: (id: string) => void; onRecordVisit?: () => void } = {}) {
  return render(
    <PatientScreen
      space={team}
      worker="Ada"
      patientId={patientId}
      onBack={vi.fn()}
      onRecordVisit={handlers.onRecordVisit ?? vi.fn()}
      onOpenVisit={handlers.onOpenVisit ?? vi.fn()}
    />,
  );
}
const allergyArea = () => screen.getByRole("region", { name: "Allergy list" });
const manage = () => fireEvent.click(screen.getByRole("button", { name: "Manage allergies" }));

describe("PatientScreen allergies", () => {
  it("says so when no allergy is recorded", async () => {
    await withTeam((team) => {
      show(team, patient(team));
      expect(screen.getByText("No known allergies recorded")).toBeTruthy();
    });
  });

  it("shows active allergies at the top, with reaction and severity", async () => {
    await withTeam((team) => {
      const id = patient(team);
      addAllergy(team, id, { substance: "Penicillin", reaction: "Rash", severity: "severe", worker: "Ada" });
      show(team, id);
      const banner = screen.getByLabelText("Allergies");
      expect(banner.textContent).toContain("Penicillin");
      expect(banner.textContent).toContain("Rash");
      expect(banner.textContent).toContain("severe");
      expect(screen.queryByText("No known allergies recorded")).toBeNull();
    });
  });

  it("shows each allergy once, and the manage list only after 'Manage allergies'", async () => {
    await withTeam((team) => {
      const id = patient(team);
      addAllergy(team, id, { substance: "Penicillin", worker: "Ada" });
      show(team, id);
      expect(screen.getAllByText(/Penicillin/)).toHaveLength(1);
      expect(screen.queryByRole("region", { name: "Allergy list" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Correct" })).toBeNull();
      const toggle = screen.getByRole("button", { name: "Manage allergies" });
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      manage();
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      expect(allergyArea()).toBeTruthy();
      expect(screen.getByRole("button", { name: "Correct" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Entered in error" })).toBeTruthy();
      manage();
      expect(screen.queryByRole("region", { name: "Allergy list" })).toBeNull();
    });
  });

  it("adds an allergy", async () => {
    await withTeam((team) => {
      const id = patient(team);
      show(team, id);
      fireEvent.click(screen.getByRole("button", { name: "Add allergy" }));
      fireEvent.change(screen.getByLabelText("Allergic to"), { target: { value: "Sulfa" } });
      fireEvent.change(screen.getByLabelText("Reaction (optional)"), { target: { value: "Swelling" } });
      fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "moderate" } });
      fireEvent.click(screen.getByRole("button", { name: "Save allergy" }));
      expect(team.collection("allergies").all()).toHaveLength(1);
      expect(team.collection("allergies").all()[0]).toMatchObject({
        substance: "Sulfa",
        reaction: "Swelling",
        severity: "moderate",
        recordedBy: "Ada",
        patientId: id,
      });
      expect(screen.getByLabelText("Allergies").textContent).toContain("Sulfa");
    });
  });

  it("refuses an allergy with no substance", async () => {
    await withTeam((team) => {
      show(team, patient(team));
      fireEvent.click(screen.getByRole("button", { name: "Add allergy" }));
      fireEvent.click(screen.getByRole("button", { name: "Save allergy" }));
      expect(screen.getByRole("alert")).toBeTruthy();
      expect(team.collection("allergies").all()).toHaveLength(0);
    });
  });

  it("corrects an allergy", async () => {
    await withTeam((team) => {
      const id = patient(team);
      const a = addAllergy(team, id, { substance: "Penicilin", worker: "Ada" });
      if (!a.ok) throw new Error(a.error);
      show(team, id);
      manage();
      fireEvent.click(screen.getByRole("button", { name: "Correct" }));
      fireEvent.change(screen.getByLabelText("Allergic to"), { target: { value: "Penicillin" } });
      fireEvent.click(screen.getByRole("button", { name: "Save correction" }));
      expect(team.collection("allergies").get(a.value)?.substance).toBe("Penicillin");
    });
  });

  it("marks an allergy entered in error, with a required reason", async () => {
    await withTeam((team) => {
      const id = patient(team);
      const a = addAllergy(team, id, { substance: "Penicillin", worker: "Ada" });
      if (!a.ok) throw new Error(a.error);
      show(team, id);
      manage();
      fireEvent.click(screen.getByRole("button", { name: "Entered in error" }));
      fireEvent.click(screen.getByRole("button", { name: "Confirm entered in error" }));
      expect(screen.getByRole("alert").textContent).toContain("Say why");
      expect(team.collection("allergies").get(a.value)?.errorBy).toBeNull();
      fireEvent.change(screen.getByLabelText("Why was this entered in error?"), { target: { value: "Wrong patient" } });
      fireEvent.click(screen.getByRole("button", { name: "Confirm entered in error" }));
      expect(team.collection("allergies").get(a.value)).toMatchObject({ errorBy: "Ada", errorReason: "Wrong patient" });
      expect(screen.getByText("No known allergies recorded")).toBeTruthy();
    });
  });

  it("shows an allergy entered in error read-only: struck through, with its reason and no controls", async () => {
    await withTeam((team) => {
      const id = patient(team);
      const a = addAllergy(team, id, { substance: "Penicillin", worker: "Ada" });
      if (!a.ok) throw new Error(a.error);
      markAllergyInError(team, a.value, "Wrong patient", "Bola");
      show(team, id);
      manage();
      const row = allergyArea().querySelector("[data-entered-in-error='true']");
      expect(row).not.toBeNull();
      expect(row?.querySelector(".line-through")?.textContent).toContain("Penicillin");
      expect(row?.textContent).toContain("Entered in error by Bola: Wrong patient");
      expect(within(allergyArea()).queryByRole("button")).toBeNull();
    });
  });
});

describe("PatientScreen timeline", () => {
  it("lists visits newest first with place, date, reason, worker and sync badge", async () => {
    await withTeam((team) => {
      const id = patient(team);
      visit(team, id, "2026-06-01", { reason: "antenatal" });
      visit(team, id, "2026-06-10", { place: "facility", reason: "fever-malaria" });
      show(team, id);
      const rows = within(screen.getByRole("list", { name: "Visit timeline" })).getAllByRole("button");
      expect(rows).toHaveLength(2);
      expect(rows[0]?.textContent).toContain("10 Jun 2026");
      expect(rows[0]?.textContent).not.toContain("2026-06-10");
      expect(rows[0]?.textContent).toContain("Facility visit");
      expect(rows[0]?.textContent).toContain("Fever or malaria");
      expect(rows[0]?.textContent).toContain("By Ada");
      expect(rows[0]?.textContent).toContain("on this device only");
      expect(rows[1]?.textContent).toContain("1 Jun 2026");
      expect(rows[1]?.textContent).toContain("Home visit");
    });
  });

  it("orders same-date visits by ID, the same on every phone", async () => {
    await withTeam((team) => {
      const id = patient(team);
      const a = visit(team, id, "2026-06-10", { complaint: "first" });
      const b = visit(team, id, "2026-06-10", { complaint: "second" });
      const onOpen = vi.fn();
      show(team, id, { onOpenVisit: onOpen });
      const rows = within(screen.getByRole("list", { name: "Visit timeline" })).getAllByRole("button");
      fireEvent.click(rows[0] as HTMLElement);
      fireEvent.click(rows[1] as HTMLElement);
      const [lo, hi] = a < b ? [a, b] : [b, a];
      expect(onOpen.mock.calls.map((c) => c[0])).toEqual([lo, hi]);
    });
  });

  it("highlights abnormal vitals and not normal ones", async () => {
    await withTeam((team) => {
      const id = patient(team);
      visit(team, id, "2026-06-10", { temperatureTenthsC: 385, pulse: 72 });
      show(team, id);
      const high = screen.getByText(/Temperature 38.5 °C/);
      expect(high.getAttribute("data-abnormal")).toBe("true");
      expect(high.textContent).toContain("(high)");
      expect(screen.getByText(/Pulse 72 bpm/).getAttribute("data-abnormal")).toBeNull();
    });
  });

  it("shows a visit entered in error struck through, with its reason", async () => {
    await withTeam((team) => {
      const id = patient(team);
      const v = visit(team, id, "2026-06-10");
      markVisitInError(team, v, "Wrong patient", "Ada");
      show(team, id);
      const row = screen.getByRole("button", { name: /10 Jun 2026/ });
      expect(row.getAttribute("data-entered-in-error")).toBe("true");
      expect(row.querySelector(".line-through")).not.toBeNull();
      expect(row.textContent).toContain("Entered in error: Wrong patient");
    });
  });

  it("opens a visit and starts a new one", async () => {
    await withTeam((team) => {
      const id = patient(team);
      const v = visit(team, id, "2026-06-10");
      const onOpen = vi.fn();
      const onRecord = vi.fn();
      show(team, id, { onOpenVisit: onOpen, onRecordVisit: onRecord });
      fireEvent.click(screen.getByRole("button", { name: /10 Jun 2026/ }));
      expect(onOpen).toHaveBeenCalledWith(v);
      fireEvent.click(screen.getByRole("button", { name: "Record visit" }));
      expect(onRecord).toHaveBeenCalledOnce();
    });
  });
});

describe("PatientScreen referrals and details", () => {
  it("shows open referrals and offers a new referral", async () => {
    await withTeam((team) => {
      const id = patient(team);
      createReferral(team, { patientId: id, reason: "Fever for 3 days", urgency: "urgent", worker: "Ada" });
      show(team, id);
      const section = screen.getByRole("region", { name: "Open referrals" });
      expect(section.textContent).toContain("Fever for 3 days");
      expect(section.textContent).toContain("Urgent");
      fireEvent.click(screen.getByRole("button", { name: "Refer to facility" }));
      fireEvent.change(screen.getByLabelText("Reason for referral"), { target: { value: "Scan" } });
      fireEvent.click(screen.getByRole("button", { name: "Save referral" }));
      expect(team.collection("referrals").all()).toHaveLength(2);
    });
  });

  it("edits the patient's details", async () => {
    await withTeam((team) => {
      const id = patient(team);
      show(team, id);
      fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
      fireEvent.change(screen.getByLabelText("Village or address"), { target: { value: "Dala" } });
      fireEvent.click(screen.getByRole("button", { name: "Save details" }));
      expect(team.collection("patients").get(id)?.village).toBe("Dala");
    });
  });
});
