// Device-local persistence: one IndexedDB record (idb-keyval) with a localStorage fallback.
import { get, set, del } from 'idb-keyval';
import type { PersistedState } from '../types/state';

const KEY = 'lang-master:state:v1';

let idbOk = true;

export async function loadState(): Promise<PersistedState | null> {
  try {
    const v = await get<PersistedState>(KEY);
    if (v) return v;
  } catch {
    idbOk = false;
  }
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as PersistedState) : null;
  } catch {
    return null;
  }
}

export async function saveState(state: PersistedState): Promise<void> {
  if (idbOk) {
    try {
      await set(KEY, state);
      return;
    } catch {
      idbOk = false;
    }
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full or unavailable — nothing else we can do */
  }
}

export async function clearState(): Promise<void> {
  try {
    await del(KEY);
  } catch {
    /* ignore */
  }
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** Ask the browser not to evict our storage (best effort; iOS may ignore). */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

/** Debounced saver; flush() writes immediately (used on pagehide/visibilitychange). */
export function createSaver(delayMs = 400) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: PersistedState | null = null;
  const flush = async () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (pending) {
      const s = pending;
      pending = null;
      await saveState(s);
    }
  };
  const schedule = (s: PersistedState) => {
    pending = s;
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, delayMs);
  };
  return { schedule, flush };
}
