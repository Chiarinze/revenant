// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { VisitForm } from "./visit-form";
import { registerPatient } from "../patients/actions";
import { addAllergy } from "../allergies/actions";
import { createReferral } from "../referrals/actions";
import { withTeam } from "../../test-support/with-team";
import type { Team } from "../../space/open-team";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

function patient(team: Team): string {
  const r = registerPatient(team, { fullName: "Amina Bello", village: "Gwale", worker: "Ada", today: "2026-06-15" });
  if (!r.ok) throw new Error(r.error);
  return r.value;
}
function form(team: Team, patientId: string, props: { onDone?: (id: string) => void; day?: string } = {}) {
  return render(
    <VisitForm
      space={team}
      worker="Ada"
      patientId={patientId}
      onDone={props.onDone ?? vi.fn()}
      onCancel={vi.fn()}
      {...(props.day !== undefined ? { day: props.day } : {})}
    />,
  );
}
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("VisitForm defaults", () => {
  it("starts as a home visit dated today, with the Home visit toggle pressed", async () => {
    await withTeam((team) => {
      form(team, patient(team), { day: "2026-06-15" });
      expect((screen.getByLabelText("Visit date") as HTMLInputElement).value).toBe("2026-06-15");
      expect(screen.getByRole("button", { name: "Home visit" }).getAttribute("aria-pressed")).toBe("true");
      expect(screen.getByRole("button", { name: "Facility visit" }).getAttribute("aria-pressed")).toBe("false");
    });
  });

  it("defaults the date to the local date at 00:30 UTC+1, not the UTC date", async () => {
    const original = process.env["TZ"];
    process.env["TZ"] = "Africa/Lagos";
    try {
      await withTeam((team) => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date(2026, 5, 15, 0, 30));
        form(team, patient(team));
        expect((screen.getByLabelText("Visit date") as HTMLInputElement).value).toBe("2026-06-15");
      });
    } finally {
      if (original === undefined) delete process.env["TZ"];
      else process.env["TZ"] = original;
    }
  });

  it("uses large toggle buttons", async () => {
    await withTeam((team) => {
      form(team, patient(team));
      expect(screen.getByRole("button", { name: "Home visit" }).className).toContain("min-h-16");
    });
  });
});

describe("VisitForm reason", () => {
  it("starts at 'Choose a reason' with no reason selected", async () => {
    await withTeam((team) => {
      form(team, patient(team));
      const select = screen.getByLabelText("Reason for the visit") as HTMLSelectElement;
      expect(select.value).toBe("");
      expect(select.options[select.selectedIndex]?.textContent).toBe("Choose a reason");
    });
  });

  it("refuses to save until a reason is chosen, then saves it", async () => {
    await withTeam((team) => {
      const onDone = vi.fn();
      form(team, patient(team), { onDone });
      fireEvent.click(screen.getByRole("button", { name: "Save visit" }));
      expect(screen.getByRole("alert").textContent).toContain("Choose a reason for the visit.");
      expect(onDone).not.toHaveBeenCalled();
      expect(team.collection("visits").all()).toHaveLength(0);
      type("Reason for the visit", "antenatal");
      fireEvent.click(screen.getByRole("button", { name: "Save visit" }));
      expect(onDone).toHaveBeenCalledOnce();
      expect(team.collection("visits").all()[0]?.reason).toBe("antenatal");
    });
  });
});

describe("VisitForm vitals", () => {
  it("shows an inline error naming the value, and does not save", async () => {
    await withTeam((team) => {
      const onDone = vi.fn();
      form(team, patient(team), { onDone });
      type("Temperature (°C)", "45.1");
      expect(screen.getByRole("alert").textContent).toContain("Temperature looks wrong");
      fireEvent.click(screen.getByRole("button", { name: "Save visit" }));
      expect(onDone).not.toHaveBeenCalled();
      expect(team.collection("visits").all()).toHaveLength(0);
    });
  });

  it("refuses a decimal pulse such as 72.5", async () => {
    await withTeam((team) => {
      form(team, patient(team));
      type("Pulse (beats per minute)", "72.5");
      expect(screen.getByRole("alert").textContent).toContain("whole numbers");
      fireEvent.click(screen.getByRole("button", { name: "Save visit" }));
      expect(team.collection("visits").all()).toHaveLength(0);
    });
  });

  it("flags diastolic that is not lower than systolic", async () => {
    await withTeam((team) => {
      form(team, patient(team));
      type("Systolic blood pressure (mmHg)", "90");
      type("Diastolic blood pressure (mmHg)", "95");
      expect(screen.getByRole("alert").textContent).toContain("diastolic");
    });
  });

  it("highlights high readings and not normal ones", async () => {
    await withTeam((team) => {
      form(team, patient(team));
      type("Temperature (°C)", "37.9");
      expect(screen.queryByText("High reading")).toBeNull();
      type("Temperature (°C)", "38.0");
      expect(screen.getByText("High reading")).toBeTruthy();
      type("Pulse (beats per minute)", "101");
      expect(screen.getAllByText("High reading")).toHaveLength(2);
    });
  });

  it("saves pulse '72' as 72 and systolic '120' as 120", async () => {
    await withTeam((team) => {
      const onDone = vi.fn();
      form(team, patient(team), { onDone, day: "2026-06-15" });
      type("Pulse (beats per minute)", "72");
      type("Systolic blood pressure (mmHg)", "120");
      type("Diastolic blood pressure (mmHg)", "80");
      type("Temperature (°C)", "37.5");
      type("Reason for the visit", "fever-malaria");
      fireEvent.click(screen.getByRole("button", { name: "Save visit" }));
      expect(onDone).toHaveBeenCalledOnce();
      expect(team.collection("visits").all()[0]).toMatchObject({
        pulse: 72,
        systolic: 120,
        diastolic: 80,
        temperatureTenthsC: 375,
        visitDate: "2026-06-15",
        recordedBy: "Ada",
        place: "home",
      });
    });
  });
});

