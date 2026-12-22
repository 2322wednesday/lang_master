// Checkpoint score screen (exam mode, SPEC §3.5): score per section, pass/fail against passScore,
// and the wrong answers with the correct answer and explanation — before the normal result view.
import { useMemo } from 'react';
import type { Outcome, Session } from '../engine/types';
import type { FinishReport } from '../engine/finish';
import { MixedText, ProgressBar } from '../components/ui';
import { Icon } from '../components/Icon';
import { examMistakes, sectionScores } from './checkpoint';
import { expectedDisplay, promptText } from './describe';
import { RichText } from './RichText';
import { TextIn, Transcript } from './steps/parts';
import { detectLang } from '../engine/build';

export function CheckpointScore({ session, outcomes, report, onNext }: { session: Session; outcomes: readonly Outcome[]; report: FinishReport; onNext: () => void }) {
  const sections = useMemo(() => sectionScores(session, outcomes), [session, outcomes]);
  const mistakes = useMemo(() => examMistakes(session, outcomes), [session, outcomes]);
  const pass = session.passScore ?? 80;
  const score = report.score ?? 0;
  const passed = report.passed ?? score >= pass;
  const lang = session.lang;

  return (
    <div className="step ss-exam">
      <div className="step-body">
        <section className={`card ss-exam-hero ${passed ? 'ok' : 'retry'}`}>
          <Icon name={passed ? 'trophy' : 'target'} size={40} />
          <h1 className="title">{passed ? '합격이에요!' : '조금만 더 하면 돼요'}</h1>
          <p className="ss-exam-score">
            <strong>{score}</strong>점 <span className="muted">/ 합격 기준 {pass}점</span>
          </p>
          <p className="small muted">
            {passed ? '배운 내용이 잘 자리 잡았어요. 다음 단원으로 넘어가도 좋아요.' : '틀린 문제를 살펴보고 복습한 뒤 다시 도전해 봐요.'}
          </p>
        </section>

        <section className="card stack ss-sections" aria-label="섹션별 점수">
          {sections.map((s) => (
            <div key={s.title} className="ss-section-score">
              <div className="spread">
                <span className="ss-section-name">{s.title}</span>
                <span className="small muted">
                  {s.correct}/{s.total}
                </span>
              </div>
              <ProgressBar value={s.correct} max={Math.max(1, s.total)} tone={s.correct === s.total ? 'ok' : lang} thin label={`${s.title} ${s.correct}/${s.total}`} />
            </div>
          ))}
        </section>

        {mistakes.length > 0 && (
          <section className="stack">
            <h2 className="section-title">틀린 문제 다시 보기 · {mistakes.length}</h2>
            {mistakes.map(({ step, outcome, section }) => {
              const answer = expectedDisplay(step);
              const explanation = step.kind === 'choice' || step.kind === 'build' || step.kind === 'type' ? step.explanation : undefined;
              const transcript = step.kind === 'choice' ? step.transcript : undefined;
              const given = outcome?.given ?? '';
              return (
                <article key={step.key} className="card ss-review-item">
                  <span className="pill">{section}</span>
                  <p className="ss-review-q">
                    <MixedText text={promptText(step)} lang={lang} />
                  </p>
                  {transcript?.length ? <Transcript lines={transcript} lang={lang} /> : null}
                  <p className="ss-review-line bad">
                    <span className="ss-label">내 답</span>
                    {given ? <TextIn text={given} lang={detectLang(given)} /> : <span className="muted">답하지 않았어요</span>}
                  </p>
                  {answer && (
                    <p className="ss-review-line ok">
                      <span className="ss-label">정답</span>
                      <TextIn text={answer.text} lang={answer.lang} />
                    </p>
                  )}
                  {explanation && (
                    <p className="ss-review-expl">
                      <RichText text={explanation} lang={lang} />
                    </p>
                  )}
                </article>
              );
            })}
          </section>
        )}
      </div>
      <div className="ss-bar">
        <button type="button" className={`btn block ${lang}`} onClick={onNext}>
          결과 보기
        </button>
      </div>
    </div>
  );
}
