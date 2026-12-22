// New item card (SPEC §3.5 intro): big text, reading/furigana, 한글 발음 when the step allows it,
// meaning, chips, note, first example (EN: tap-to-gloss); the item audio plays on show (not for っ / ー, which make no
// sound alone: their card plays an example word on demand instead).
import type { IntroStep } from '../../engine/types';
import type { ItemKind, Register } from '../../types/content';
import { audioText } from '../../engine/build';
import { silentKana } from '../../engine/kana';
import { hasRuby, plain } from '../../lib/ruby';
import { useStore } from '../../state/store';
import { TargetText } from '../../components/ui';
import { ActionBar } from '../ActionBar';
import { AudioPair, SpeakButton, useAutoplay } from '../audio';
import { RichText } from '../RichText';
import { promptSize } from './parts';

const KIND_LABEL: Record<ItemKind, string> = { kana: '새 글자', word: '새 단어', expression: '새 표현', kanji: '새 한자' };
const REGISTER_LABEL: Record<Register, string> = { casual: '캐주얼', neutral: '일반', formal: '격식' };

export function IntroView({ step, autoplay, onContinue }: { step: IntroStep; autoplay: boolean; onContinue: () => void }) {
  const item = step.item;
  const lang = item.lang;
  const isKana = item.kind === 'kana';
  const furigana = useStore((s) => s.settings.furigana);
  const speech = audioText(item.ttsText ?? item.text, lang);
  const silent = isKana && silentKana(item.text);
  useAutoplay(silent ? [] : [speech], lang, autoplay);

  const ex = item.examples[0];
  const reading = item.reading && item.reading !== plain(item.text) && (!furigana || !hasRuby(item.text)) ? item.reading : null;
  // 한글 발음 only where the step allows it (early Japanese units / setting "always")
  const showPron = !!item.koPron && step.showKoPron;

  return (
    <div className="step">
      <div className="step-body">
        <div className="ss-eyebrow">
          <span className="pill purple">{KIND_LABEL[item.kind]}</span>
        </div>
        <article className={`card ss-intro ${lang}`}>
          <div className="ss-intro-head">
            <TargetText text={item.text} lang={lang} className={isKana ? 'ss-kana-hero' : promptSize(item.text, lang)} />
            {!silent && <AudioPair lines={[speech]} lang={lang} />}
          </div>
          {reading && (
            <div className="ss-reading" lang="ja">
              {reading}
            </div>
          )}
          {isKana ? (
            <div className="ss-kana-sound">
              {item.koPron && <span className="ss-kana-ko">{item.koPron}</span>}
              {item.romaji && (
                <span className="ss-romaji" lang="en">
                  {item.romaji}
                </span>
              )}
            </div>
          ) : (
            <>
              {showPron && <div className="ss-kopron">한글 발음 · {item.koPron}</div>}
              <p className="ss-meaning">{item.meaning}</p>
            </>
          )}
          {(item.pos || item.register || item.hanja) && (
            <div className="row wrap ss-chips">
              {item.pos && <span className="pill">{item.pos}</span>}
              {item.register && <span className="pill">{REGISTER_LABEL[item.register]}</span>}
              {item.hanja && <span className="pill">{item.hanja}</span>}
            </div>
          )}
          {item.kind === 'kanji' && (item.on?.length || item.kun?.length) ? (
            <dl className="ss-readings">
              {item.on?.length ? (
                <>
                  <dt>음독</dt>
                  <dd lang="ja">{item.on.join('、')}</dd>
                </>
              ) : null}
              {item.kun?.length ? (
                <>
                  <dt>훈독</dt>
                  <dd lang="ja">{item.kun.join('、')}</dd>
                </>
              ) : null}
            </dl>
          ) : null}
          {item.note && (
            <p className="ss-note">
              <RichText text={item.note} lang={lang} />
            </p>
          )}
          {ex && (
            <div className="ss-example">
              <div className="ss-example-main">
                <TargetText text={ex.text} lang={lang} className="ss-example-text" gloss />
                <SpeakButton lines={[audioText(ex.text, lang)]} lang={lang} label={isKana ? '단어 듣기' : '예문 듣기'} />
              </div>
              {step.showKoPron && ex.koPron && <div className="ss-kopron">{ex.koPron}</div>}
              <div className="ss-example-tr">{ex.translation}</div>
            </div>
          )}
        </article>
      </div>
      <ActionBar>
        <button type="button" className={`btn block ${lang}`} onClick={onContinue}>
          알겠어요
        </button>
      </ActionBar>
    </div>
  );
}
