// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SaleToast } from "./sale-toast";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("SaleToast", () => {
  it("shows the sale with an Undo button", () => {
    const onUndo = vi.fn();
    render(
      <SaleToast
        toast={{ id: 1, text: "Sold 2 Rice.", saleId: "s1" }}
        onUndo={onUndo}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByText("Sold 2 Rice.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledWith("s1");
  });

  it("stays for 6 seconds, then goes away", () => {
    const onDismiss = vi.fn();
    render(
      <SaleToast
        toast={{ id: 1, text: "Sold 2 Rice.", saleId: "s1" }}
        onUndo={vi.fn()}
        onDismiss={onDismiss}
      />,
    );
    act(() => void vi.advanceTimersByTime(5999));
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("restarts the 6 seconds for a new sale", () => {
    const onDismiss = vi.fn();
    const { rerender } = render(
      <SaleToast toast={{ id: 1, text: "Sold 1 Rice.", saleId: "s1" }} onUndo={vi.fn()} onDismiss={onDismiss} />,
    );
    act(() => void vi.advanceTimersByTime(4000));
    rerender(
      <SaleToast toast={{ id: 2, text: "Sold 3 Rice.", saleId: "s2" }} onUndo={vi.fn()} onDismiss={onDismiss} />,
    );
    act(() => void vi.advanceTimersByTime(4000));
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(2000));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("has no Undo button on a plain message", () => {
    render(<SaleToast toast={{ id: 1, text: "Sale undone." }} onUndo={vi.fn()} onDismiss={vi.fn()} />);
    expect(screen.getByText("Sale undone.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });
});
