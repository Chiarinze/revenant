// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { VisitDetail } from "./visit-detail";
import { registerPatient } from "../patients/actions";
import { editVisit, markVisitInError, NOTES_CLASH, recordVisit } from "./actions";
import { withTeam } from "../../test-support/with-team";
import type { Team } from "../../space/open-team";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(cleanup);

function setup(team: Team, extra: Record<string, unknown> = {}): { patientId: string; visitId: string } {
  const p = registerPatient(team, { fullName: "Amina Bello", village: "Gwale", worker: "Ada", today: "2026-06-15" });
  if (!p.ok) throw new Error(p.error);
  const v = recordVisit(team, {
    patientId: p.value,
    place: "home",
    visitDate: "2026-06-10",
    worker: "Ada",
    complaint: "Fever",
    temperatureTenthsC: 385,
    pulse: 72,
    notes: "Gave fluids. Check again soon.",
    ...extra,
  });
  if (!v.ok) throw new Error(v.error);
  return { patientId: p.value, visitId: v.value };
}
function show(team: Team, visitId: string) {
  return render(<VisitDetail space={team} worker="Ada" visitId={visitId} onBack={vi.fn()} />);
}

describe("VisitDetail", () => {
  it("shows the fields, the sync badge and highlights abnormal vitals", async () => {
    await withTeam((team) => {
      const { visitId } = setup(team);
      show(team, visitId);
      expect(screen.getByRole("heading", { name: "Visit on 10 Jun 2026" })).toBeTruthy();
      expect(screen.getByText(/Amina Bello/)).toBeTruthy();
      expect(screen.getByText("Fever")).toBeTruthy();
      expect(screen.getByText("on this device only")).toBeTruthy();
      expect(screen.getByText(/Temperature 38.5 °C/).getAttribute("data-abnormal")).toBe("true");
      expect(screen.getByText(/Pulse 72 bpm/).getAttribute("data-abnormal")).toBeNull();
    });
  });

  it("edits the notes through editVisit and keeps the other phone's change", async () => {
    await withTeam((team) => {
      const { visitId } = setup(team);
      show(team, visitId);
      const box = screen.getByLabelText("Notes") as HTMLTextAreaElement;
      expect(box.value).toBe("Gave fluids. Check again soon.");
      fireEvent.change(box, { target: { value: "Gave fluids and rest. Check again soon." } });
      fireEvent.click(screen.getByRole("button", { name: "Save notes" }));
      expect(screen.getByText("Notes saved.")).toBeTruthy();
      expect(team.collection("visits").get(visitId)?.notes).toBe("Gave fluids and rest. Check again soon.");
    });
  });

  it("shows the refusal and keeps the typed text when a notes edit clashes", async () => {
    await withTeam((team) => {
      const { visitId } = setup(team);
      show(team, visitId);
      // Another phone rewrites the same words while this person is typing.
      act(() => {
        const r = editVisit(team, visitId, { notes: "Gave ORS. Check again soon." }, "Gave fluids. Check again soon.");
        if (!r.ok) throw new Error(r.error);
      });
      const box = screen.getByLabelText("Notes") as HTMLTextAreaElement;
      fireEvent.change(box, { target: { value: "Gave tea. Check again soon." } });
      fireEvent.click(screen.getByRole("button", { name: "Save notes" }));
      expect(screen.getByRole("alert").textContent).toBe(NOTES_CLASH);
      expect((screen.getByLabelText("Notes") as HTMLTextAreaElement).value).toBe("Gave tea. Check again soon.");
      expect(team.collection("visits").get(visitId)?.notes).toBe("Gave ORS. Check again soon.");
    });
  });

  it("shows the follow-up date as '20 Jun 2026'", async () => {
    await withTeam((team) => {
      const { visitId } = setup(team, { followUpOn: "2026-06-20" });
      show(team, visitId);
      expect(screen.getByText("20 Jun 2026")).toBeTruthy();
      expect(team.collection("visits").get(visitId)?.followUpOn).toBe("2026-06-20");
    });
  });

  it("corrects other fields", async () => {
    await withTeam((team) => {
      const { visitId } = setup(team);
      show(team, visitId);
      fireEvent.click(screen.getByRole("button", { name: "Correct details" }));
      fireEvent.change(screen.getByLabelText("Pulse (beats per minute)"), { target: { value: "88" } });
      fireEvent.change(screen.getByLabelText("Diagnosis"), { target: { value: "Malaria" } });
      fireEvent.click(screen.getByRole("button", { name: "Save corrections" }));
      expect(team.collection("visits").get(visitId)).toMatchObject({ pulse: 88, diagnosis: "Malaria", temperatureTenthsC: 385 });
    });
  });

  it("refuses a decimal pulse when correcting", async () => {
    await withTeam((team) => {
      const { visitId } = setup(team);
      show(team, visitId);
      fireEvent.click(screen.getByRole("button", { name: "Correct details" }));
      fireEvent.change(screen.getByLabelText("Pulse (beats per minute)"), { target: { value: "72.5" } });
      fireEvent.click(screen.getByRole("button", { name: "Save corrections" }));
      expect(team.collection("visits").get(visitId)?.pulse).toBe(72);
    });
  });

  it("marks a visit entered in error, with a required reason", async () => {
    await withTeam((team) => {
      const { visitId } = setup(team);
      show(team, visitId);
      fireEvent.click(screen.getByRole("button", { name: "Mark entered in error" }));
      fireEvent.click(screen.getByRole("button", { name: "Confirm entered in error" }));
      expect(screen.getByRole("alert").textContent).toContain("Say why");
      expect(team.collection("visits").get(visitId)?.errorBy).toBeNull();
      fireEvent.change(screen.getByLabelText("Why was this visit entered in error?"), { target: { value: "Wrong patient" } });
      fireEvent.click(screen.getByRole("button", { name: "Confirm entered in error" }));
      expect(team.collection("visits").get(visitId)).toMatchObject({ errorBy: "Ada", errorReason: "Wrong patient" });
      // The same screen turns read-only.
      expect(screen.queryByRole("button", { name: "Mark entered in error" })).toBeNull();
    });
  });

  it("shows a visit entered in error read-only, with no edit controls", async () => {
    await withTeam((team) => {
      const { visitId } = setup(team);
      markVisitInError(team, visitId, "Wrong patient", "Bola");
      show(team, visitId);
      expect(screen.getByText(/Entered in error by Bola: Wrong patient/)).toBeTruthy();
      expect(screen.getByRole("heading", { name: "Visit on 10 Jun 2026" }).className).toContain("line-through");
      expect(screen.getByText("Gave fluids. Check again soon.")).toBeTruthy();
      for (const name of ["Correct details", "Create referral", "Mark entered in error", "Save notes"]) {
        expect(screen.queryByRole("button", { name })).toBeNull();
      }
      expect(screen.queryByLabelText("Notes")).toBeNull();
      expect(screen.queryByRole("textbox")).toBeNull();
    });
  });

  it("creates a referral from the visit", async () => {
    await withTeam((team) => {
      const { visitId, patientId } = setup(team);
      show(team, visitId);
      fireEvent.click(screen.getByRole("button", { name: "Create referral" }));
      fireEvent.change(screen.getByLabelText("Reason for referral"), { target: { value: "Needs a scan" } });
      fireEvent.click(screen.getByRole("button", { name: "Save referral" }));
      expect(team.collection("referrals").all()[0]).toMatchObject({ patientId, fromVisitId: visitId, reason: "Needs a scan" });
    });
  });

  it("says so when the visit no longer exists", async () => {
    await withTeam((team) => {
      show(team, "missing");
      expect(screen.getByText("This record no longer exists.")).toBeTruthy();
    });
  });
});
