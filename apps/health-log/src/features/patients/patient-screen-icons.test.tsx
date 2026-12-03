// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PatientScreen } from "./patient-screen";
import { registerPatient } from "./actions";
import { addAllergy } from "../allergies/actions";
import { withTeam } from "../../test-support/with-team";
import type { Team } from "../../space/open-team";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(cleanup);

function patient(team: Team): string {
  const r = registerPatient(team, { fullName: "Amina Bello", village: "Gwale", worker: "Ada", ageYears: 30 });
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

function show(team: Team, patientId: string, onBack = vi.fn()) {
  return render(
    <PatientScreen space={team} worker="Ada" patientId={patientId} onBack={onBack} onRecordVisit={vi.fn()} onOpenVisit={vi.fn()} />,
  );
}

describe("PatientScreen icons", () => {
  it("opens and closes 'Manage allergies' as a disclosure that controls the allergy list", async () => {
    await withTeam((team) => {
      const id = patient(team);
      addAllergy(team, id, { substance: "Penicillin", worker: "Ada" });
      show(team, id);
      const toggle = screen.getByRole("button", { name: "Manage allergies" });
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      const panelId = toggle.getAttribute("aria-controls") as string;
      expect(document.getElementById(panelId)).not.toBeNull();
      fireEvent.click(toggle);
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      expect(document.getElementById(panelId)?.contains(screen.getByRole("region", { name: "Allergy list" }))).toBe(true);
      expect(toggle.querySelector("svg")?.getAttribute("class")).toContain("rotate-180");
    });
  });

  it("goes back from the arrow button named Back", async () => {
    await withTeam((team) => {
      const onBack = vi.fn();
      show(team, patient(team), onBack);
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(onBack).toHaveBeenCalledOnce();
    });
  });

  it("keeps each action's text as its name and hides its icon", async () => {
    await withTeam((team) => {
      show(team, patient(team));
      for (const name of ["Record visit", "Add allergy", "Refer to facility", "Edit details"]) {
        const button = screen.getByRole("button", { name });
        expect(button.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
        expect(button.textContent).toBe(name);
      }
    });
  });

  it("has no icon that a screen reader would announce", async () => {
    await withTeam((team) => {
      show(team, patient(team));
      fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
      expect(document.querySelectorAll("svg:not([aria-hidden='true'])")).toHaveLength(0);
      expect(screen.getByRole("button", { name: "Save details" }).querySelector("svg")).not.toBeNull();
    });
  });
});
