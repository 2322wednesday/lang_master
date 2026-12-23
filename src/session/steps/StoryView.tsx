// Story card: dialogue lines appear one by one ("다음 대사"), each with ▶ in its speaker's voice (new lines
// auto-play), translation toggle; "전체 듣기" once every line is shown. EN lines are tap-to-gloss.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { StoryStep } from '../../engine/types';
import { dialogueLines } from '../../lib/spoken';
import { speak, speakLines, stopSpeaking } from '../../lib/tts';
import { unlockAllAudio } from '../../components/common';
import { Icon } from '../../components/Icon';
import { ActionBar } from '../ActionBar';
import { DialogueLines } from './parts';

export function StoryView({ step, autoplay, onContinue }: { step: StoryStep; autoplay: boolean; onContinue: () => void }) {
  const d = step.dialogue;
  const lang = step.lang;
  const said = useMemo(() => dialogueLines(d, lang), [d, lang]);
  const [shown, setShown] = useState(Math.min(1, d.lines.length));
  const [translate, setTranslate] = useState(false);
  const [playingAll, setPlayingAll] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const all = shown >= d.lines.length;

  // the newest line plays automatically
  useEffect(() => {
    const line = said[shown - 1];
    if (!autoplay || !line) return;
    const t = setTimeout(() => void speak(line.text, lang, { voice: line.voice }), 280);
    return () => clearTimeout(t);
  }, [shown, autoplay, said, lang]);

  useEffect(() => {
    if (shown > 1) endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [shown]);

  const playAll = () => {
    unlockAllAudio();
    if (playingAll) {
      stopSpeaking();
      setPlayingAll(false);
      return;
    }
    setPlayingAll(true);
    void speakLines(said, lang, { gapMs: 450 }).finally(() => setPlayingAll(false));
  };

  return (
    <div className="step">
      <div className="step-body">
        <div className="ss-eyebrow">
          <span className="pill purple">
            <Icon name="chat" size={15} /> 대화
          </span>
        </div>
        <div className="stack ss-story-head">
          <h2 className="h2">{d.title}</h2>
          {d.setting && <p className="small muted">{d.setting}</p>}
        </div>
        <div className="row wrap ss-story-tools">
          <button type="button" className={`chip ${translate ? 'on' : ''}`} aria-pressed={translate} onClick={() => setTranslate(!translate)}>
            <Icon name={translate ? 'eyeOff' : 'eye'} size={16} /> {translate ? '해석 숨기기' : '해석 보기'}
          </button>
          {all && d.lines.length > 1 && (
            <button type="button" className={`chip ${playingAll ? 'on' : ''}`} onClick={playAll}>
              <Icon name={playingAll ? 'stop' : 'play'} size={16} /> {playingAll ? '멈추기' : '전체 듣기'}
            </button>
          )}
        </div>
        <DialogueLines dialogue={d} lang={lang} count={shown} showTranslation={translate} showKoPron={step.showKoPron} gloss />
        <div ref={endRef} className="ss-story-end" />
      </div>
      <ActionBar>
        {all ? (
          <button type="button" className={`btn block ${lang}`} onClick={onContinue}>
            계속
          </button>
        ) : (
          <button type="button" className="btn ghost block" onClick={() => setShown((n) => n + 1)}>
            다음 대사 <span className="ss-bar-count">{`${shown}/${d.lines.length}`}</span>
          </button>
        )}
      </ActionBar>
    </div>
  );
}
