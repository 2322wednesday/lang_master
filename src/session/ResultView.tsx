// Result view after finishSession (SPEC §3.5): XP (+ both-languages bonus), accuracy, learned /
// reviewed, time, the 치즈냥이 (hatch / evolution / level-up celebrations, growth bar), streak events,
// goal celebration, achievements, first-try mistakes with one Claude explanation request, and
// "다음 학습" / "홈으로".
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Outcome, Session } from '../engine/types';
import type { FinishReport } from '../engine/finish';
import { todayPlan } from '../engine/plan';
import { deckQuotaLeft } from '../engine/prepare';
import { detectLang } from '../engine/build';
import { mistakesQuestion } from '../ai/templates';
import { manifest } from '../lib/content';
import { navigate } from '../lib/router';
import { sfx } from '../lib/sfx';
import { useStore } from '../state/store';
import { MixedText, ProgressBar } from '../components/ui';
import { confirmSheet } from '../components/common';
import { AskClaudeLink } from '../components/AskClaude';
import { Icon } from '../components/Icon';
import { ResultPet } from '../petui/ResultPet';
import { confirmedHref, isStoryLesson, needsQuotaConfirm } from '../home/todayModel';
import { formatDuration, pickNextTask, resultTitle, streakEventText } from './describe';
import { TextIn } from './steps/parts';

const MAX_CLAUDE_MISTAKES = 5;

/** Mistakes worth explaining: first-try wrong answers, speaking self-checks excluded. */
function explainable(wrong: readonly Outcome[]): Outcome[] {
  return wrong.filter((o) => o.format !== 'speak');
}

function nextPick() {
  try {
    return pickNextTask(todayPlan(manifest, useStore.getState().snapshot()));
  } catch {
    return null; // the plan needs content that may not be loaded yet; "홈으로" still works
  }
}

