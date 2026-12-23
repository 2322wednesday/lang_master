// Text helpers the session engine shares with the voice scripts (scripts/audio). Node imports this file
// directly (type stripping), so keep it free of app imports and of TypeScript syntax that is not erasable;
// value imports carry their .ts extension.
import type { Lang } from '../types/content';
import { plain } from './ruby.ts';

const HANGUL = /[\uac00-\ud7a3\u3131-\u318e]/;
const JAPANESE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff66-\uff9f]/;

/** Language of a display string: any Hangul → Korean, else any kana/kanji → Japanese, else English. */
export function detectLang(s: string): Lang | 'ko' {
  if (HANGUL.test(s)) return 'ko';
  if (JAPANESE.test(s)) return 'ja';
  return 'en';
}

/** Comparison key for de-duplicating choices. */
export function normKey(s: string): string {
  return plain(s)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s.,!?;:'"“”‘’。、！？「」『』（）()〜~…・-]/g, '');
}

/** The sentence a word bank spells: JA tiles touch, EN tiles are separate words. */
export function joinChunks(chunks: string[], lang: Lang): string {
  return lang === 'ja' ? chunks.join('') : chunks.join(' ');
}

/** Reconstructs the token order that spells `answer` (practice "order" items list tokens shuffled). */
export function orderTokens(tokens: string[], answer: string, lang: Lang): string[] | null {
  const target = normKey(answer);
  const used = new Array(tokens.length).fill(false);
  const out: string[] = [];
  const go = (sofar: string): boolean => {
    if (sofar === target) return out.length === tokens.length;
    for (let i = 0; i < tokens.length; i++) {
      if (used[i]) continue;
      const next = sofar + normKey(tokens[i]);
      if (!target.startsWith(next)) continue;
      used[i] = true;
      out.push(tokens[i]);
      if (go(next)) return true;
      used[i] = false;
      out.pop();
    }
    return false;
  };
  void lang;
  return go('') ? [...out] : null;
}
