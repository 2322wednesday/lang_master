import { describe, expect, it } from 'vitest';
import type { CourseManifest, UnitMeta } from '../types/content';
import type { CardState, PersistedState } from '../types/state';
import { unitStatuses } from '../engine/plan';
import { initialState } from '../state/store';
import {
  checkpointViews,
  deckSummary,
  filterUnits,
  kanaCounts,
  kanaGateNote,
  koPronDefault,
  lockNote,
  unitNumber,
} from './pathModel';

const card = (st: CardState['st'] = 2): CardState => ({ lang: 'ja', k: 'kana', m: 7, s: 3, sf: 3, d: 5, st, ss: 2, due: 0, lr: 0, sd: 1, ls: 0, r: 1, l: 0, intro: 0 });

function unit(id: string, lessons: number, extra: Partial<UnitMeta> = {}): UnitMeta {
  return {
    id,
    lang: id.startsWith('ja-') ? 'ja' : 'en',
    title: id,
    canDo: '',
    lessons: Array.from({ length: lessons }, (_, i) => ({ id: `${id}-l${i + 1}`, title: `L${i + 1}` })),
    itemCount: 5,
    ...extra,
  };
}

const m: CourseManifest = {
  version: 't',
  generatedAt: '',
  en: {
    sections: [{ id: 'en-s1', title: '회화', description: '', units: [unit('en-c01', 2, { strand: 'conversation' }), unit('en-a01', 2, { strand: 'academic' })] }],
    deck: [
      { id: 'en-t01', title: 'T1', theme: '', count: 50 },
      { id: 'en-t02', title: 'T2', theme: '', count: 0, pending: true },
      { id: 'en-d01', title: 'D1', theme: '', count: 40 },
    ],
  },
  ja: {
    sections: [{ id: 'ja-s1', title: '첫걸음', description: '', units: [unit('ja-u01', 2), unit('ja-u02', 2), unit('ja-u03', 2), unit('ja-u04', 0, { pending: true })] }],
    kanaLessons: [
      { id: 'kana-h01', script: 'hiragana', title: 'あ행' },
      { id: 'kana-h02', script: 'hiragana', title: 'は행', unlockAfterUnit: 'ja-u01' },
    ],
    checkpoints: [{ id: 'ja-cp01', title: 'JLPT N5 점검 1', level: 'N5', afterUnit: 'ja-u02' }],
  },
};

function state(patch: (s: PersistedState) => void = () => {}): PersistedState {
  const s = initialState();
  patch(s);
  return s;
}

describe('kanaCounts', () => {
  it('counts started basic kana per script', () => {
    const cards = { 'kana-あ': card(), 'kana-か': card(1), 'kana-ア': card(), 'kana-きゃ': card(), 'kana-が': card(), 'ja-u01-w01': card(), 'kana-い': card(0) };
    expect(kanaCounts(cards)).toEqual({ hiragana: 2, katakana: 1 });
  });
});

describe('deckSummary', () => {
  it('sums introduced and available words per deck, capped at the set size', () => {
    const s = state((x) => {
      x.progress.deck = { 'en-t01': 60, 'en-d01': 12 };
    });
    expect(deckSummary(m, s.progress)).toEqual({ toeic: { done: 50, total: 50, pending: 1 }, c1: { done: 12, total: 40, pending: 0 } });
  });
});

describe('checkpoints', () => {
  it('is locked until its unit is done, then available, then passed with the best score', () => {
    const s = state();
    expect(checkpointViews(m, s.progress).get('ja-u02')?.[0].status).toBe('locked');
    s.progress.lessons = { 'ja-u02-l1': 1, 'ja-u02-l2': 1 };
    expect(checkpointViews(m, s.progress).get('ja-u02')?.[0].status).toBe('available');
    s.progress.checkpoints['ja-cp01'] = { best: 72, attempts: 1 };
    expect(checkpointViews(m, s.progress).get('ja-u02')?.[0]).toMatchObject({ status: 'available', best: 72, attempts: 1 });
    s.progress.checkpoints['ja-cp01'] = { best: 88, attempts: 2, passedAt: 1 };
    expect(checkpointViews(m, s.progress).get('ja-u02')?.[0]).toMatchObject({ status: 'passed', best: 88 });
  });
});

describe('unit helpers', () => {
  it('numbers units and filters strands', () => {
    expect(unitNumber(m, 'ja-u03')).toBe(3);
    expect(unitNumber(m, 'ja-u99')).toBe(0);
    expect(filterUnits(m.en.sections[0].units, 'academic').map((u) => u.id)).toEqual(['en-a01']);
    expect(filterUnits(m.en.sections[0].units, 'all')).toHaveLength(2);
  });

  it('explains the first locked Japanese unit only', () => {
    const s = state((x) => {
      x.progress.lessons = { 'ja-u01-l1': 1, 'ja-u01-l2': 1 };
    });
    const st = unitStatuses(m, s, 'ja');
    expect(st.get('ja-u02')).toBe('locked'); // hiragana あ행 not done yet
    expect(lockNote(m, s, st, 'ja-u02')).toBe('가나 레슨 1개를 마치면 열려요');
    expect(lockNote(m, s, st, 'ja-u03')).toBeNull();
    s.progress.kana = { 'kana-h01': 1 };
    const st2 = unitStatuses(m, s, 'ja');
    expect(st2.get('ja-u02')).toBe('available');
    expect(lockNote(m, s, st2, 'ja-u02')).toBeNull();
    expect(lockNote(m, s, st2, 'ja-u03')).toBe('앞 단원을 마치면 열려요');
  });

  it('explains locked kana lessons', () => {
    const s = state();
    expect(kanaGateNote(m, s.progress, 'kana-h02')).toBe('1과를 마치면 열려요');
    s.progress.lessons = { 'ja-u01-l1': 1, 'ja-u01-l2': 1 };
    expect(kanaGateNote(m, s.progress, 'kana-h02')).toBe('앞 레슨을 마치면 열려요');
  });

  it('decides how 한글 발음 is shown', () => {
    expect(koPronDefault({ koPronMode: 'auto' }, true)).toBe('show');
    expect(koPronDefault({ koPronMode: 'auto' }, false)).toBe('tap');
    expect(koPronDefault({ koPronMode: 'always' }, false)).toBe('show');
    expect(koPronDefault({ koPronMode: 'never' }, true)).toBe('hide');
  });
});