describe("VisitForm allergies and referrals", () => {
  it("shows the patient's active allergies at the top, or none recorded", async () => {
    await withTeam((team) => {
      const id = patient(team);
      const view = form(team, id);
      expect(screen.getByText("No known allergies recorded")).toBeTruthy();
      view.unmount();
      addAllergy(team, id, { substance: "Penicillin", worker: "Ada" });
      form(team, id);
      expect(screen.getByLabelText("Allergies").textContent).toContain("Penicillin");
    });
  });

  it("saves notes, treatment and follow-up date", async () => {
    await withTeam((team) => {
      form(team, patient(team));
      type("Treatment and medicines given", "ACT tablets");
      type("Notes", "Return if worse");
      type("Follow-up date (optional)", "2026-06-20");
      type("Reason for the visit", "chronic");
      fireEvent.click(screen.getByRole("button", { name: "Save visit" }));
      expect(team.collection("visits").all()[0]).toMatchObject({
        treatment: "ACT tablets",
        notes: "Return if worse",
        followUpOn: "2026-06-20",
      });
    });
  });

  it("creates a referral from the shortcut, tied to the new visit", async () => {
    await withTeam((team) => {
      const id = patient(team);
      const onDone = vi.fn();
      form(team, id, { onDone });
      fireEvent.click(screen.getByRole("button", { name: "Refer to facility" }));
      type("Reason for referral", "Needs a scan");
      type("Urgency", "urgent");
      type("Reason for the visit", "other");
      fireEvent.click(screen.getByRole("button", { name: "Save visit" }));
      const visit = team.collection("visits").all()[0];
      const referral = team.collection("referrals").all()[0];
      expect(referral).toMatchObject({ patientId: id, reason: "Needs a scan", urgency: "urgent", fromVisitId: visit?.id });
      expect(onDone).toHaveBeenCalledWith(visit?.id);
    });
  });

  it("asks for the referral reason before saving anything", async () => {
    await withTeam((team) => {
      form(team, patient(team));
      type("Reason for the visit", "other");
      fireEvent.click(screen.getByRole("button", { name: "Refer to facility" }));
      fireEvent.click(screen.getByRole("button", { name: "Save visit" }));
      expect(screen.getByRole("alert").textContent).toContain("Say why the patient is being referred");
      expect(team.collection("visits").all()).toHaveLength(0);
      expect(team.collection("referrals").all()).toHaveLength(0);
    });
  });

  it("offers the arrival link only for a facility visit with a waiting referral, and links it", async () => {
    await withTeam((team) => {
      const id = patient(team);
      const r = createReferral(team, { patientId: id, reason: "Scan", urgency: "routine", worker: "Ada", today: "2026-06-10" });
      if (!r.ok) throw new Error(r.error);
      form(team, id, { day: "2026-06-15" });
      expect(screen.queryByText(/is the arrival for the referral/)).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Facility visit" }));
      fireEvent.click(screen.getByLabelText("This visit is the arrival for the referral from 10 Jun 2026"));
      type("Reason for the visit", "other");
      fireEvent.click(screen.getByRole("button", { name: "Save visit" }));
      const visit = team.collection("visits").all()[0];
      expect(visit?.referralId).toBe(r.value);
    });
  });

  it("does not offer the arrival link when the patient has no waiting referral", async () => {
    await withTeam((team) => {
      form(team, patient(team));
      fireEvent.click(screen.getByRole("button", { name: "Facility visit" }));
      expect(screen.queryByText(/is the arrival for the referral/)).toBeNull();
    });
  });
});
