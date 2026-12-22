// Holiday season helpers for the "크리스마스 에디션" skin (pure, unit-tested; no React, no store).
//
// - The season runs Dec 1 – Jan 6 inclusive by STUDY DAY (Asia/Seoul, 04:00 rollover — lib/dates.ts),
//   so the skin never flips at midnight in the middle of a late session.
// - Holiday greetings (Dec 24, Dec 25, Dec 31, Jan 1) follow the KST CALENDAR date (midnight), the way
//   people say them: "새해 복 많이 받으세요" already at 00:30 on Jan 1.
//
// Skin rules (settings.skin / settings.skinAsked, both optional — see SkinSettings):
// - an explicit choice wins; with none, christmas inside the season and default outside (resolveSkin);
// - the first open inside a season stores skin:'christmas' (seasonOpenPatch), so the skin stays on after
//   the season until the learner answers the one-time question "기본으로 돌아갈까요?" (shouldAskSeasonEnd
//   → seasonEndPatch). Going back clears the choice (automatic again), so next December the Christmas
//   skin comes back by itself; keeping it stores christmas and asks again only after the next season.
import type { DayKey } from '../types/state';
import { dayKey } from './dates';

export type Skin = 'default' | 'christmas';

export const SKINS: readonly Skin[] = ['default', 'christmas'];

export const SKIN_LABEL: Record<Skin, string> = { default: '기본', christmas: '크리스마스 에디션' };

/** Settings fields this module reads (add both to Settings as optional; absent = automatic). */
export interface SkinSettings {
  /** explicit skin (설정 picker or the season-end answer); absent = follow the season */
  skin?: Skin;
  /** season key ("2026-27") whose end question was answered: asked at most once per season */
  skinAsked?: string;
}

/** Copy for the one-time question after the season (SPEC §5 tone: calm, no pressure). */
export const SEASON_END_COPY = {
  title: '크리스마스 시즌이 끝났어요',
  body: '기본 화면으로 돌아갈까요? 설정 › 화면에서 언제든 다시 바꿀 수 있어요.',
  back: '기본으로 돌아가기',
  keep: '크리스마스 계속 쓰기',
} as const;

const H = 3_600_000;

function ymd(key: DayKey): [number, number, number] {
  const [y, m, d] = key.split('-').map(Number);
  return [y, m, d];
}

export function isSkin(v: unknown): v is Skin {
  return v === 'default' || v === 'christmas';
}

/** Dec 1 – Jan 6 inclusive, by study day (KST, 04:00 rollover). */
export function isHolidaySeason(now: number | Date = Date.now()): boolean {
  const [, m, d] = ymd(dayKey(now));
  return m === 12 || (m === 1 && d <= 6);
}

/**
 * Key of the season containing `now` ("2026-27" = Dec 2026 – Jan 2027); outside a season, the key of
 * the most recent season (the one that ended last), e.g. Feb 2027 and Nov 30 2027 → "2026-27".
 */
export function seasonKey(now: number | Date = Date.now()): string {
  const [y, m] = ymd(dayKey(now));
  const start = m === 12 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/** First and last study day of a season key ("2026-27" → 2026-12-01 … 2027-01-06). */
export function seasonRange(key: string): { start: DayKey; end: DayKey } {
  const y = Number(key.slice(0, 4));
  return { start: `${y}-12-01`, end: `${y + 1}-01-06` };
}

/** The skin to show: an explicit choice wins; otherwise christmas inside the season, default outside. */
export function resolveSkin(settings: SkinSettings | undefined, now: number | Date = Date.now()): Skin {
  const s = settings?.skin;
  if (isSkin(s)) return s;
  return isHolidaySeason(now) ? 'christmas' : 'default';
}

/**
 * First open inside a season with no explicit choice → store christmas, so the post-season question
 * can be asked (and the skin does not vanish silently on Jan 7). Call after hydrate and whenever the
 * app becomes visible again; apply with setSettings(patch). null = nothing to store.
 */
export function seasonOpenPatch(settings: SkinSettings | undefined, now: number | Date = Date.now()): SkinSettings | null {
  if (isSkin(settings?.skin) || !isHolidaySeason(now)) return null;
  return { skin: 'christmas' };
}

/** After a season, once: the christmas skin is still on and this season's question is unanswered. */
export function shouldAskSeasonEnd(settings: SkinSettings | undefined, now: number | Date = Date.now()): boolean {
  if (isHolidaySeason(now) || settings?.skin !== 'christmas') return false;
  return settings.skinAsked !== seasonKey(now);
}

/**
 * Answer to the season-end question (dismissing the sheet counts as keep: it is asked only once).
 * Back → automatic again (default now, christmas again next December); keep → christmas stays.
 */
export function seasonEndPatch(keep: boolean, now: number | Date = Date.now()): SkinSettings {
  return { skin: keep ? 'christmas' : undefined, skinAsked: seasonKey(now) };
}

/**
 * Settings patch for a skin picked in 설정. Outside the season the pick also answers the season-end
 * question (an off-season choice is never questioned right away); inside it, keeping christmas still
 * gets the one question after the season.
 */
export function skinChoicePatch(skin: Skin, now: number | Date = Date.now()): SkinSettings {
  return isHolidaySeason(now) ? { skin } : { skin, skinAsked: seasonKey(now) };
}

/** For migrate(): both keys present (undefined when missing or invalid) so a bad value is overwritten. */
export function sanitizeSkinSettings(raw: unknown): SkinSettings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    skin: isSkin(o.skin) ? o.skin : undefined,
    skinAsked: typeof o.skinAsked === 'string' && /^\d{4}-\d{2}$/.test(o.skinAsked) ? o.skinAsked : undefined,
  };
}

// ---------------------------------------------------------------- holidays (KST calendar date)

export type Holiday = 'christmas-eve' | 'christmas' | 'new-years-eve' | 'new-year';

export const HOLIDAY_GREETING: Record<Holiday, string> = {
  'christmas-eve': '즐거운 크리스마스 이브 보내세요!',
  christmas: '메리 크리스마스!',
  'new-years-eve': '올 한 해도 정말 수고 많았어요!',
  'new-year': '새해 복 많이 받으세요!',
};

/** Holiday of the KST calendar date (midnight, not the 04:00 study-day rollover), else null. */
export function holidayOf(now: number | Date = Date.now()): Holiday | null {
  const d = new Date(+now + 9 * H);
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  if (m === 12 && day === 24) return 'christmas-eve';
  if (m === 12 && day === 25) return 'christmas';
  if (m === 12 && day === 31) return 'new-years-eve';
  if (m === 1 && day === 1) return 'new-year';
  return null;
}

/** Korean greeting for Dec 24 / Dec 25 / Dec 31 / Jan 1 (KST calendar date), else null. */
export function holidayGreeting(now: number | Date = Date.now()): string | null {
  const h = holidayOf(now);
  return h ? HOLIDAY_GREETING[h] : null;
}
