// Pure helpers for the 나 / 주간 리포트 screens (docs/SPEC.md §3.15): calendar heatmap cells,
// per-language card stats, week summaries and the report's calm, encouraging copy (SPEC §5:
// no loss framing, honest numbers). Everything here is deterministic and unit-tested.
import type { Lang } from '../types/content';
import type { CardState, DayKey, DayStats, GoalTier, MistakeEntry, Stats } from '../types/state';
import { addDays, dayNum, dayStart, diffDays, weekStart } from '../lib/dates';
import { TIERS, dayXp } from '../lib/gamify';

const DAY_MS = 86_400_000;

/** Retention is shown only when it rests on enough scheduled reviews. */
export const MIN_RETENTION_N = 20;
/** The weekly report uses a smaller window, so it accepts a smaller sample. */
export const MIN_WEEK_RETENTION_N = 10;

export interface PerLang {
  en: number;
  ja: number;
}

/** Epoch ms when the study day `key` begins (04:00 KST — same rule as lib/dates). */
export function dayStartMs(key: DayKey): number {
  return dayStart(dayNum(key) * DAY_MS);
}

/** "2026년 12월 3일" */
export function formatKoFullDate(key: DayKey): string {
  const [y, m, d] = key.split('-').map(Number);
  return `${y}년 ${m}월 ${d}일`;
}

/** "12월 3일" */
export function formatKoShortDate(key: DayKey): string {
  const [, m, d] = key.split('-').map(Number);
  return `${m}월 ${d}일`;
}

/** "오늘 15:12" / "12월 25일 15:12": the clock in Korea. */
export function kstClock(at: number, now: number = Date.now()): string {
  const kst = (t: number) => new Date(t + 9 * 3_600_000).toISOString();
  const day = kst(at).slice(0, 10);
  return `${day === kst(now).slice(0, 10) ? '오늘' : formatKoShortDate(day)} ${kst(at).slice(11, 16)}`;
}

