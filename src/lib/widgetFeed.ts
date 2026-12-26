// What the iPhone widget is told (docs/SPEC.md §3.22): the streak, which of the last six weeks' days were
// studied, the cat's stage and the skin. Nothing else leaves the phone: no name, no XP, no profile, no content.
// The widget works out "오늘 완료" / "오늘 하면 N일째" / a lost streak by itself from these facts and the
// 04:00 rollover (lib/dates.ts), so a feed never goes stale while nothing is studied. Pure, unit-tested.
import type { DayKey, PersistedState } from '../types/state';
import type { PetStage } from '../pet/pet';
import { shownStage } from '../petui/model';
import { dayKey, lastDays } from './dates';
import { resolveSkin } from './season';

/** Six weeks: the largest calendar of the widget. */
export const FEED_DAYS = 42;

export interface WidgetFeed {
  v: 1;
  /** study day it was made on = the last character of `log` */
  day: DayKey;
  /** streak as of `last` */
  n: number;
  best: number;
  /** last study day; '' before the first one */
  last: DayKey | '';
  /** protections in hand */
  fr: number;
  /** FEED_DAYS study days ending at `day`: 1 studied · 2 bridged by a protection (or a repair) · 0 neither */
  log: string;
  pet: PetStage;
  /** d 기본 · x 크리스마스 에디션 */
  skin: 'd' | 'x';
}

/** What an unlinked phone leaves behind: the widget goes back to "앱과 연결 전". */
export const EMPTY_FEED = { v: 0 } as const;

const count = (n: number) => Math.min(9999, Math.max(0, Math.floor(Number.isFinite(n) ? n : 0)));

export function buildFeed(state: Pick<PersistedState, 'stats' | 'settings' | 'pet'>, now: number = Date.now()): WidgetFeed {
  const { days, streak, totalXp } = state.stats;
  const day = dayKey(now);
  const frozen = new Set(streak.frozenDays);
  return {
    v: 1,
    day,
    n: count(streak.current),
    best: count(Math.max(streak.longest, streak.current)),
    last: streak.lastDay ?? '',
    fr: count(streak.freezes),
    log: lastDays(FEED_DAYS, day)
      .map((d) => (days[d]?.qualified ? '1' : frozen.has(d) ? '2' : '0'))
      .join(''),
    pet: shownStage(state.pet, totalXp),
    skin: resolveSkin(state.settings, now) === 'christmas' ? 'x' : 'd',
  };
}
