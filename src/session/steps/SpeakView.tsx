// Speaking card (C07), self-checked. Front: Korean meaning (recall) or the sentence + ▶ (shadow).
// "말해 봤어요" flips → back: sentence, 한글 발음 (when the step has it), ▶ auto-plays →
// 못 말했어요 (1) / 머뭇거렸어요 (2) / 잘 말했어요 (3).
// Optional "녹음해서 비교" (MediaRecorder, max 15 s): model first, then the learner's take.
// Speech recognition only with settings.speechAutoScore (beta); the learner still picks the grade.
// No sound plays while the microphone is open — recording or recognition — (iOS mutes the mic track
// or reroutes the output, and the recognizer would transcribe the model voice as the learner's answer).
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SpeakStep } from '../../engine/types';
import { audioText, LANG_NAME } from '../../engine/build';
import { gradeSpeak } from '../../engine/grade';
import { plain } from '../../lib/ruby';
import { speak, stopSpeaking } from '../../lib/tts';
import { recognitionSupported, recognizeOnce, recordingSupported, startRecording, type RecognitionHandle, type Recording } from '../../lib/speech';
import { TargetText, toast } from '../../components/ui';
import { unlockAllAudio } from '../../components/common';
import { Icon } from '../../components/Icon';
import { ActionBar, BarLink } from '../ActionBar';
import { AudioPair } from '../audio';
import type { StepResult } from '../types';
import { Instruction, KoPrompt, promptSize } from './parts';

type Rec =
  | { state: 'idle' }
  | { state: 'starting' }
  | { state: 'recording'; since: number }
  | { state: 'stopping' }
  | { state: 'done'; url: string }
  | { state: 'error' };

type Heard = { state: 'idle' } | { state: 'listening' } | { state: 'done'; text: string; score: number } | { state: 'failed' };

const MAX_REC_MS = 15_000;
/** recognizeOnce gives up after 9 s; a recognizer that never reports back must not lock the card. */
const LISTEN_GUARD_MS = 12_000;

/** iOS lets a media element play later only if it was started inside a tap: start muted, then rewind. */
function primeAudio(a: HTMLAudioElement): Promise<void> {
  a.muted = true;
  return a.play().then(
    () => {
      a.pause();
      a.currentTime = 0;
      a.muted = false;
    },
    () => {
      a.muted = false;
    },
  );
}

function playElement(a: HTMLAudioElement): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      window.clearTimeout(guard);
      resolve();
    };
    const guard = window.setTimeout(done, MAX_REC_MS + 3000);
    a.onended = done;
    a.onpause = () => a.paused && done(); // ▶, 다시 녹음 or leaving the app stops it (the pause of primeAudio may arrive late)
    a.onerror = done;
    a.play().catch(done);
  });
}

function clock(ms: number): string {
  const s = Math.min(Math.floor(ms / 1000), MAX_REC_MS / 1000);
  return `0:${String(s).padStart(2, '0')}`;
}

