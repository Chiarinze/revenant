/** Default cap on a single WebSocket message, in bytes (1 MiB). */
export const DEFAULT_MAX_MESSAGE_BYTES = 1024 * 1024;

const ROOM_NAME = /^[A-Za-z0-9_-]{16,64}$/;

/** A room name is a space ID: 16 to 64 characters from `[A-Za-z0-9_-]`. */
export function isValidRoomName(name: string): boolean {
  return ROOM_NAME.test(name);
}

/** True when a message of `size` bytes is above the cap `max`. */
export function isMessageTooLarge(size: number, max: number): boolean {
  return size > max;
}

/**
 * Reads the cap from the `MAX_MESSAGE_BYTES` variable. Missing, non-numeric or
 * non-positive values fall back to the default.
 */
export function parseMaxMessageBytes(value: unknown): number {
  if (typeof value !== "string" && typeof value !== "number") {
    return DEFAULT_MAX_MESSAGE_BYTES;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0
    ? parsed
    : DEFAULT_MAX_MESSAGE_BYTES;
}

/** Size in bytes of a WebSocket message (strings are measured as UTF-8). */
export function messageSize(
  message: string | ArrayBuffer | ArrayBufferView,
): number {
  if (typeof message === "string") return new TextEncoder().encode(message).length;
  return message.byteLength;
}
