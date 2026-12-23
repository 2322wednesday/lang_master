// The session player (SPEC §3.5): prepare → pre-start card → step loop (grading, feedback,
// re-drills, audio rules, timing) → finishSession → (checkpoint score) → result view.
// The 치즈냥이 sits in the top bar and reacts to every graded answer (not in checkpoints: exam mode);
// total XP is read right before and after finishSession so the result screen can play the growth.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Outcome, Session, Step } from '../engine/types';
import { isGraded } from '../engine/types';
import { retryOf } from '../engine/build';
import { finishSession, type FinishReport } from '../engine/finish';
import { goBack, navigate } from '../lib/router';
import { sfx } from '../lib/sfx';
import { prefetch } from '../lib/clips';
import { stopSpeaking } from '../lib/tts';
import { useStore } from '../state/store';
import { dayKey } from '../lib/dates';
import { dayXp, TIERS } from '../lib/gamify';
import { answersXp, answerXp, eggCrackFor, liveXp } from '../pet/pet';
import { SessionPet, type PetReaction } from '../petui/SessionPet';
import { sessionRest, shownStage } from '../petui/model';
import { useSkin } from '../petui/hooks';
import { EmptyState, LangPill, ProgressBar } from '../components/ui';
import { confirmSheet, unlockAllAudio } from '../components/common';
import { Icon } from '../components/Icon';
import { CheckpointScore } from './CheckpointScore';
import { DISCARD_ON_CLOSE, emptyCopy, SESSION_LABEL, sessionNoun } from './describe';
import { FeedbackSheet } from './FeedbackSheet';
import { revealChoices } from './reveal';
import { clearInflight, readInflight, saveInflight, type InflightRecord } from './inflight';
import { matchOutcomes, stepOutcome } from './outcome';
import { answeredSteps, isEmptySession, MAX_REDRILLS, partialSession, progressOf, queueEntry, remainingSteps, withRedrill, type QueueEntry } from './queue';
import { ResultView } from './ResultView';
import { sessionLines } from './spokenLines';
import { PausableClock, responseTime, stepClock } from './timer';
import type { MatchPairResult, StepResult } from './types';
import { BuildView } from './steps/BuildView';
import { ChoiceView } from './steps/ChoiceView';
import { IntroView } from './steps/IntroView';
import { MatchView } from './steps/MatchView';
import { SpeakView } from './steps/SpeakView';
import { StoryView } from './steps/StoryView';
import { TipView } from './steps/TipView';
import { TypeView } from './steps/TypeView';

/** A step left open longer than this adds only this much study time (the learner walked away). */
const LAP_CAP_MS = 180_000;
/** Prompt audio that never reports its end stops pausing the response time after this. */
const AUDIO_PAUSE_GUARD_MS = 20_000;

/** Gets the recordings of a session while its start card is on screen. */
async function fetchVoices(session: Session) {
  if (useStore.getState().settings.voiceMode !== 'device') await prefetch(sessionLines(session.steps));
}

// ---------------------------------------------------------------- frame

/** Full-screen shell: sticky top bar (✕ + progress) above the step. No ✕ while results are saved. */
function Frame({ lang, onClose, closeLabel = '닫기', top, children }: { lang?: string; onClose?: () => void; closeLabel?: string; top?: ReactNode; children: ReactNode }) {
  return (
    <div className={`session ${lang ?? ''}`}>
      <header className="ss-top">
        {onClose ? (
          <button type="button" className="icon-btn ss-close" aria-label={closeLabel} onClick={onClose}>
            <Icon name="x" />
          </button>
        ) : (
          <span className="ss-close-space" aria-hidden="true" />
        )}
        <div className="ss-top-main">{top}</div>
      </header>
      {children}
    </div>
  );
}

const leave = () => goBack('/');
const home = () => navigate('/', { replace: true });

// ---------------------------------------------------------------- loader + pre-start

type Load = { state: 'loading' } | { state: 'error'; detail: string } | { state: 'ready'; session: Session; resume: InflightRecord | null };

interface Start {
  steps: Step[];
  outcomes: Outcome[];
  seconds: number;
  startedAt: number;
}

