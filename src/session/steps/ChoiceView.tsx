// Multiple choice, every ChoiceStep mode: meaning / reverse / listen / fill / respond / fix /
// kana-read / kana-listen / kanji-read / story / test (+ situation, passage, quote, ___ sentence, translation).
// Once answered (never in exam mode) every choice shows its note (Choice.note: the meaning of a word, the
// word of a meaning …) and the English sentence parts become tap-to-gloss; before that nothing is tappable.
import { useState, type ReactNode } from 'react';
import type { Dialogue } from '../../types/content';
import type { Choice, ChoiceStep, TextLang } from '../../engine/types';
import { detectLang } from '../../engine/build';
import { gradeChoice } from '../../engine/grade';
import { plain } from '../../lib/ruby';
import { MixedText, TargetText } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { ActionBar } from '../ActionBar';
import { AudioPair, useAutoplay } from '../audio';
import { promptLines } from '../describe';
import type { GradedViewProps } from '../types';
import { RichText } from '../RichText';
import { Cloze, DialogueRecall, Instruction, KoPrompt, ListenPrompt, TargetPrompt, TextIn, Transcript } from './parts';

/** The second line of a choice after answering: smaller and muted (JA keeps lang="ja" and furigana). */
function ChoiceNote({ c }: { c: Choice }) {
  const lang = c.noteLang ?? 'ko';
  const text = c.note ?? '';
  return (
    <span className="choice-note ss-choice-note">
      {lang === 'ko' ? text : lang === 'ja' ? <MixedText text={text} lang="ja" /> : <TargetText text={text} lang="en" />}
    </span>
  );
}

export function ChoiceView({
  step,
  revealed,
  exam,
  autoplay,
  onPlay,
  onAutoplay,
  onSubmit,
  dialogue,
}: GradedViewProps<ChoiceStep> & { dialogue?: Dialogue }) {
  const [picked, setPicked] = useState<number | null>(null);
  const lang = step.lang;
  const audio = promptLines(step);
  useAutoplay(audio, lang, autoplay, onPlay, onAutoplay);

  const promptLang: TextLang = step.promptLang ?? (step.prompt ? detectLang(step.prompt) : 'ko');
  const hidden = !!step.hidePromptUntilAnswered && !revealed;
  // the audio is separate listening material (authored listening, Korean question) rather than the prompt read aloud
  const material = audio.length > 0 && !step.hidePromptUntilAnswered && (!!step.transcript?.length || promptLang === 'ko' || !step.prompt);
  const correct = step.choices[step.answer];
  const grid = step.choices.length >= 3 && step.choices.every((c) => [...plain(c.text)].length <= 4);
  const bigGlyphs = grid && step.choices.every((c) => c.lang === 'ja' && [...plain(c.text)].length <= 2);
  // after answering only (no reveal per question in exam mode): notes under the choices, tap-to-gloss on the sentence parts
  const after = revealed && !exam;
  const notes = after && step.choices.some((c) => !!c.note?.trim());

  const submit = () => {
    if (picked == null || revealed) return;
    const g = gradeChoice(step, picked);
    const c = step.choices[picked];
    onSubmit({
      correct: g.correct,
      given: plain(g.given),
      expected: plain(g.expected),
      confusedWith: !g.correct && c?.itemId && !step.itemIds.includes(c.itemId) ? c.itemId : undefined,
    });
  };

  let prompt: ReactNode = null;
  if (hidden) prompt = <ListenPrompt lines={audio} lang={lang} onPlay={onPlay} caption="잘 듣고 골라 보세요" />;
  else if (step.prompt) {
    if (promptLang === 'ko') prompt = <KoPrompt text={step.prompt} lang={lang} />;
    else if (step.mode === 'respond')
      prompt = (
        <div className="ss-bubble-row">
          <div className="ss-bubble">
            <TargetText text={step.prompt} lang={promptLang} gloss={after} />
          </div>
          {audio.length > 0 && <AudioPair lines={audio} lang={lang} onPlay={onPlay} />}
        </div>
      );
    else prompt = <TargetPrompt text={step.prompt} lang={promptLang} audio={material ? undefined : audio} onPlay={onPlay} gloss={after} />;
  }

  // preview of the picked option inside the blank; the correct one once answered
  let blank: ReactNode = undefined;
  if (step.sentence) {
    if (revealed && correct) blank = <TextIn text={correct.text} lang={correct.lang} className="ss-blank-fill ok" />;
    else if (picked != null) blank = <TextIn text={step.choices[picked].text} lang={step.choices[picked].lang} className="ss-blank-fill" />;
  }

  return (
    <div className="step">
      <div className="step-body">
        <Instruction text={step.instruction} lang={lang} />
        {step.situation && (
          <div className="ss-situation">
            <Icon name="info" size={18} />
            <RichText text={step.situation} lang={lang} />
          </div>
        )}
        {step.passage && (
          <div className="ss-passage">
            <TargetText text={step.passage} lang={lang} gloss={after} />
          </div>
        )}
        {dialogue && step.mode === 'story' && <DialogueRecall dialogue={dialogue} lang={lang} gloss={after} />}
        {material && <ListenPrompt lines={audio} lang={lang} onPlay={onPlay} />}
        {prompt}
        {step.quote && (
          <blockquote className="ss-quote">
            <TargetText text={step.quote} lang={lang} gloss={after} />
          </blockquote>
        )}
        {step.sentence && (
          <Cloze sentence={step.sentence} lang={lang} gloss={after && (step.glossKey ?? true)}>
            {blank}
          </Cloze>
        )}
        {step.translation && !hidden && <p className="ss-translation">{step.translation}</p>}
        {revealed && material && step.transcript?.length ? <Transcript lines={step.transcript} lang={lang} gloss={after} /> : null}

        <div className={`ss-choices ${grid ? 'grid' : ''} ${bigGlyphs ? 'glyphs' : ''} ${notes ? 'noted' : ''}`} role="group" aria-label="선택지">
          {step.choices.map((c, i) => {
            const isAnswer = i === step.answer;
            const state = revealed ? (isAnswer ? 'ok' : i === picked ? 'bad' : 'dim') : picked === i ? 'sel' : '';
            return (
              <button
                key={i}
                type="button"
                className={`choice ss-choice ${state}`}
                aria-pressed={picked === i}
                disabled={revealed}
                onClick={() => setPicked(i)}
              >
                {!grid && <span className="key">{i + 1}</span>}
                <span className="ss-choice-main">
                  <TextIn text={c.text} lang={c.lang} className="ss-choice-text" />
                  {notes && c.note?.trim() ? <ChoiceNote c={c} /> : null}
                </span>
                {revealed && isAnswer && <Icon name="checkCircle" size={22} title="정답" />}
                {revealed && !isAnswer && i === picked && <Icon name="xCircle" size={22} title="내가 고른 답" />}
              </button>
            );
          })}
        </div>
      </div>
      {!revealed && (
        <ActionBar>
          <button type="button" className={`btn block ${lang}`} disabled={picked == null} onClick={submit}>
            {exam ? '다음' : '확인'}
          </button>
        </ActionBar>
      )}
    </div>
  );
}
