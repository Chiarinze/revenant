// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { generateSpaceId } from "@revenant/core";
import { SetupScreen } from "./setup-screen";
import { buildJoinLink } from "../../space/join-link";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const okResult = { ok: true as const, value: undefined };

describe("SetupScreen", () => {
  it("shows the demo notice and both options", () => {
    render(<SetupScreen onStart={vi.fn()} onJoin={vi.fn()} />);
    expect(screen.getByText("Demo only: do not enter real patient information.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start a team" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Join a team" })).toBeTruthy();
  });

  it("starts a team with the team name and the worker's name", async () => {
    const onStart = vi.fn().mockResolvedValue(okResult);
    render(<SetupScreen onStart={onStart} onJoin={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Start a team" }));
    fireEvent.change(screen.getByLabelText("Team name"), { target: { value: "Kano visits" } });
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ada" } });
    fireEvent.click(screen.getByRole("button", { name: "Create team" }));
    await waitFor(() => expect(onStart).toHaveBeenCalledWith("Kano visits", "Ada"));
  });

  it("shows the message when starting is refused", async () => {
    const onStart = vi.fn().mockResolvedValue({ ok: false, error: "Enter a team name." });
    render(<SetupScreen onStart={onStart} onJoin={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Start a team" }));
    fireEvent.click(screen.getByRole("button", { name: "Create team" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Enter a team name.");
  });

  it("joins with a pasted link and a name", async () => {
    const id = generateSpaceId();
    const onJoin = vi.fn().mockResolvedValue(okResult);
    render(<SetupScreen onStart={vi.fn()} onJoin={onJoin} />);
    fireEvent.click(screen.getByRole("button", { name: "Join a team" }));
    fireEvent.change(screen.getByLabelText("Paste the join link"), {
      target: { value: buildJoinLink("https://health.example", id) },
    });
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Bola" } });
    fireEvent.click(screen.getByRole("button", { name: "Join this team" }));
    await waitFor(() => expect(onJoin).toHaveBeenCalledWith({ ok: true, spaceId: id }, "Bola"));
  });

  it("joins with a bare #team=<id>", async () => {
    const id = generateSpaceId();
    const onJoin = vi.fn().mockResolvedValue(okResult);
    render(<SetupScreen onStart={vi.fn()} onJoin={onJoin} />);
    fireEvent.click(screen.getByRole("button", { name: "Join a team" }));
    fireEvent.change(screen.getByLabelText("Paste the join link"), { target: { value: `#team=${id}` } });
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Bola" } });
    fireEvent.click(screen.getByRole("button", { name: "Join this team" }));
    await waitFor(() => expect(onJoin).toHaveBeenCalledWith({ ok: true, spaceId: id }, "Bola"));
  });

  it("explains a bad pasted link and keeps the start and join options", () => {
    const onJoin = vi.fn();
    render(<SetupScreen onStart={vi.fn()} onJoin={onJoin} />);
    fireEvent.click(screen.getByRole("button", { name: "Join a team" }));
    fireEvent.change(screen.getByLabelText("Paste the join link"), {
      target: { value: "https://health.example/#team=bad" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Join this team" }));
    expect(screen.getByRole("alert").textContent).toContain("team code looks wrong");
    expect(onJoin).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Start a team" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Join this team" })).toBeTruthy();
  });

  it("shows the reason when launch rejected the link, with the join box open", () => {
    render(<SetupScreen onStart={vi.fn()} onJoin={vi.fn()} error="This link has no team in it." />);
    expect(screen.getByRole("alert").textContent).toContain("This link has no team in it.");
    expect(screen.getByLabelText("Paste the join link")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start a team" })).toBeTruthy();
  });

  it("fills in a launch link and only asks for the name", () => {
    const id = generateSpaceId();
    render(<SetupScreen onStart={vi.fn()} onJoin={vi.fn()} joinText={id} />);
    expect((screen.getByLabelText("Paste the join link") as HTMLInputElement).value).toBe(id);
  });

  it("says so when the team could not be opened", async () => {
    const onStart = vi.fn().mockRejectedValue(new Error("no storage"));
    render(<SetupScreen onStart={onStart} onJoin={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Start a team" }));
    fireEvent.click(screen.getByRole("button", { name: "Create team" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
  });
});
