// Gojūon chart layout for the 가나 screen (pure). Cells are placed by vowel column so the や/わ rows
// keep their gaps; rows are grouped by KanaChar.group / .row and ordered like the textbook chart:
// basic (5 columns) → dakuten/handakuten (5) → yōon (3) → anything else (small っ, ー, ファ …).
import type { KanaChar, KanaContent, KanaGroup } from '../types/content';

export type Script = KanaChar['script'];

export const BASIC_HIRAGANA = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';

/** Hiragana → katakana (other characters unchanged). */
export function toKatakana(s: string): string {
  return Array.from(s, (ch) => {
    const c = ch.codePointAt(0) ?? 0;
    return c >= 0x3041 && c <= 0x3096 ? String.fromCodePoint(c + 0x60) : ch;
  }).join('');
}

/** Katakana → hiragana (other characters unchanged). */
export function toHiragana(s: string): string {
  return Array.from(s, (ch) => {
    const c = ch.codePointAt(0) ?? 0;
    return c >= 0x30a1 && c <= 0x30f6 ? String.fromCodePoint(c - 0x60) : ch;
  }).join('');
}

export const BASIC_KATAKANA = toKatakana(BASIC_HIRAGANA);

/** The 46 basic characters of a script. */
export function basicSet(script: Script): Set<string> {
  return new Set(Array.from(script === 'hiragana' ? BASIC_HIRAGANA : BASIC_KATAKANA));
}

/** Script of a kana string by its first character (null = not kana). */
export function scriptOf(text: string): Script | null {
  const c = text.codePointAt(0) ?? 0;
  if (c >= 0x3041 && c <= 0x309f) return 'hiragana';
  if (c >= 0x30a0 && c <= 0x30ff) return 'katakana';
  return null;
}

// Canonical rows (hiragana) — used for column placement and chart order.
const BASIC_ROWS = ['あいうえお', 'かきくけこ', 'さしすせそ', 'たちつてと', 'なにぬねの', 'はひふへほ', 'まみむめも', 'や-ゆ-よ', 'らりるれろ', 'わ---を', 'ん'];
const VOICED_ROWS = ['がぎぐげご', 'ざじずぜぞ', 'だぢづでど', 'ばびぶべぼ', 'ぱぴぷぺぽ'];
const YOUON_HEADS = 'きしちにひみりぎじぢびぴ';
const SMALL_Y = 'ゃゅょ';

function canonicalCell(h: string): { row: number; col: number; voiced: boolean } | null {
  for (const [rows, voiced] of [
    [BASIC_ROWS, false],
    [VOICED_ROWS, true],
  ] as const) {
    for (let r = 0; r < rows.length; r++) {
      const col = rows[r].indexOf(h);
      if (col >= 0 && h !== '-') return { row: r, col, voiced };
    }
  }
  return null;
}

/** Group of a character: the content's value, or inferred from the character itself. */
export function groupOf(k: Pick<KanaChar, 'char' | 'group'>): KanaGroup {
  if (k.group) return k.group;
  const h = toHiragana(k.char);
  const chars = Array.from(h);
  if (chars.length === 2 && SMALL_Y.includes(chars[1]) && YOUON_HEADS.includes(chars[0])) return 'youon';
  if (h === 'っ') return 'sokuon';
  if (h === 'ー') return 'long';
  if (chars.length === 1) {
    const cell = canonicalCell(h);
    if (cell && !cell.voiced) return 'basic';
    if (cell && cell.voiced) return cell.row === VOICED_ROWS.length - 1 ? 'handakuten' : 'dakuten';
  }
  return 'extended';
}

const VOWELS = 'aiueo';

function romajiLetters(k: Pick<KanaChar, 'romaji'>): string {
  return (k.romaji ?? '').toLowerCase().replace(/[^a-z]/g, '');
}

/** Column 0-4 (a i u e o) of a basic/voiced character; null for ん or unknown. */
export function vowelColumn(k: Pick<KanaChar, 'char' | 'romaji'>): number | null {
  const h = toHiragana(k.char);
  if (Array.from(h).length === 1) {
    const cell = canonicalCell(h);
    if (cell) return h === 'ん' ? null : cell.col;
  }
  const r = romajiLetters(k);
  if (!r || r === 'n' || r === 'nn') return null;
  const i = VOWELS.indexOf(r[r.length - 1]);
  return i >= 0 ? i : null;
}

/** Column 0-2 (ゃ ゅ ょ) of a yōon character. */
export function youonColumn(k: Pick<KanaChar, 'char' | 'romaji'>): number | null {
  const chars = Array.from(toHiragana(k.char));
  const i = SMALL_Y.indexOf(chars[chars.length - 1] ?? '');
  if (i >= 0) return i;
  const r = romajiLetters(k);
  const j = ['a', 'u', 'o'].indexOf(r[r.length - 1] ?? '');
  return j >= 0 ? j : null;
}

