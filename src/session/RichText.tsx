// Korean explanation text with **bold**, line breaks and embedded Japanese (marked lang="ja", with ruby).
import { Fragment, type ReactNode } from 'react';
import type { Lang } from '../types/content';
import { TargetText } from '../components/ui';

/** Runs of Japanese script (kana, kanji, Japanese punctuation) or ruby markup {漢字|かんじ}. */
const JA_RUN = /(?:\{[^{}|]+\|[^{}|]+\}|[\u3005\u3006\u3001\u3002\u300c-\u300f\u301c\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff01\uff1f\uff66-\uff9f])+/g;

function runs(text: string, lang: Lang): ReactNode {
  if (lang !== 'ja') return text;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(JA_RUN)) {
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    out.push(<TargetText key={i} text={m[0]} lang="ja" />);
    last = i + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function bold(line: string, lang: Lang): ReactNode[] {
  const parts = line.split('**');
  // an unmatched ** stays literal
  if (parts.length % 2 === 0) parts.splice(parts.length - 2, 2, `${parts[parts.length - 2]}**${parts[parts.length - 1]}`);
  return parts.map((p, i) => (i % 2 === 1 ? <strong key={i}>{runs(p, lang)}</strong> : <Fragment key={i}>{runs(p, lang)}</Fragment>));
}

/** Explanation text: `lang` = the course language (Japanese runs get lang="ja" and furigana). */
export function RichText({ text, lang, className }: { text: string; lang: Lang; className?: string }) {
  const lines = text.split(/\r?\n/);
  return (
    <span className={className}>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {bold(line, lang)}
        </Fragment>
      ))}
    </span>
  );
}
