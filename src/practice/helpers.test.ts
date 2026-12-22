import { describe, expect, it } from 'vitest';
import type { CardState, MistakeEntry } from '../types/state';
import {
  chunked,
  collocationSnippet,
  dayLabel,
  forPrompt,
  groupByDay,
  listMeaning,
  matchesQuery,
  readingLine,
  meaningOptions,
  meaningsOverlap,
  nextReviewText,
  openMistakes,
  relativeDay,
  searchIndex,
  showKoPron,
  splitDeck,
  statusMatches,
} from './helpers';

const T = (iso: string) => Date.parse(iso);
const DAY = 86_400_000;

function card(p: Partial<CardState> = {}): CardState {
  return { lang: 'en', k: 'word', m: 7, s: 10, sf: 10, d: 5, st: 2, ss: 2, due: 0, lr: 1, sd: 3, ls: 0, r: 3, l: 0, intro: 1, ...p };
}

function mistake(key: string, at: number, p: Partial<MistakeEntry> = {}): MistakeEntry {
  return { key, lang: 'en', prompt: 'p', given: 'g', expected: 'e', at, ...p };
}

describe('text helpers', () => {
  it('turns ruby markup into base(reading)', () => {
    expect(forPrompt('{水|みず}をください')).toBe('水(みず)をください');
    expect(forPrompt('plain text')).toBe('plain text');
  });

  it('searches text, kana reading (either script), meaning', () => {
    const idx = searchIndex({ text: '{水|みず}', meaning: '물', reading: 'みず' });
    expect(matchesQuery(idx, '水')).toBe(true);
    expect(matchesQuery(idx, 'ミズ')).toBe(true);
    expect(matchesQuery(idx, '물')).toBe(true);
    expect(matchesQuery(idx, '불')).toBe(false);
    const en = searchIndex({ text: 'Lead Time', meaning: '소요 시간' });
    expect(matchesQuery(en, 'time lead')).toBe(true);
    expect(matchesQuery(en, '  ')).toBe(true);
  });
});

describe('오답 노트', () => {
  it('keeps open mistakes, newest first, one row per key with a count', () => {
    const base = T('2026-12-22T08:00:00+09:00');
    const list = [
      mistake('a', base),
      mistake('b', base + 1000, { lang: 'ja' }),
      mistake('a', base + 2000),
      mistake('c', base + 3000, { cleared: true }),
    ];
    const rows = openMistakes(list);
    expect(rows.map((r) => [r.entry.key, r.count])).toEqual([
      ['a', 2],
      ['b', 1],
    ]);
    expect(rows[0].entry.at).toBe(base + 2000);
    expect(openMistakes(list, 'ja').map((r) => r.entry.key)).toEqual(['b']);
  });

  it('groups by study day (04:00 KST rollover) and labels days', () => {
    const rows = [T('2026-12-22T09:00:00+09:00'), T('2026-12-22T05:00:00+09:00'), T('2026-12-22T03:00:00+09:00')];
    const groups = groupByDay(rows, (t) => t);
    expect(groups.map((g) => [g.day, g.rows.length])).toEqual([
      ['2026-12-22', 2],
      ['2026-12-21', 1],
    ]);
    expect(dayLabel('2026-12-22', '2026-12-22')).toBe('오늘');
    expect(dayLabel('2026-12-21', '2026-12-22')).toBe('어제');
    expect(dayLabel('2026-12-19', '2026-12-22')).toBe('12월 19일 (토)');
  });
});

describe('memory panel', () => {
  const now = T('2026-12-22T08:00:00+09:00');
  it('relative study days', () => {
    expect(relativeDay(now + 2 * 3_600_000, now)).toBe('오늘');
    expect(relativeDay(now + DAY, now)).toBe('내일');
    expect(relativeDay(now + 5 * DAY, now)).toBe('5일 뒤');
    expect(relativeDay(now - 2 * DAY, now)).toBe('2일 지남');
  });

  it('describes suspended, hidden, learning and scheduled cards', () => {
    expect(nextReviewText(card({ ss: 3 }), now)).toContain('약점 카드');
    expect(nextReviewText(card({ hidden: true }), now)).toContain('복습 안 함');
    expect(nextReviewText(card({ st: 1, ss: 1, due: now - 1000 }), now)).toBe('지금 복습할 수 있어요');
    expect(nextReviewText(card({ due: now + DAY }), now)).toBe('12월 23일 (수) · 내일');
  });
});

