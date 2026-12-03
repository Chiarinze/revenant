// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { generateSpaceId } from "@revenant/core";
import { App } from "./App";
import { setTeamId, setWorkerName } from "./space/team-store";
import { resetIndexedDb } from "./test-support/phones";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Nothing listens here, so the app is offline for the whole test.
const offline = { teamOptions: { host: "127.0.0.1:1" } };
// Opening a real space (IndexedDB, Yjs) is slow when the whole workspace tests in parallel.
const FIND_MS = 10_000;
const SLOW_TEST_MS = 30_000;

beforeEach(() => {
  localStorage.clear();
  resetIndexedDb();
});
afterEach(cleanup);

describe("App", () => {
  it("shows setup with the title and the demo notice when there is no team", async () => {
    render(<App hash="" {...offline} />);
    expect(await screen.findByRole("heading", { name: "Health Log" })).toBeTruthy();
    expect(screen.getByText(/do not enter real patient information/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start a team" })).toBeTruthy();
  });

  it("opens the saved team without network and shows every tab", async () => {
    setTeamId(generateSpaceId());
    setWorkerName("Ada");
    render(<App hash="" {...offline} />);
    expect(await screen.findByRole("heading", { name: "Patients" }, { timeout: FIND_MS })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/Offline|Connecting/);

    const nav = screen.getByRole("navigation", { name: "Main" });
    fireEvent.click(within(nav).getByRole("button", { name: "Follow-ups" }));
    expect(screen.getByRole("heading", { name: "Follow-ups" })).toBeTruthy();
    fireEvent.click(within(nav).getByRole("button", { name: "Referrals" }));
    expect(screen.getByRole("heading", { name: "Referrals" })).toBeTruthy();
    fireEvent.click(within(nav).getByRole("button", { name: "Team" }));
    expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
    fireEvent.click(within(nav).getByRole("button", { name: "Patients" }));
    expect(screen.getByRole("heading", { name: "Patients" })).toBeTruthy();
    // The status bar is on every screen.
    expect(screen.getByRole("status")).toBeTruthy();
  }, SLOW_TEST_MS);

  it("starts a team and remembers it", async () => {
    render(<App hash="" {...offline} />);
    fireEvent.click(await screen.findByRole("button", { name: "Start a team" }));
    fireEvent.change(screen.getByLabelText("Team name"), { target: { value: "Kano visits" } });
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ada" } });
    fireEvent.click(screen.getByRole("button", { name: "Create team" }));
    expect(await screen.findByRole("heading", { name: "Patients" }, { timeout: FIND_MS })).toBeTruthy();
    expect(localStorage.getItem("revenant:health-log:worker")).toBe("Ada");
  }, SLOW_TEST_MS);

  it("joins the team in the launch link when the worker's name is known", async () => {
    const id = generateSpaceId();
    setWorkerName("Ada");
    render(<App hash={`#team=${id}`} {...offline} />);
    expect(await screen.findByRole("heading", { name: "Patients" }, { timeout: FIND_MS })).toBeTruthy();
    expect(localStorage.getItem("revenant:health-log:team")).toBe(id);
  }, SLOW_TEST_MS);

  it("asks for a name when the launch link arrives on a new phone", async () => {
    const id = generateSpaceId();
    render(<App hash={`#team=${id}`} {...offline} />);
    expect(await screen.findByRole("button", { name: "Join this team" })).toBeTruthy();
    expect((screen.getByLabelText("Paste the join link") as HTMLInputElement).value).toBe(id);
  });

  it("shows a message for a bad launch link and keeps both options", async () => {
    render(<App hash="#team=bad" {...offline} />);
    expect((await screen.findByRole("alert")).textContent).toContain("team code looks wrong");
    expect(screen.getByRole("button", { name: "Start a team" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Join this team" })).toBeTruthy();
  });

  it("registers a patient, records a visit with whole-number vitals, and shows it on the timeline", async () => {
    setTeamId(generateSpaceId());
    setWorkerName("Ada");
    render(<App hash="" {...offline} />);
    fireEvent.click(await screen.findByRole("button", { name: /Register new patient/ }, { timeout: FIND_MS }));
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Amina Bello" } });
    fireEvent.change(screen.getByLabelText("Village or address"), { target: { value: "Gwale" } });
    fireEvent.click(screen.getByRole("button", { name: "Save patient" }));
    expect(await screen.findByRole("heading", { name: "Amina Bello" }, { timeout: FIND_MS })).toBeTruthy();
    expect(screen.getByText("No known allergies recorded")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Record visit" }));
    fireEvent.change(screen.getByLabelText("Pulse (beats per minute)"), { target: { value: "72" } });
    fireEvent.change(screen.getByLabelText("Temperature (°C)"), { target: { value: "38.5" } });
    fireEvent.change(screen.getByLabelText("Reason for the visit"), { target: { value: "fever-malaria" } });
    fireEvent.click(screen.getByRole("button", { name: "Save visit" }));
    expect(await screen.findByText(/Pulse 72 bpm/, {}, { timeout: FIND_MS })).toBeTruthy();
    expect(screen.getByText(/Temperature 38.5 °C \(high\)/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("list", { name: "Visit timeline" })).toBeTruthy();
  }, SLOW_TEST_MS);
});
