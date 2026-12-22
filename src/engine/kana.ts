// Kana rules of the session engine (pure): which kana make no sound on their own, which spellings
// sound the same (they must never be offered side by side in a listening question), and how a kana
// lesson with many new characters is played in short parts (progress kept in progress.kana).
import { kanaReading } from '../lib/ruby';

// ---------------------------------------------------------------- sound

/** Characters that make no sound on their own (small っ/ッ, the long-vowel mark ー): never asked by ear or spoken alone. */
export function silentKana(text: string): boolean {
  return /^[っッー]$/.test(text.trim());
}

/** Katakana → hiragana (ー and other characters unchanged). */
function hiragana(s: string): string {
  return Array.from(s, (ch) => {
    const c = ch.codePointAt(0) ?? 0;
    return c >= 0x30a1 && c <= 0x30f6 ? String.fromCodePoint(c - 0x60) : ch;
  }).join('');
}

const VOWEL_OF: Record<string, 'a' | 'i' | 'u' | 'e' | 'o'> = {};
for (const [v, chars] of [
  ['a', 'あかがさざただなはばぱまやらわゃぁゎ'],
  ['i', 'いきぎしじちぢにひびぴみりぃゐ'],
  ['u', 'うくぐすずつづぬふぶぷむゆるゅぅゔ'],
  ['e', 'えけげせぜてでねへべぺめれぇゑ'],
  ['o', 'おこごそぞとどのほぼぽもよろをょぉ'],
] as const)
  for (const ch of chars) VOWEL_OF[ch] = v;