describe('filters', () => {
  it('maps word status to strength and bookmarks', () => {
    expect(statusMatches('all', card(), false)).toBe(true);
    expect(statusMatches('young', card({ s: 10 }), false)).toBe(true);
    expect(statusMatches('mature', card({ s: 30 }), false)).toBe(true);
    expect(statusMatches('learning', card({ st: 1 }), false)).toBe(true);
    expect(statusMatches('leech', card({ ss: 3 }), false)).toBe(true);
    expect(statusMatches('bookmark', card(), true)).toBe(true);
    expect(statusMatches('bookmark', card(), false)).toBe(false);
  });

  it('reading line only when furigana is not already showing it', () => {
    const ja = { lang: 'ja' as const, text: '{水|みず}', reading: 'みず' };
    expect(readingLine(ja, true)).toBeNull();
    expect(readingLine(ja, false)).toBe('みず');
    expect(readingLine({ lang: 'ja', text: 'コーヒー', reading: 'コーヒー' }, false)).toBeNull();
    expect(readingLine({ lang: 'ja', text: '水', reading: 'みず' }, true)).toBe('みず');
    expect(readingLine({ lang: 'en', text: 'water', reading: 'wɔːtər' }, false)).toBeNull();
  });

  it('list rows never show kana romaji', () => {
    expect(listMeaning({ kind: 'kana', meaning: '시 (shi)', koPron: '시' })).toBe('시');
    expect(listMeaning({ kind: 'word', meaning: '물', koPron: '미즈' })).toBe('물');
  });

  it('한글 발음: kana always, settings otherwise', () => {
    expect(showKoPron('never', 'kana', false)).toBe(true);
    expect(showKoPron('always', 'word', false)).toBe(true);
    expect(showKoPron('never', 'word', true)).toBe(false);
    expect(showKoPron('auto', 'word', true)).toBe(true);
    expect(showKoPron('auto', 'word', false)).toBe(false);
  });
});

describe('deck', () => {
  it('splits TOEIC and C1 sets in order', () => {
    const r = splitDeck([{ id: 'en-d01' }, { id: 'en-t01' }, { id: 'en-t02' }, { id: 'en-d02' }]);
    expect(r.toeic.map((s) => s.id)).toEqual(['en-t01', 'en-t02']);
    expect(r.c1.map((s) => s.id)).toEqual(['en-d01', 'en-d02']);
  });

  it('cuts a collocation window around an inflected word', () => {
    const s = collocationSnippet('The new tool facilitates collaboration across teams and labs.', 'facilitate');
    expect(s).toEqual({ before: 'new tool', match: 'facilitates', after: 'collaboration across teams', cutStart: true, cutEnd: true });
    const p = collocationSnippet('Can you sign off on the budget?', 'sign off on');
    expect(p?.match).toBe('sign off on');
    expect(p?.cutStart).toBe(false);
    const t = collocationSnippet('As planned, finishing by Friday is a tall order.', 'a tall order');
    expect(t?.match).toBe('a tall order.');
    expect(collocationSnippet('Nothing here.', 'facilitate')).toBeNull();
  });
});

describe('triage meaning check', () => {
  const pool = [
    { id: 'w1', meaning: '추론하다' },
    { id: 'w2', meaning: '추론, 추론 단계' },
    { id: 'w3', meaning: '가설' },
    { id: 'w4', meaning: '전제' },
    { id: 'w5', meaning: '기준' },
    { id: 'w6', meaning: '가설' },
  ];

  it('detects overlapping meanings', () => {
    expect(meaningsOverlap('추론하다', '추론, 추론 단계')).toBe(true);
    expect(meaningsOverlap('가설', '전제')).toBe(false);
  });

  it('gives the answer plus distinct, non-overlapping distractors', () => {
    for (let seed = 0; seed < 20; seed++) {
      let x = seed + 1;
      const rng = () => ((x = (x * 16807) % 2147483647) - 1) / 2147483646;
      const { options, answer } = meaningOptions(pool[0], pool, 3, rng);
      expect(options).toHaveLength(4);
      expect(options[answer]).toBe('추론하다');
      expect(new Set(options).size).toBe(4);
      expect(options).not.toContain('추론, 추론 단계');
    }
  });

  it('falls back to close meanings and works with tiny sets', () => {
    expect(meaningOptions(pool[0], pool.slice(0, 2)).options).toHaveLength(2);
    expect(meaningOptions(pool[0], [pool[0]])).toEqual({ options: ['추론하다'], answer: 0 });
  });

  it('chunks arrays', () => {
    expect(chunked([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});
