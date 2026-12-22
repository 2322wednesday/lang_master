// Append-only review log (one row per FSRS-logged rating), stored by month in IndexedDB.
// Used for the weekly report (true retention), backups, and later FSRS personalisation by replay.
import { get, set, del, keys } from 'idb-keyval';
import { dayKey } from './dates';

/**
 * [itemId, epoch ms, grade 1-4, format, response ms | null, flags, context, state before review]
 * flags: 1 hint, 2 near-miss, 4 self-graded, 8 lesson-end (first rating), 16 re-teach
 * context: L lesson, R review, P practice, C checkpoint
 */
export type RevRow = [string, number, 1 | 2 | 3 | 4, string, number | null, number, 'L' | 'R' | 'P' | 'C', number];

export const REV_FLAG = { hint: 1, nearMiss: 2, self: 4, lessonEnd: 8, reteach: 16 } as const;

const PREFIX = 'lang-master:revlog:';
const monthOf = (t: number) => dayKey(t).slice(0, 7);

let buffer: RevRow[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
const memory = new Map<string, RevRow[]>(); // fallback when IndexedDB is unavailable (tests, private mode)
let idbOk = typeof indexedDB !== 'undefined';

async function load(key: string): Promise<RevRow[]> {
  if (idbOk) {
    try {
      return ((await get<RevRow[]>(key)) ?? []) as RevRow[];
    } catch {
      idbOk = false;
    }
  }
  return memory.get(key) ?? [];
}

async function save(key: string, rows: RevRow[]): Promise<void> {
  if (idbOk) {
    try {
      await set(key, rows);
      return;
    } catch {
      idbOk = false;
    }
  }
  memory.set(key, rows);
}

export function appendRevlog(rows: RevRow[]): void {
  if (!rows.length) return;
  buffer.push(...rows);
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flushRevlog(), 800);
}

export async function flushRevlog(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!buffer.length) return;
  const rows = buffer;
  buffer = [];
  const byMonth = new Map<string, RevRow[]>();
  for (const r of rows) byMonth.set(monthOf(r[1]), [...(byMonth.get(monthOf(r[1])) ?? []), r]);
  for (const [m, add] of byMonth) {
    const key = PREFIX + m;
    await save(key, [...(await load(key)), ...add]);
  }
}

async function monthKeys(): Promise<string[]> {
  let ks: string[] = [];
  if (idbOk) {
    try {
      ks = (await keys()).map(String).filter((k) => k.startsWith(PREFIX));
    } catch {
      idbOk = false;
    }
  }
  if (!idbOk) ks = [...memory.keys()];
  return ks.sort();
}

/** Rows with t >= since (epoch ms). */
export async function readRevlog(since = 0): Promise<RevRow[]> {
  await flushRevlog();
  const fromMonth = monthOf(since || 0);
  const out: RevRow[] = [];
  for (const k of await monthKeys()) {
    if (k.slice(PREFIX.length) < fromMonth) continue;
    for (const r of await load(k)) if (r[1] >= since) out.push(r);
  }
  return out;
}

export async function exportRevlog(): Promise<Record<string, RevRow[]>> {
  await flushRevlog();
  const out: Record<string, RevRow[]> = {};
  for (const k of await monthKeys()) out[k.slice(PREFIX.length)] = await load(k);
  return out;
}

export async function importRevlog(data: Record<string, RevRow[]> | undefined): Promise<void> {
  if (!data) return;
  await clearRevlog();
  for (const [m, rows] of Object.entries(data)) if (/^\d{4}-\d{2}$/.test(m) && Array.isArray(rows)) await save(PREFIX + m, rows);
}

export async function clearRevlog(): Promise<void> {
  buffer = [];
  for (const k of await monthKeys()) {
    memory.delete(k);
    if (idbOk) {
      try {
        await del(k);
      } catch {
        /* ignore */
      }
    }
  }
}

/**
 * True retention: share of scheduled Review-state reviews (state before = 2, context R)
 * that were not Again. FSRS targets about 90%.
 */
export function trueRetention(rows: RevRow[], lang?: 'en' | 'ja'): { n: number; rate: number | null } {
  const rs = rows.filter((r) => r[7] === 2 && r[6] === 'R' && (!lang || (lang === 'en') === r[0].startsWith('en-')));
  if (!rs.length) return { n: 0, rate: null };
  return { n: rs.length, rate: rs.filter((r) => r[2] > 1).length / rs.length };
}
