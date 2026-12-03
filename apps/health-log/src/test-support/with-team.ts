/** Test helper: runs a body with one offline team, then closes it. Tests only. */
import { cleanup } from "@testing-library/react";
import type { Team } from "../space/open-team";
import { createRoom, openPhone, resetIndexedDb } from "./phones";

export async function withTeam<T>(body: (team: Team) => Promise<T> | T): Promise<T> {
  resetIndexedDb();
  const { room, close } = await createRoom();
  const phone = await openPhone(room);
  try {
    return await body(phone.space);
  } finally {
    cleanup();
    await phone.space.close();
    await close();
  }
}
