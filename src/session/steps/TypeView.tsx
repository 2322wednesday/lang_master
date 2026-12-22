// Typed answer (EN): an inline input in the blank of step.sentence, or a free input.
// Enter = 확인; "힌트" shows the first letters (hint: true); "모르겠어요" reveals the answer.
// Once answered (not in exam mode) the words around the blank are tap-to-gloss.
import { useEffect, useRef, useState } from 'react';
import type { TypeStep } from '../../engine/types';
import { gradeType } from '../../engine/grade';
import { Icon } from '../../components/Icon';
import { ActionBar, BarLink } from '../ActionBar';
import { closestAnswer, hintFor } from '../describe';
import type { GradedViewProps } from '../types';
import { RichText } from '../RichText';
import { Cloze, Instruction, KoPrompt } from './parts';

const HANGUL = /[\u3131-\u318e\uac00-\ud7a3]/;

export function TypeView({ step, revealed, exam, onSubmit }: GradedViewProps<TypeStep>) {
  const [text, setText] = useState('');
  const [hint, setHint] = useState(false);
  const [verdict, setVerdict] = useState<'ok' | 'near' | 'bad' | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const korean = HANGUL.test(text);
  const hintText = step.hint || hintFor(step.answers[0] ?? '');

  // desktop: focus right away (iOS only opens the keyboard on a tap anyway)
  useEffect(() => {
    if (typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches) input.current?.focus({ preventScroll: true });
  }, []);

  const submit = () => {
    if (revealed || !text.trim() || korean) return;
    input.current?.blur();
    const g = gradeType(step, text);
    setVerdict(g.correct ? (g.typo ? 'near' : 'ok') : 'bad');
    onSubmit({ correct: g.correct, nearMiss: !!g.typo, hint, given: g.given, expected: g.expected, closest: closestAnswer(step.answers, text) });
  };
  const giveUp = () => {
    if (revealed) return;
    input.current?.blur();
    setVerdict('bad');
    onSubmit({ correct: false, gaveUp: true, hint, given: text.trim(), expected: step.answers[0] ?? '', closest: step.answers[0] });
  };

  const field = (
    <input
      ref={input}
      className={`ss-type-input ${step.sentence ? 'inline' : 'free'} ${revealed && !exam && verdict ? verdict : ''}`}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault(); // keeps the Enter from also pressing the feedback button
          submit();
        }
      }}
      readOnly={revealed}
      lang={step.lang}
      type="text"
      inputMode="text"
      autoCapitalize="off"
      autoCorrect="off"
      autoComplete="off"
      spellCheck={false}
      enterKeyHint="done"
      aria-label="답 입력"
      size={step.sentence ? Math.max(7, text.length + 2) : undefined}
      placeholder={step.sentence ? undefined : '영어로 입력'}
    />
  );

  return (
    <div className="step">
      <div className="step-body">
        <Instruction text={step.instruction} lang={step.lang} />
        {step.sentence ? (
          <>
            {step.translation && <p className="ss-translation lead">{step.translation}</p>}
            <Cloze sentence={step.sentence} lang={step.lang} className="typing" gloss={revealed && !exam && (step.glossKey ?? true)}>
              {field}
            </Cloze>
            {step.prompt && step.prompt !== step.translation && (
              <p className="ss-meaning-chip">
                <span className="ss-label">뜻</span> <RichText text={step.prompt} lang={step.lang} />
              </p>
            )}
          </>
        ) : (
          <>
            <KoPrompt text={step.prompt} lang={step.lang} />
            {field}
          </>
        )}
        {korean && !revealed && (
          <p className="ss-warn" role="alert">
            <Icon name="keyboard" size={18} /> 영어 키보드로 바꿔 주세요
          </p>
        )}
        {!revealed && (
          <div className="ss-hint-row">
            {hint ? (
              <p className="ss-hint" lang="en" aria-live="polite">
                <span className="ss-label">힌트</span> {hintText}
              </p>
            ) : (
              hintText && (
                <button type="button" className="chip" onClick={() => setHint(true)}>
                  <Icon name="sparkles" size={16} /> 힌트 보기
                </button>
              )
            )}
          </div>
        )}
      </div>
      {!revealed && (
        <ActionBar>
          <div className="ss-bar-row">
            {!exam && <BarLink onClick={giveUp}>모르겠어요</BarLink>}
            <button type="button" className="btn en grow" disabled={!text.trim() || korean} onClick={submit}>
              {exam ? '다음' : '확인'}
            </button>
          </div>
        </ActionBar>
      )}
    </div>
  );
}