export function ResultView({
  session,
  report,
  partial,
  hasAnswers,
  routeKey,
  onRestart,
  growth,
}: {
  session: Session;
  report: FinishReport;
  /** finished early with the answers so far */
  partial: boolean;
  /** at least one graded answer (accuracy is meaningful) */
  hasAnswers: boolean;
  /** full hash of this session's route */
  routeKey: string;
  /** "다음 학습" points to this same route: run it again */
  onRestart: () => void;
  /** stats.totalXp right before / after finishSession (default: no growth, the pet as it is now) */
  growth?: { before: number; after: number };
}) {
  const maxUrlLen = useStore((s) => s.settings.claude.maxUrlLen);
  const wrong = useMemo(() => explainable(report.wrong), [report]);
  const pick = useMemo(nextPick, []);
  const celebrated = useRef(false);
  const [xp] = useState(() => growth ?? { before: useStore.getState().stats.totalXp, after: useStore.getState().stats.totalXp });

  useEffect(() => {
    if (!report.goalReachedNow || celebrated.current) return;
    celebrated.current = true;
    sfx.complete();
  }, [report.goalReachedNow]);

  const fitted = useMemo(
    () =>
      wrong.length
        ? mistakesQuestion(
            session.lang,
            wrong.slice(0, MAX_CLAUDE_MISTAKES).map((o) => ({ question: o.prompt, myAnswer: o.gaveUp ? '' : o.given, correctAnswer: o.expected })),
            maxUrlLen,
          )
        : null,
    [wrong, session.lang, maxUrlLen],
  );

  // same rules as a tap on Today (SPEC §3.2): ask only when this task goes past its own quota
  const goNext = async () => {
    if (!pick) {
      navigate('/', { replace: true });
      return;
    }
    const { task, block } = pick;
    let target = task.href;
    if (needsQuotaConfirm(task, block, deckQuotaLeft(), isStoryLesson)) {
      const ok = await confirmSheet({
        title: '오늘 새 항목 목표를 채웠어요',
        body: '더 배우면 3주쯤 뒤 복습이 늘어요. 계속할까요?',
        ok: '계속',
        cancel: '그만',
        tone: task.lang,
      });
      if (!ok) return;
      target = confirmedHref(task);
    }
    const href = target.startsWith('#') ? target : `#${target}`;
    if (href === routeKey) onRestart();
    else navigate(href, { replace: true });
  };

  const goalPct = report.goal > 0 ? Math.min(1, report.dayXp / report.goal) : 1;

  return (
    <div className="step ss-result">
      <div className="step-body">
        <section className="ss-result-hero">
          <span className={`ss-result-badge ${session.lang}`}>
            <Icon name={partial ? 'check' : report.perfect ? 'star' : 'trophy'} size={44} />
          </span>
          <h1 className="title">{resultTitle(session.type, partial)}</h1>
          <p className="muted">{session.title}</p>
          {report.perfect && !partial && <span className="pill ok">한 번에 모두 맞혔어요</span>}
        </section>

        <section className="ss-stats" aria-label="학습 결과">
          <div className="ss-stat xp">
            <Icon name="bolt" size={20} />
            <strong>+{report.xp}</strong>
            <span>XP</span>
          </div>
          {hasAnswers && (
            <div className="ss-stat acc">
              <Icon name="target" size={20} />
              <strong>{Math.round(report.accuracy * 100)}%</strong>
              <span>정확도</span>
            </div>
          )}
          <div className="ss-stat time">
            <Icon name="clock" size={20} />
            <strong>{formatDuration(report.seconds)}</strong>
            <span>시간</span>
          </div>
        </section>
        {report.bonus > 0 && (
          <p className="ss-bonus">
            <Icon name="sparkles" size={16} /> 두 언어 보너스 +{report.bonus}
          </p>
        )}
        {(report.learned > 0 || report.reviewed > 0) && (
          <p className="ss-counts">
            {[report.learned > 0 ? `새로 배운 ${report.learned}` : null, report.reviewed > 0 ? `복습 ${report.reviewed}` : null].filter(Boolean).join(' · ')}
          </p>
        )}

        <ResultPet before={xp.before} after={xp.after} />

        {report.goalReachedNow ? (
          <section className="card ss-goal reached pop">
            <Icon name="trophy" size={28} />
            <div>
              <strong>오늘 목표 달성!</strong>
              <p className="small muted">
                오늘 {report.dayXp} XP · 목표 {report.goal} XP
              </p>
            </div>
          </section>
        ) : (
          <section className="card ss-goal">
            <div className="spread">
              <span className="small">오늘 목표</span>
              <span className="small muted">
                {report.dayXp} / {report.goal} XP
              </span>
            </div>
            <ProgressBar value={goalPct} max={1} tone="xp" thin label="오늘 목표 진행" />
          </section>
        )}

        {report.streakEvents.length > 0 && (
          <ul className="list ss-events">
            {report.streakEvents.map((ev, i) => {
              const t = streakEventText(ev);
              return (
                <li key={i} className={`ss-event ${ev.type}`}>
                  <Icon name={t.icon} size={20} />
                  <span>{t.text}</span>
                </li>
              );
            })}
          </ul>
        )}

        {report.achievements.length > 0 && (
          <section className="stack">
            <h2 className="section-title">새 업적</h2>
            {report.achievements.map((a) => (
              <div key={a.id} className="card ss-achievement pop">
                <span className="ss-achievement-icon">
                  <Icon name={a.icon} size={24} />
                </span>
                <div>
                  <strong>{a.title}</strong>
                  <p className="small muted">{a.desc}</p>
                </div>
              </div>
            ))}
          </section>
        )}

        {wrong.length > 0 && (
          <section className="stack">
            <h2 className="section-title">처음에 틀린 문제 · {wrong.length}</h2>
            <ul className="ss-wrong-list">
              {wrong.map((o, i) => (
                <li key={`${o.key}-${i}`} className="ss-wrong">
                  <p className="ss-wrong-q">
                    <MixedText text={o.prompt} lang={session.lang} />
                  </p>
                  <p className="small">
                    <span className="ss-label">내 답</span>
                    {o.gaveUp || !o.given ? <span className="muted">모르겠어요</span> : <TextIn text={o.given} lang={detectLang(o.given)} className="ss-strike" />}
                  </p>
                  <p className="small">
                    <span className="ss-label ok">정답</span>
                    <TextIn text={o.expected} lang={detectLang(o.expected)} />
                  </p>
                </li>
              ))}
            </ul>
            {fitted && (
              <AskClaudeLink
                fitted={fitted}
                label={wrong.length > MAX_CLAUDE_MISTAKES ? `오답 해설 받기 (Claude) · ${MAX_CLAUDE_MISTAKES}개` : '오답 해설 받기 (Claude)'}
                className="btn purple block"
                context={`${session.id} · 오답 ${Math.min(wrong.length, MAX_CLAUDE_MISTAKES)}개`}
              />
            )}
          </section>
        )}
      </div>
      <div className="ss-bar">
        <div className="stack ss-result-actions">
          {pick ? (
            <button type="button" className={`btn block ${pick.task.lang}`} onClick={() => void goNext()}>
              다음 학습 <span className="ss-next-title">· {pick.task.title}</span>
            </button>
          ) : (
            <p className="small muted ss-all-done">오늘 계획한 학습을 모두 마쳤어요</p>
          )}
          <button type="button" className="btn ghost block" onClick={() => navigate('/', { replace: true })}>
            홈으로
          </button>
        </div>
      </div>
    </div>
  );
}
