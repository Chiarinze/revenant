import { describe, it, expect } from "vitest";
import { schema } from "./schema";

const kinds = (fields: Record<string, { kind: string }>) =>
  Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.kind]));

describe("health log schema", () => {
  const { team, patients, allergies, visits, referrals } = schema.collections;

  it("defines the five collections", () => {
    expect(Object.keys(schema.collections).sort()).toEqual([
      "allergies",
      "patients",
      "referrals",
      "team",
      "visits",
    ]);
  });

  it("keeps the team under one constant key and the rest under random IDs", () => {
    const key = team.key as (t: { name: string }) => string;
    expect(key({ name: "A" })).toBe("team");
    expect(key({ name: "B" })).toBe("team");
    expect(patients.key).toBeUndefined();
    expect(allergies.key).toBeUndefined();
    expect(visits.key).toBeUndefined();
    expect(referrals.key).toBeUndefined();
  });

  it("declares every field as a single value, except visit notes which is text", () => {
    for (const c of [team, patients, allergies, referrals]) {
      for (const kind of Object.values(kinds(c.fields))) expect(kind).toBe("value");
    }
    const visitKinds = kinds(visits.fields);
    expect(visitKinds["notes"]).toBe("text");
    expect(Object.entries(visitKinds).filter(([, k]) => k === "text")).toHaveLength(1);
    expect(Object.values(visitKinds)).not.toContain("counter");
  });

  it("declares the fact fields", () => {
    expect(Object.keys(allergies.fields)).toEqual(expect.arrayContaining(["errorBy", "errorReason"]));
    expect(Object.keys(visits.fields)).toEqual(
      expect.arrayContaining(["errorBy", "errorReason", "referralId"]),
    );
    expect(Object.keys(referrals.fields)).toEqual(
      expect.arrayContaining(["acknowledgedBy", "cancelledBy", "cancelReason"]),
    );
  });
});
