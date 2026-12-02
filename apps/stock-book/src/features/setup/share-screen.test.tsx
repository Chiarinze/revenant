// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { generateSpaceId } from "@revenant/core";
import { qrShape } from "./qr-code";
import { ShareScreen } from "./share-screen";

afterEach(cleanup);

describe("ShareScreen", () => {
  it("shows the join link for the shop", () => {
    const id = generateSpaceId();
    render(<ShareScreen spaceId={id} origin="https://stock.example" />);
    const input = screen.getByLabelText("Join link") as HTMLInputElement;
    expect(input.value).toBe(`https://stock.example/#shop=${id}`);
  });

  it("shows a QR code that encodes the join link", () => {
    const id = generateSpaceId();
    const link = `https://stock.example/#shop=${id}`;
    render(<ShareScreen spaceId={id} origin="https://stock.example" />);
    const svg = screen.getByRole("img", { name: "QR code that joins this shop" });
    expect(svg.querySelector("path")?.getAttribute("d")).toBe(qrShape(link).path);
  });

  it("warns that anyone with the link can see the shop's data", () => {
    render(<ShareScreen spaceId={generateSpaceId()} origin="https://stock.example" />);
    expect(screen.getByText(/This is a demo\. Anyone who has this link can see everything/)).toBeTruthy();
  });

  it("copies the link", async () => {
    const id = generateSpaceId();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<ShareScreen spaceId={id} origin="https://stock.example" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(screen.getByText("Link copied.")).toBeTruthy());
    expect(writeText).toHaveBeenCalledWith(`https://stock.example/#shop=${id}`);
  });

  it("says so when copying fails", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("blocked")) },
      configurable: true,
    });
    render(<ShareScreen spaceId={generateSpaceId()} origin="https://stock.example" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(screen.getByText(/Could not copy/)).toBeTruthy());
  });
});
