// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { generateSpaceId } from "@revenant/core";
import { SetupScreen } from "./setup-screen";
import { buildJoinLink } from "../../space/join-link";

afterEach(cleanup);

describe("SetupScreen", () => {
  it("starts a new shop", async () => {
    const onStart = vi.fn().mockResolvedValue(undefined);
    render(<SetupScreen onStart={onStart} onJoin={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Start a new shop" }));
    await waitFor(() => expect(onStart).toHaveBeenCalledOnce());
  });

  it("joins with a pasted link", async () => {
    const id = generateSpaceId();
    const onJoin = vi.fn().mockResolvedValue(undefined);
    render(<SetupScreen onStart={vi.fn()} onJoin={onJoin} />);
    fireEvent.click(screen.getByRole("button", { name: "Join a shop" }));
    fireEvent.change(screen.getByLabelText("Paste the join link"), {
      target: { value: buildJoinLink("https://stock.example", id) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Join this shop" }));
    await waitFor(() => expect(onJoin).toHaveBeenCalledWith({ ok: true, spaceId: id }));
  });

  it("explains a bad pasted link and keeps both options", () => {
    const onJoin = vi.fn();
    render(<SetupScreen onStart={vi.fn()} onJoin={onJoin} />);
    fireEvent.click(screen.getByRole("button", { name: "Join a shop" }));
    fireEvent.change(screen.getByLabelText("Paste the join link"), {
      target: { value: "https://stock.example/#shop=bad" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Join this shop" }));
    expect(screen.getByRole("alert").textContent).toContain("shop code looks wrong");
    expect(onJoin).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Start a new shop" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Join this shop" })).toBeTruthy();
  });

  it("shows the reason when launch rejected the link, with the join box open", () => {
    render(
      <SetupScreen
        onStart={vi.fn()}
        onJoin={vi.fn()}
        error="This link has no shop in it."
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("This link has no shop in it.");
    expect(screen.getByLabelText("Paste the join link")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start a new shop" })).toBeTruthy();
  });

  it("says so when the shop could not be opened", async () => {
    const onStart = vi.fn().mockRejectedValue(new Error("no storage"));
    render(<SetupScreen onStart={onStart} onJoin={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Start a new shop" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
  });
});
