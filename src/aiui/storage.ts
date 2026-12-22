// Crash-safe localStorage helpers for small UI preferences of the Claude screens.
// Keys are namespaced "lm:" (the github.io origin is shared). Storage can throw in private mode or
// when full; every preference here is optional, so failures are ignored.

export function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* optional preference: ignore */
  }
}

export function removeLocal(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function readJson<T>(key: string): T | null {
  const raw = readLocal(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Reads a string preference restricted to a known set of values. */
export function readChoice<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  const v = readLocal(key);
  return v !== null && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}
