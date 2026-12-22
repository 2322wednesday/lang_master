// Learning path (#/learn/:lang): sections → unit nodes (docs/SPEC.md §3.3).
// JA: 가나 card, strictly sequential units, JLPT checkpoints after their unit.
// EN: strand chips (전체/회화/학술/업무), 단어장 card, every unit open.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Route } from '../lib/router';
import type { Lang } from '../types/content';
import { useStore } from '../state/store';
import { manifest } from '../lib/content';
import { nextKanaLesson, nextLesson, unitDone, unitStatuses } from '../engine/plan';
import { Chips } from '../components/common';
import { EmptyState } from '../components/ui';
import { CheckpointNode, DeckCard, KanaCard, UnitNode } from '../home/PathParts';
import { MixedText } from '../home/RichText';
import {
  STRAND_OPTIONS,
  checkpointViews,
  deckSummary,
  filterUnits,
  kanaCounts,
  lockNote,
  unitNumber,
  type CheckpointView,
  type StrandFilter,
} from '../home/pathModel';

/** Strand filter survives leaving and re-opening the English tab during this app run. */
let lastStrand: StrandFilter = 'all';

const HEAD: Record<Lang, { title: string; sub: string }> = {
  ja: { title: '일본어', sub: '가나부터 여행·일상 회화, JLPT N5 → N4' },
  en: { title: '영어', sub: 'B2 → C1 · 원어민 회화 · 학술 · 업무 + TOEIC 850' },
};

export default function Path({ route }: { route: Route }) {
  const lang: Lang = route.params.lang === 'en' ? 'en' : 'ja';
  const progress = useStore((s) => s.progress);
  const cards = useStore((s) => s.cards);
  const [strand, setStrandState] = useState<StrandFilter>(lastStrand);
  const setStrand = (v: StrandFilter) => {
    lastStrand = v;
    setStrandState(v);
  };

  const view = useMemo(() => {
    const snap = useStore.getState().snapshot();
    const statuses = unitStatuses(manifest, snap, lang);
    const units = manifest[lang].sections.flatMap((s) => s.units);
    return {
      snap,
      statuses,
      current: nextLesson(manifest, snap, lang)?.unit.id ?? null,
      checkpoints: lang === 'ja' ? checkpointViews(manifest, progress) : new Map<string, CheckpointView[]>(),
      kanaNext: lang === 'ja' ? nextKanaLesson(manifest, snap) : null,
      doneCount: units.filter((u) => unitDone(progress, u)).length,
      total: units.filter((u) => !u.pending).length,
    };
  }, [progress, lang]);
  const kana = useMemo(() => kanaCounts(cards), [cards]);
  const deck = useMemo(() => deckSummary(manifest, progress), [progress]);

  // On open: start at the top, then bring the unit in progress into view.
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    const el = listRef.current?.querySelector<HTMLElement>('[data-current="true"]');
    if (!el) return;
    const r = el.getBoundingClientRect();
    const tabbar = 90;
    if (r.bottom > window.innerHeight - tabbar) el.scrollIntoView({ block: 'center' });
  }, [lang]);

  const sections = manifest[lang].sections
    .map((s) => ({ ...s, units: lang === 'en' ? filterUnits(s.units, strand) : s.units }))
    .filter((s) => s.units.length > 0);

  return (
    <div className={`lp ${lang}`} ref={listRef}>
      <header className="lp-head">
        <h1 className="lp-h1">{HEAD[lang].title}</h1>
        <p className="lp-sub">{HEAD[lang].sub}</p>
        {view.total > 0 && (
          <p className="lp-overall">
            완료한 단원 <b>{view.doneCount}</b>/{view.total}
          </p>
        )}
      </header>

      {lang === 'ja' ? <KanaCard counts={kana} next={view.kanaNext} /> : <DeckCard toeic={deck.toeic} c1={deck.c1} />}

      {lang === 'en' && manifest.en.sections.length > 0 && (
        <div className="lp-chips">
          <Chips value={strand} options={STRAND_OPTIONS} onChange={setStrand} />
        </div>
      )}

      {manifest[lang].sections.length === 0 ? (
        <EmptyState icon="clock" title="단원을 준비 중이에요">
          콘텐츠가 추가되면 여기에 학습 경로가 나타나요.
        </EmptyState>
      ) : sections.length === 0 ? (
        <EmptyState icon="search" title="이 분야의 단원이 아직 없어요" />
      ) : (
        sections.map((sec) => {
          const done = sec.units.filter((u) => view.statuses.get(u.id) === 'done').length;
          return (
            <section key={sec.id} className="lp-section" aria-labelledby={`sec-${sec.id}`}>
              <div className="lp-section-head">
                <h2 className="lp-section-title" id={`sec-${sec.id}`}>
                  <MixedText text={sec.title} />
                  <span className="lp-section-count">
                    {done}/{sec.units.length}
                  </span>
                </h2>
                {sec.description && (
                  <p className="lp-section-desc">
                    <MixedText text={sec.description} />
                  </p>
                )}
              </div>
              <ol className="lp-track">
                {sec.units.flatMap((u) => {
                  const status = view.statuses.get(u.id) ?? 'locked';
                  const nodes = [
                    <UnitNode
                      key={u.id}
                      unit={u}
                      number={lang === 'ja' ? unitNumber(manifest, u.id) : 0}
                      status={status}
                      current={u.id === view.current}
                      progress={progress}
                      lockNote={lang === 'ja' ? lockNote(manifest, view.snap, view.statuses, u.id) : null}
                    />,
                  ];
                  for (const cp of view.checkpoints.get(u.id) ?? [])
                    nodes.push(<CheckpointNode key={cp.id} cp={cp} unitNo={unitNumber(manifest, u.id)} />);
                  return nodes;
                })}
              </ol>
            </section>
          );
        })
      )}
    </div>
  );
}
