import { isValidSpaceId } from "@revenant/core";

/** A shop ID is a Revenant space ID. Core owns the rule for what is valid. */
export function isValidShopId(id: string): boolean {
  return isValidSpaceId(id);
}
