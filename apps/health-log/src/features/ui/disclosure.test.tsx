// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BackButton } from "./back-button";
import { Disclosure } from "./disclosure";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(cleanup);

describe("Disclosure", () => {
  it("toggles its panel and reports aria-expanded", () => {
    render(
      <Disclosure label="More">
        <p>Hidden text</p>
      </Disclosure>,
    );
    const toggle = screen.getByRole("button", { name: "More" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Hidden text")).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Hidden text")).toBeTruthy();
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Hidden text")).toBeNull();
  });

  it("points aria-controls at the panel, which exists when closed and when open", () => {
    render(
      <Disclosure label="More">
        <p>Hidden text</p>
      </Disclosure>,
    );
    const toggle = screen.getByRole("button", { name: "More" });
    const panelId = toggle.getAttribute("aria-controls");
    expect(panelId).toBeTruthy();
    const panel = document.getElementById(panelId as string);
    expect(panel).not.toBeNull();
    expect(panel?.hidden).toBe(true);
    fireEvent.click(toggle);
    expect(document.getElementById(panelId as string)?.hidden).toBe(false);
    expect(document.getElementById(panelId as string)?.textContent).toBe("Hidden text");
  });

  it("turns the chevron over when open, with a transition that reduced motion switches off", () => {
    render(<Disclosure label="More">x</Disclosure>);
    const toggle = screen.getByRole("button", { name: "More" });
    const chevron = toggle.querySelector("svg");
    expect(chevron?.getAttribute("aria-hidden")).toBe("true");
    expect(chevron?.getAttribute("class")).toContain("transition-transform");
    expect(chevron?.getAttribute("class")).toContain("motion-reduce:transition-none");
    expect(chevron?.getAttribute("class")).not.toContain("rotate-180");
    fireEvent.click(toggle);
    expect(chevron?.getAttribute("class")).toContain("rotate-180");
  });

  it("keeps the label as the accessible name and makes the row full width", () => {
    render(<Disclosure label="More">x</Disclosure>);
    const toggle = screen.getByRole("button", { name: "More" });
    expect(toggle.className).toContain("w-full");
    expect(toggle.className).toContain("min-h-12");
  });
});

describe("BackButton", () => {
  it("is found by the name Back, hides its icon and is at least 48 px", () => {
    const onClick = vi.fn();
    render(<BackButton onClick={onClick} />);
    const back = screen.getByRole("button", { name: "Back" });
    expect(back.textContent).toBe("");
    expect(back.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(back.className).toContain("min-h-12");
    expect(back.className).toContain("min-w-12");
    fireEvent.click(back);
    expect(onClick).toHaveBeenCalledOnce();
  });
});
