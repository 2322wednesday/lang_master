// Session routes (SPEC §3.5): lesson, unit review, kana lesson, checkpoint, review modes, deck
// learning and Claude practice all run in the shared SessionRunner.
import { useMemo, useState } from 'react';
import type { Lang } from '../types/content';
import type { Session } from '../engine/types';
import { hashQuery, navigate, type Route } from '../lib/router';
import {
  prepareCheckpoint,
  prepareDeck,
  prepareKana,
  prepareLesson,
  preparePractice,
  prepareReview,
  prepareUnitReview,
  type ReviewMode,
} from '../engine/prepare';
import { EmptyState } from '../components/ui';
import { SessionRunner } from '../session/SessionRunner';

function langParam(v: string | null): Lang | undefined {
  return v === 'en' || v === 'ja' ? v : undefined;
}

/** The prepare function of a session route (null: not a session route). */
function prepareFor(route: Route): (() => Promise<Session>) | null {
  const p = route.params;
  const q = hashQuery();
  switch (route.name) {
    case 'lesson':
      return () => prepareLesson(p.lessonId);
    case 'unitReview':
      return () => prepareUnitReview(p.unitId);
    case 'kanaLesson':
      return () => prepareKana(p.lessonId);
    case 'checkpoint':
      return () => prepareCheckpoint(p.testId);
    case 'review': {
      const lang = langParam(q.get('lang'));
      return () => prepareReview(p.mode as ReviewMode, lang);
    }
    case 'deckLearn': {
      const more = q.get('more') ? 5 : undefined;
      return () => prepareDeck(p.setId, more);
    }
    case 'practiceRun':
      return () => preparePractice(p.unitId);
    default:
      return null;
  }
}

export default function SessionScreen({ route }: { route: Route }) {
  // bumped by "다음 학습" when it points to this very route: a fresh run of the same session
  const [run, setRun] = useState(0);
  const prepare = useMemo(() => prepareFor(route), [route]);
  // the full hash (query included) identifies the session: "?lang=ja" is another session
  const hash = typeof location !== 'undefined' && location.hash ? location.hash : `#${route.path}`;

  if (!prepare)
    return (
      <div className="session">
        <div className="ss-center">
          <EmptyState icon="alert" title="학습을 찾지 못했어요">
            주소를 다시 확인해 주세요.
          </EmptyState>
          <button type="button" className="btn block" onClick={() => navigate('/', { replace: true })}>
            홈으로
          </button>
        </div>
      </div>
    );

  return <SessionRunner key={`${hash}#${run}`} prepare={prepare} routeKey={hash} onRestart={() => setRun((n) => n + 1)} />;
}
