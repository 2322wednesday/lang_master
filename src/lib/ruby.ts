// Ruby (furigana) markup helpers: "{漢字|かんじ}を{読|よ}む" → segments / plain text / kana reading.
const RUBY = /\{([^{}|]+)\|([^{}|]+)\}/g;

export interface RubySegment {
  base: string;
  rt?: string;
}

/** Text without readings: "{水|みず}を" → "水を". */
export function plain(text: string): string {
  return text.replace(RUBY, '$1');
}

/** Full kana reading: "{水|みず}を" → "みずを". */
export function kanaReading(text: string): string {
  return text.replace(RUBY, '$2');
}

export function hasRuby(text: string): boolean {
  RUBY.lastIndex = 0;
  return RUBY.test(text);
}

export function segments(text: string): RubySegment[] {
  const out: RubySegment[] = [];
  let last = 0;
  for (const m of text.matchAll(RUBY)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ base: text.slice(last, i) });
    out.push({ base: m[1], rt: m[2] });
    last = i + m[0].length;
  }
  if (last < text.length) out.push({ base: text.slice(last) });
  return out;
}

/**
 * Text to feed to TTS. Japanese voices pitch-accent kanji words better than bare kana,
 * so the plain (kanji) text is spoken; pass preferKana for items whose kanji reading is ambiguous.
 */
export function speakable(text: string, preferKana = false): string {
  return preferKana ? kanaReading(text) : plain(text);
}
