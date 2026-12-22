// Renders Korean copy that may contain **bold**, line breaks and Japanese runs.
// Japanese runs go through TargetText (lang="ja", furigana from {漢字|かんじ} markup).
import { Fragment } from 'react';
import { TargetText } from '../components/ui';
import { splitBold, splitJa } from '../lib/richText';

function Runs({ text }: { text: string }) {
  return (
    <>
      {splitJa(text).map((p, i) => (p.ja ? <TargetText key={i} text={p.text} lang="ja" /> : <Fragment key={i}>{p.text}</Fragment>))}
    </>
  );
}

/** Inline content (wrap it in your own <p>/<div>). */
export function RichText({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  return (
    <>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {splitBold(line).map((b, j) =>
            b.bold ? (
              <strong key={j}>
                <Runs text={b.text} />
              </strong>
            ) : (
              <Runs key={j} text={b.text} />
            ),
          )}
        </Fragment>
      ))}
    </>
  );
}

/** Single-line Korean label that may contain kana (e.g. "히라가나 か행"). */
export function MixedText({ text }: { text: string }) {
  return <Runs text={text} />;
}
