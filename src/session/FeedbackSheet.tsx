// Feedback after "확인" (SPEC §3.5): correct (green), near miss (amber, diff), wrong (red: 정답, diff,
// explanation, ▶, "Claude에게 물어보기", "계속"). Never advances on its own.
import { useEffect, useMemo, useRef } from 'react';
import type { GradedStep, Session } from '../engine/types';
import type { Lang } from '../types/content';
import { normKey } from '../engine/build';
import { mistakeQuestion } from '../ai/templates';
import { findUnitMeta } from '../lib/content';
import { speak } from '../lib/tts';
import { useStore } from '../state/store';
import { AskClaudeLink } from '../components/AskClaude';
import { Icon } from '../components/Icon';
import { answerSpeech, exerciseLabel, expectedDisplay, extraContext, promptText } from './describe';
import { answerDiff, type DiffPart } from './diff';
import { AudioPair } from './audio';
import { RichText } from './RichText';
import { TextIn } from './steps/parts';
import type { StepResult } from './types';

export type FeedbackTone = 'ok' | 'near' | 'bad';

export function feedbackTone(r: StepResult): FeedbackTone {
  if (!r.correct) return 'bad';
  return r.nearMiss ? 'near' : 'ok';
}

function DiffText({ parts, lang }: { parts: DiffPart[]; lang: Lang }) {
  return (
    <span className="ss-diff" lang={lang}>
      {parts.map((p, i) => (
        <span key={i} className={p.kind === 'same' ? undefined : `ss-diff-${p.kind}`}>
          {p.text}
        </span>
      ))}
    </span>
  );
}

function explanationOf(step: GradedStep): string | undefined {
  return step.kind === 'choice' || step.kind === 'build' || step.kind === 'type' ? step.explanation : undefined;
}

export function FeedbackSheet({
  session,
  step,
  result,
  autoplay,
  onContinue,
  onShown,
}: {
  session: Session;
  step: GradedStep;
  result: StepResult;
  /** settings.autoplayAudio (and audio unlocked): the answer is spoken after a correct answer */
  autoplay: boolean;
  onContinue: () => void;
  /**
   * once, when the sheet has slid up and the learner has not touched the page meanwhile (the caller can
   * bring what the answer revealed into view above the sheet without moving the page under a finger)
   */
  onShown?: (sheet: HTMLElement) => void;
}) {
  const tone = feedbackTone(result);
  const lang = step.lang;
  const shown = expectedDisplay(step);
  const voice = useMemo(() => answerSpeech(step), [step]);
  const explanation = explanationOf(step);
  const maxUrlLen = useStore((s) => s.settings.claude.maxUrlLen);
  const next = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const onShownRef = useRef(onShown);
  onShownRef.current = onShown;

  // typed / built answers: what differs from the (closest) accepted answer
  const typed = step.kind === 'type' || step.kind === 'build';
  const target = result.closest ?? result.expected;
  const diff = typed && result.given.trim() && tone !== 'ok' ? answerDiff(result.given, target) : null;
  // a correct answer that differs from the canonical one: show the canonical form as well
  const alt = tone === 'ok' && typed && shown && normKey(result.given) !== normKey(result.expected) ? shown : null;

  // chime first (played by the runner), then the voice of the answer
  useEffect(() => {
    if (!autoplay || tone === 'bad' || !voice?.auto) return;
    const t = window.setTimeout(() => void speak(voice.text, voice.lang), 450);
    return () => window.clearTimeout(t);
  }, [autoplay, tone, voice]);

  // keyboard users land on "계속" (no scroll jump on touch devices)
  useEffect(() => {
    next.current?.focus({ preventScroll: true });
  }, []);

  // once the sheet has slid up (400 ms at the latest: with reduced motion there is no animation), unless
  // the learner has touched, scrolled or typed since
  useEffect(() => {
    const el = sheet.current;
    if (!el) return;
    let done = false;
    const fire = () => {
      if (done) return;
      done = true;
      onShownRef.current?.(el);
    };
    const onEnd = (e: AnimationEvent) => {
      if (e.target === el) fire();
    };
    const busy = () => {
      done = true;
    };
    const touches = ['pointerdown', 'wheel', 'keydown'] as const;
    el.addEventListener('animationend', onEnd);
    for (const type of touches) window.addEventListener(type, busy, { capture: true, passive: true });
    const timer = window.setTimeout(fire, 400);
    return () => {
      done = true;
      el.removeEventListener('animationend', onEnd);
      for (const type of touches) window.removeEventListener(type, busy, { capture: true });
      window.clearTimeout(timer);
    };
  }, []);

  const fitted = useMemo(() => {
    if (tone !== 'bad') return null;
    return mistakeQuestion(
      {
        lang,
        unitTitle: (session.unitId ? findUnitMeta(session.unitId)?.title : undefined) ?? session.title,
        exerciseType: exerciseLabel(step),
        question: promptText(step),
        myAnswer: result.gaveUp ? '' : result.given,
        correctAnswer: result.expected,
        extraContext: extraContext(step),
      },
      maxUrlLen,
    );
  }, [tone, lang, session, step, result, maxUrlLen]);

  const title = tone === 'ok' ? '정답이에요!' : tone === 'near' ? '거의 맞았어요' : result.gaveUp ? '정답을 확인해 봐요' : '정답은 이거예요';
  const answer = tone === 'bad' && shown && !diff ? shown : null;
  const hasBody = tone === 'near' || !!answer || !!diff || !!alt || !!explanation;

  return (
    <section ref={sheet} className={`ss-feedback ${tone}`} role="status" aria-live="polite" aria-label="채점 결과">
      <div className="ss-fb-head">
        <Icon name={tone === 'bad' ? 'xCircle' : 'checkCircle'} size={26} />
        <h2 className="ss-fb-title">{title}</h2>
        {voice && <AudioPair lines={[voice.text]} lang={voice.lang} />}
      </div>

      {/* answer and explanation scroll inside the sheet, which never takes more than about half the screen:
          the question, its choices and their meanings stay reachable above it on small phones */}
      {hasBody && (
        <div className="ss-fb-body">
          {tone === 'near' && <p className="ss-fb-note">철자를 한 번 더 확인해 보세요.</p>}

          {answer && (
            <p className="ss-fb-answer">
              <span className="ss-label">정답</span>
              <TextIn text={answer.text} lang={answer.lang} className="ss-fb-answer-text" />
            </p>
          )}

          {diff && (
            <div className="ss-fb-diff">
              <p>
                <span className="ss-label">내 답</span>
                <DiffText parts={diff.given} lang={lang} />
              </p>
              <p>
                <span className="ss-label">정답</span>
                <DiffText parts={diff.expected} lang={lang} />
              </p>
            </div>
          )}

          {alt && (
            <p className="ss-fb-answer small">
              <span className="ss-label">기본 표현</span>
              <TextIn text={alt.text} lang={alt.lang} />
            </p>
          )}

          {explanation && (
            <p className="ss-fb-expl">
              <RichText text={explanation} lang={lang} />
            </p>
          )}
        </div>
      )}

      <div className="ss-fb-actions">
        {fitted && (
          <AskClaudeLink
            fitted={fitted}
            className="btn ghost ss-fb-claude"
            context={`${session.unitId ?? session.id} · ${result.expected}`}
          />
        )}
        <button ref={next} type="button" className={`btn block ss-fb-next ${tone === 'bad' ? 'bad' : 'ok'}`} onClick={onContinue}>
          계속
        </button>
      </div>
    </section>
  );
}
