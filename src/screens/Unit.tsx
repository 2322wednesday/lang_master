// Unit page (#/unit/:unitId): header, lessons, unit review, guidebook, Claude practice and the
// EN writing task (docs/SPEC.md §3.4). Pending units show "준비 중"; load failures offer a retry.
import { useEffect, useMemo, useState } from 'react';
import type { Route } from '../lib/router';
import type { UnitMeta } from '../types/content';
import { useStore } from '../state/store';
import { findUnitMeta, loadUnit, manifest, useAsync } from '../lib/content';
import { unitDone, unitProgress, unitStatuses } from '../engine/plan';
import { Icon } from '../components/Icon';
import { EmptyState, LangPill, TopBar } from '../components/ui';
import { useScrollTop } from '../home/hooks';
import { LoadError, Loading } from '../home/LoadState';
import { MixedText, RichText } from '../home/RichText';
import { STRAND_LABEL, koPronDefault, lockNote, unitNumber } from '../home/pathModel';
import { Guidebook, LessonList, PracticeCards, UnitReviewRow, WritingTask } from '../home/UnitParts';

function barTitle(meta: UnitMeta): string {
  if (meta.lang === 'ja') {
    const n = unitNumber(manifest, meta.id);
    return n > 0 ? `${n}과` : '단원';
  }
  return meta.strand ? `${STRAND_LABEL[meta.strand]} 단원` : '단원';
}

function UnitTags({ meta, done, total }: { meta: UnitMeta; done: number; total: number }) {
  return (
    <div className="un-tags">
      <LangPill lang={meta.lang} />
      {meta.jlpt && <span className="pill ja">JLPT {meta.jlpt}</span>}
      {meta.strand && <span className="pill en">{STRAND_LABEL[meta.strand]}</span>}
      {total > 0 && (
        <span className="pill">
          {done}/{total} 레슨
        </span>
      )}
    </div>
  );
}

export default function Unit({ route }: { route: Route }) {
  const unitId = route.params.unitId ?? '';
  useScrollTop(unitId);
  const meta = findUnitMeta(unitId);

  if (!meta) {
    return (
      <>
        <TopBar title="단원" back="/" />
        <EmptyState icon="search" title="단원을 찾을 수 없어요">
          <a className="btn ghost" href={`#/learn/${unitId.startsWith('en-') ? 'en' : 'ja'}`}>
            학습 경로로 가기
          </a>
        </EmptyState>
      </>
    );
  }

  if (meta.pending) {
    return (
      <>
        <TopBar title={barTitle(meta)} back={`/learn/${meta.lang}`} />
        <div className={`un ${meta.lang}`}>
          <header className="un-head">
            <UnitTags meta={meta} done={0} total={0} />
            <h1 className="un-title">
              <MixedText text={meta.title} />
            </h1>
            {meta.canDo && (
              <p className="un-cando">
                <MixedText text={meta.canDo} />
              </p>
            )}
          </header>
          <EmptyState icon="clock" title="준비 중인 단원이에요">
            콘텐츠가 준비되면 여기서 바로 배울 수 있어요.
          </EmptyState>
        </div>
      </>
    );
  }

  return <UnitBody meta={meta} />;
}

function UnitBody({ meta }: { meta: UnitMeta }) {
  const [attempt, setAttempt] = useState(0);
  const { data: unit, error, loading } = useAsync(() => loadUnit(meta.id), [meta.id, attempt]);
  const progress = useStore((s) => s.progress);
  const cards = useStore((s) => s.cards);
  const settings = useStore((s) => s.settings);
  const localItems = useStore((s) => (s.practice[meta.id] ?? []).reduce((n, p) => n + p.items.length, 0));

  const { status, note } = useMemo(() => {
    const snap = useStore.getState().snapshot();
    const statuses = unitStatuses(manifest, snap, meta.lang);
    return { status: statuses.get(meta.id) ?? 'locked', note: meta.lang === 'ja' ? lockNote(manifest, snap, statuses, meta.id) : null };
  }, [progress, meta]);
  const locked = status === 'locked';

  // "last opened unit" (AI hub context, Today's next-lesson order) — only for units the learner can study
  useEffect(() => {
    if (!unit || locked) return;
    const st = useStore.getState();
    if (st.progress.lastUnit[meta.lang] !== meta.id) st.setLastUnit(meta.lang, meta.id);
  }, [unit, locked, meta]);

  const { done, total } = unitProgress(progress, meta);
  const allDone = unitDone(progress, meta);

  return (
    <>
      <TopBar title={barTitle(meta)} back={`/learn/${meta.lang}`} />
      <div className={`un ${meta.lang}`}>
        <header className="un-head">
          <UnitTags meta={meta} done={done} total={total} />
          <h1 className="un-title">
            <MixedText text={unit?.title ?? meta.title} />
          </h1>
          <p className="un-cando">
            <MixedText text={unit?.canDo ?? meta.canDo} />
          </p>
          {unit?.intro && (
            <div className="un-intro">
              <Icon name="info" size={18} />
              <p>
                <RichText text={unit.intro} />
              </p>
            </div>
          )}
        </header>

        {locked && (
          <div className="un-locked" role="note">
            <Icon name="lock" size={18} />
            <span>{note ?? '앞 단원을 마치면 열려요'}</span>
            {note?.startsWith('가나') && (
              <a href="#/kana" className="un-locked-link">
                가나 보기
              </a>
            )}
          </div>
        )}

        {loading ? (
          <Loading />
        ) : error || !unit ? (
          <LoadError title="단원을 불러오지 못했어요" error={error} onRetry={() => setAttempt((n) => n + 1)} />
        ) : (
          <>
            <h2 className="un-label">레슨</h2>
            <LessonList unit={unit} progress={progress} locked={locked} />
            <UnitReviewRow unitId={unit.id} allDone={allDone} reviewedAt={progress.unitReviews[unit.id]} />

            {unit.grammar.length + unit.items.length + unit.dialogues.length > 0 && (
              <>
                <h2 className="un-label">가이드북</h2>
                <Guidebook unit={unit} ko={koPronDefault(settings, unit.showKoPron)} cards={cards} />
              </>
            )}

            {!locked && (
              <>
                <h2 className="un-label">더 연습하기</h2>
                <PracticeCards unit={unit} localItems={localItems} />
                {unit.lang === 'en' && unit.writing && <WritingTask unitId={unit.id} writing={unit.writing} />}
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}
