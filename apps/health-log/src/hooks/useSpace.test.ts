// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  useAllergies,
  usePatients,
  usePendingCount,
  usePersisted,
  useRecordStatus,
  useReferrals,
  useSpace,
  useSyncStatus,
  useVisits,
} from "./useSpace";
import { createRoom, openPhone, resetIndexedDb, type Phone } from "../test-support/phones";
import type { FakeRoom } from "../../../../packages/core/src/sync/fake-room";

// Lets React know tests run inside act().
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let room: FakeRoom;
let closeRoom: () => Promise<void>;
let phone: Phone;

const amina = {
  fullName: "Demo: Amina Bello",
  sex: "female" as const,
  birthDate: null,
  birthYear: 1990,
  ageEstimated: true,
  village: "Demo Village A",
  phone: null,
  registeredBy: "Ada",
  registeredOn: "2026-06-15",
};

beforeEach(async () => {
  resetIndexedDb();
  ({ room, close: closeRoom } = await createRoom());
  phone = await openPhone(room);
});

afterEach(async () => {
  await phone.space.close();
  await closeRoom();
});

describe("useSpace", () => {
  it("starts with empty collections", () => {
    const { result } = renderHook(() => useSpace(phone.space));
    expect(result.current).toEqual({ team: [], patients: [], allergies: [], visits: [], referrals: [] });
  });

  it("re-renders on a local write", () => {
    const { result } = renderHook(() => usePatients(phone.space));
    expect(result.current).toHaveLength(0);
    act(() => {
      phone.space.collection("patients").create(amina);
    });
    expect(result.current.map((p) => p.fullName)).toEqual(["Demo: Amina Bello"]);
  });

  it("re-renders when allergies, visits and referrals change", () => {
    const allergies = renderHook(() => useAllergies(phone.space));
    const visits = renderHook(() => useVisits(phone.space));
    const referrals = renderHook(() => useReferrals(phone.space));
    act(() => {
      phone.space.collection("allergies").create({
        patientId: "p",
        substance: "Penicillin",
        reaction: null,
        severity: "unknown",
        recordedBy: "Ada",
        recordedOn: "2026-06-15",
        errorBy: null,
        errorReason: null,
      });
      phone.space.collection("referrals").create({
        patientId: "p",
        fromVisitId: null,
        reason: "Fever",
        urgency: "urgent",
        referredBy: "Ada",
        referredOn: "2026-06-15",
        acknowledgedBy: null,
        cancelledBy: null,
        cancelReason: null,
      });
    });
    expect(allergies.result.current).toHaveLength(1);
    expect(referrals.result.current).toHaveLength(1);
    expect(visits.result.current).toHaveLength(0);
  });

  it("keeps the same snapshot between renders when nothing changed", () => {
    const { result, rerender } = renderHook(() => useSpace(phone.space));
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});

describe("usePersisted", () => {
  it("re-renders when the browser grants durable storage after the team opened", async () => {
    let grant: (granted: boolean) => void = () => {};
    const persist = new Promise<boolean>((resolve) => {
      grant = resolve;
    });
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: { persist: () => persist },
    });
    let late: Phone | undefined;
    try {
      late = await openPhone(room);
      const { result } = renderHook(() => usePersisted(late!.space));
      expect(result.current).toBe(false);
      await act(async () => {
        grant(true);
        await persist;
      });
      expect(result.current).toBe(true);
    } finally {
      Reflect.deleteProperty(navigator, "storage");
      await late?.space.close();
    }
  });
});

describe("status selectors", () => {
  it("reports offline, then synced after the room confirms", () => {
    const { result } = renderHook(() => useSyncStatus(phone.space));
    expect(result.current).toBe("offline");
    act(() => {
      phone.transport.connect();
      room.deliverAll();
    });
    expect(result.current).toBe("synced");
  });

  it("marks a new record local, and counts it as waiting, until the server confirms", () => {
    const id = phone.space.collection("patients").create(amina);
    const status = renderHook(() => useRecordStatus(phone.space, "patients", id));
    const pending = renderHook(() => usePendingCount(phone.space));
    expect(status.result.current).toBe("local");
    expect(pending.result.current).toBe(1);
    act(() => {
      phone.transport.connect();
      room.deliverAll();
      phone.transport.requestConfirm();
      room.deliverAll();
    });
    expect(status.result.current).toBe("synced");
    expect(pending.result.current).toBe(0);
  });
});
