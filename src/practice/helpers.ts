// Pure helpers for the 연습 tab screens (오답 노트, 약점 카드, 내 단어, 단어장, triage).
// No React, no store access: everything here is unit-tested in helpers.test.ts.
import type { Item, Lang, Register } from '../types/content';
import type { CardKind, CardState, DayKey, MistakeEntry, Settings } from '../types/state';
import { hasRuby, kanaReading, plain } from '../lib/ruby';
import { dayKey, diffDays, formatKoDate } from '../lib/dates';
import { strength } from '../lib/srs';

// ---------------------------------------------------------------- text

const RUBY = /\{([^{}|]+)\|([^{}|]+)\}/g;
const HANGUL = /[\uac00-\ud7a3\u3131-\u318e]/;

/** Ruby markup → "base(reading)" (the reading style the Claude prompts ask for): "{水|みず}を" → "水(みず)を". */
export function forPrompt(text: string): string {
  return text.replace(RUBY, (_, base: string, rt: string) => (base === rt ? base : `${base}(${rt})`));
}

export function hasHangul(s: string): boolean {
  return HANGUL.test(s);
}

/** Katakana → hiragana so "コーヒー" and "こーひー" match each other in search. */
export function foldKana(s: string): string {
  return s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/** Search normalisation: NFKC, lower case, katakana folded, single spaces. */
export function searchNorm(s: string): string {
  return foldKana(s.normalize('NFKC').toLowerCase()).replace(/\s+/g, ' ').trim();
}

/** Everything a learner might type to find an item: text, kana reading, meaning (romaji only for kana). */
export function searchIndex(item: Pick<Item, 'text' | 'meaning' | 'reading' | 'romaji'>): string {
  return searchNorm([plain(item.text), kanaReading(item.text), item.reading ?? '', item.meaning, item.romaji ?? ''].join('\n'));
}

/** Every space-separated term of the query must occur in the index. */
export function matchesQuery(index: string, query: string): boolean {
  const terms = searchNorm(query).split(' ').filter(Boolean);
  return terms.every((t) => index.includes(t));
}

// ---------------------------------------------------------------- mistakes (오답 노트)

export interface OpenMistake {
  /** the latest open entry of this exercise */
  entry: MistakeEntry;
  /** open entries with the same key (times missed and not fixed yet) */
  count: number;
}

/** Open (not cleared) mistakes, newest first, one row per exercise key. */
export function openMistakes(list: readonly MistakeEntry[], lang?: Lang): OpenMistake[] {
  const open = list.filter((m) => !m.cleared && (!lang || m.lang === lang));
  // newest first; entries are appended in time order, so the index breaks ties
  const ordered = open.map((m, i) => ({ m, i })).sort((a, b) => b.m.at - a.m.at || b.i - a.i);
  const byKey = new Map<string, OpenMistake>();
  for (const { m } of ordered) {
    const row = byKey.get(m.key);
    if (row) row.count += 1;
    else byKey.set(m.key, { entry: m, count: 1 });
  }
  return [...byKey.values()];
}

/** Groups rows that are already sorted newest first by study day. */
export function groupByDay<T>(rows: readonly T[], at: (row: T) => number): { day: DayKey; rows: T[] }[] {
  const out: { day: DayKey; rows: T[] }[] = [];
  for (const r of rows) {
    const day = dayKey(at(r));
    const last = out[out.length - 1];
    if (last && last.day === day) last.rows.push(r);
    else out.push({ day, rows: [r] });
  }
  return out;
}

/** "오늘" / "어제" / "12월 20일 (일)". */
export function dayLabel(day: DayKey, today: DayKey): string {
  const d = diffDays(day, today);
  if (d === 0) return '오늘';
  if (d === 1) return '어제';
  return formatKoDate(day);
}

// ---------------------------------------------------------------- memory panel

/** Study-day distance to a moment: "오늘", "내일", "모레", "5일 뒤", "2일 지남". */
export function relativeDay(t: number, now: number): string {
  const d = diffDays(dayKey(now), dayKey(t));
  if (d === 0) return '오늘';
  if (d === 1) return '내일';
  if (d === 2) return '모레';
  return d > 0 ? `${d}일 뒤` : `${-d}일 지남`;
}

/** Next-review line for the item page (Korean, honest about overdue reviews). */
export function nextReviewText(card: CardState, now: number): string {
  if (card.ss === 3) return '약점 카드 · 다시 배우면 복습이 이어져요';
  if (card.hidden) return '복습 안 함 · 이미 아는 단어로 골랐어요';
  if ((card.st === 1 || card.st === 3) && card.due <= now) return '지금 복습할 수 있어요';
  return `${formatKoDate(dayKey(card.due))} · ${relativeDay(card.due, now)}`;
}

/** Recall chance as a whole percent (0-100). */
export function percent(p: number): number {
  return Math.max(0, Math.min(100, Math.round(p * 100)));
}

// ---------------------------------------------------------------- 내 단어 filters

export type WordStatus = 'all' | 'learning' | 'young' | 'mature' | 'leech' | 'bookmark';

export function statusMatches(status: WordStatus, card: CardState, bookmarked: boolean): boolean {
  if (status === 'all') return true;
  if (status === 'bookmark') return bookmarked;
  const s = strength(card);
  // a packed card never stays "new" after its lesson; count one as 익히는 중 rather than hiding it
  return status === 'learning' ? s === 'learning' || s === 'new' : s === status;
}

/** Reading to print under Japanese text — only when it adds something the furigana isn't already showing. */
export function readingLine(item: Pick<Item, 'lang' | 'text' | 'reading'>, furigana: boolean): string | null {
  if (item.lang !== 'ja' || !item.reading || item.reading === plain(item.text)) return null;
  return furigana && hasRuby(item.text) ? null : item.reading;
}

/**
 * Meaning for list rows. Kana items carry "시 (shi)" as their meaning (lib/items.kanaItem); romaji
 * belongs on kana cards only, so lists show the 한글 발음 instead.
 */
export function listMeaning(item: Pick<Item, 'kind' | 'meaning' | 'koPron'>): string {
  return item.kind === 'kana' && item.koPron ? item.koPron : item.meaning;
}

export const ITEM_KIND_LABEL: Record<Item['kind'], string> = {
  word: '단어',
  expression: '표현',
  kanji: '한자',
  kana: '가나',
};

export const KIND_LABEL: Record<CardKind, string> = {
  word: '단어',
  expr: '표현',
  kanji: '한자',
  kana: '가나',
  deck: '단어장',
};

export const REGISTER_LABEL: Record<Register, string> = {
  casual: '캐주얼',
  neutral: '중립',
  formal: '격식',
};

// ---------------------------------------------------------------- 한글 발음 visibility

/** 한글 발음 is shown for kana, when settings say "always", or in "auto" when the item's unit shows it. */
export function showKoPron(mode: Settings['koPronMode'], kind: Item['kind'], unitShowsKoPron: boolean): boolean {
  if (kind === 'kana' || mode === 'always') return true;
  return mode === 'auto' && unitShowsKoPron;
}

// ---------------------------------------------------------------- deck

/** Splits deck sets into TOEIC 850 ("en-t…") and C1 vocabulary ("en-d…"), keeping manifest order. */
export function splitDeck<T extends { id: string }>(sets: readonly T[]): { toeic: T[]; c1: T[] } {
  return { toeic: sets.filter((s) => s.id.startsWith('en-t')), c1: sets.filter((s) => s.id.startsWith('en-d')) };
}

export interface Snippet {
  before: string;
  match: string;
  after: string;
  /** words were cut before / after the window */
  cutStart: boolean;
  cutEnd: boolean;
}

const tokenKey = (t: string) => t.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** Inflection-tolerant prefix of a word: "facilitate" → "facilita" (facilitates, facilitated …). */
function stemOf(word: string): string {
  const w = tokenKey(word);
  return w.length <= 4 ? w : w.slice(0, Math.max(4, w.length - 2));
}

const PLACEHOLDER = /^(sb|sth|someone|something|one's|~|〜)$/i;

/**
 * The collocation around a word in its example sentence: a few words before and after its first
 * (inflected) occurrence, e.g. "facilitate" in "The new tool facilitates collaboration across teams."
 * → "… new tool [facilitates] collaboration across teams." Phrases are anchored on their longest
 * word and extended over neighbouring words that match ("a tall order", "sign off on").
 * Returns null when the word is not found.
 */
export function collocationSnippet(sentence: string, word: string, before = 2, after = 3): Snippet | null {
  const tokens = plain(sentence).split(/\s+/).filter(Boolean);
  const parts = plain(word)
    .split(/\s+/)
    .filter((w) => w && !PLACEHOLDER.test(w))
    .map(stemOf)
    .filter(Boolean);
  if (!parts.length || !tokens.length) return null;
  const anchor = parts.reduce((best, p, i) => (p.length > parts[best].length ? i : best), 0);
  const at = tokens.findIndex((t) => tokenKey(t).startsWith(parts[anchor]));
  if (at < 0) return null;
  let start = at;
  for (let k = anchor - 1; k >= 0 && start > 0 && tokenKey(tokens[start - 1]).startsWith(parts[k]); k--) start--;
  let end = at + 1;
  for (let k = anchor + 1; k < parts.length && end < tokens.length && tokenKey(tokens[end]).startsWith(parts[k]); k++) end++;
  const from = Math.max(0, start - before);
  const to = Math.min(tokens.length, end + after);
  return {
    before: tokens.slice(from, start).join(' '),
    match: tokens.slice(start, end).join(' '),
    after: tokens.slice(end, to).join(' '),
    cutStart: from > 0,
    cutEnd: to < tokens.length,
  };
}

// ---------------------------------------------------------------- triage meaning check

const meaningKey = (s: string) => s.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
const meaningParts = (s: string) =>
  s
    .normalize('NFKC')
    .split(/[,;/·()（）\s]+/)
    .map((p) => p.replace(/[~〜.]/g, ''))
    .filter((p) => p.length >= 2);

/** Two meanings share a word ("추론하다" vs "추론, 추론 단계") — too close to be a fair distractor. */
export function meaningsOverlap(a: string, b: string): boolean {
  const pa = meaningParts(a);
  const pb = meaningParts(b);
  return pa.some((x) => pb.some((y) => x.includes(y) || y.includes(x)));
}

/**
 * Four-choice meaning check for "알아요": the word's meaning + up to n meanings of other words in the set.
 * Distractors that share a word with the answer are used only when nothing else is left.
 */
export function meaningOptions(
  target: Pick<Item, 'id' | 'meaning'>,
  pool: readonly Pick<Item, 'id' | 'meaning'>[],
  n = 3,
  rng: () => number = Math.random,
): { options: string[]; answer: number } {
  const seen = new Set([meaningKey(target.meaning)]);
  const shuffled = pool.filter((p) => p.id !== target.id && p.meaning.trim()).map((p) => p.meaning);
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const picked: string[] = [];
  const take = (allowClose: boolean) => {
    for (const m of shuffled) {
      if (picked.length >= n) return;
      const k = meaningKey(m);
      if (seen.has(k) || (!allowClose && meaningsOverlap(m, target.meaning))) continue;
      seen.add(k);
      picked.push(m);
    }
  };
  take(false);
  take(true);
  const answer = Math.floor(rng() * (picked.length + 1));
  const options = [...picked];
  options.splice(answer, 0, target.meaning);
  return { options, answer };
}

/** Splits an array into chunks of `size` (Words loads items chunk by chunk). */
export function chunked<T>(arr: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