const VOWEL_KANA = { a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お' } as const;

/**
 * How a kana string sounds, as a comparison key: katakana folded to hiragana, を = お, ぢ = じ,
 * づ = ず, ゐ/ゑ = い/え, long vowels written えい/おう or with ー folded to the doubled vowel
 * (えい = ええ, おう = おお, ケー = けえ). Non-kana characters and punctuation are dropped.
 */
export function kanaSound(text: string): string {
  const src = hiragana(kanaReading(text).normalize('NFKC'))
    .replace(/を/g, 'お')
    .replace(/ぢ/g, 'じ')
    .replace(/づ/g, 'ず')
    .replace(/ゐ/g, 'い')
    .replace(/ゑ/g, 'え');
  let out = '';
  let vowel: string | null = null;
  for (const ch of src) {
    if (ch === 'ー') {
      if (vowel) out += VOWEL_KANA[vowel as keyof typeof VOWEL_KANA];
      continue;
    }
    if (!/[\u3041-\u3096]/.test(ch)) {
      if (/[\s。、！？!?.,・「」『』（）()〜~…]/.test(ch)) continue;
      out += ch;
      vowel = null;
      continue;
    }
    if (ch === 'い' && vowel === 'e') {
      out += 'え';
      continue;
    }
    if (ch === 'う' && vowel === 'o') {
      out += 'お';
      continue;
    }
    out += ch;
    vowel = VOWEL_OF[ch] ?? null;
  }
  return out;
}

/** 한글 발음 as a comparison key: spacing ignored, every dash or long mark the same ("에-" = "에 ー"). */
export function pronKey(koPron: string): string {
  return koPron.replace(/\s+/g, '').replace(/[ー－—–‐-]/g, '-');
}

/** Romaji as a comparison key ("Ō" = "ō", spaces and punctuation ignored). */
function romajiKey(romaji: string): string {
  return romaji.normalize('NFC').toLowerCase().replace(/[^\p{L}]/gu, '');
}

export interface Sounding {
  text: string;
  /** kana reading (JA items); the text is used when absent */
  reading?: string;
  koPron?: string;
  romaji?: string;
}

/**
 * The two would sound the same when read aloud: same kana sound (お/を, じ/ぢ, ず/づ, えい/ええ,
 * おう/おお, ヲ/オ, ヘ/へ …), or the same 한글 발음 or romaji in the content.
 */
export function soundsSame(a: Sounding, b: Sounding): boolean {
  const ka = kanaSound(a.reading ?? a.text);
  if (ka && ka === kanaSound(b.reading ?? b.text)) return true;
  if (a.koPron && b.koPron && pronKey(a.koPron) === pronKey(b.koPron)) return true;
  if (a.romaji && b.romaji && romajiKey(a.romaji) && romajiKey(a.romaji) === romajiKey(b.romaji)) return true;
  return false;
}

// ---------------------------------------------------------------- lesson parts

/** A kana lesson with at most this many new characters is played in one go. */
export const KANA_SINGLE_MAX = 7;
/** New characters per part of a longer lesson (≈ 21 graded steps a part). */
export const KANA_PART_MAX = 6;

/** Number of parts a kana lesson with `newChars` new characters is played in. */
export function kanaPartCount(newChars: number): number {
  return newChars <= KANA_SINGLE_MAX ? 1 : Math.ceil(newChars / KANA_PART_MAX);
}

/**
 * Splits a lesson's new characters into kanaPartCount() parts in content order: parts of at most
 * KANA_PART_MAX, cut between rows (KanaChar.row: きゃ행 | しゃ행 …) wherever possible, sizes as even as
 * possible, a shorter part last. A lesson without new characters is one empty part (its words still play).
 */
export function splitKanaParts<T extends { row?: string }>(chars: readonly T[]): T[][] {
  const n = chars.length;
  const k = kanaPartCount(n);
  if (k <= 1) return [[...chars]];
  const lo = n >= 3 * k ? 3 : 1;
  const hi = KANA_PART_MAX;
  const rowCut = (i: number) => i === 0 || i === n || (chars[i - 1].row ?? '') !== (chars[i].row ?? '');
  // best[p][j]: cost of the first j characters in p parts; from[p][j]: where the p-th part starts
  const best: number[][] = Array.from({ length: k + 1 }, () => Array<number>(n + 1).fill(Infinity));
  const from: number[][] = Array.from({ length: k + 1 }, () => Array<number>(n + 1).fill(-1));
  best[0][0] = 0;
  for (let p = 1; p <= k; p++)
    for (let j = 1; j <= n; j++)
      for (let i = Math.max(0, j - hi); i <= j - lo; i++) {
        if (best[p - 1][i] === Infinity) continue;
        const size = j - i;
        const cost = best[p - 1][i] + size * size + (rowCut(j) ? 0 : 100);
        // ties go to the later start: earlier parts are the longer ones
        if (cost <= best[p][j]) {
          best[p][j] = cost;
          from[p][j] = i;
        }
      }
  if (best[k][n] === Infinity) {
    // cannot happen with kanaPartCount (k · KANA_PART_MAX ≥ n); plain even split as a fallback
    const size = Math.ceil(n / k);
    return Array.from({ length: k }, (_, i) => chars.slice(i * size, (i + 1) * size)).filter((p) => p.length);
  }
  const out: T[][] = [];
  for (let p = k, j = n; p > 0; p--) {
    const i = from[p][j];
    out.unshift(chars.slice(i, j));
    j = i;
  }
  return out;
}

/** progress.kana key of a finished part that is not the lesson's last one ("kana-h13#2"). */
export function kanaPartKey(lessonId: string, part: number): string {
  return `${lessonId}#${part}`;
}

/** progress.kana key a finished kana session records: the lesson id itself after its last part. */
export function kanaProgressKey(lessonId: string, part?: { index: number; count: number }): string {
  return part && part.count > 1 && part.index < part.count ? kanaPartKey(lessonId, part.index) : lessonId;
}

/** Times each part was finished (index 0 = part 1). The last part counts the lesson's own record, so
 *  a lesson finished in one go before it was split shows as [0, …, 0, n]. */
export function kanaPartRuns(kana: Readonly<Record<string, number>>, lessonId: string, parts: number): number[] {
  const count = Math.max(1, parts);
  return Array.from({ length: count }, (_, i) => (i === count - 1 ? (kana[lessonId] ?? 0) : (kana[kanaPartKey(lessonId, i + 1)] ?? 0)));
}

/**
 * The part (1-based) the next session of a lesson plays: the first part not played yet, so a lesson
 * continues where it stopped; once all are done, the least played one (a replay cycles through them).
 */
export function nextKanaPart(kana: Readonly<Record<string, number>>, lessonId: string, parts: number): number {
  const runs = kanaPartRuns(kana, lessonId, parts);
  let at = 0;
  for (let i = 1; i < runs.length; i++) if (runs[i] < runs[at]) at = i;
  return at + 1;
}

/** "요음 ① (2/4)" for a lesson played in parts; the plain title otherwise. */
export function kanaPartTitle(title: string, part: number, parts: number): string {
  return parts > 1 ? `${title} (${part}/${parts})` : title;
}
