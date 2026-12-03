// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PatientsScreen } from "./patients-screen";
import { registerPatient } from "./actions";
import { acknowledgeReferral, cancelReferral, createReferral, linkArrival } from "../referrals/actions";
import { recordVisit } from "../visits/actions";
import { addAllergy } from "../allergies/actions";
import { withTeam } from "../../test-support/with-team";
import type { Team } from "../../space/open-team";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(cleanup);

function register(team: Team, fullName: string, village: string): string {
  const r = registerPatient(team, { fullName, village, worker: "Ada", ageYears: 30 });
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

describe("PatientsScreen", () => {
  it("shows an empty state", async () => {
    await withTeam((team) => {
      render(<PatientsScreen space={team} worker="Ada" onOpenPatient={vi.fn()} />);
      expect(screen.getByText(/No patients yet/)).toBeTruthy();
    });
  });

  it("shows name, village, age, allergy flag and sync badge on each row", async () => {
    await withTeam((team) => {
      const id = register(team, "Amina Bello", "Gwale");
      addAllergy(team, id, { substance: "Penicillin", worker: "Ada" });
      render(<PatientsScreen space={team} worker="Ada" onOpenPatient={vi.fn()} />);
      const row = screen.getByRole("button", { name: /Amina Bello/ });
      expect(row.textContent).toContain("Gwale");
      expect(row.textContent).toContain("about 30 years");
      expect(row.textContent).toContain("Allergy");
      expect(row.textContent).toContain("on this device only");
      expect(row.textContent).not.toContain("possible duplicate");
    });
  });

  it("searches ignoring case and accents, by name or village", async () => {
    await withTeam((team) => {
      register(team, "Chidí Okafor", "Nsukka");
      register(team, "Musa Ibrahim", "Kano");
      render(<PatientsScreen space={team} worker="Ada" onOpenPatient={vi.fn()} />);
      const box = screen.getByLabelText("Search or register a patient");
      fireEvent.change(box, { target: { value: "CHIDI" } });
      expect(screen.getByRole("button", { name: /Chidí Okafor/ })).toBeTruthy();
      expect(screen.queryByRole("button", { name: /Musa Ibrahim/ })).toBeNull();
      fireEvent.change(box, { target: { value: "kano" } });
      expect(screen.getByRole("button", { name: /Musa Ibrahim/ })).toBeTruthy();
      expect(screen.queryByRole("button", { name: /Chidí Okafor/ })).toBeNull();
      fireEvent.change(box, { target: { value: "zzz" } });
      expect(screen.getByText("No patient matches this search.")).toBeTruthy();
    });
  });

  it("opens a patient when the row is tapped", async () => {
    await withTeam((team) => {
      const id = register(team, "Amina Bello", "Gwale");
      const onOpen = vi.fn();
      render(<PatientsScreen space={team} worker="Ada" onOpenPatient={onOpen} />);
      fireEvent.click(screen.getByRole("button", { name: /Amina Bello/ }));
      expect(onOpen).toHaveBeenCalledWith(id);
    });
  });

  it("registers a patient from the search text and opens them", async () => {
    await withTeam((team) => {
      const onOpen = vi.fn();
      render(<PatientsScreen space={team} worker="Ada" onOpenPatient={onOpen} />);
      fireEvent.change(screen.getByLabelText("Search or register a patient"), { target: { value: "Zainab" } });
      fireEvent.click(screen.getByRole("button", { name: /Register new patient/ }));
      expect((screen.getByLabelText("Full name") as HTMLInputElement).value).toBe("Zainab");
      fireEvent.change(screen.getByLabelText("Village or address"), { target: { value: "Dala" } });
      fireEvent.click(screen.getByRole("button", { name: "Save patient" }));
      expect(onOpen).toHaveBeenCalledOnce();
      expect(team.collection("patients").all()).toHaveLength(1);
      expect(team.collection("patients").all()[0]).toMatchObject({ fullName: "Zainab", village: "Dala" });
    });
  });

  it("shows the reason when registration is refused and writes nothing", async () => {
    await withTeam((team) => {
      render(<PatientsScreen space={team} worker="Ada" onOpenPatient={vi.fn()} />);
      fireEvent.click(screen.getByRole("button", { name: /Register new patient/ }));
      fireEvent.click(screen.getByRole("button", { name: "Save patient" }));
      expect(screen.getByRole("alert").textContent).toContain("full name");
      expect(team.collection("patients").all()).toHaveLength(0);
    });
  });

  it("warns while the typed name and village match an existing patient, and offers to open it", async () => {
    await withTeam((team) => {
      const id = register(team, "Amina Bello", "Gwale");
      const onOpen = vi.fn();
      render(<PatientsScreen space={team} worker="Ada" onOpenPatient={onOpen} />);
      fireEvent.click(screen.getByRole("button", { name: /Register new patient/ }));
      fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "  amina  BELLO " } });
      fireEvent.change(screen.getByLabelText("Village or address"), { target: { value: "gwale" } });
      expect(screen.getByText("A patient with this name and village already exists")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Open Amina Bello" }));
      expect(onOpen).toHaveBeenCalledWith(id);
      fireEvent.change(screen.getByLabelText("Village or address"), { target: { value: "Dala" } });
      expect(screen.queryByText("A patient with this name and village already exists")).toBeNull();
    });
  });

  it("badges every patient that shares a name and village", async () => {
    await withTeam((team) => {
      register(team, "Musa Ibrahim", "Kano");
      register(team, "musa ibrahim", "KANO");
      register(team, "Musa Ibrahim", "Dala");
      render(<PatientsScreen space={team} worker="Ada" onOpenPatient={vi.fn()} />);
      expect(screen.getAllByText("possible duplicate")).toHaveLength(2);
    });
  });

  it("shows a 'Referred' chip for open and acknowledged referrals, red when urgent", async () => {
    await withTeam((team) => {
      const routine = register(team, "Aa Routine", "V");
      const urgent = register(team, "Bb Urgent", "V");
      const acked = register(team, "Cc Acked", "V");
      const arrived = register(team, "Dd Arrived", "V");
      const cancelled = register(team, "Ee Cancelled", "V");
      register(team, "Ff None", "V");
      const refer = (patientId: string, urgency: "routine" | "urgent") => {
        const r = createReferral(team, { patientId, reason: "Check", urgency, worker: "Ada" });
        if (!r.ok) throw new Error(r.error);
        return r.value;
      };
      refer(routine, "routine");
      refer(urgent, "urgent");
      acknowledgeReferral(team, refer(acked, "routine"), "Bola");
      const arrivedRef = refer(arrived, "routine");
      const v = recordVisit(team, { patientId: arrived, place: "facility", worker: "Ada" });
      if (!v.ok) throw new Error(v.error);
      linkArrival(team, v.value, arrivedRef);
      cancelReferral(team, refer(cancelled, "urgent"), "Moved", "Ada");
      render(<PatientsScreen space={team} worker="Ada" onOpenPatient={vi.fn()} />);
      const chip = (name: RegExp) =>
        within(screen.getByRole("button", { name })).queryByText("Referred");
      expect(chip(/Aa Routine/)).toBeTruthy();
      expect(chip(/Aa Routine/)?.getAttribute("data-urgent")).toBeNull();
      expect(chip(/Aa Routine/)?.className).not.toContain("red");
      expect(chip(/Bb Urgent/)?.getAttribute("data-urgent")).toBe("true");
      expect(chip(/Bb Urgent/)?.className).toContain("bg-red-100");
      expect(chip(/Cc Acked/)).toBeTruthy();
      expect(chip(/Dd Arrived/)).toBeNull();
      expect(chip(/Ee Cancelled/)).toBeNull();
      expect(chip(/Ff None/)).toBeNull();
    });
  });

  it("uses tap targets of at least 48 px (min-h-12 or more) for rows and buttons", async () => {
    await withTeam((team) => {
      register(team, "Amina Bello", "Gwale");
      render(<PatientsScreen space={team} worker="Ada" onOpenPatient={vi.fn()} />);
      expect(screen.getByRole("button", { name: /Amina Bello/ }).className).toContain("min-h-16");
      expect(screen.getByRole("button", { name: /Register new patient/ }).className).toContain("min-h-14");
    });
  });
});
