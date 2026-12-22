// Tap-to-gloss: place Korean glosses on the words of an English sentence.
// Shared by the app (GlossText) and scripts/validate-content.mjs. Node imports this file directly
// (type stripping), so keep it free of runtime imports and of TypeScript syntax that is not erasable
// (no enums, namespaces or parameter properties).
import type { GlossEntry } from '../types/content';

export interface GlossToken {
  text: string;
  /** a word: letters/digits with inner apostrophes and hyphens ("Where'd", "follow-up"). Only words take glosses. */
  word: boolean;
}

export interface GlossSegment {
  text: string;
  /** index into the entry list when this run of the sentence carries a gloss */
  entry?: number;
}

export interface GlossPlacement {
  /** the whole sentence, in order: plain runs and glossed runs (a phrase interrupted by other words gives several runs with the same entry) */
  segments: GlossSegment[];
  /** entries that could not be placed: words not in the sentence, out of order, or overlapping an earlier entry */
  missing: number[];
  /** entries written with " … " whose parts turned out to be next to each other (the gap mark is not needed) */
  needlessGap: number[];
  /** every word of the sentence with the index of the entry covering it (-1 = none) */
  words: { text: string; entry: number }[];
}

const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*(?:-[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*)*/gu;
/** " … " (or "...") inside an entry's text: the phrase continues after other words */
const GAP = /\s*(?:…|\.\.\.)\s*/;
/** the blank of a fill-in sentence; a phrase never spans it */
const BLANK = /_{2,}/;

export function tokenize(text: string): GlossToken[] {
  const out: GlossToken[] = [];
  let last = 0;
  for (const m of text.matchAll(WORD)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ text: text.slice(last, i), word: false });
    out.push({ text: m[0], word: true });
    last = i + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), word: false });
  return out;
}

const wordKey = (w: string): string => w.replace(/’/g, "'").toLowerCase();

/** The words of an entry's text, split into parts at " … ". An empty part means a malformed gap. */
export function glossParts(text: string): string[][] {
  return text.split(GAP).map((p) => Array.from(p.matchAll(WORD), (m) => wordKey(m[0])));
}

/**
 * Places entries on the sentence. Entries are listed in sentence order (by their first word); each
 * covers whole words, never a word another entry covers. Matching ignores case, curly apostrophes and
 * the punctuation between words ("Oh, nice" fits "Oh, nice!"). Entries that do not fit are reported in
 * `missing` and left out, so the app can show a sentence whose words changed (e.g. a blanked target).
 */
export function placeGlosses(sentence: string, entries: readonly GlossEntry[]): GlossPlacement {
  const tokens = tokenize(sentence);
  const wordTok: number[] = [];
  const barrier: boolean[] = []; // barrier[w]: a blank sits between word w-1 and word w
  let sawBlank = false;
  tokens.forEach((t, ti) => {
    if (t.word) {
      wordTok.push(ti);
      barrier.push(sawBlank);
      sawBlank = false;
    } else if (BLANK.test(t.text)) sawBlank = true;
  });
  const words = wordTok.map((ti) => wordKey(tokens[ti].text));
  const owner = words.map(() => -1);
  const missing: number[] = [];
  const needlessGap: number[] = [];

  const fits = (s: number, part: string[]): boolean => {
    if (!part.length || s + part.length > words.length) return false;
    for (let k = 0; k < part.length; k++) {
      if (owner[s + k] !== -1 || words[s + k] !== part[k]) return false;
      if (k > 0 && barrier[s + k]) return false;
    }
    return true;
  };

  let cursor = 0;
  entries.forEach((e, ei) => {
    const parts = e && typeof e.text === 'string' ? glossParts(e.text) : [];
    if (!parts.length || parts.some((p) => !p.length)) {
      missing.push(ei);
      return;
    }
    for (let s = cursor; s < words.length; s++) {
      if (!fits(s, parts[0])) continue;
      const spans: [number, number][] = [[s, s + parts[0].length]];
      let pos = s + parts[0].length;
      let ok = true;
      for (const p of parts.slice(1)) {
        let q = pos;
        while (q < words.length && !fits(q, p)) q++;
        if (q >= words.length) {
          ok = false;
          break;
        }
        spans.push([q, q + p.length]);
        pos = q + p.length;
      }
      if (!ok) continue;
      for (const [a, b] of spans) for (let w = a; w < b; w++) owner[w] = ei;
      // parts that touch need no " … " — unless a blank sits between them (the phrase may not span it)
      if (spans.some(([a], i) => i > 0 && a === spans[i - 1][1] && !barrier[a])) needlessGap.push(ei);
      cursor = s + 1;
      return;
    }
    missing.push(ei);
  });

  // Segments: a glossed run keeps the spaces/punctuation between its own adjacent words, so a phrase
  // highlights as one piece; everything else is plain text.
  const segments: GlossSegment[] = [];
  const push = (text: string, entry: number | undefined) => {
    if (!text) return;
    const prev = segments[segments.length - 1];
    if (prev && prev.entry === entry) prev.text += text;
    else segments.push(entry === undefined ? { text } : { text, entry });
  };
  let pending = '';
  let lastWord = -1;
  let wi = 0;
  for (const t of tokens) {
    if (!t.word) {
      pending += t.text;
      continue;
    }
    const o = owner[wi];
    const joins = o !== -1 && lastWord === wi - 1 && wi > 0 && owner[wi - 1] === o && !BLANK.test(pending);
    push(pending, joins ? o : undefined);
    push(t.text, o === -1 ? undefined : o);
    pending = '';
    lastWord = wi;
    wi++;
  }
  push(pending, undefined);

  return {
    segments,
    missing,
    needlessGap,
    words: wordTok.map((ti, i) => ({ text: tokens[ti].text, entry: owner[i] })),
  };
}