/** "42분", "1시간 5분" (rounded to minutes; under a minute of study shows "1분 미만"). */
export function formatMinutes(seconds: number): string {
  if (seconds <= 0) return '0분';
  const min = Math.round(seconds / 60);
  if (min < 1) return '1분 미만';
  if (min < 60) return `${min}분`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${h}시간 ${rest}분` : `${h}시간`;
}

export function formatPercent(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

export function formatNumber(n: number): string {
  return n.toLocaleString('ko-KR');
}

// ---------------------------------------------------------------- heatmap

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

export interface HeatCell {
  key: DayKey;
  xp: number;
  /** English / Japanese XP that day */
  en: boolean;
  ja: boolean;
  /** covered by a streak protection or a repair */
  frozen: boolean;
  qualified: boolean;
  today: boolean;
  future: boolean;
  level: HeatLevel;
}

export interface HeatWeek {
  monday: DayKey;
  /** "12월" when this column starts a new month (null otherwise) */
  month: string | null;
  cells: HeatCell[];
}

/** Cell intensity by day XP relative to the daily goal (4 = goal met). */
export function heatLevel(xp: number, goal: number): HeatLevel {
  if (xp <= 0) return 0;
  const r = xp / Math.max(1, goal);
  if (r >= 1) return 4;
  if (r >= 0.6) return 3;
  if (r >= 0.3) return 2;
  return 1;
}

const monthOf = (key: DayKey) => Number(key.slice(5, 7));

/** `weeks` Monday–Sunday columns ending with the week of `today` (oldest first). */
export function heatmapWeeks(
  days: Record<DayKey, DayStats>,
  frozenDays: DayKey[],
  today: DayKey,
  goal: number,
  weeks = 12,
): HeatWeek[] {
  const frozen = new Set(frozenDays);
  const first = addDays(weekStart(today), -7 * (weeks - 1));
  const out: HeatWeek[] = [];
  for (let w = 0; w < weeks; w++) {
    const monday = addDays(first, 7 * w);
    const cells: HeatCell[] = [];
    for (let i = 0; i < 7; i++) {
      const key = addDays(monday, i);
      const d = days[key];
      const xp = d ? dayXp(d) : 0;
      cells.push({
        key,
        xp,
        en: (d?.xp.en ?? 0) > 0,
        ja: (d?.xp.ja ?? 0) > 0,
        frozen: frozen.has(key),
        qualified: !!d?.qualified,
        today: key === today,
        future: diffDays(today, key) > 0,
        level: heatLevel(xp, goal),
      });
    }
    out.push({ monday, month: null, cells });
  }
  // month labels: where the month changes; the first column only if the second keeps its month
  for (let w = 0; w < out.length; w++) {
    const m = monthOf(out[w].monday);
    if (w === 0) {
      if (out.length === 1 || monthOf(out[1].monday) === m) out[w].month = `${m}월`;
    } else if (monthOf(out[w - 1].monday) !== m) out[w].month = `${m}월`;
  }
  return out;
}

// ---------------------------------------------------------------- cards

export interface LangCardStats {
  /** cards in spaced repetition (not hidden as "이미 알아요") */
  total: number;
  /** stability ≥ 21 days (장기 기억) */
  mature: number;
  /** suspended leeches (약점 카드) */
  leech: number;
}

export function langCardStats(cards: Record<string, CardState>, lang: Lang): LangCardStats {
  let total = 0;
  let mature = 0;
  let leech = 0;
  for (const c of Object.values(cards)) {
    if (c.lang !== lang || c.hidden) continue;
    total++;
    if (c.ss === 3) leech++;
    if (c.s >= 21) mature++;
  }
  return { total, mature, leech };
}

/** Review cards (not new, not suspended, not hidden) due before now + `days`, overdue included. */
export function dueWithin(cards: Record<string, CardState>, now: number, days: number): number {
  const end = now + days * DAY_MS;
  let n = 0;
  for (const c of Object.values(cards)) if (c.st !== 0 && c.ss !== 3 && !c.hidden && c.due < end) n++;
  return n;
}

// ---------------------------------------------------------------- days

/** Sum of a per-language DayStats field over the given days. */
export function sumDays(days: Record<DayKey, DayStats>, keys: DayKey[], pick: (d: DayStats) => PerLang): PerLang {
  const out = { en: 0, ja: 0 };
  for (const k of keys) {
    const d = days[k];
    if (!d) continue;
    const v = pick(d);
    out.en += v.en || 0;
    out.ja += v.ja || 0;
  }
  return out;
}

/** Day keys from `from` to `to` inclusive (empty when to < from). */
export function dayRange(from: DayKey, to: DayKey): DayKey[] {
  const n = diffDays(from, to);
  return n < 0 ? [] : Array.from({ length: n + 1 }, (_, i) => addDays(from, i));
}

/**
 * Length of the study run ending at `key`: qualified days counted backwards; days covered by a
 * protection or repair keep the run going without adding to it (the streak rule in lib/gamify).
 */
export function runEndingAt(days: Record<DayKey, DayStats>, frozen: ReadonlySet<DayKey>, key: DayKey, limit = 3660): number {
  let n = 0;
  let k = key;
  for (let i = 0; i < limit; i++, k = addDays(k, -1)) {
    if (days[k]?.qualified) n++;
    else if (!frozen.has(k)) break;
  }
  return n;
}

// ---------------------------------------------------------------- weekly report

export interface WeekDay {
  key: DayKey;
  en: boolean;
  ja: boolean;
  qualified: boolean;
  frozen: boolean;
  xp: number;
}

export interface WeekSummary {
  monday: DayKey;
  sunday: DayKey;
  days: WeekDay[];
  /** days with a qualifying activity (streak days) */
  studied: number;
  /** days with XP in both languages */
  bothDays: number;
  xp: PerLang;
  seconds: PerLang;
  reviews: PerLang;
  newItems: PerLang;
  /** mistakes recorded that week, and how many of those are cleared by now */
  mistakesMade: number;
  mistakesFixed: number;
  /** longest study run reached during the week (may extend into earlier weeks) */
  bestRun: number;
}

export function weekSummary(stats: Stats, mistakes: MistakeEntry[], monday: DayKey): WeekSummary {
  const frozen = new Set(stats.streak.frozenDays);
  const keys = dayRange(monday, addDays(monday, 6));
  const days: WeekDay[] = keys.map((key) => {
    const d = stats.days[key];
    return {
      key,
      en: (d?.xp.en ?? 0) > 0,
      ja: (d?.xp.ja ?? 0) > 0,
      qualified: !!d?.qualified,
      frozen: frozen.has(key),
      xp: d ? dayXp(d) : 0,
    };
  });
  let bestRun = 0;
  for (const d of days) if (d.qualified) bestRun = Math.max(bestRun, runEndingAt(stats.days, frozen, d.key));
  const from = dayStartMs(monday);
  const to = dayStartMs(addDays(monday, 7));
  const made = mistakes.filter((m) => m.at >= from && m.at < to);
  return {
    monday,
    sunday: keys[6],
    days,
    studied: days.filter((d) => d.qualified).length,
    bothDays: days.filter((d) => d.en && d.ja).length,
    xp: sumDays(stats.days, keys, (d) => d.xp),
    seconds: sumDays(stats.days, keys, (d) => d.seconds),
    reviews: sumDays(stats.days, keys, (d) => d.reviews),
    newItems: sumDays(stats.days, keys, (d) => d.newItems),
    mistakesMade: made.length,
    mistakesFixed: made.filter((m) => m.cleared).length,
    bestRun,
  };
}

/** The Monday of the last complete Monday–Sunday week before `today`. */
export function previousWeekMonday(today: DayKey): DayKey {
  return addDays(weekStart(today), -7);
}

export interface Retention {
  n: number;
  rate: number | null;
}

const enough = (r: Retention, min: number): r is { n: number; rate: number } => r.rate !== null && r.n >= min;

/** One calm, encouraging line for the weekly report (positive comparisons only). */
export function weekHeadline(w: WeekSummary, retention: Retention, prev?: WeekSummary): string {
  const totalXp = w.xp.en + w.xp.ja;
  if (w.studied === 0) {
    return totalXp > 0
      ? '지난주에는 가볍게 공부했어요. 이번 주에는 한 레슨부터 차근차근 이어 가 봐요.'
      : '지난주는 쉬어 갔어요. 이번 주에 가볍게 한 레슨부터 다시 시작해 봐요.';
  }
  if (w.bothDays === 7) return '7일 내내 두 언어를 함께 공부했어요. 정말 멋진 한 주였어요!';
  if (w.studied === 7) return '일주일 내내 공부했어요. 습관이 단단하게 자리 잡고 있어요.';
  if (prev && prev.studied > 0 && w.studied > prev.studied)
    return `그 전 주보다 ${w.studied - prev.studied}일 더 공부했어요. 좋은 흐름이에요.`;
  if (enough(retention, MIN_WEEK_RETENTION_N) && retention.rate >= 0.88)
    return `복습 기억률이 ${formatPercent(retention.rate)}예요. 복습이 잘 자리 잡고 있어요.`;
  if (w.studied >= 5) return `${w.studied}일 공부했어요. 꾸준함이 실력으로 쌓이고 있어요.`;
  if (w.bothDays >= 3) return `두 언어를 ${w.bothDays}일 함께 공부했어요. 균형이 좋아요.`;
  if (w.studied >= 3) return `${w.studied}일 공부했어요. 이 리듬이면 충분히 늘어요.`;
  return `${w.studied}일 공부했어요. 짧게라도 이어 가는 게 가장 큰 힘이에요.`;
}

/** Up to two practical suggestions for the coming week (research §5 "one suggestion" rules). */
export function weekTips(
  w: WeekSummary,
  retention: Retention,
  opts: { tier: GoalTier; duePerDay: number },
): string[] {
  const tips: string[] = [];
  const budget = TIERS[opts.tier].budget;
  if (enough(retention, MIN_WEEK_RETENTION_N) && retention.rate < 0.85)
    tips.push('기억률이 85%보다 낮았어요. 이번 주는 새 항목을 조금 줄이고 복습에 집중하면 좋아요.');
  if (opts.duePerDay > budget)
    tips.push(`이번 주는 복습이 하루 약 ${formatNumber(opts.duePerDay)}개로 많아요. 새 레슨은 복습을 끝낸 뒤에 해 봐요.`);
  if (w.studied > 0 && w.bothDays === 0) tips.push('하루에 두 언어를 함께 해 보세요. 두 언어 보너스 +15 XP가 있어요.');
  if (w.studied > 0 && w.studied <= 2 && opts.tier !== 'light')
    tips.push("바쁜 주에는 하루 목표를 '가볍게'로 바꿔도 괜찮아요. 연속 기록은 레슨 하나로도 이어져요.");
  if (enough(retention, MIN_WEEK_RETENTION_N) && retention.rate > 0.96 && opts.duePerDay <= budget && opts.tier !== 'intense')
    tips.push('기억률이 아주 높아요. 여유가 있다면 하루 목표를 한 단계 올려도 좋아요.');
  return tips.slice(0, 2);
}
