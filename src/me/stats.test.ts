import { describe, expect, it } from 'vitest';
import type { CardState, DayStats, MistakeEntry, Stats } from '../types/state';
import { emptyDay, emptyStats } from '../lib/gamify';
import {
  dayRange,
  dayStartMs,
  dueWithin,
  formatMinutes,
  kstClock,
  heatLevel,
  heatmapWeeks,
  langCardStats,
  previousWeekMonday,
  runEndingAt,
  weekHeadline,
  weekSummary,
  weekTips,
  type WeekSummary,
} from './stats';

const T = (iso: string) => Date.parse(iso);

function day(p: { en?: number; ja?: number; q?: boolean; sec?: [number, number]; rev?: [number, number]; neu?: [number, number] } = {}): DayStats {
  return {
    ...emptyDay(),
    xp: { en: p.en ?? 0, ja: p.ja ?? 0 },
    qualified: p.q ?? ((p.en ?? 0) + (p.ja ?? 0) > 0),
    seconds: { en: p.sec?.[0] ?? 0, ja: p.sec?.[1] ?? 0 },
    reviews: { en: p.rev?.[0] ?? 0, ja: p.rev?.[1] ?? 0 },
    newItems: { en: p.neu?.[0] ?? 0, ja: p.neu?.[1] ?? 0 },
  };
}

function card(p: Partial<CardState>): CardState {
  return { lang: 'en', k: 'word', m: 7, s: 1, sf: 1, d: 5, st: 2, ss: 2, due: 0, lr: 0, sd: 1, ls: 0, r: 1, l: 0, intro: 0, ...p };
}

