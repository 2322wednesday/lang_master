// Device-local persistence: one IndexedDB record (idb-keyval), and in localStorage a copy of what IndexedDB did not take.
import { get, set, del } from 'idb-keyval';
import type { PersistedState } from '../types/state';

const KEY = 'lang-master:state:v1';

/** `rev` counts the saves: the next start takes the newer one of the two records. */
type Stored = PersistedState & { rev?: number };

/** number of the last save; undefined: this start could not read the record, so what is saved now must never win over it */
let rev: number | undefined = 0;
/** false: this start could not read IndexedDB, so nothing that is saved now may take the place of the record there */
let idbOk = true;
/** number of the newest save that has arrived, in either place */
let kept = 0;

/** false: this start could not read the record, so what the app shows now is not what the learner has */
export const stateKnown = () => rev !== undefined;

export async function loadState(): Promise<PersistedState | null> {
  let state: Stored | null = null;
  try {
    state = (await get<Stored>(KEY)) ?? null;
  } catch {
    idbOk = false;
  }
  try {
    const raw = localStorage.getItem(KEY);
    const copy = raw ? (JSON.parse(raw) as Stored) : null;
    if (copy && (!state || (copy.rev ?? 0) > (state.rev ?? 0))) state = copy;
  } catch {
    /* no copy, or a damaged one */
  }
  rev = state?.rev ?? (idbOk ? 0 : undefined);
  kept = rev ?? 0;
  return state;
}

export async function saveState(s: PersistedState): Promise<void> {
  const state: Stored = rev === undefined ? s : { ...s, rev: ++rev };
  const n = state.rev ?? 0;
  if (idbOk) {
    try {
      await set(KEY, state);
      if (n >= kept) dropCopy(); // or a start without IndexedDB would go on from an old state
      kept = Math.max(kept, n);
      return;
    } catch {
      // iOS can lose the storage while the app is in the background. The next save tries it again.
      if (n < kept) return; // a newer save, on its way at the same time, has arrived
    }
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    kept = n;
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
  dropCopy();
}

function dropCopy(): void {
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
