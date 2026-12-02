// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import QRCode from "qrcode";
import { QrCode, qrShape } from "./qr-code";

afterEach(cleanup);

const LINK = "https://stock.example/#shop=abcdefghijklmnopqrstuvwxyz012345";

describe("qrShape", () => {
  it("draws exactly the dark modules of the QR code for the text", () => {
    const { modules } = QRCode.create(LINK, { errorCorrectionLevel: "M" });
    let dark = 0;
    for (let r = 0; r < modules.size; r++) {
      for (let c = 0; c < modules.size; c++) if (modules.get(r, c) !== 0) dark++;
    }
    const shape = qrShape(LINK);
    expect(shape.size).toBe(modules.size);
    expect(shape.path.split("M").length - 1).toBe(dark);
  });

  it("gives a different code for a different link", () => {
    expect(qrShape(LINK).path).not.toBe(qrShape(`${LINK}x`).path);
  });

  it("gives the same code for the same link", () => {
    expect(qrShape(LINK)).toEqual(qrShape(LINK));
  });
});

describe("QrCode", () => {
  it("renders an accessible SVG with a quiet zone", () => {
    render(<QrCode text={LINK} label="Join code" />);
    const svg = screen.getByRole("img", { name: "Join code" });
    const { size } = qrShape(LINK);
    expect(svg.getAttribute("viewBox")).toBe(`-4 -4 ${size + 8} ${size + 8}`);
  });
});