describe('dates', () => {
  it('says the clock in Korea, and the date when it is not today', () => {
    const now = T('2026-12-26T15:30:00+09:00');
    expect(kstClock(T('2026-12-26T00:05:00+09:00'), now)).toBe('오늘 00:05');
    expect(kstClock(T('2026-12-25T23:59:00+09:00'), now)).toBe('12월 25일 23:59');
    expect(kstClock(T('2027-01-01T09:00:00+09:00'), now)).toBe('1월 1일 09:00');
  });

  it('maps a study day to its 04:00 KST start in any time zone', () => {
    expect(dayStartMs('2026-12-21')).toBe(T('2026-12-21T04:00:00+09:00'));
    expect(dayStartMs('2027-01-01')).toBe(T('2027-01-01T04:00:00+09:00'));
  });

  it('builds inclusive day ranges and finds last week', () => {
    expect(dayRange('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(dayRange('2026-12-22', '2026-12-21')).toEqual([]);
    expect(previousWeekMonday('2026-12-22')).toBe('2026-12-14');
    expect(previousWeekMonday('2026-12-21')).toBe('2026-12-14');
    expect(previousWeekMonday('2026-12-27')).toBe('2026-12-14');
  });

  it('formats minutes calmly', () => {
    expect(formatMinutes(0)).toBe('0분');
    expect(formatMinutes(20)).toBe('1분 미만');
    expect(formatMinutes(150)).toBe('3분');
    expect(formatMinutes(3600)).toBe('1시간');
    expect(formatMinutes(3900)).toBe('1시간 5분');
  });
});

describe('heatmap', () => {
  it('scales intensity by the daily goal', () => {
    expect(heatLevel(0, 120)).toBe(0);
    expect(heatLevel(10, 120)).toBe(1);
    expect(heatLevel(40, 120)).toBe(2);
    expect(heatLevel(80, 120)).toBe(3);
    expect(heatLevel(120, 120)).toBe(4);
    expect(heatLevel(500, 0)).toBe(4);
  });

  it('lays out 12 Monday–Sunday columns ending with this week', () => {
    const days = { '2026-12-21': day({ en: 40, ja: 0 }), '2026-12-20': day({ en: 10, ja: 130 }) };
    const weeks = heatmapWeeks(days, ['2026-12-19'], '2026-12-22', 120);
    expect(weeks).toHaveLength(12);
    expect(weeks[0].monday).toBe('2026-10-05');
    expect(weeks[11].monday).toBe('2026-12-21');
    expect(weeks.every((w) => w.cells.length === 7)).toBe(true);
    const last = weeks[11].cells;
    expect(last[0]).toMatchObject({ key: '2026-12-21', en: true, ja: false, level: 2, today: false, future: false });
    expect(last[1]).toMatchObject({ key: '2026-12-22', today: true, future: false, level: 0 });
    expect(last[2].future).toBe(true);
    const prev = weeks[10].cells;
    expect(prev[6]).toMatchObject({ key: '2026-12-20', en: true, ja: true, level: 4, qualified: true });
    expect(prev[5]).toMatchObject({ key: '2026-12-19', frozen: true, level: 0 });
    expect(weeks.map((w) => w.month)).toEqual(['10월', null, null, null, '11월', null, null, null, null, '12월', null, null]);
  });

  it('skips the first month label when the next column starts a new month', () => {
    const weeks = heatmapWeeks({}, [], '2026-12-22', 120, 4); // Mondays 11-30, 12-07, 12-14, 12-21
    expect(weeks.map((w) => w.month)).toEqual([null, '12월', null, null]);
  });
});

describe('cards', () => {
  it('counts cards per language without hidden ones', () => {
    const cards = {
      a: card({ s: 30 }),
      b: card({ s: 3 }),
      c: card({ s: 40, hidden: true }),
      d: card({ ss: 3, s: 2 }),
      e: card({ lang: 'ja', s: 25 }),
    };
    expect(langCardStats(cards, 'en')).toEqual({ total: 3, mature: 1, leech: 1 });
    expect(langCardStats(cards, 'ja')).toEqual({ total: 1, mature: 1, leech: 0 });
  });

  it('counts reviews due within a window (overdue included, new/suspended/hidden excluded)', () => {
    const now = T('2026-12-22T09:00:00+09:00');
    const cards = {
      a: card({ due: now - 1000 }),
      b: card({ due: now + 3 * 86_400_000 }),
      c: card({ due: now + 9 * 86_400_000 }),
      d: card({ due: now, st: 0 }),
      e: card({ due: now, ss: 3 }),
      f: card({ due: now, hidden: true }),
    };
    expect(dueWithin(cards, now, 7)).toBe(2);
  });
});

describe('weekly report', () => {
  function stats(days: Record<string, DayStats>, frozenDays: string[] = []): Stats {
    const s = emptyStats();
    return { ...s, days, streak: { ...s.streak, frozenDays } };
  }

  it('bridges protected days without counting them', () => {
    const days = { '2026-12-10': day({ en: 5 }), '2026-12-12': day({ ja: 5 }), '2026-12-13': day({ ja: 5 }) };
    expect(runEndingAt(days, new Set(['2026-12-11']), '2026-12-13')).toBe(3);
    expect(runEndingAt(days, new Set(), '2026-12-13')).toBe(2);
    expect(runEndingAt(days, new Set(), '2026-12-14')).toBe(0);
  });

  it('summarises last week per language', () => {
    const days: Record<string, DayStats> = {
      '2026-12-12': day({ en: 10 }),
      '2026-12-13': day({ en: 10 }),
      '2026-12-14': day({ en: 40, ja: 30, sec: [300, 240], rev: [20, 10], neu: [4, 5] }),
      '2026-12-15': day({ en: 20, sec: [120, 0], rev: [12, 0] }),
      '2026-12-17': day({ ja: 50, sec: [0, 600], neu: [0, 5] }),
      '2026-12-18': day({ ja: 5, q: false }),
      '2026-12-21': day({ en: 99 }),
    };
    const mistakes: MistakeEntry[] = [
      { key: 'a', lang: 'en', prompt: '', given: '', expected: '', at: T('2026-12-14T08:00:00+09:00'), cleared: true },
      { key: 'b', lang: 'ja', prompt: '', given: '', expected: '', at: T('2026-12-20T23:00:00+09:00') },
      { key: 'c', lang: 'ja', prompt: '', given: '', expected: '', at: T('2026-12-21T03:59:00+09:00') }, // still Sunday's study day
      { key: 'd', lang: 'ja', prompt: '', given: '', expected: '', at: T('2026-12-21T04:00:00+09:00') }, // Monday
    ];
    const w = weekSummary(stats(days, ['2026-12-16']), mistakes, '2026-12-14');
    expect(w.sunday).toBe('2026-12-20');
    expect(w.studied).toBe(3);
    expect(w.bothDays).toBe(1);
    expect(w.xp).toEqual({ en: 60, ja: 85 });
    expect(w.seconds).toEqual({ en: 420, ja: 840 });
    expect(w.reviews).toEqual({ en: 32, ja: 10 });
    expect(w.newItems).toEqual({ en: 4, ja: 10 });
    expect(w.mistakesMade).toBe(3);
    expect(w.mistakesFixed).toBe(1);
    // 12-12, 12-13, 12-14, 12-15, (12-16 protected), 12-17 → 5 study days in one run
    expect(w.bestRun).toBe(5);
    expect(w.days.map((d) => d.qualified)).toEqual([true, true, false, true, false, false, false]);
  });

  const base = (p: Partial<WeekSummary>): WeekSummary => ({
    monday: '2026-12-14',
    sunday: '2026-12-20',
    days: [],
    studied: 0,
    bothDays: 0,
    xp: { en: 0, ja: 0 },
    seconds: { en: 0, ja: 0 },
    reviews: { en: 0, ja: 0 },
    newItems: { en: 0, ja: 0 },
    mistakesMade: 0,
    mistakesFixed: 0,
    bestRun: 0,
    ...p,
  });
  const none = { n: 0, rate: null };

  it('chooses an encouraging line without loss framing', () => {
    expect(weekHeadline(base({}), none)).toContain('쉬어 갔어요');
    expect(weekHeadline(base({ studied: 7, bothDays: 7, xp: { en: 1, ja: 1 } }), none)).toContain('7일 내내 두 언어');
    expect(weekHeadline(base({ studied: 7, bothDays: 2 }), none)).toContain('일주일 내내');
    expect(weekHeadline(base({ studied: 4 }), none, base({ studied: 2 }))).toBe('그 전 주보다 2일 더 공부했어요. 좋은 흐름이에요.');
    // fewer days than the week before: no comparison at all
    expect(weekHeadline(base({ studied: 2 }), none, base({ studied: 5 }))).not.toContain('그 전 주');
    expect(weekHeadline(base({ studied: 3 }), { n: 30, rate: 0.92 })).toContain('92%');
    expect(weekHeadline(base({ studied: 1 }), none)).toContain('1일 공부했어요');
    for (const line of [weekHeadline(base({}), none), weekHeadline(base({ studied: 1 }), none)]) {
      expect(line).not.toMatch(/잃|실망|포기|아쉽/);
    }
  });

  it('suggests at most two calm tips', () => {
    const low = weekTips(base({ studied: 2, bothDays: 0 }), { n: 40, rate: 0.8 }, { tier: 'steady', duePerDay: 200 });
    expect(low).toHaveLength(2);
    expect(low[0]).toContain('85%');
    expect(low[1]).toContain('하루 약 200개');
    expect(weekTips(base({ studied: 5, bothDays: 3 }), { n: 40, rate: 0.9 }, { tier: 'steady', duePerDay: 30 })).toEqual([]);
    expect(weekTips(base({ studied: 5, bothDays: 3 }), { n: 40, rate: 0.98 }, { tier: 'steady', duePerDay: 30 })[0]).toContain('한 단계');
    expect(weekTips(base({ studied: 1 }), none, { tier: 'light', duePerDay: 0 }).join(' ')).not.toContain('가볍게');
  });
});
