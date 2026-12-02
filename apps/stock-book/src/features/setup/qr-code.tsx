import QRCode from "qrcode";

/** Blank modules around the code. Scanners need this margin to find the corners. */
const QUIET_ZONE = 4;

export interface QrShape {
  /** Modules along one side, without the margin. */
  size: number;
  /** SVG path drawing every dark module as a 1 by 1 square. */
  path: string;
}

/** Encodes `text` as a QR code and returns its dark modules as an SVG path. */
export function qrShape(text: string): QrShape {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  let path = "";
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col) !== 0) path += `M${col} ${row}h1v1h-1z`;
    }
  }
  return { size: modules.size, path };
}

/**
 * A QR code for `text`, drawn as an SVG. It is built from the module matrix,
 * not from markup, so nothing is injected into the page. It works offline.
 */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { size, path } = qrShape(text);
  const total = size + QUIET_ZONE * 2;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`${-QUIET_ZONE} ${-QUIET_ZONE} ${total} ${total}`}
      shapeRendering="crispEdges"
      className="mx-auto w-full max-w-64 rounded-xl border-2 border-slate-200 bg-white"
    >
      <rect x={-QUIET_ZONE} y={-QUIET_ZONE} width={total} height={total} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
