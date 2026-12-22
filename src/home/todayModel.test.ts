import { describe, expect, it } from 'vitest';
import type { PlanBlock, PlanTask, TodayPlan } from '../engine/plan';
import type { CardState, DayStats, PersistedState } from '../types/state';
import { emptyDay } from '../lib/gamify';
import { initialState } from '../state/store';
import {
  backupReminder,
  confirmedHref,
  dimHint,
  firstStudyDay,
  greeting,
  isFreshStart,
  lessonIdOf,
  needsQuotaConfirm,
  nextSuggested,
  streakCaption,
  studiedLangs,
  weeklyReportCard,
} from './todayModel';

const card: CardState = { lang: 'ja', k: 'kana', m: 7, s: 1, sf: 1, d: 5, st: 2, ss: 2, due: 0, lr: 0, sd: 1, ls: 0, r: 1, l: 0, intro: 0 };

function day(patch: Partial<DayStats>): DayStats {
  return { ...emptyDay(), ...patch };
}

function state(patch: (s: PersistedState) => void = () => {}): PersistedState {
  const s = initialState();
  patch(s);
  return s;
}

function task(p: Partial<PlanTask>): PlanTask {
  return { key: 'x', lang: 'ja', kind: 'lesson', title: 't', subtitle: 's', href: '#/', done: false, suggested: false, ...p };
}

function block(p: Partial<PlanBlock>): PlanBlock {
  return { lang: 'ja', due: 0, budget: 0, backlog: false, catchUp: false, catchUpDays: 0, newOk: true, newLeft: 5, tasks: [], ...p };
}

const noStory = () => false;

describe('studiedLangs', () => {
  it('reads qualifying activity tags per language', () => {
    expect([...studiedLangs(day({ done: ['lesson:ja', 'review:ja'] }))]).toEqual(['ja']);
    expect(studiedLangs(day({ done: ['kana:ja', 'deck:en'] })).size).toBe(2);
    expect(studiedLangs(day({ done: ['ai:en', 'weird'] })).size).toBe(0);
    expect(studiedLangs(undefined).size).toBe(0);
  });
});

describe('first day and weekly report', () => {
  it('detects a fresh start', () => {
    expect(isFreshStart(state())).toBe(true);
    expect(isFreshStart(state((s) => (s.cards['kana-あ'] = card)))).toBe(false);
    expect(isFreshStart(state((s) => (s.progress.kana['kana-h01'] = 1)))).toBe(false);
  });

  it('finds the first study day', () => {
    expect(firstStudyDay({ '2026-12-20': day({ sessions: 1 }), '2026-12-18': day({}), '2026-12-19': day({ qualified: true }) })).toBe('2026-12-19');
    expect(firstStudyDay({})).toBeNull();
  });

  it('shows last week’s report until it is seen', () => {
    // 2026-12-21 is a Monday
    const s = state((x) => {
      x.stats.days['2026-12-15'] = day({ qualified: true, sessions: 2, xp: { en: 30, ja: 40 }, seconds: { en: 300, ja: 300 } });
      x.stats.days['2026-12-17'] = day({ sessions: 1, xp: { en: 10, ja: 0 } });
    });
    expect(weeklyReportCard(s, '2026-12-23')).toEqual({ monday: '2026-12-21', days: 2, xp: 80, minutes: 10 });
    s.progress.weeklySeen = '2026-12-21';
    expect(weeklyReportCard(s, '2026-12-23')).toBeNull();
    expect(weeklyReportCard(state(), '2026-12-23')).toBeNull();
  });
});

describe('backupReminder', () => {
  const at = (iso: string) => Date.parse(iso);
  it('stays quiet without data or when backups are recent', () => {
    expect(backupReminder(state(), '2026-12-22')).toBeNull();
    const s = state((x) => {
      x.cards['kana-あ'] = card;
      x.progress.lastBackupAt = at('2026-12-20T10:00:00+09:00');
    });
    expect(backupReminder(s, '2026-12-22')).toBeNull();
  });

  it('reminds when the last backup is older than the setting', () => {
    const s = state((x) => {
      x.cards['kana-あ'] = card;
      x.progress.lastBackupAt = at('2026-12-10T10:00:00+09:00');
    });
    expect(backupReminder(s, '2026-12-22')).toEqual({ daysSince: 12 });
    s.settings.backupRemindDays = 0;
    expect(backupReminder(s, '2026-12-22')).toBeNull();
  });

  it('counts from the first study day when there was never a backup', () => {
    const s = state((x) => {
      x.cards['kana-あ'] = card;
      x.stats.days['2026-12-20'] = day({ sessions: 1, qualified: true });
    });
    expect(backupReminder(s, '2026-12-22')).toBeNull();
    expect(backupReminder(s, '2026-12-27')).toEqual({ daysSince: null });
  });
});

