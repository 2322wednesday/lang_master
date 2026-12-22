// Deck set (#/deck/:setId, SPEC §3.10): word list (word, pos, meaning, collocation from the first
// example, strength), "학습 시작 (새 단어 n · 복습 m)", "더 배우기" after today's quota (confirm →
// ?more=1) and "아는 단어 고르기" (triage) while the set has not been triaged.
import { useMemo } from 'react';
import type { DeckSet as DeckSetContent, Item } from '../types/content';
import type { CardState } from '../types/state';
import { link, navigate, type Route } from '../lib/router';
import { useStore } from '../state/store';
import { loadDeck, useAsync } from '../lib/content';
import { plain } from '../lib/ruby';
import { dayKey, formatKoDate } from '../lib/dates';
import { strength } from '../lib/srs';
import { dueQueue } from '../engine/plan';
import { DECK_NEW_PER_SESSION } from '../engine/prepare';
import { EmptyState, ProgressBar, TargetText, TopBar } from '../components/ui';
import { confirmSheet, STRENGTH_LABEL, StrengthDot } from '../components/common';
import { Icon } from '../components/Icon';
import { RichText } from '../session/RichText';
import { collocationSnippet, hasHangul } from '../practice/helpers';
import { deckGroupLabel, deckMeta } from '../practice/source';
import { useNow, useRetry } from '../practice/hooks';
import { DECK_REVIEW_PER_SESSION, useDeckQuota } from '../practice/deck';
import { LoadError, Loading, StrengthLegend } from '../practice/ui';

export default function DeckSet({ route }: { route: Route }) {
  const setId = route.params.setId ?? '';
  const meta = deckMeta(setId);
  const [attempt, retry] = useRetry();
  const data = useAsync(() => loadDeck(setId), [setId, attempt]);
  const title = meta?.title ?? '단어장';

  if (data.loading)
    return (
      <div className="pr-screen">
        <TopBar title={title} back="/deck" />
        <Loading />
      </div>
    );
  if (!data.data)
    return (
      <div className="pr-screen">
        <TopBar title={title} back="/deck" />
        {meta?.pending ? (
          <EmptyState icon="cards" title="이 세트는 준비 중이에요">
            단어가 추가되면 여기에서 배울 수 있어요.
          </EmptyState>
        ) : (
          <LoadError title="단어 세트를 불러오지 못했어요" onRetry={retry} />
        )}
      </div>
    );
  return <SetView key={setId} set={data.data} />;
}

