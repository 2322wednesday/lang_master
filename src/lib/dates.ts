// Study-day helpers. A study day is the Asia/Seoul calendar date with a 04:00 rollover
// (KST = UTC+9, no DST; Tokyo is the same offset). All math is done on epoch ms, so results do not
// depend on the device time zone. Day keys are "YYYY-MM-DD".
import type { DayKey } from '../types/state';

const H = 3_600_000;
const D = 86_400_000;
/** +9h (KST) −4h (rollover) */
const OFFSET = 5 * H;

const pad = (n: number) => String(n).padStart(2, '0');

/** Study-day number (days since epoch, shifted). */
export function studyDayNum(t: number = Date.now()): number {
  return Math.floor((t + OFFSET) / D);
}

function keyOf(n: number): DayKey {
  const d = new Date(n * D);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Study day of a moment (default: now). */
export function dayKey(t: number | Date = Date.now()): DayKey {
  return keyOf(studyDayNum(+t));
}

export function dayNum(key: DayKey): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / D);
}

export function addDays(key: DayKey, n: number): DayKey {
  return keyOf(dayNum(key) + n);
}

/** Whole days from a to b (b − a). */
export function diffDays(a: DayKey, b: DayKey): number {
  return dayNum(b) - dayNum(a);
}

/** Epoch ms when the current study day ends (next 04:00 KST). */
export function nextRollover(t: number | Date = Date.now()): number {
  return (studyDayNum(+t) + 1) * D - OFFSET;
}

/** Epoch ms when the study day of t started (04:00 KST). */
export function dayStart(t: number | Date = Date.now()): number {
  return studyDayNum(+t) * D - OFFSET;
}

/** Hour of day in KST (0-23), for "early bird" style checks. */
export function kstHour(t: number | Date = Date.now()): number {
  return Math.floor(((+t + 9 * H) % D) / H);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(key: DayKey): number {
  return new Date(dayNum(key) * D).getUTCDay();
}

/** Monday of the week containing key. */
export function weekStart(key: DayKey): DayKey {
  return addDays(key, -((weekday(key) + 6) % 7));
}

/** The last n day keys ending at `end` (inclusive), oldest first. */
export function lastDays(n: number, end: DayKey = dayKey()): DayKey[] {
  return Array.from({ length: n }, (_, i) => addDays(end, i - (n - 1)));
}

const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];
export function weekdayKo(key: DayKey): string {
  return WEEKDAYS_KO[weekday(key)];
}

export function formatKoDate(key: DayKey): string {
  const [, m, d] = key.split('-').map(Number);
  return `${m}월 ${d}일 (${weekdayKo(key)})`;
}
