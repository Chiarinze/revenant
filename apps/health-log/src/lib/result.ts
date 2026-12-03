/** What every action returns: a value, or a message a person can read. Nothing is written on failure. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export function fail<T>(error: string): Result<T> {
  return { ok: false, error };
}

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}
