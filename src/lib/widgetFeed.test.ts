import { describe, expect, it } from 'vitest';
import type { DayStats, PersistedState } from '../types/state';
import { initialState } from '../state/store';
import { emptyDay, touchStreak } from './gamify';
import { addDays } from './dates';
import { buildFeed, FEED_DAYS } from './widgetFeed';

const at = (iso: string) => Date.parse(iso);
const NOON = at('2026-11-20T12:00:00+09:00');
const studied = (): DayStats => ({ ...emptyDay(), qualified: true, xp: { en: 10, ja: 10 } });

/** Studies on each of these days, as the app would record it. */
function after(days: string[], patch: Partial<PersistedState> = {}): PersistedState {
  const s = { ...initialState(), ...patch };
  for (const d of days) {
    s.stats.streak = touchStreak(s.stats.streak, s.stats.days, d).streak;
    s.stats.days[d] = studied();
    s.stats.totalXp += 20;
  }
  return s;
}

describe('buildFeed', () => {
  it('starts with nothing: no streak, an egg, one protection', () => {
    expect(buildFeed(initialState(), NOON)).toEqual({
      v: 1,
      day: '2026-11-20',
      n: 0,
      best: 0,
      last: '',
      fr: 1,
      log: '0'.repeat(FEED_DAYS),
      pet: 0,
      skin: 'd',
    });
  });

  it('marks the days of the last six weeks: studied, bridged, neither', () => {
    const s = after(['2026-11-15', '2026-11-16', '2026-11-18', '2026-11-19']); // the 17th is bridged by the protection
    const f = buildFeed(s, NOON);
    expect(f).toMatchObject({ n: 4, best: 4, last: '2026-11-19', fr: 0, day: '2026-11-20' });
    expect(f.log).toHaveLength(FEED_DAYS);
    expect(f.log.endsWith('0112110')).toBe(true); // … 14, 15, 16, 17, 18, 19, 20 November
    expect(f.log.slice(0, -7)).toBe('0'.repeat(FEED_DAYS - 7));
  });

  it('keeps the study day until 04:00 in Korea', () => {
    const s = after(['2026-11-19']);
    const night = buildFeed(s, at('2026-11-20T03:59:00+09:00'));
    expect(night.day).toBe('2026-11-19');
    expect(night.log.at(-1)).toBe('1');
    const morning = buildFeed(s, at('2026-11-20T04:00:00+09:00'));
    expect(morning.day).toBe('2026-11-20');
    expect(morning.log.slice(-2)).toBe('10');
  });

  it('says what was, not what it means today: the widget works that out', () => {
    const s = after(['2026-11-01', '2026-11-02', '2026-11-03']);
    expect(buildFeed(s, NOON)).toMatchObject({ n: 3, last: '2026-11-03' }); // long over, still the plain facts
    expect(addDays('2026-11-03', 17)).toBe('2026-11-20');
  });

  it('shows the cat that the learner has seen, and the skin on screen', () => {
    const s = after(['2026-11-19']);
    s.stats.totalXp = 1200; // grown to 어린이, but the celebration has not been shown yet
    s.pet = { name: '치즈', createdAt: 0, hatchedAt: 1, seenStage: 1 };
    expect(buildFeed(s, NOON).pet).toBe(1);
    s.pet = { ...s.pet, seenStage: 2 };
    expect(buildFeed(s, NOON).pet).toBe(2);
    expect(buildFeed(s, at('2026-12-20T12:00:00+09:00')).skin).toBe('x'); // in season without a choice
    s.settings.skin = 'default';
    expect(buildFeed(s, at('2026-12-20T12:00:00+09:00')).skin).toBe('d');
    s.settings.skin = 'christmas';
    expect(buildFeed(s, NOON).skin).toBe('x');
  });

  it('tells nothing about the learner', () => {
    const s = after(['2026-11-19']);
    s.pet = { name: '비밀이름', createdAt: 0, hatchedAt: 1, seenStage: 1 };
    s.settings.profile = { en: 'my own words', ja: '내 소개' };
    const json = JSON.stringify(buildFeed(s, NOON));
    expect(Object.keys(JSON.parse(json) as object).sort()).toEqual(['best', 'day', 'fr', 'last', 'log', 'n', 'pet', 'skin', 'v']);
    expect(json).not.toMatch(/비밀이름|my own words|소개/);
    expect(json.length).toBeLessThan(200);
  });

  it('survives damaged numbers', () => {
    const s = after(['2026-11-19']);
    s.stats.streak.current = Number.NaN;
    s.stats.streak.longest = -3;
    s.stats.streak.freezes = 1.5;
    expect(buildFeed(s, NOON)).toMatchObject({ n: 0, best: 0, fr: 1 });
  });
});