describe('task taps', () => {
  it('confirms lessons only when the lesson quota is used (story lessons add nothing)', () => {
    const t = task({ kind: 'lesson', key: 'lesson:ja-u01-l2', href: '#/lesson/ja-u01-l2' });
    expect(lessonIdOf(t)).toBe('ja-u01-l2');
    expect(needsQuotaConfirm(t, block({ newLeft: 2 }), 5, noStory)).toBe(false);
    expect(needsQuotaConfirm(t, block({ newLeft: 0 }), 5, noStory)).toBe(true);
    expect(needsQuotaConfirm(t, block({ newLeft: 0 }), 5, (id) => id === 'ja-u01-l2')).toBe(false);
  });

  it('confirms a second kana lesson the same day, and deck words beyond the deck quota', () => {
    const kana = task({ kind: 'kana', key: 'kana:kana-h02', href: '#/kana/kana-h02' });
    expect(needsQuotaConfirm(kana, block({}), 5, noStory)).toBe(false);
    expect(needsQuotaConfirm({ ...kana, done: true }, block({}), 5, noStory)).toBe(true);
    expect(needsQuotaConfirm(task({ kind: 'kana', key: 'kana:done', href: '#/kana', done: true }), block({}), 5, noStory)).toBe(false);
    const deck = task({ kind: 'deck', lang: 'en', key: 'deck:en-t01', href: '#/deck/en-t01' });
    expect(needsQuotaConfirm(deck, block({ lang: 'en' }), 3, noStory)).toBe(false);
    expect(needsQuotaConfirm(deck, block({ lang: 'en' }), 0, noStory)).toBe(true);
    expect(confirmedHref(deck)).toBe('#/deck/en-t01/learn?more=1');
    expect(confirmedHref(kana)).toBe('#/kana/kana-h02');
    expect(needsQuotaConfirm(task({ kind: 'review' }), block({ newLeft: 0 }), 0, noStory)).toBe(false);
  });

  it('explains why a task is dimmed', () => {
    const lesson = task({ kind: 'lesson' });
    expect(dimHint({ ...lesson, suggested: true }, block({}), 5)).toBeNull();
    expect(dimHint({ ...lesson, done: true }, block({}), 5)).toBeNull();
    expect(dimHint(lesson, block({ backlog: true }), 5)).toBe('복습 먼저 하면 좋아요');
    expect(dimHint(lesson, block({ backlog: true, catchUp: true }), 5)).toBe('복습 먼저 하면 좋아요');
    expect(dimHint(lesson, block({ catchUp: true }), 5)).toBe('오늘 복습 목표는 채웠어요 · 새 레슨은 쉬어 가도 돼요');
    expect(dimHint(lesson, block({ newLeft: 0 }), 5)).toBe('오늘 새 항목 목표를 채웠어요');
    expect(dimHint(lesson, block({}), 5)).toContain('내일 복습');
    expect(dimHint(task({ kind: 'deck' }), block({}), 0)).toBeNull();
  });

  it('picks the first suggested task that is not done', () => {
    const a = task({ key: 'a', suggested: true, done: true });
    const b = task({ key: 'b', suggested: false });
    const c = task({ key: 'c', suggested: true, lang: 'en' });
    const plan = { blocks: [block({ tasks: [a, b] }), block({ lang: 'en', tasks: [c] })] } as unknown as TodayPlan;
    expect(nextSuggested(plan)?.key).toBe('c');
    expect(nextSuggested({ blocks: [block({ tasks: [a, b] })] } as unknown as TodayPlan)).toBeNull();
  });
});

describe('copy', () => {
  it('describes the streak without loss framing', () => {
    const base = { current: 4, doneToday: false, atRisk: true, freezes: 1, longest: 9 };
    expect(streakCaption(base, true)).toBe('오늘 학습하면 5일째');
    expect(streakCaption({ ...base, atRisk: false, doneToday: true }, true)).toBe('연속 4일째 학습했어요');
    expect(streakCaption({ ...base, current: 0, atRisk: false }, true)).toBe('오늘 학습으로 새 기록을 시작해요');
    expect(streakCaption({ ...base, current: 0, atRisk: false }, false)).toBe('오늘 첫 학습을 시작해 볼까요?');
  });

  it('greets by time of day', () => {
    expect(greeting(7)).toBe('좋은 아침이에요');
    expect(greeting(13)).toBe('좋은 오후예요');
    expect(greeting(21)).toBe('좋은 저녁이에요');
    expect(greeting(2)).toBe('좋은 저녁이에요');
  });
});
