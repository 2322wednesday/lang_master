import { describe, expect, it } from 'vitest';
import type { CourseManifest, UnitMeta } from '../types/content';
import type { CardState } from '../types/state';
import { emptyDay } from '../lib/gamify';
import { initialState } from '../state/store';
import { kanaBefore, kanaLessons, kanaLessonTitle, nextKanaLesson, todayPlan, unitStatuses } from './plan';

const unit = (id: string): UnitMeta => ({ id, lang: 'ja', title: id, canDo: '', lessons: [{ id: `${id}-l1`, title: 'L1' }, { id: `${id}-l2`, title: 'L2' }], itemCount: 8 });
const m: CourseManifest = {
  version: 't',
  generatedAt: '',
  en: { sections: [], deck: [] },
  ja: {
    sections: [{ id: 'ja-s1', title: 's1', description: '', units: ['ja-u01', 'ja-u02', 'ja-u03', 'ja-u04'].map(unit) }],
    kanaLessons: [
      { id: 'kana-h01', script: 'hiragana', title: 'あ행' },
      { id: 'kana-h02', script: 'hiragana', title: 'か행' },
      { id: 'kana-h06', script: 'hiragana', title: 'は행', unlockAfterUnit: 'ja-u01' },
      { id: 'kana-k01', script: 'katakana', title: 'ア행', unlockAfterUnit: 'ja-u03' },
    ],
    checkpoints: [],
  },
};

describe('japanese path gating', () => {
  it('opens unit 1 right away and keeps kana in step with units', () => {
    expect(kanaBefore(m, 'ja-u01')).toEqual([]);
    expect(kanaBefore(m, 'ja-u02')).toEqual(['kana-h01', 'kana-h02']);
    expect(kanaBefore(m, 'ja-u03')).toEqual(['kana-h01', 'kana-h02', 'kana-h06']);
    const s = initialState();
    expect(unitStatuses(m, s, 'ja').get('ja-u01')).toBe('available');
    s.progress.lessons = { 'ja-u01-l1': 1, 'ja-u01-l2': 1 };
    expect(unitStatuses(m, s, 'ja').get('ja-u02')).toBe('locked'); // kana h01/h02 not done yet
    s.progress.kana = { 'kana-h01': 1, 'kana-h02': 1 };
    expect(unitStatuses(m, s, 'ja').get('ja-u02')).toBe('available');
    expect(kanaLessons(m, s).find((k) => k.id === 'kana-h06')?.unlocked).toBe(true);
    expect(kanaLessons(m, s).find((k) => k.id === 'kana-k01')?.unlocked).toBe(false);
  });

  it('suggests a kana lesson and a unit lesson side by side', () => {
    const s = initialState();
    const plan = todayPlan(m, s, Date.parse('2026-12-23T07:40:00+09:00'));
    const ja = plan.blocks.find((b) => b.lang === 'ja')!;
    expect(ja.tasks.map((t) => t.kind)).toEqual(['kana', 'lesson']);
    expect(ja.tasks.every((t) => t.suggested)).toBe(true);
    expect(ja.backlog).toBe(false);
  });
});

describe('daily review budget', () => {
  const now = Date.parse('2026-12-23T10:00:00+09:00');
  const card = (due: number, lastDay: string): CardState => ({ lang: 'ja', k: 'word', m: 7, s: 3, sf: 3, d: 5, st: 2, ss: 2, due, lr: now - 86_400_000, sd: 1, ls: 0, r: 2, l: 0, intro: now - 86_400_000, lastDay });
  const jaBlock = (reviewed: number, stillDue: number, budgetTier: 'light' | 'steady' = 'steady') => {
    const s = initialState();
    s.settings.goalTier = budgetTier;
    for (let i = 0; i < stillDue; i++) s.cards[`ja-a${i}`] = card(now - 3_600_000, '2026-12-22');
    for (let i = 0; i < reviewed; i++) s.cards[`ja-b${i}`] = card(now + 3 * 86_400_000, '2026-12-23');
    s.stats.days['2026-12-23'] = { ...emptyDay(), reviews: { en: 0, ja: reviewed }, done: reviewed ? ['review:ja'] : [] };
    return todayPlan(m, s, now).blocks.find((b) => b.lang === 'ja')!;
  };

  it('keeps the review task open after a round while due items remain within the budget', () => {
    const ja = jaBlock(8, 3);
    const review = ja.tasks.find((t) => t.kind === 'review')!;
    expect(ja.due).toBe(3);
    expect(review.title).toBe('복습 3개');
    expect(review.done).toBe(false);
    expect(ja.backlog).toBe(true);
    expect(ja.newOk).toBe(false);
  });

  it('marks the reviews done once nothing is due', () => {
    const ja = jaBlock(11, 0);
    expect(ja.tasks.find((t) => t.kind === 'review')).toMatchObject({ title: '복습 완료', done: true });
    expect(ja.backlog).toBe(false);
    expect(ja.catchUp).toBe(false);
  });

  it('stays in catch-up mode once the budget is used up with items still due', () => {
    // 가볍게: budget 60, all of it for Japanese (no English due)
    const ja = jaBlock(60, 25, 'light');
    expect(ja.budget).toBe(60);
    expect(ja.tasks.find((t) => t.kind === 'review')).toMatchObject({ title: '복습 완료', done: true });
    expect(ja.backlog).toBe(false);
    expect(ja.catchUp).toBe(true);
    expect(ja.newOk).toBe(false);
  });
});

