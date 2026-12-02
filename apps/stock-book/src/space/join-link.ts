import { isValidShopId } from "./shop-id";

export type ParsedJoinLink =
  | { ok: true; spaceId: string }
  | { ok: false; reason: string };

const HASH_KEY = "shop";

/** Builds a link another phone can open to join the shop: `<origin>/#shop=<id>`. */
export function buildJoinLink(origin: string, spaceId: string): string {
  if (!isValidShopId(spaceId)) {
    throw new Error("buildJoinLink: not a valid shop ID");
  }
  const base = origin.replace(/\/+$/, "");
  return `${base}/#${HASH_KEY}=${spaceId}`;
}

/**
 * Reads a join link, a bare hash (`#shop=<id>`), or a bare shop ID.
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
      return { ok: false, reason: "This link has no shop in it." };
    }
    candidate = fromHash;
  } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text) || text.includes("/")) {
    return { ok: false, reason: "This link has no shop in it." };
  } else {
    candidate = text;
  }

  if (!isValidShopId(candidate)) {
    return {
      ok: false,
      reason: "The shop code looks wrong. It should be 16 to 64 letters, numbers, - or _.",
    };
  }
  return { ok: true, spaceId: candidate };
}
