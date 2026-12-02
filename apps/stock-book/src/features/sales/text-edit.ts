export interface TextChange {
  /** Position in the old text where the change starts. */
  index: number;
  /** Number of old characters replaced. */
  delete: number;
  /** New characters put in their place. */
  insert: string;
}

/** Characters on each side of a change that are used to find it again. */
const ANCHOR_CONTEXT = 16;

export type Rebased = { ok: true; change: TextChange | null } | { ok: false };

/**
 * Takes the change the person made to `base` (the text their edit box started
 * from) and finds where it belongs in `current` (the text now, which may
 * include edits from other phones). Returns only that change, positioned in
 * `current`, so everything else in `current` is left alone.
 *
 * The change is located by the text it replaces plus a few characters on each
 * side. It fails when that spot no longer exists or appears more than once,
 * for example when another phone edited the very same words. Failing is
 * deliberate: guessing could delete the other phone's edit.
 */
export function rebaseChange(base: string, edited: string, current: string): Rebased {
  const change = changedMiddle(base, edited);
  if (change === null) return { ok: true, change: null };
  if (current === base) return { ok: true, change };
  const end = change.index + change.delete;
  const deleted = base.slice(change.index, end);
  for (let context = ANCHOR_CONTEXT; context >= 0; context--) {
    const before = base.slice(Math.max(0, change.index - context), change.index);
    const after = base.slice(end, end + context);
    const needle = before + deleted + after;
    if (needle === "") break;
    const first = current.indexOf(needle);
    if (first < 0) continue;
    // Seen twice: a shorter anchor would only be more ambiguous.
    if (current.indexOf(needle, first + 1) >= 0) return { ok: false };
    return { ok: true, change: { ...change, index: first + before.length } };
  }
  return { ok: false };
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
