// 단어장 (#/deck, SPEC §3.10): TOEIC 850 sets ("en-t…") and C1 vocabulary sets ("en-d…") with
// progress (introduced / count), due reviews per set and today's new-word quota (deckQuotaLeft()).
import { useMemo } from 'react';
import type { CourseManifest } from '../types/content';
import { link, type Route } from '../lib/router';
import { useStore } from '../state/store';
import { manifest } from '../lib/content';
import { TIERS } from '../lib/gamify';
import { deckRemaining, nextDeckSet } from '../engine/plan';
import { DECK_NEW_PER_SESSION } from '../engine/prepare';
import { EmptyState, ProgressBar, TopBar } from '../components/ui';
import { Icon } from '../components/Icon';
import { hasHangul, splitDeck } from '../practice/helpers';
import { useNow } from '../practice/hooks';
import { dueBySet, useDeckQuota } from '../practice/deck';

type DeckMeta = CourseManifest['en']['deck'][number];

interface SetRow extends DeckMeta {
  introduced: number;
  remaining: number;
  due: number;
}

export default function Deck({ route: _route }: { route: Route }) {
  const cards = useStore((s) => s.cards);
  const progress = useStore((s) => s.progress);
  const tier = useStore((s) => s.settings.goalTier);
  const now = useNow();
  const quota = useDeckQuota(now);

  const due = useMemo(() => dueBySet(cards, now), [cards, now]);
  const rows = useMemo<SetRow[]>(() => {
    const state = useStore.getState(); // deckRemaining/nextDeckSet only read progress (subscribed above)
    return manifest.en.deck.map((d) => ({
      ...d,
      introduced: Math.min(d.count, progress.deck[d.id] ?? 0),
      remaining: deckRemaining(manifest, state, d.id),
      due: d.pending ? 0 : (due.get(d.id) ?? 0),
    }));
  }, [progress, due]);
  const next = useMemo(() => {
    const state = useStore.getState();
    return new Set([nextDeckSet(manifest, state, 'en-t')?.id, nextDeckSet(manifest, state, 'en-d')?.id].filter((x): x is string => !!x));
  }, [progress]);

  const { toeic, c1 } = splitDeck(rows);
  const totalDue = rows.reduce((n, r) => n + r.due, 0);
  const daily = TIERS[tier].newDeck;

  return (
    <div className="pr-screen">
      <TopBar title="단어장" back="/practice" />
      {rows.length === 0 ? (
        <EmptyState icon="cards" title="단어장을 준비하고 있어요">
          TOEIC 850 단어와 C1 어휘 세트가 곧 추가돼요.
        </EmptyState>
      ) : (
        <div className="stack">
          <section className="card pr-deck-head" aria-label="오늘의 단어">
            <div className="spread">
              <div className="h2">{quota > 0 ? `오늘 새 단어 ${quota}개 남음` : '오늘 새 단어 목표를 채웠어요'}</div>
              {totalDue > 0 && <span className="pill en">복습 {totalDue}</span>}
            </div>
            <p className="small muted">
              {quota > 0
                ? `하루 ${daily}개, 한 번에 ${DECK_NEW_PER_SESSION}개씩 문장 속에서 익혀요.`
                : '복습은 언제든 할 수 있어요. 더 배우고 싶으면 세트에서 "더 배우기"를 눌러요.'}
            </p>
          </section>
          <DeckGroup title="TOEIC 850 단어장" sets={toeic} next={next} />
          <DeckGroup title="C1 어휘" sets={c1} next={next} />
        </div>
      )}
    </div>
  );
}

function DeckGroup({ title, sets, next }: { title: string; sets: SetRow[]; next: Set<string> }) {
  if (!sets.length) return null;
  const ready = sets.filter((s) => !s.pending);
  const total = ready.reduce((n, s) => n + s.count, 0);
  const learned = ready.reduce((n, s) => n + s.introduced, 0);
  return (
    <section aria-label={title}>
      <div className="spread pr-group-head">
        <h2 className="section-title">{title}</h2>
        {total > 0 && (
          <span className="tiny muted">
            {learned}/{total} 단어
          </span>
        )}
      </div>
      <ul className="list pr-list">
        {sets.map((s) => (
          <li key={s.id}>{s.pending ? <PendingSet set={s} /> : <SetLink set={s} isNext={next.has(s.id)} />}</li>
        ))}
      </ul>
    </section>
  );
}

function Theme({ text }: { text: string }) {
  if (!text) return null;
  return (
    <div className="tiny muted pr-ellipsis" lang={hasHangul(text) ? undefined : 'en'}>
      {text}
    </div>
  );
}

function SetLink({ set, isNext }: { set: SetRow; isNext: boolean }) {
  const done = set.remaining === 0;
  return (
    <a className={`li pr-set ${isNext ? 'next' : ''}`} href={link('/deck', set.id)}>
      <div className="grow stack pr-set-main">
        <div className="row">
          <span className="pr-set-title">{set.title}</span>
          {isNext && <span className="pill en">이어서</span>}
        </div>
        <Theme text={set.theme} />
        <div className="row pr-set-progress">
          <ProgressBar value={set.introduced} max={set.count} tone={done ? 'ok' : 'en'} thin label={`${set.title} 진행률`} />
          <span className="tiny muted">
            {set.introduced}/{set.count}
          </span>
        </div>
      </div>
      {set.due > 0 ? (
        <span className="pill en">복습 {set.due}</span>
      ) : done ? (
        <span className="pill ok">
          <Icon name="check" size={14} /> 완료
        </span>
      ) : null}
      <span className="pr-chev" aria-hidden="true">
        <Icon name="chev" />
      </span>
    </a>
  );
}

function PendingSet({ set }: { set: SetRow }) {
  return (
    <div className="li pr-set pending" aria-disabled="true">
      <div className="grow stack pr-set-main">
        <span className="pr-set-title">{set.title}</span>
        <Theme text={set.theme} />
      </div>
      <span className="pill">준비 중</span>
    </div>
  );
}