export function SessionRunner({
  prepare,
  routeKey,
  onRestart,
}: {
  prepare: () => Promise<Session>;
  /** full hash of the session route (in-flight safety key) */
  routeKey: string;
  /** run the same route again (result view "다음 학습" to this route) */
  onRestart: () => void;
}) {
  const prepareRef = useRef(prepare);
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [start, setStart] = useState<Start | null>(null);

  useEffect(() => {
    let alive = true;
    prepareRef
      .current()
      .then((session) => {
        if (!alive) return;
        setLoad({ state: 'ready', session, resume: readInflight(routeKey, session.id) });
        fetchVoices(session).catch(() => {}); // a line that is not there in time is said by the device voice
      })
      .catch((e: unknown) => {
        if (alive) setLoad({ state: 'error', detail: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      alive = false;
    };
  }, [attempt, routeKey]);

  if (load.state === 'loading')
    return (
      <Frame onClose={leave}>
        <div className="ss-center" role="status">
          <span className="ss-spinner" aria-hidden="true" />
          <p className="muted">학습을 준비하고 있어요…</p>
        </div>
      </Frame>
    );

  if (load.state === 'error')
    return (
      <Frame onClose={leave}>
        <div className="ss-center">
          <EmptyState icon="alert" title="학습을 준비하지 못했어요">
            콘텐츠를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.
          </EmptyState>
          <p className="small faint ss-detail">{load.detail}</p>
          <div className="stack ss-center-actions">
            <button
              type="button"
              className="btn block"
              onClick={() => {
                setLoad({ state: 'loading' });
                setAttempt((n) => n + 1);
              }}
            >
              <Icon name="refresh" size={20} /> 다시 시도
            </button>
            <button type="button" className="btn ghost block" onClick={home}>
              홈으로
            </button>
          </div>
        </div>
      </Frame>
    );

  const { session, resume } = load;

  if (isEmptySession(session)) {
    const copy = emptyCopy(session);
    return (
      <Frame lang={session.lang} onClose={leave}>
        <div className="ss-center">
          <EmptyState icon={copy.icon} title={copy.title}>
            {copy.body}
          </EmptyState>
          <div className="stack ss-center-actions">
            {copy.action && (
              <a className={`btn block ${session.lang}`} href={copy.action.href}>
                {copy.action.label}
              </a>
            )}
            <button type="button" className={`btn block ${copy.action ? 'ghost' : session.lang}`} onClick={home}>
              홈으로
            </button>
          </div>
        </div>
      </Frame>
    );
  }

  if (start)
    return (
      <SessionPlayer
        session={session}
        steps={start.steps}
        initialOutcomes={start.outcomes}
        baseSeconds={start.seconds}
        startedAt={start.startedAt}
        routeKey={routeKey}
        onRestart={onRestart}
      />
    );

  return (
    <PreStart
      session={session}
      resume={resume}
      onStart={() => {
        unlockAllAudio();
        clearInflight(routeKey);
        setStart({ steps: session.steps, outcomes: [], seconds: 0, startedAt: Date.now() });
      }}
      onResume={(rec) => {
        unlockAllAudio();
        setStart({ steps: remainingSteps(session, rec.outcomes), outcomes: rec.outcomes, seconds: rec.seconds, startedAt: rec.startedAt });
      }}
    />
  );
}

function minutesAgo(ts: number): string {
  const m = Math.max(0, Math.round((Date.now() - ts) / 60_000));
  return m < 1 ? '방금' : `${m}분 전`;
}

function PreStart({ session, resume, onStart, onResume }: { session: Session; resume: InflightRecord | null; onStart: () => void; onResume: (r: InflightRecord) => void }) {
  const graded = session.steps.filter(isGraded).length;
  const intros = session.steps.filter((s) => s.kind === 'intro').length;
  const exam = session.type === 'checkpoint';
  const counts = [
    session.newItemIds.length ? `새 항목 ${session.newItemIds.length}` : null,
    session.reviewItemIds.length ? `복습 ${session.reviewItemIds.length}` : null,
    `문제 ${graded}`,
  ].filter(Boolean);
  const minutes = Math.max(1, Math.round((graded * 12 + intros * 10) / 60));

  return (
    <Frame lang={session.lang} onClose={leave}>
      <div className="step ss-prestart">
        <div className="step-body">
          <section className={`card ss-prestart-card ${session.lang}`}>
            <div className="row wrap">
              <LangPill lang={session.lang} />
              <span className="pill">{SESSION_LABEL[session.type]}</span>
            </div>
            <h1 className="title">{session.title}</h1>
            <p className="ss-prestart-counts">{counts.join(' · ')}</p>
            <p className="small muted">
              <Icon name="clock" size={15} /> 약 {minutes}분
            </p>
            {exam && (
              <p className="ss-prestart-note">
                <Icon name="info" size={18} />
                <span>
                  중간에는 정답을 알려 주지 않아요. 끝나면 섹션별 점수와 해설을 보여 드려요. 합격 기준은 {session.passScore ?? 80}점이에요.
                </span>
              </p>
            )}
          </section>
          {resume && (
            <section className="card ss-resume" aria-live="polite">
              <Icon name="repeat" size={22} />
              <div>
                <strong>하던 학습이 있어요</strong>
                <p className="small muted">
                  {answeredSteps(resume.outcomes)}문제까지 풀었어요 · {minutesAgo(resume.savedAt)}
                </p>
              </div>
            </section>
          )}
        </div>
        <div className="ss-bar">
          {resume ? (
            <div className="stack">
              <button type="button" className={`btn block ${session.lang}`} onClick={() => onResume(resume)}>
                이어서 하기
              </button>
              <button type="button" className="btn ghost block" onClick={onStart}>
                처음부터
              </button>
            </div>
          ) : (
            <button type="button" className={`btn block ${session.lang}`} onClick={onStart}>
              시작하기
            </button>
          )}
        </div>
      </div>
    </Frame>
  );
}

// ---------------------------------------------------------------- player

interface PlayState {
  queue: QueueEntry[];
  index: number;
  outcomes: Outcome[];
  /** the current step was answered (views freeze, the feedback sheet shows) */
  answered: boolean;
  feedback: StepResult | null;
}

/** stats.totalXp right before and right after finishSession (the result screen plays the pet's growth) */
interface XpSpan {
  before: number;
  after: number;
}

type Phase =
  | { name: 'steps' }
  | { name: 'finishing' }
  | { name: 'error' }
  | { name: 'exam'; report: FinishReport; growth: XpSpan }
  | { name: 'result'; report: FinishReport; partial: boolean; growth: XpSpan };

function SessionPlayer({
  session,
  steps,
  initialOutcomes,
  baseSeconds,
  startedAt,
  routeKey,
  onRestart,
}: {
  session: Session;
  steps: Step[];
  initialOutcomes: Outcome[];
  baseSeconds: number;
  startedAt: number;
  routeKey: string;
  onRestart: () => void;
}) {
  const exam = session.type === 'checkpoint';
  const autoplay = useStore((s) => s.settings.autoplayAudio);
  const speechAutoScore = useStore((s) => s.settings.speechAutoScore);
  const goalXp = useStore((s) => TIERS[s.settings.goalTier].xp);
  const skin = useSkin();
  // the pet as the session started (its XP arrives with finishSession at the end); a hatch / evolution not
  // celebrated yet keeps the earlier look until the result screen (or 오늘) plays it
  const [petStart] = useState(() => {
    const { stats: st, pet } = useStore.getState();
    return { totalXp: st.totalXp, dayXp: dayXp(st.days[dayKey()]), stage: shownStage(pet, st.totalXp) };
  });
  const [reaction, setReaction] = useState<PetReaction | null>(null);

  const [ps, setPs] = useState<PlayState>(() => ({ queue: steps.map((s) => queueEntry(s)), index: 0, outcomes: [...initialOutcomes], answered: false, feedback: null }));
  const psRef = useRef(ps);
  const [phase, setPhaseState] = useState<Phase>({ name: 'steps' });
  const phaseRef = useRef<Phase>(phase);

  const retries = useRef(new Map<string, number>());
  /** response time of the current step (paused while hidden / while its prompt audio auto-plays) */
  const stepTimer = useRef<PausableClock>(stepClock());
  /** study time of the current step (paused while hidden) */
  const lapTimer = useRef<PausableClock>(stepClock());
  const studyMs = useRef(baseSeconds * 1000);
  const plays = useRef(0);
  const finishing = useRef(false);

  const base = useMemo(() => answeredSteps(initialOutcomes), [initialOutcomes]);
  const storyDialogue = useMemo(() => session.steps.find((s) => s.kind === 'story')?.dialogue, [session]);
  const koPronOn = useMemo(() => session.steps.some((s) => (s.kind === 'intro' || s.kind === 'story') && s.showKoPron), [session]);
  const sections = useMemo(() => [...new Set(session.steps.flatMap((s) => (isGraded(s) && s.section ? [s.section] : [])))], [session]);

  const commit = (next: PlayState) => {
    psRef.current = next;
    setPs(next);
  };
  const setPhase = (p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };

  const lapMs = () => Math.min(lapTimer.current.elapsed(), LAP_CAP_MS);
  const studySeconds = () => Math.round((studyMs.current + lapMs()) / 1000);

  // every step starts at the top: a long card scrolled down must not leave the next one half hidden
  const stage = useRef<HTMLDivElement>(null);
  const stepUid = ps.queue[ps.index]?.uid;
  useLayoutEffect(() => {
    if (stepUid) window.scrollTo(0, 0);
  }, [stepUid]);

  // page hidden: stop speech, pause both clocks
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        stopSpeaking();
        stepTimer.current.pause('hidden');
        lapTimer.current.pause('hidden');
      } else {
        stepTimer.current.resume('hidden');
        lapTimer.current.resume('hidden');
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      stopSpeaking();
    };
  }, []);

  const onPlay = useCallback(() => {
    plays.current += 1;
  }, []);

  // auto-played prompt audio: the response time starts when it ends
  const onAutoplay = useCallback((done: Promise<void>) => {
    const clock = stepTimer.current;
    clock.pause('audio');
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      window.clearTimeout(guard);
      clock.resume('audio');
    };
    const guard = window.setTimeout(release, AUDIO_PAUSE_GUARD_MS);
    void done.finally(release);
  }, []);

  const save = (outcomes: Outcome[]) =>
    saveInflight({ route: routeKey, sessionId: session.id, startedAt, savedAt: Date.now(), seconds: studySeconds(), outcomes });

  const finish = async (partial: boolean) => {
    if (finishing.current) return;
    finishing.current = true;
    stopSpeaking();
    const st = psRef.current;
    const seconds = studySeconds();
    const target = partial ? partialSession(session, st.queue, st.index, st.outcomes) : session;
    const xpBefore = useStore.getState().stats.totalXp;
    // finishSession writes cards, revlog, mistakes, progress and XP one after another and cannot be
    // undone: from here on the answers must never be offered for "이어서 하기" again (applying them a
    // second time after a failure or a reload mid-way would double XP, reviews and mistakes)
    clearInflight(routeKey);
    setPhase({ name: 'finishing' });
    try {
      const report = await finishSession(target, st.outcomes, seconds);
      const growth = { before: xpBefore, after: useStore.getState().stats.totalXp };
      setPhase(exam && !partial ? { name: 'exam', report, growth } : { name: 'result', report, partial, growth });
    } catch (e) {
      console.error('finishSession failed', e);
      setPhase({ name: 'error' });
    }
  };

  /** Next queue position (only from the step identified by uid: double taps never skip a step). */
  const advanceFrom = (uid: string) => {
    const st = psRef.current;
    if (phaseRef.current.name !== 'steps' || st.queue[st.index]?.uid !== uid) return;
    stopSpeaking();
    studyMs.current += lapMs();
    lapTimer.current = stepClock();
    const next = st.index + 1;
    if (next >= st.queue.length) {
      void finish(false);
      return;
    }
    plays.current = 0;
    stepTimer.current = stepClock();
    commit({ ...st, index: next, answered: false, feedback: null });
  };

  // a resumed session whose steps were all answered already
  useEffect(() => {
    if (!psRef.current.queue.length) void finish(false);
    // runs once on mount
  }, []);

  const submit = (uid: string, r: StepResult) => {
    const st = psRef.current;
    const entry = st.queue[st.index];
    if (phaseRef.current.name !== 'steps' || st.answered || !entry || entry.uid !== uid || !isGraded(entry.step)) return;
    const step = entry.step;
    const outcome = stepOutcome(step, r, { redrill: entry.redrill, rtMs: responseTime(stepTimer.current), plays: plays.current });
    const outcomes = [...st.outcomes, outcome];
    let queue = st.queue;
    if (!r.correct && !exam && session.retryWrong) {
      const n = retries.current.get(step.key) ?? 0;
      if (n < MAX_REDRILLS) {
        retries.current.set(step.key, n + 1);
        queue = withRedrill(queue, st.index, retryOf(step), n);
      }
    }
    save(outcomes);
    stopSpeaking();
    // the pet reacts (never in exam mode: a hop or a shake would give the answer away)
    if (!exam) setReaction((p) => ({ n: (p?.n ?? 0) + 1, correct: r.correct, xp: answerXp(outcome, st.outcomes, session.type) }));
    if (exam || r.skipFeedback) {
      commit({ ...st, queue, outcomes, answered: true, feedback: null });
      advanceFrom(uid);
      return;
    }
    if (r.correct) sfx.correct();
    else sfx.wrong();
    commit({ ...st, queue, outcomes, answered: true, feedback: r });
  };

  const matchDone = (uid: string, pairs: MatchPairResult[]) => {
    const st = psRef.current;
    const entry = st.queue[st.index];
    if (phaseRef.current.name !== 'steps' || st.answered || !entry || entry.uid !== uid || entry.step.kind !== 'match') return;
    const added = matchOutcomes(entry.step, pairs, entry.redrill);
    const outcomes = [...st.outcomes, ...added];
    save(outcomes);
    if (!exam) {
      sfx.correct();
      setReaction((p) => ({ n: (p?.n ?? 0) + 1, correct: true, xp: answersXp(added, st.outcomes, session.type) }));
    }
    commit({ ...st, outcomes, answered: true, feedback: null });
    advanceFrom(uid);
  };

  const close = async () => {
    const p = phaseRef.current.name;
    if (p === 'finishing') return;
    if (p !== 'steps') {
      home();
      return;
    }
    const st = psRef.current;
    const discard = DISCARD_ON_CLOSE.has(session.type);
    if (discard || !st.outcomes.length) {
      const ok = await confirmSheet({
        title: '여기서 그만할까요?',
        body: discard ? `그만하면 이번 ${sessionNoun(session.type)} 기록은 저장되지 않아요.` : '아직 푼 문제가 없어서 저장할 기록은 없어요.',
        ok: '그만하기',
        cancel: '계속하기',
      });
      if (!ok || phaseRef.current.name !== 'steps') return;
      stopSpeaking();
      clearInflight(routeKey);
      leave();
      return;
    }
    const ok = await confirmSheet({
      title: '지금까지 푼 것만 저장할까요?',
      body: `푼 문제 ${answeredSteps(psRef.current.outcomes)}개의 기록을 저장하고 마쳐요.`,
      ok: '저장하고 마치기',
      cancel: '계속 풀기',
    });
    if (!ok || phaseRef.current.name !== 'steps') return;
    void finish(true);
  };

  // ---------------------------------------------------------------- phases after the steps

  if (phase.name === 'finishing')
    return (
      <Frame lang={session.lang}>
        <div className="ss-center" role="status">
          <span className="ss-spinner" aria-hidden="true" />
          <p className="muted">결과를 정리하고 있어요…</p>
        </div>
      </Frame>
    );

  if (phase.name === 'error')
    return (
      <Frame lang={session.lang} onClose={home}>
        <div className="ss-center">
          <EmptyState icon="alert" title="결과를 저장하지 못했어요">
            이번 학습 기록이 일부만 저장됐을 수 있어요. 홈에서 다음 학습을 이어서 하면 돼요.
          </EmptyState>
          <div className="stack ss-center-actions">
            <button type="button" className="btn block" onClick={home}>
              홈으로
            </button>
          </div>
        </div>
      </Frame>
    );

  if (phase.name === 'exam')
    return (
      <Frame lang={session.lang} onClose={home} closeLabel="홈으로">
        <CheckpointScore
          session={session}
          outcomes={psRef.current.outcomes}
          report={phase.report}
          onNext={() => setPhase({ name: 'result', report: phase.report, partial: false, growth: phase.growth })}
        />
      </Frame>
    );

  if (phase.name === 'result')
    return (
      <Frame lang={session.lang} onClose={home} closeLabel="홈으로">
        <ResultView
          session={session}
          report={phase.report}
          partial={phase.partial}
          hasAnswers={psRef.current.outcomes.length > 0}
          routeKey={routeKey}
          onRestart={onRestart}
          growth={phase.growth}
        />
      </Frame>
    );

  // ---------------------------------------------------------------- steps

  const entry = ps.queue[ps.index];
  const { done, total } = progressOf(ps.queue, ps.index, ps.answered, base);
  const section = entry && isGraded(entry.step) ? entry.step.section : undefined;
  // the pet: its stage when the session began; an egg cracks as this session's XP comes in
  const live = liveXp(ps.outcomes, session.type);
  const petStage = petStart.stage;

  const view = (e: QueueEntry): ReactNode => {
    const s = e.step;
    const audio = { autoplay, onPlay, onAutoplay };
    const onSubmit = (r: StepResult) => submit(e.uid, r);
    const onContinue = () => advanceFrom(e.uid);
    switch (s.kind) {
      case 'intro':
        return <IntroView step={s} autoplay={autoplay} onContinue={onContinue} />;
      case 'tip':
        return <TipView step={s} showKoPron={koPronOn} onContinue={onContinue} />;
      case 'story':
        return <StoryView step={s} autoplay={autoplay} onContinue={onContinue} />;
      case 'choice':
        return <ChoiceView step={s} revealed={ps.answered} exam={exam} {...audio} onSubmit={onSubmit} dialogue={storyDialogue} />;
      case 'build':
        return <BuildView step={s} revealed={ps.answered} exam={exam} {...audio} onSubmit={onSubmit} />;
      case 'type':
        return <TypeView step={s} revealed={ps.answered} exam={exam} {...audio} onSubmit={onSubmit} />;
      case 'match':
        return <MatchView step={s} autoplay={autoplay} onDone={(pairs) => matchDone(e.uid, pairs)} />;
      case 'speak':
        return <SpeakView step={s} autoplay={autoplay} speechAutoScore={speechAutoScore} onSubmit={onSubmit} />;
    }
  };

  return (
    <Frame
      lang={session.lang}
      onClose={() => void close()}
      closeLabel="그만하기"
      top={
        <div className="ss-progress">
          <div className="grow">
            <ProgressBar value={done} max={Math.max(1, total)} tone={session.lang} label={`진행 ${done}/${total}`} />
          </div>
          <span className="ss-count">
            {done}/{total}
          </span>
          <SessionPet
            stage={petStage}
            eggCrack={petStage === 0 ? eggCrackFor(petStart.totalXp + live) : 0}
            skin={skin}
            rest={sessionRest(petStart.dayXp, live, goalXp)}
            reaction={exam ? null : reaction}
          />
        </div>
      }
    >
      {exam && section && (
        <div className="ss-section" key={section}>
          <span className={`pill ${session.lang}`}>
            {sections.length > 1 ? `${sections.indexOf(section) + 1}/${sections.length} · ` : ''}
            {section}
          </span>
        </div>
      )}
      {entry?.redrill && (
        <div className="ss-redrill">
          <span className="pill purple">
            <Icon name="repeat" size={14} /> 다시 풀어 봐요
          </span>
        </div>
      )}
      {entry && (
        <div className="ss-stage" key={entry.uid} ref={stage}>
          {view(entry)}
        </div>
      )}
      {entry && ps.feedback && isGraded(entry.step) && (
        <FeedbackSheet
          key={`fb-${entry.uid}`}
          session={session}
          step={entry.step}
          result={ps.feedback}
          autoplay={autoplay}
          onContinue={() => advanceFrom(entry.uid)}
          // the right choice and the picked one, with their meanings, come up above the sheet
          onShown={(sheet) => revealChoices(stage.current, sheet)}
        />
      )}
    </Frame>
  );
}
