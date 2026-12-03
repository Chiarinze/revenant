import { isValidSpaceId } from "@revenant/core";

export type ParsedJoinLink =
  | { ok: true; spaceId: string }
  | { ok: false; reason: string };

const HASH_KEY = "team";

/** Builds a link another phone can open to join the team: `<origin>/#team=<id>`. */
export function buildJoinLink(origin: string, spaceId: string): string {
  if (!isValidSpaceId(spaceId)) {
    throw new Error("buildJoinLink: not a valid team ID");
  }
  const base = origin.replace(/\/+$/, "");
  return `${base}/#${HASH_KEY}=${spaceId}`;
}

/**
 * Reads a join link, a bare hash (`#team=<id>`), or a bare team ID.
 * Rejects anything else with a reason a person can read.
 */
export function parseJoinLink(urlOrText: string): ParsedJoinLink {
  const text = urlOrText.trim();
  if (text === "") {
    return { ok: false, reason: "Paste the join link first." };
  }
  let candidate: string;
  const hashIndex = text.indexOf("#");
  if (hashIndex >= 0) {
    const params = new URLSearchParams(text.slice(hashIndex + 1));
    const fromHash = params.get(HASH_KEY);
    if (fromHash === null) {
      return { ok: false, reason: "This link has no team in it." };
    }
    candidate = fromHash;
  } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text) || text.includes("/")) {
    return { ok: false, reason: "This link has no team in it." };
  } else {
    candidate = text;
  }
  if (!isValidSpaceId(candidate)) {
    return {
      ok: false,
      reason: "The team code looks wrong. It should be 16 to 64 letters, numbers, - or _.",
    };
  }
  return { ok: true, spaceId: candidate };
}
