// Tip card: a grammar point or a kana lesson's notes — title, explanation (**bold**, ruby, line breaks), examples with ▶
// (EN examples: tap-to-gloss).
import type { TipStep } from '../../engine/types';
import { audioText, detectLang } from '../../engine/build';
import { TargetText } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { ActionBar } from '../ActionBar';
import { SpeakButton } from '../audio';
import { RichText } from '../RichText';

/** "〜をください — ~을/를 주세요" → target part + Korean part. */
function splitTitle(title: string): [string, string] | null {
  const i = title.indexOf(' — ');
  if (i < 0) return null;
  const head = title.slice(0, i).trim();
  const tail = title.slice(i + 3).trim();
  return head && tail && detectLang(head) !== 'ko' ? [head, tail] : null;
}

export function TipView({ step, showKoPron, onContinue }: { step: TipStep; showKoPron: boolean; onContinue: () => void }) {
  const g = step.grammar;
  const lang = step.lang;
  const parts = splitTitle(g.title);
  return (
    <div className="step">
      <div className="step-body">
        <div className="ss-eyebrow">
          <span className="pill purple">
            <Icon name={step.label ? 'sparkles' : 'book'} size={15} /> {step.label ?? '문법 포인트'}
          </span>
        </div>
        <article className="card ss-tip">
          <h2 className="ss-tip-title">
            {parts ? (
              <>
                <TargetText text={parts[0]} lang={lang} />
                <span className="ss-tip-ko">{parts[1]}</span>
              </>
            ) : (
              <RichText text={g.title} lang={lang} />
            )}
          </h2>
          <p className="ss-tip-body">
            <RichText text={g.explanation} lang={lang} />
          </p>
          {g.examples.length > 0 && (
            <div className="ss-examples">
              {g.examples.map((ex, i) => (
                <div key={i} className="ss-example">
                  <div className="ss-example-main">
                    <TargetText text={ex.text} lang={lang} className="ss-example-text" gloss />
                    <SpeakButton lines={[audioText(ex.text, lang)]} lang={lang} label="예문 듣기" />
                  </div>
                  {showKoPron && ex.koPron && <div className="ss-kopron">{ex.koPron}</div>}
                  <div className="ss-example-tr">{ex.translation}</div>
                </div>
              ))}
            </div>
          )}
        </article>
      </div>
      <ActionBar>
        <button type="button" className={`btn block ${lang}`} onClick={onContinue}>
          확인
        </button>
      </ActionBar>
    </div>
  );
}
