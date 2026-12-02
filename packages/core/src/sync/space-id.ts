/** URL-safe alphabet of exactly 64 characters, so a 6-bit mask has no modulo bias. */
const ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';

const SPACE_ID_LENGTH = 22;
const MIN_LENGTH = 16;
const MAX_LENGTH = 64;
const VALID_PATTERN = /^[A-Za-z0-9_-]+$/;

/**
 * Returns a new random space ID: 22 URL-safe characters (132 bits) drawn
 * from `crypto.getRandomValues`.
 *
 * Requirements: 6.1
 */
export function generateSpaceId(): string {
  const bytes = new Uint8Array(SPACE_ID_LENGTH);
  crypto.getRandomValues(bytes);
  let id = '';
  for (const byte of bytes) {
    id += ALPHABET.charAt(byte & 63);
  }
  return id;
}

/**
 * Returns `true` if `id` is 16–64 characters from `[A-Za-z0-9_-]`.
 * The server applies the same rule to room names.
 *
 * Requirements: 6.1
 */
export function isValidSpaceId(id: string): boolean {
  return (
    id.length >= MIN_LENGTH &&
    id.length <= MAX_LENGTH &&
    VALID_PATTERN.test(id)
  );
}