/** Chart order of a row (lower first); unknown rows keep content order after the known ones. */
function rowRank(first: KanaChar, group: KanaGroup): number {
  const h = toHiragana(first.char);
  if (group === 'youon') {
    const i = YOUON_HEADS.indexOf(Array.from(h)[0] ?? '');
    return i >= 0 ? i : 1000;
  }
  const cell = canonicalCell(Array.from(h)[0] ?? '');
  if (!cell) return 1000;
  return cell.voiced ? 100 + cell.row : cell.row;
}

export interface KanaGridSection {
  id: 'basic' | 'voiced' | 'youon' | 'other';
  title: string;
  cols: number;
  /** null = empty cell (e.g. the gaps in the や and わ rows) */
  rows: (KanaChar | null)[][];
}

function groupRows(chars: KanaChar[]): KanaChar[][] {
  const byRow = new Map<string, KanaChar[]>();
  for (const c of chars) {
    const key = c.row || toHiragana(Array.from(c.char)[0] ?? '');
    const list = byRow.get(key);
    if (list) list.push(c);
    else byRow.set(key, [c]);
  }
  return [...byRow.values()];
}

/** Places a row's characters by column; characters without a column (ん) or with a clash go to extra rows. */
function placeRow(row: KanaChar[], cols: number, column: (k: KanaChar) => number | null): (KanaChar | null)[][] {
  const main: (KanaChar | null)[] = Array(cols).fill(null);
  const rest: KanaChar[] = [];
  for (const k of row) {
    const col = column(k);
    if (col != null && col < cols && !main[col]) main[col] = k;
    else rest.push(k);
  }
  const out: (KanaChar | null)[][] = main.some(Boolean) ? [main] : [];
  for (let i = 0; i < rest.length; i += cols) out.push(pad(rest.slice(i, i + cols), cols));
  return out;
}

function pad(list: KanaChar[], cols: number): (KanaChar | null)[] {
  return [...list, ...Array<null>(Math.max(0, cols - list.length)).fill(null)];
}

function chartRows(chars: KanaChar[], groups: KanaGroup[], cols: number, column: (k: KanaChar) => number | null): (KanaChar | null)[][] {
  const rows = groupRows(chars.filter((c) => groups.includes(groupOf(c))));
  const ranked = rows.map((r, i) => ({ r, rank: rowRank(r[0], groupOf(r[0])), i }));
  ranked.sort((a, b) => a.rank - b.rank || a.i - b.i);
  return ranked.flatMap(({ r }) => placeRow(r, cols, column));
}

export type KanaWord = KanaContent['lessons'][number]['words'][number];

/** Practice words from the kana lessons that contain `char` — words from finished lessons first. */
export function wordsWithKana(content: Pick<KanaContent, 'lessons'>, char: string, doneLessons: ReadonlySet<string>, max = 4): KanaWord[] {
  const seen = new Set<string>();
  const done: KanaWord[] = [];
  const rest: KanaWord[] = [];
  for (const l of content.lessons) {
    for (const w of l.words ?? []) {
      if (!w.text.includes(char) || seen.has(w.text)) continue;
      seen.add(w.text);
      (doneLessons.has(l.id) ? done : rest).push(w);
    }
  }
  return [...done, ...rest].slice(0, max);
}

/** Characters that make no sound on their own (small っ, the long-vowel mark). */
export function silentKana(char: string): boolean {
  return /^[っッー]$/.test(char);
}

/** Builds the chart sections of one script. Empty sections are left out. */
export function buildKanaGrid(all: KanaChar[], script: Script): KanaGridSection[] {
  const chars = all.filter((c) => (c.script ?? scriptOf(c.char)) === script);
  const other = chars.filter((c) => !['basic', 'dakuten', 'handakuten', 'youon'].includes(groupOf(c)));
  const sections: KanaGridSection[] = [
    { id: 'basic', title: '기본 글자', cols: 5, rows: chartRows(chars, ['basic'], 5, vowelColumn) },
    { id: 'voiced', title: '탁음 · 반탁음', cols: 5, rows: chartRows(chars, ['dakuten', 'handakuten'], 5, vowelColumn) },
    { id: 'youon', title: '요음', cols: 3, rows: chartRows(chars, ['youon'], 3, youonColumn) },
    {
      id: 'other',
      title: '그 밖의 표기',
      cols: 5,
      rows: Array.from({ length: Math.ceil(other.length / 5) }, (_, i) => pad(other.slice(i * 5, i * 5 + 5), 5)),
    },
  ];
  return sections.filter((s) => s.rows.length > 0);
}
