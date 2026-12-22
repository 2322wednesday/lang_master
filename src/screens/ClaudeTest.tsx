// Claude connection test #/claude-test (fullscreen; SPEC §3.18, docs/research/claude-handoff.md
// Recommendation 2). Measures on this iPhone which link fills the Claude composer (universal link, warm and
// after a force-quit; else the claude:// scheme, warm and cold), how long a prompt arrives whole, and
// optionally the share sheet and Safari; then saves settings.claude. Progress survives a reload, because iOS
// may evict the web app while Claude is in front.
import { useEffect, useState, type ReactNode } from 'react';
import type { Route } from '../lib/router';
import { iosVersion } from '../ai/handoff';
import { persistNow, useStore } from '../state/store';
import { TopBar } from '../components/ui';
import { answerKeys, isLengthStep, isRunStep, maxUrlLenOf, nextStep, routeOf, safariOkOf, stepGroup, STEP_GROUPS, type Runs, type StepId } from '../aiui/calibration';
import { ExtraStep, IntroStep, LengthStep, RunStep, SummaryStep } from '../aiui/TestSteps';
import { readJson, removeLocal, writeLocal } from '../aiui/storage';

const PROGRESS_KEY = 'lm:claude-test';
/** an unfinished test older than this starts over */
const RESUME_MS = 30 * 60_000;

interface Progress {
  v: 1;
  step: StepId;
  runs: Runs;
  history: StepId[];
  /** a link of the current step was opened (the question is due when the learner is back) */
  opened: boolean;
  at: number;
}

function loadProgress(): Progress | null {
  const p = readJson<Progress>(PROGRESS_KEY);
  if (!p || p.v !== 1 || Date.now() - p.at > RESUME_MS) return null;
  if (p.step === 'intro' || p.step === 'summary') return null;
  return p;
}

/** Saves the measured hand-off settings (research Recommendation 2, "What gets saved"). */
function saveResult(runs: Runs) {
  const st = useStore.getState();
  const prev = st.settings.claude;
  const safariOk = safariOkOf(runs);
  st.setSettings({
    claude: {
      ...prev,
      route: routeOf(runs),
      maxUrlLen: maxUrlLenOf(runs),
      testedAt: Date.now(),
      ios: iosVersion() || undefined,
      safariOk: safariOk ?? prev.safariOk,
      fails: 0,
      // the intro explained the caution notice, so the one-time explainer is not needed any more
      explained: true,
    },
  });
  void persistNow();
}

export default function ClaudeTest({ route: _route }: { route: Route }) {
  const [saved, setSaved] = useState<Progress | null>(loadProgress);
  const [step, setStep] = useState<StepId>('intro');
  const [runs, setRuns] = useState<Runs>({});
  const [history, setHistory] = useState<StepId[]>([]);
  const [opened, setOpened] = useState(false);
  /** the current step was restored after a reload while its link was open */
  const [resumedOpen, setResumedOpen] = useState(false);

  useEffect(() => {
    if (step === 'intro') return;
    if (step === 'summary') removeLocal(PROGRESS_KEY);
    else writeLocal(PROGRESS_KEY, JSON.stringify({ v: 1, step, runs, history, opened, at: Date.now() } satisfies Progress));
  }, [step, runs, history, opened]);

  const goTo = (next: StepId) => {
    setStep(next);
    setOpened(false);
    setResumedOpen(false);
    window.scrollTo(0, 0);
  };

  const start = () => {
    removeLocal(PROGRESS_KEY);
    setSaved(null);
    setRuns({});
    setHistory([]);
    goTo('u1');
  };

  const resume = () => {
    if (!saved) return start();
    setRuns(saved.runs);
    setHistory(saved.history);
    setStep(saved.step);
    setOpened(saved.opened);
    setResumedOpen(saved.opened);
    setSaved(null);
  };

  /** Records the current step's answer(s) and moves on (saving the settings when the test is complete). */
  const advance = (patch: Partial<Runs>) => {
    const nextRuns = { ...runs, ...patch };
    const next = nextStep(step, nextRuns);
    setRuns(nextRuns);
    setHistory((h) => [...h, step]);
    if (next === 'summary') saveResult(nextRuns);
    goTo(next);
  };

  const back = () => {
    const prev = history[history.length - 1] ?? 'intro';
    if (prev === 'intro') removeLocal(PROGRESS_KEY);
    setHistory((h) => h.slice(0, -1));
    setRuns((r) => {
      const copy = { ...r };
      for (const k of answerKeys(prev)) delete copy[k];
      return copy;
    });
    goTo(prev);
  };

  const group = stepGroup(step);
  const counter = step !== 'intro' && step !== 'summary' ? <span className="pill purple">{`${group}/${STEP_GROUPS}`}</span> : undefined;

  let body: ReactNode;
  if (isRunStep(step)) {
    body = (
      <RunStep
        key={step}
        step={step}
        runs={runs}
        resumed={resumedOpen}
        onOpened={() => setOpened(true)}
        onAnswer={(a) => {
          const patch: Partial<Runs> = {};
          patch[step] = a;
          advance(patch);
        }}
        onBack={back}
      />
    );
  } else if (isLengthStep(step)) {
    body = (
      <LengthStep
        key={step}
        step={step}
        route={routeOf(runs)}
        resumed={resumedOpen}
        onOpened={() => setOpened(true)}
        onAnswer={(a) => {
          const patch: Partial<Runs> = {};
          patch[step] = a;
          advance(patch);
        }}
        onBack={back}
      />
    );
  } else if (step === 'extra') {
    body = <ExtraStep runs={runs} onPatch={(p) => setRuns((r) => ({ ...r, ...p }))} onDone={() => advance({})} onBack={back} />;
  } else if (step === 'summary') {
    body = <SummaryStep runs={runs} onRestart={start} />;
  } else {
    body = <IntroStep onStart={start} resumable={!!saved} onResume={resume} />;
  }

  return (
    <div className="ai-screen ct">
      <TopBar title="Claude 연결 테스트" back="/settings" right={counter} />
      {body}
    </div>
  );
}
