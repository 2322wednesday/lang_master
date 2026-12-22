// Tiny markup used in Korean explanations (grammar points, intros, kana notes):
// **bold**, line breaks, and Japanese runs inside Korean text (rendered with lang="ja" + ruby).
// Pure; rendered by home/RichText.tsx and components/ui.tsx MixedText.

export interface BoldPiece {
  text: string;
  bold: boolean;
}

export interface LangPiece {
  text: string;
  /** a run of Japanese (kana, kanji, Japanese punctuation or {漢字|かんじ} ruby markup) */
  ja: boolean;
}

/** "A **B** C" → A / B (bold) / C. An unmatched "**" stays literal. */
export function splitBold(line: string): BoldPiece[] {
  const parts = line.split('**');
  if (parts.length % 2 === 0) {
    // odd number of markers: the last one has no partner → keep it as text
    const tail = parts.pop() ?? '';
    parts[parts.length - 1] += `**${tail}`;
  }
  return parts.map((text, i) => ({ text, bold: i % 2 === 1 })).filter((p) => p.text !== '');
}

/**
 * Japanese characters: iteration marks, 〆, 「」『』、。〜, hiragana, katakana (incl. ー),
 * CJK ideographs and half-width katakana. Hangul and Latin are never part of a run.
 */
const JA_CHAR = '\\u3001-\\u3003\\u3005\\u3006\\u300c-\\u300f\\u301c\\u3041-\\u3096\\u309b-\\u30ff\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff\\uff66-\\uff9f';
const JA_UNIT = `(?:\\{[^{}|]+\\|[^{}|]+\\}|[${JA_CHAR}])`;
/** A run may be joined by "·" (e.g. "ア·カ·サ행"), but never starts or ends with it. */
const JA_RUN = new RegExp(`${JA_UNIT}+(?:\\u00b7${JA_UNIT}+)*`, 'g');

/** Splits Korean text into Korean and Japanese runs: "명사 뒤에 を를" → 명사 뒤에 / を / 를. */
export function splitJa(text: string): LangPiece[] {
  const out: LangPiece[] = [];
  let last = 0;
  for (const m of text.matchAll(JA_RUN)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ text: text.slice(last, i), ja: false });
    out.push({ text: m[0], ja: true });
    last = i + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), ja: false });
  return out;
}

/** True when the text contains any Japanese run. */
export function hasJa(text: string): boolean {
  return splitJa(text).some((p) => p.ja);
}
