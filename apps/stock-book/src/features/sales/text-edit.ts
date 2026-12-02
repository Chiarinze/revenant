export interface TextChange {
  /** Position in the old text where the change starts. */
  index: number;
  /** Number of old characters replaced. */
  delete: number;
  /** New characters put in their place. */
  insert: string;
}

const isHighSurrogate = (code: number): boolean => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number): boolean => code >= 0xdc00 && code <= 0xdfff;

/**
 * Finds the smallest middle section that differs between two texts, by
 * skipping the characters they share at the start and at the end. Returns
 * `null` when the texts are equal.
 *
 * Replacing only that middle keeps edits other phones made to the rest of the
 * text, because those characters are never deleted and retyped.
 */
export function changedMiddle(oldText: string, newText: string): TextChange | null {
  if (oldText === newText) return null;

  const shortest = Math.min(oldText.length, newText.length);

  let prefix = 0;
  while (prefix < shortest && oldText.charCodeAt(prefix) === newText.charCodeAt(prefix)) {
    prefix++;
  }
  // Do not cut a character made of two UTF-16 units in half.
  if (prefix > 0 && isHighSurrogate(oldText.charCodeAt(prefix - 1))) prefix--;

  let suffix = 0;
  while (
    suffix < shortest - prefix &&
    oldText.charCodeAt(oldText.length - 1 - suffix) === newText.charCodeAt(newText.length - 1 - suffix)
  ) {
    suffix++;
  }
  if (suffix > 0 && isLowSurrogate(oldText.charCodeAt(oldText.length - suffix))) suffix--;

  return {
    index: prefix,
    delete: oldText.length - prefix - suffix,
    insert: newText.slice(prefix, newText.length - suffix),
  };
}