function SetView({ set }: { set: DeckSetContent }) {
  const cards = useStore((s) => s.cards);
  const triagedAt = useStore((s) => s.progress.triaged[set.id]);
  const now = useNow();
  const quota = useDeckQuota(now);

  const unseen = useMemo(() => set.items.filter((i) => !cards[i.id]).length, [set, cards]);
  const learned = set.items.length - unseen;
  const due = useMemo(() => dueQueue(cards, 'en', now, `${set.id}-`).length, [cards, now, set.id]);
  const newCount = Math.min(DECK_NEW_PER_SESSION, quota, unseen);
  const moreCount = Math.min(DECK_NEW_PER_SESSION, unseen);
  const reviewCount = Math.min(DECK_REVIEW_PER_SESSION, due);
  const learnHref = link('/deck', set.id, 'learn');

  const learnMore = async () => {
    const ok = await confirmSheet({
      title: '오늘 새 단어 목표를 채웠어요',
      body: '더 배우면 3주쯤 뒤 복습이 늘어요. 계속할까요?',
      ok: '계속',
      cancel: '그만',
      tone: 'en',
    });
    if (ok) navigate(`${learnHref}?more=1`);
  };

  return (
    <div className="pr-screen">
      <TopBar title={set.title} back="/deck" />
      <div className="stack">
        <section className="card pr-set-head en" aria-label="세트 정보">
          <div className="row wrap">
            <span className="pill en">{deckGroupLabel(set.id)}</span>
            {due > 0 && <span className="pill">복습할 단어 {due}개</span>}
          </div>
          <div className="h2">{set.title}</div>
          {set.theme && (
            <p className="small muted" lang={hasHangul(set.theme) ? undefined : 'en'}>
              {set.theme}
            </p>
          )}
          <div className="row pr-set-progress">
            <ProgressBar value={learned} max={set.items.length} tone={unseen === 0 ? 'ok' : 'en'} label="배운 단어" />
            <span className="small muted">
              {learned}/{set.items.length}
            </span>
          </div>
        </section>

        <section className="stack" aria-label="학습">
          {unseen > 0 && quota > 0 && (
            <a className="btn en block" href={learnHref}>
              학습 시작 (새 단어 {newCount} · 복습 {reviewCount})
            </a>
          )}
          {(unseen === 0 || quota === 0) && reviewCount > 0 && (
            <a className="btn en block" href={learnHref}>
              복습하기 (복습 {reviewCount})
            </a>
          )}
          {unseen > 0 && quota === 0 && (
            <>
              <button type="button" className={`btn block ${reviewCount > 0 ? 'ghost' : 'en'}`} onClick={() => void learnMore()}>
                더 배우기 (새 단어 {moreCount})
              </button>
              <p className="tiny muted center">오늘 새 단어 목표를 채웠어요. 원하면 조금 더 배울 수 있어요.</p>
            </>
          )}
          {unseen === 0 && reviewCount === 0 && (
            <div className="card flat small muted center">이 세트의 단어를 모두 배웠어요. 복습할 때가 되면 여기와 오늘 화면에 나와요.</div>
          )}
          {!triagedAt && unseen > 0 && (
            <>
              <a className="btn ghost block" href={link('/deck', set.id, 'triage')}>
                <Icon name="checkCircle" size={20} /> 아는 단어 고르기
              </a>
              <p className="tiny muted center">이미 아는 단어를 먼저 골라내면 모르는 단어에 집중할 수 있어요.</p>
            </>
          )}
          {triagedAt && <p className="tiny muted center">아는 단어 고르기를 마쳤어요 · {formatKoDate(dayKey(triagedAt))}</p>}
        </section>

        <section aria-label="단어 목록">
          <h2 className="section-title">단어 {set.items.length}개</h2>
          <StrengthLegend withNew />
          <ul className="list pr-list">
            {set.items.map((item) => (
              <DeckWord key={item.id} item={item} card={cards[item.id]} />
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function Collocation({ item }: { item: Item }) {
  const ex = item.examples[0];
  const snippet = useMemo(() => (ex ? collocationSnippet(ex.text, item.text) : null), [ex, item.text]);
  if (!ex)
    return item.note ? (
      <div className="tiny muted pr-ellipsis">
        <RichText text={item.note.replace(/\s*\n+\s*/g, ' ')} lang="en" />
      </div>
    ) : null;
  if (!snippet)
    return (
      <div className="tiny muted pr-ellipsis" lang="en">
        {plain(ex.text)}
      </div>
    );
  return (
    <div className="tiny muted pr-colloc" lang="en">
      {snippet.cutStart && '… '}
      {snippet.before && `${snippet.before} `}
      <b>{snippet.match}</b>
      {snippet.after && ` ${snippet.after}`}
      {snippet.cutEnd && ' …'}
    </div>
  );
}

function DeckWord({ item, card }: { item: Item; card?: CardState }) {
  return (
    <li>
      <a className="li pr-dword" href={link('/item', item.id)}>
        <StrengthDot card={card} />
        <span className="pr-sr">{STRENGTH_LABEL[strength(card)]}</span>
        <div className="grow">
          <div className="row wrap pr-dword-head">
            <TargetText text={item.text} lang="en" className="pr-dword-text" />
            {item.pos && <span className="pr-pos">{item.pos}</span>}
            {card?.hidden && <span className="pill">복습 안 함</span>}
          </div>
          <div className="small">{item.meaning}</div>
          <Collocation item={item} />
        </div>
        <span className="pr-chev" aria-hidden="true">
          <Icon name="chev" />
        </span>
      </a>
    </li>
  );
}
