// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { App } from "./App";

describe("App smoke test", () => {
  it("renders the title and the demo notice", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "Health Log" })).toBeTruthy();
    expect(screen.getByText(/do not enter real patient information/i)).toBeTruthy();
  });
});
