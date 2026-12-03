// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { generateSpaceId } from "@revenant/core";
import { TeamScreen } from "./team-screen";
import { buildJoinLink } from "../../space/join-link";
import { getWorkerName, setWorkerName } from "../../space/team-store";
import { registerPatient } from "../patients/actions";
import { withTeam } from "../../test-support/with-team";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => localStorage.clear());
afterEach(cleanup);

const ORIGIN = "https://health.example";

describe("TeamScreen", () => {
  it("shows the join link, its QR code, the team name and the demo notice", async () => {
    await withTeam((team) => {
      const id = generateSpaceId();
      team.collection("team").create({ name: "Kano visits" });
      render(<TeamScreen space={team} spaceId={id} worker="Ada" onWorkerChange={vi.fn()} origin={ORIGIN} />);
      expect((screen.getByLabelText("Join link") as HTMLInputElement).value).toBe(buildJoinLink(ORIGIN, id));
      expect(screen.getByRole("img", { name: "QR code that joins this team" })).toBeTruthy();
      expect(screen.getByRole("heading", { name: "Kano visits" })).toBeTruthy();
      expect(screen.getByText("Demo only: do not enter real patient information.")).toBeTruthy();
    });
  });

  it("copies the link", async () => {
    await withTeam(async (team) => {
      const id = generateSpaceId();
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
      render(<TeamScreen space={team} spaceId={id} worker="Ada" onWorkerChange={vi.fn()} origin={ORIGIN} />);
      fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
      await waitFor(() => expect(writeText).toHaveBeenCalledWith(buildJoinLink(ORIGIN, id)));
      expect(await screen.findByText("Link copied.")).toBeTruthy();
    });
  });

  it("changes the worker name and tells the app", async () => {
    await withTeam((team) => {
      setWorkerName("Ada");
      const onChange = vi.fn();
      render(<TeamScreen space={team} spaceId={generateSpaceId()} worker="Ada" onWorkerChange={onChange} origin={ORIGIN} />);
      fireEvent.change(screen.getByLabelText("Your name on this device"), { target: { value: " Bola " } });
      fireEvent.click(screen.getByRole("button", { name: "Save name" }));
      expect(onChange).toHaveBeenCalledWith("Bola");
      expect(getWorkerName()).toBe("Bola");
    });
  });

  it("refuses an empty worker name", async () => {
    await withTeam((team) => {
      setWorkerName("Ada");
      const onChange = vi.fn();
      render(<TeamScreen space={team} spaceId={generateSpaceId()} worker="Ada" onWorkerChange={onChange} origin={ORIGIN} />);
      fireEvent.change(screen.getByLabelText("Your name on this device"), { target: { value: "  " } });
      fireEvent.click(screen.getByRole("button", { name: "Save name" }));
      expect(screen.getByRole("alert").textContent).toContain("Enter your name");
      expect(onChange).not.toHaveBeenCalled();
      expect(getWorkerName()).toBe("Ada");
    });
  });

  it("opens 'About this demo' with the warnings", async () => {
    await withTeam((team) => {
      render(<TeamScreen space={team} spaceId={generateSpaceId()} worker="Ada" onWorkerChange={vi.fn()} origin={ORIGIN} />);
      expect(screen.queryByText(/no third-party trackers/)).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "About this demo" }));
      expect(screen.getByText(/Anyone who has the join link/)).toBeTruthy();
      expect(screen.getByText(/no accounts/)).toBeTruthy();
      expect(screen.getByText(/not encrypted/)).toBeTruthy();
      expect(screen.getByText(/no analytics/)).toBeTruthy();
    });
  });

  it("offers demo patients only while the team has no patients", async () => {
    await withTeam((team) => {
      const view = render(<TeamScreen space={team} spaceId={generateSpaceId()} worker="Ada" onWorkerChange={vi.fn()} origin={ORIGIN} />);
      fireEvent.click(screen.getByRole("button", { name: "Load demo patients" }));
      expect(team.collection("patients").all().length).toBeGreaterThan(0);
      expect(screen.queryByRole("button", { name: "Load demo patients" })).toBeNull();
      view.unmount();
      render(<TeamScreen space={team} spaceId={generateSpaceId()} worker="Ada" onWorkerChange={vi.fn()} origin={ORIGIN} />);
      expect(screen.queryByRole("button", { name: "Load demo patients" })).toBeNull();
    });
  });

  it("does not offer demo patients when a real patient exists", async () => {
    await withTeam((team) => {
      registerPatient(team, { fullName: "Real One", village: "V", worker: "Ada" });
      render(<TeamScreen space={team} spaceId={generateSpaceId()} worker="Ada" onWorkerChange={vi.fn()} origin={ORIGIN} />);
      expect(screen.queryByRole("button", { name: "Load demo patients" })).toBeNull();
    });
  });
});