export function SpeakView({
  step,
  autoplay,
  speechAutoScore,
  onSubmit,
}: {
  step: SpeakStep;
  autoplay: boolean;
  speechAutoScore: boolean;
  onSubmit: (r: StepResult) => void;
}) {
  const lang = step.lang;
  const speech = audioText(step.say ?? step.text, lang);
  const shadow = step.mode === 'shadow';
  const [flipped, setFlipped] = useState(false);
  const [gaveUp, setGaveUp] = useState(false);
  const [rec, setRec] = useState<Rec>({ state: 'idle' });
  const [heard, setHeard] = useState<Heard>({ state: 'idle' });
  const [playing, setPlaying] = useState<'compare' | 'mine' | null>(null);
  const [tick, setTick] = useState(0);
  const recording = useRef<Recording | null>(null);
  /** the mic is (being) opened for recording or recognition: no TTS may start */
  const micBusy = useRef(false);
  /** current recognition run: results of an abandoned run are ignored */
  const listenRun = useRef(0);
  const url = useRef<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const alive = useRef(true);
  const canRecord = useMemo(() => recordingSupported(), []);
  const canRecognize = useMemo(() => speechAutoScore && recognitionSupported(), [speechAutoScore]);
  const listening = heard.state === 'listening';
  const micOpen = rec.state === 'starting' || rec.state === 'recording' || rec.state === 'stopping' || listening;
  /** flipping waits for the mic to settle: recording start/stop, or recognition (never stopped early) */
  const barLocked = rec.state === 'starting' || rec.state === 'stopping' || listening;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      recording.current?.cancel();
      recording.current = null;
      micBusy.current = false;
      player.current?.pause();
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = null;
    };
  }, []);

  // shadowing: the model plays when the card appears (never over an open mic)
  useEffect(() => {
    if (!autoplay || !shadow) return;
    const t = window.setTimeout(() => {
      if (!micBusy.current) void speak(speech, lang);
    }, 280);
    return () => window.clearTimeout(t);
  }, [autoplay, shadow, speech, lang]);

  /** Stops the learner's own take, and one that compare() would play next. */
  const hush = () => {
    player.current?.pause();
    player.current = null;
  };

  // leaving the app closes the microphone
  useEffect(() => {
    const onVis = () => {
      if (!document.hidden) return;
      hush();
      if (recording.current) {
        recording.current.cancel();
        recording.current = null;
        micBusy.current = false;
        setRec({ state: 'idle' });
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const stopRec = async () => {
    const r = recording.current;
    if (!r) return;
    recording.current = null;
    setRec({ state: 'stopping' });
    try {
      const res = await r.stop();
      micBusy.current = false;
      if (!alive.current) {
        URL.revokeObjectURL(res.url);
        return;
      }
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = res.url;
      setRec({ state: 'done', url: res.url });
    } catch {
      micBusy.current = false;
      if (alive.current) setRec({ state: 'error' });
    }
  };

  // recording clock + automatic stop at 15 s
  useEffect(() => {
    if (rec.state !== 'recording') return;
    const iv = window.setInterval(() => setTick(Date.now()), 250);
    const stopAt = window.setTimeout(() => void stopRec(), MAX_REC_MS + 150);
    return () => {
      window.clearInterval(iv);
      window.clearTimeout(stopAt);
    };
    // stopRec only touches refs and setters
  }, [rec.state]);

  const startRec = async () => {
    if (micOpen) return;
    micBusy.current = true;
    stopSpeaking();
    player.current?.pause();
    setRec({ state: 'starting' });
    try {
      const r = await startRecording(MAX_REC_MS);
      if (!alive.current || document.hidden) {
        // the card is gone or the app went to the background while the mic was opening
        r.cancel();
        micBusy.current = false;
        if (alive.current) setRec({ state: 'idle' });
        return;
      }
      recording.current = r;
      const now = Date.now();
      setTick(now);
      setRec({ state: 'recording', since: now });
    } catch {
      micBusy.current = false;
      if (!alive.current) return;
      setRec({ state: 'error' });
      toast('마이크를 쓸 수 없어요. 소리 내어 말한 뒤 스스로 확인해 주세요.', 3200);
    }
  };

  const flip = async (giveUp: boolean) => {
    // a recording is stopped first; a mic still opening or a recognizer still listening is waited for (bar locked)
    if (micBusy.current && !recording.current) return;
    if (recording.current) await stopRec();
    if (!alive.current) return;
    setGaveUp(giveUp);
    setFlipped(true);
    if (autoplay)
      window.setTimeout(() => {
        if (alive.current && !micBusy.current) void speak(speech, lang);
      }, 250);
  };

  const playMine = () => {
    if (rec.state !== 'done') return;
    stopSpeaking();
    player.current?.pause();
    const a = new Audio(rec.url);
    player.current = a;
    setPlaying('mine');
    void playElement(a).finally(() => {
      if (alive.current) setPlaying(null);
    });
  };

  const compare = () => {
    if (rec.state !== 'done') return;
    unlockAllAudio();
    stopSpeaking();
    player.current?.pause();
    const a = new Audio(rec.url);
    player.current = a;
    const primed = primeAudio(a);
    setPlaying('compare');
    void speak(speech, lang)
      .then(() => primed)
      .then(() => (alive.current && player.current === a ? playElement(a) : undefined))
      .finally(() => {
        if (alive.current) setPlaying(null);
      });
  };

  /** Recognition ended (result, error or guard): the mic is free again. False for an abandoned run. */
  const endListening = (run: number): boolean => {
    if (run !== listenRun.current) return false;
    listenRun.current += 1;
    micBusy.current = false;
    return alive.current;
  };

  const listen = () => {
    if (micOpen || playing != null) return;
    // the recognizer must not hear the model voice: no autoplay, ▶ or flip while it listens
    micBusy.current = true;
    stopSpeaking();
    const run = ++listenRun.current;
    let handle: RecognitionHandle;
    try {
      // must start inside the tap; never stopped early (iOS recognizers break after stop/abort)
      handle = recognizeOnce(lang);
    } catch {
      if (endListening(run)) setHeard({ state: 'failed' });
      return;
    }
    setHeard({ state: 'listening' });
    handle.result.then(
      (alts) => {
        if (endListening(run)) setHeard({ state: 'done', text: alts[0] ?? '', score: gradeSpeak(step, alts).score });
      },
      () => {
        if (endListening(run)) setHeard({ state: 'failed' });
      },
    );
  };

  useEffect(() => {
    if (!listening) return;
    const run = listenRun.current;
    const t = window.setTimeout(() => {
      if (endListening(run)) setHeard({ state: 'failed' });
    }, LISTEN_GUARD_MS);
    return () => window.clearTimeout(t);
    // endListening only touches refs; one guard per listening period
  }, [listening]);

  const grade = (g: 1 | 2 | 3) =>
    onSubmit({ correct: g > 1, selfGrade: g, given: heard.state === 'done' ? heard.text : '', expected: plain(step.text), skipFeedback: true });

  // tap-to-gloss: shadowing shows the sentence from the start; recall only on the answer side
  const sentence = (
    <div className="ss-target-prompt">
      <TargetText text={step.text} lang={lang} className={promptSize(step.text, lang)} gloss={shadow || flipped} />
      <AudioPair lines={[speech]} lang={lang} disabled={micOpen} onPlay={hush} />
    </div>
  );

  return (
    <div className="step">
      <div className="step-body">
        <Instruction text={step.instruction} lang={lang} />
        <article key={flipped ? 'back' : 'front'} className={`card ss-speak ${flipped ? 'back' : 'front'} ${lang}`}>
          {!flipped ? (
            shadow ? (
              <>
                {sentence}
                {step.koPron && <div className="ss-kopron">{step.koPron}</div>}
                <p className="small muted">{step.translation}</p>
              </>
            ) : (
              <>
                <KoPrompt text={step.translation} lang={lang} />
                <p className="small muted">{LANG_NAME[lang]}로 소리 내어 말해 보세요.</p>
              </>
            )
          ) : (
            <>
              {!shadow && <p className="small muted">{step.translation}</p>}
              {sentence}
              {step.koPron && <div className="ss-kopron">{step.koPron}</div>}
              {shadow && <p className="small muted">{step.translation}</p>}
            </>
          )}
        </article>

        {canRecord && !gaveUp && (
          <div className="ss-recorder">
            {!flipped && (rec.state === 'idle' || rec.state === 'error') && (
              <button type="button" className="chip" disabled={listening} onClick={() => void startRec()}>
                <Icon name="mic" size={16} /> 녹음해서 비교
              </button>
            )}
            {rec.state === 'starting' && <span className="small muted">마이크 준비 중…</span>}
            {rec.state === 'recording' && (
              <button type="button" className="chip ss-rec-on" onClick={() => void stopRec()}>
                <span className="ss-rec-dot" aria-hidden="true" /> 녹음 멈추기 {clock(tick - rec.since)}
              </button>
            )}
            {rec.state === 'stopping' && <span className="small muted">녹음 정리 중…</span>}
            {rec.state === 'done' && (
              <>
                {flipped && (
                  <button type="button" className={`chip ${playing === 'compare' ? 'on' : ''}`} onClick={compare} disabled={playing != null || listening}>
                    <Icon name="repeat" size={16} /> 비교해서 듣기
                  </button>
                )}
                <button type="button" className={`chip ${playing === 'mine' ? 'on' : ''}`} onClick={playMine} disabled={playing != null || listening}>
                  <Icon name="play" size={16} /> 내 녹음 듣기
                </button>
                {!flipped && (
                  <button type="button" className="chip" disabled={listening} onClick={() => void startRec()}>
                    <Icon name="mic" size={16} /> 다시 녹음
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {canRecognize && !gaveUp && !flipped && (
          <button type="button" className="chip ss-beta" onClick={listen} disabled={micOpen || playing != null}>
            <Icon name="wave" size={16} /> {listening ? '듣는 중… 말해 보세요' : '말하고 자동 채점 (베타)'}
          </button>
        )}
        {heard.state === 'done' && (
          <p className="ss-heard">
            <span className="ss-label">들린 말</span> <span lang={lang}>{heard.text || '—'}</span> · 비슷한 정도 {Math.round(heard.score * 100)}%
          </p>
        )}
        {heard.state === 'failed' && <p className="small muted">잘 듣지 못했어요. 스스로 확인해 주세요.</p>}
      </div>
      <ActionBar>
        {!flipped ? (
          <div className="ss-bar-row">
            {!shadow && (
              <BarLink onClick={() => void flip(true)} disabled={barLocked}>
                모르겠어요
              </BarLink>
            )}
            <button type="button" className={`btn ${lang} grow`} disabled={barLocked} onClick={() => void flip(false)}>
              {listening ? '듣는 중…' : '말해 봤어요'}
            </button>
          </div>
        ) : gaveUp ? (
          <button
            type="button"
            className={`btn block ${lang}`}
            onClick={() => onSubmit({ correct: false, gaveUp: true, given: '', expected: plain(step.text), skipFeedback: true })}
          >
            계속
          </button>
        ) : (
          <div className="ss-grades" role="group" aria-label="스스로 평가">
            <button type="button" className="btn ghost ss-grade g1" onClick={() => grade(1)}>
              못 말했어요
            </button>
            <button type="button" className="btn ghost ss-grade g2" onClick={() => grade(2)}>
              머뭇거렸어요
            </button>
            <button type="button" className="btn ok ss-grade g3" onClick={() => grade(3)}>
              잘 말했어요
            </button>
          </div>
        )}
      </ActionBar>
    </div>
  );
}
