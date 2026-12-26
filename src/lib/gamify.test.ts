import { describe, expect, it } from 'vitest';
import { applyRepair, emptyDay, emptyStats, levelFor, liveStreak, repairOpen, touchStreak } from './gamify';
import { addDays, dayKey, diffDays, nextRollover, weekStart } from './dates';
import type { DayStats, Streak } from '../types/state';

const q = (): DayStats => ({ ...emptyDay(), qualified: true });

describe('study days', () => {
  it('rolls over at 04:00 KST regardless of device time zone', () => {
    expect(dayKey(Date.parse('2026-12-24T03:59:00+09:00'))).toBe('2026-12-23');
    expect(dayKey(Date.parse('2026-12-24T04:00:00+09:00'))).toBe('2026-12-24');
    expect(nextRollover(Date.parse('2026-12-23T23:00:00+09:00'))).toBe(Date.parse('2026-12-24T04:00:00+09:00'));
    expect(diffDays('2026-12-31', '2027-01-01')).toBe(1);
    expect(weekStart('2026-12-27')).toBe('2026-12-21'); // Sunday → Monday
  });
});

describe('streak', () => {
  it('starts, extends and ignores repeats', () => {
    let s = emptyStats().streak;
    ({ streak: s } = touchStreak(s, {}, '2026-12-21'));
    expect(s.current).toBe(1);
    expect(s.freezes).toBe(1);
    ({ streak: s } = touchStreak(s, {}, '2026-12-22'));
    ({ streak: s } = touchStreak(s, {}, '2026-12-22'));
    expect(s.current).toBe(2);
  });

  it('bridges a missed day with a protection, keeps but does not grow the streak', () => {
    const s0: Streak = { ...emptyStats().streak, current: 5, longest: 5, lastDay: '2026-12-20', freezes: 1 };
    const { streak, events } = touchStreak(s0, {}, '2026-12-22');
    expect(streak.current).toBe(6);
    expect(streak.freezes).toBe(0);
    expect(streak.frozenDays).toContain('2026-12-21');
    expect(events.map((e) => e.type)).toContain('freeze-used');
  });

  it('earns a protection for a week with 5 study days (max 2)', () => {
    const days: Record<string, DayStats> = {};
    for (let i = 0; i < 5; i++) days[addDays('2026-12-14', i)] = q();
    days['2026-12-19'] = q();
    const s0: Streak = { ...emptyStats().streak, current: 6, longest: 6, lastDay: '2026-12-19', freezes: 0, weekChecked: '2026-12-07' };
    // Sunday missed: the protection earned for the week of Dec 14 covers it right away
    const { streak, events } = touchStreak(s0, days, '2026-12-21');
    expect(events.map((e) => e.type)).toEqual(['freeze-earned', 'freeze-used', 'streak-extended']);
    expect(streak.current).toBe(7);
    expect(streak.freezes).toBe(0);
    expect(streak.weekChecked).toBe('2026-12-14');
    const capped = touchStreak({ ...s0, freezes: 2, lastDay: '2026-12-20' }, days, '2026-12-21').streak;
    expect(capped.freezes).toBe(2);
  });

  it('breaks, then repairs within 2 days', () => {
    const s0: Streak = { ...emptyStats().streak, current: 12, longest: 12, lastDay: '2026-12-18', freezes: 0, weekChecked: '2026-12-14' };
    const days = { '2026-12-18': q() };
    let { streak } = touchStreak(s0, days, '2026-12-22');
    expect(streak.current).toBe(1);
    expect(streak.broken).toEqual({ value: 12, on: '2026-12-22' });
    expect(repairOpen(streak, '2026-12-23')).toBe(true);
    expect(repairOpen(streak, '2026-12-25')).toBe(false);
    ({ streak } = applyRepair(streak, '2026-12-22', days));
    expect(streak.current).toBe(13);
    expect(streak.frozenDays).toEqual(['2026-12-19', '2026-12-20', '2026-12-21']); // the calendar has no hole, and no mark before the last study day
    expect(streak.broken).toBeUndefined();
    expect(repairOpen({ ...streak, broken: { value: 3, on: '2026-12-30' } }, '2026-12-30')).toBe(false); // cooldown
  });

  it('shows the live streak', () => {
    const s: Streak = { ...emptyStats().streak, current: 4, longest: 4, lastDay: '2026-12-21', freezes: 1 };
    expect(liveStreak(s, '2026-12-21', {})).toEqual({ current: 4, doneToday: true, atRisk: false, freezes: 1 });
    expect(liveStreak(s, '2026-12-22', {})).toEqual({ current: 4, doneToday: false, atRisk: true, freezes: 1 });
    expect(liveStreak(s, '2026-12-23', {})).toEqual({ current: 4, doneToday: false, atRisk: true, freezes: 0 }); // the missed day needs it
    expect(liveStreak(s, '2026-12-25', {})).toEqual({ current: 0, doneToday: false, atRisk: false, freezes: 1 });
  });

  it('offers no protection that a missed day has used up: after the next activity as many are left', () => {
    for (const freezes of [0, 1, 2])
      for (let gap = 1; gap <= 4; gap++) {
        const s: Streak = { ...emptyStats().streak, current: 4, longest: 4, lastDay: '2026-12-07', freezes, weekChecked: '2026-11-30' };
        const today = `2026-12-${String(7 + gap).padStart(2, '0')}`; // within one week: none is added meanwhile
        const live = liveStreak(s, today, {});
        expect({ gap, freezes: live.freezes }).toEqual({ gap, freezes: touchStreak(s, {}, today).streak.freezes });
        expect({ gap, n: live.current + 1 }).toEqual({ gap, n: touchStreak(s, {}, today).streak.current });
      }
  });

  it('promises no further day while the clock is set back', () => {
    const s: Streak = { ...emptyStats().streak, current: 10, longest: 10, lastDay: '2026-12-26', freezes: 1 };
    expect(liveStreak(s, '2026-12-25', {})).toMatchObject({ current: 10, doneToday: true, atRisk: false });
    expect(touchStreak(s, {}, '2026-12-25').streak.current).toBe(10);
  });

  it('never shows 0 for a streak that the next activity still bridges', () => {
    // no protection in hand, but five study days last week: touchStreak credits one before it bridges Monday
    const days: Record<string, DayStats> = {};
    for (const d of ['2026-12-14', '2026-12-15', '2026-12-17', '2026-12-18', '2026-12-20']) days[d] = q();
    const s: Streak = { ...emptyStats().streak, current: 9, longest: 9, lastDay: '2026-12-20', freezes: 0, weekChecked: '2026-12-07' };
    expect(liveStreak(s, '2026-12-22', days)).toEqual({ current: 9, doneToday: false, atRisk: true, freezes: 0 });
    expect(touchStreak(s, days, '2026-12-22').streak.current).toBe(10);
    expect(liveStreak(s, '2026-12-23', days).current).toBe(0); // two days missed, one protection
    expect(touchStreak(s, days, '2026-12-23').streak.current).toBe(1);
    delete days['2026-12-14'];
    expect(liveStreak(s, '2026-12-22', days).current).toBe(0); // four days earn none
    expect(s.freezes).toBe(0); // reading changes nothing
    expect(s.weekChecked).toBe('2026-12-07');
  });
});

describe('levels', () => {
  it('follows 50·n·(n−1)', () => {
    expect(levelFor(0).level).toBe(1);
    expect(levelFor(99).level).toBe(1);
    expect(levelFor(100).level).toBe(2);
    expect(levelFor(4500).level).toBe(10);
    expect(levelFor(4500).title).toBe('여행 회화러');
  });
});