describe('kana lessons played in parts', () => {
  // kana-h02 (21 new characters) is played in 4 parts; the others in one go
  const parted: CourseManifest = {
    ...m,
    ja: { ...m.ja, kanaLessons: m.ja.kanaLessons.map((k) => (k.id === 'kana-h02' ? { ...k, chars: 21 } : { ...k, chars: 5 })) },
  };
  const now = Date.parse('2026-12-23T07:40:00+09:00');

  it('shows the part the next session plays and keeps the lesson open until its last part', () => {
    const s = initialState();
    s.progress.kana = { 'kana-h01': 1 };
    let h02 = kanaLessons(parted, s).find((k) => k.id === 'kana-h02')!;
    expect(h02).toMatchObject({ parts: 4, part: 1, started: false, done: false, unlocked: true });
    expect(kanaLessonTitle(h02)).toBe('か행 (1/4)');
    s.progress.kana['kana-h02#1'] = 1;
    s.progress.kana['kana-h02#2'] = 1;
    h02 = kanaLessons(parted, s).find((k) => k.id === 'kana-h02')!;
    expect(h02).toMatchObject({ part: 3, started: true, done: false });
    // part keys never count as the lesson: the next lesson and the unit gate stay closed
    expect(kanaLessons(parted, s).find((k) => k.id === 'kana-h06')?.unlocked).toBe(false);
    s.progress.lessons = { 'ja-u01-l1': 1, 'ja-u01-l2': 1 };
    expect(unitStatuses(parted, s, 'ja').get('ja-u02')).toBe('locked');
    expect(nextKanaLesson(parted, s)?.id).toBe('kana-h02');
    const plan = todayPlan(parted, s, now);
    const task = plan.blocks.find((b) => b.lang === 'ja')!.tasks.find((t) => t.kind === 'kana')!;
    expect(task.title).toBe('か행 (3/4)');
    expect(task.href).toBe('#/kana/kana-h02');
    s.progress.kana['kana-h02#3'] = 1;
    s.progress.kana['kana-h02'] = 1; // the last part completes the lesson
    expect(kanaLessons(parted, s).find((k) => k.id === 'kana-h02')).toMatchObject({ done: true, started: false });
    expect(unitStatuses(parted, s, 'ja').get('ja-u02')).toBe('available');
  });

  it('keeps progress recorded before lessons were split valid', () => {
    const s = initialState();
    s.progress.kana = { 'kana-h01': 1, 'kana-h02': 2 };
    s.progress.lessons = { 'ja-u01-l1': 1, 'ja-u01-l2': 1 };
    const h02 = kanaLessons(parted, s).find((k) => k.id === 'kana-h02')!;
    expect(h02).toMatchObject({ done: true, started: false, part: 1, parts: 4 });
    expect(nextKanaLesson(parted, s)?.id).toBe('kana-h06');
  });

  it('takes the character counts from the loaded content when given, else one part', () => {
    const s = initialState();
    expect(kanaLessons(m, s).every((k) => k.parts === 1 && k.part === 1)).toBe(true);
    expect(kanaLessons(m, s, { 'kana-h01': 12 }).find((k) => k.id === 'kana-h01')?.parts).toBe(2);
    expect(kanaLessons(parted, s, { 'kana-h02': 3 }).find((k) => k.id === 'kana-h02')?.parts).toBe(1);
    expect(todayPlan(m, s, now).blocks.find((b) => b.lang === 'ja')!.tasks.find((t) => t.kind === 'kana')!.title).toBe('あ행');
  });
});
