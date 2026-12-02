import * as Y from "yjs";

/** Base64 encoding that works in Workers and Node (no Buffer). */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

/**
 * The reply to a `confirm` request, exactly
 * `{"action":"confirm","stateVector":"<base64>"}`. The client parses it with
 * `parseConfirmReply` in packages/core.
 */
export function encodeConfirmReply(doc: Y.Doc): string {
  return encodeConfirmReplyFromVector(Y.encodeStateVector(doc));
}

/** Same reply, from an already encoded state vector. */
export function encodeConfirmReplyFromVector(stateVector: Uint8Array): string {
  return JSON.stringify({
    action: "confirm",
    stateVector: bytesToBase64(stateVector),
  });
}

/** True when a custom message is a `confirm` request. */
export function isConfirmRequest(message: string): boolean {
  try {
    const data: unknown = JSON.parse(message);
    return (
      typeof data === "object" &&
      data !== null &&
      (data as Record<string, unknown>)["action"] === "confirm"
    );
  } catch {
    return false;
  }
}
