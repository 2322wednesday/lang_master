// Word-bank sentence building (and kana spelling, dictation): tap a tile to move it up / back down.
// JA tiles join without spaces, EN with spaces; graded with gradeBuild. A dictation's sentence appears
// once answered, tap-to-gloss (EN).
import { useState } from 'react';
import type { BuildStep } from '../../engine/types';
import { buildAnswerText } from '../../engine/build';
import { gradeBuild, joinChunks } from '../../engine/grade';
import { plain } from '../../lib/ruby';
import { TargetText } from '../../components/ui';
import { ActionBar, BarLink } from '../ActionBar';
import { AudioPair, useAutoplay } from '../audio';
import type { GradedViewProps } from '../types';
import { Instruction, KoPrompt, ListenPrompt, TargetPrompt, TextIn } from './parts';

export function BuildView({ step, revealed, exam, autoplay, onPlay, onAutoplay, onSubmit }: GradedViewProps<BuildStep>) {
  const [sel, setSel] = useState<number[]>([]);
  const [verdict, setVerdict] = useState<'ok' | 'bad' | null>(null);
  const lang = step.lang;
  const audio = step.audio?.filter((a) => a.trim()) ?? [];
  useAutoplay(audio, lang, autoplay, onPlay, onAutoplay);

  const used = new Set(sel);
  const chunks = sel.map((i) => step.bank[i]);
  const hidden = !!step.listenOnly && !revealed;

  const add = (i: number) => {
    if (revealed || used.has(i)) return;
    setSel([...sel, i]);
  };
  const remove = (pos: number) => {
    if (revealed) return;
    setSel(sel.filter((_, k) => k !== pos));
  };
  const submit = () => {
    if (revealed || !sel.length) return;
    const g = gradeBuild(step, chunks);
    setVerdict(g.correct ? 'ok' : 'bad');
    onSubmit({ correct: g.correct, given: g.given, expected: g.expected });
  };
  const giveUp = () => {
    if (revealed) return;
    setVerdict('bad');
    onSubmit({ correct: false, gaveUp: true, given: chunks.length ? plain(joinChunks(chunks, lang)) : '', expected: plain(buildAnswerText(step)) });
  };

  return (
    <div className="step">
      <div className="step-body">
        <Instruction text={step.instruction} lang={lang} />
        {hidden ? (
          <ListenPrompt lines={audio} lang={lang} onPlay={onPlay} caption="들리는 대로 배열하세요" />
        ) : step.listenOnly || step.promptLang !== 'ko' ? (
          <TargetPrompt
            text={step.prompt}
            lang={step.promptLang === 'ko' ? lang : step.promptLang}
            audio={audio}
            onPlay={onPlay}
            gloss={revealed && !exam}
          />
        ) : (
          <div className="ss-ko-row">
            <KoPrompt text={step.prompt} lang={lang} />
            {audio.length > 0 && <AudioPair lines={audio} lang={lang} onPlay={onPlay} />}
          </div>
        )}
        {revealed && step.listenOnly && step.translation && <p className="ss-translation">{step.translation}</p>}

        <div className={`answer-line ss-answer ${lang} ${revealed && verdict && !exam ? verdict : ''}`} aria-label="내가 만든 문장">
          <div className="tiles">
            {sel.map((bi, pos) => (
              <button key={bi} type="button" className="tile ss-tile" onClick={() => remove(pos)} disabled={revealed}>
                <TargetText text={step.bank[bi]} lang={lang} />
              </button>
            ))}
          </div>
        </div>
        <div className="tiles ss-bank" role="group" aria-label="단어 조각">
          {step.bank.map((t, i) =>
            used.has(i) ? (
              <span key={i} className="tile placeholder ss-tile" aria-hidden="true">
                <TextIn text={t} lang={lang} />
              </span>
            ) : (
              <button key={i} type="button" className="tile ss-tile" onClick={() => add(i)} disabled={revealed}>
                <TargetText text={t} lang={lang} />
              </button>
            ),
          )}
        </div>
      </div>
      {!revealed && (
        <ActionBar>
          <div className="ss-bar-row">
            {!exam && <BarLink onClick={giveUp}>모르겠어요</BarLink>}
            <button type="button" className={`btn ${lang} grow`} disabled={!sel.length} onClick={submit}>
              {exam ? '다음' : '확인'}
            </button>
          </div>
        </ActionBar>
      )}
    </div>
  );
}
