// 약점 카드 (#/weak, SPEC §3.9): suspended leech cards with lapses, confusions, the learner's own
// mnemonic (setItemNote), "Claude에게 기억법 물어보기" (mnemonicRequest) and "다시 배우기" per language.
import { useMemo, useState } from 'react';
import type { Item, Lang } from '../types/content';
import type { CardState } from '../types/state';
import { hashQuery, link, type Route } from '../lib/router';
import { useStore } from '../state/store';
import { loadItems, useAsync } from '../lib/content';
import { plain } from '../lib/ruby';
import { LEECH_THRESHOLD } from '../lib/srs';
import { leechIds } from '../engine/plan';
import { audioText } from '../engine/build';
import { mnemonicRequest } from '../ai/templates';
import { EmptyState, LangPill, TargetText, TopBar } from '../components/ui';
import { AudioButton, Chips } from '../components/common';
import { AskClaudeLink } from '../components/AskClaude';
import { Icon } from '../components/Icon';
import { forPrompt, listMeaning, readingLine } from '../practice/helpers';
import { useRetry } from '../practice/hooks';
import { LoadError, Loading, NoteEditor } from '../practice/ui';

type Filter = 'all' | Lang;
const LANG_NAME: Record<Lang, string> = { en: '영어', ja: '일본어' };
/** prepareReview('leeches') re-teaches at most this many cards per session */
const RETEACH_BATCH = 6;

interface Leech {
  id: string;
  card: CardState;
}

function initialFilter(): Filter {
  const q = hashQuery().get('lang');
  return q === 'en' || q === 'ja' ? q : 'all';
}

export default function Weak({ route: _route }: { route: Route }) {
  const cards = useStore((s) => s.cards);
  const langOrder = useStore((s) => s.settings.langOrder);
  const maxUrlLen = useStore((s) => s.settings.claude.maxUrlLen);
  const [picked, setFilter] = useState<Filter>(initialFilter);
  const [attempt, retry] = useRetry();

  // most-forgotten first, then the most recently forgotten
  const leeches = useMemo<Leech[]>(
    () =>
      leechIds(cards)
        .map((id) => ({ id, card: cards[id] }))
        .sort((a, b) => b.card.l - a.card.l || b.card.lr - a.card.lr),
    [cards],
  );
  const byLang = useMemo(() => ({ en: leeches.filter((l) => l.card.lang === 'en'), ja: leeches.filter((l) => l.card.lang === 'ja') }), [leeches]);
  // a language without leeches (e.g. from ?lang=) falls back to 전체 — the chips are hidden then
  const filter: Filter = picked !== 'all' && byLang[picked].length === 0 ? 'all' : picked;
  const shown = filter === 'all' ? leeches : byLang[filter];

  // the leech items and everything they were confused with, in one load
  const loadKey = useMemo(() => [...new Set(leeches.flatMap((l) => [l.id, ...(l.card.conf ?? [])]))].sort().join('\n'), [leeches]);
  const loaded = useAsync(() => (loadKey ? loadItems(loadKey.split('\n')) : Promise.resolve(new Map<string, Item>())), [loadKey, attempt]);

  const actionLangs = langOrder.filter((l) => byLang[l].length > 0 && (filter === 'all' || filter === l));
  const bothLangs = byLang.en.length > 0 && byLang.ja.length > 0;

  return (
    <div className="pr-screen">
      <TopBar title="약점 카드" back="/practice" />
      {leeches.length === 0 ? (
        <EmptyState icon="target" title="약점 카드가 없어요">
          {LEECH_THRESHOLD}번 잊은 항목은 여기로 옮겨져요. 기억법을 정리하고 다시 배울 수 있어요.
        </EmptyState>
      ) : (
        <div className="stack">
          <p className="small muted">
            {LEECH_THRESHOLD}번 잊은 항목은 복습에서 잠시 쉬고 있어요. 나만의 기억법을 적고 다시 배우면 새 일정으로 복습이 이어져요.
          </p>
          {bothLangs && (
            <Chips<Filter>
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: `전체 ${leeches.length}` },
                { value: 'en', label: `영어 ${byLang.en.length}` },
                { value: 'ja', label: `일본어 ${byLang.ja.length}` },
              ]}
            />
          )}
          {actionLangs.map((l) => (
            <section key={l} className={`card pr-langact ${l}`} aria-label={`${LANG_NAME[l]} 약점 카드`}>
              <div className="spread">
                <LangPill lang={l} />
                <span className="small muted">약점 {byLang[l].length}개</span>
              </div>
              <a className={`btn ${l} block`} href={`#/review/leeches?lang=${l}`}>
                <Icon name="refresh" size={20} /> 다시 배우기
              </a>
              <p className="tiny muted">
                {byLang[l].length > RETEACH_BATCH
                  ? `한 번에 ${RETEACH_BATCH}개씩 처음 배울 때처럼 다시 익혀요.`
                  : '처음 배울 때처럼 다시 익히고 복습으로 돌려보내요.'}
              </p>
            </section>
          ))}
          {loaded.loading ? (
            <Loading />
          ) : loaded.error ? (
            <LoadError onRetry={retry} />
          ) : (
            <ul className="pr-cards">
              {shown.map((l) => (
                <LeechCard key={l.id} leech={l} items={loaded.data ?? new Map()} maxUrlLen={maxUrlLen} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function LeechCard({ leech, items, maxUrlLen }: { leech: Leech; items: Map<string, Item>; maxUrlLen: number }) {
  const { id, card } = leech;
  const item = items.get(id);
  const furigana = useStore((s) => s.settings.furigana);
  const confused = useMemo(() => (card.conf ?? []).map((c) => items.get(c)).filter((x): x is Item => !!x), [card.conf, items]);
  const fitted = useMemo(
    () =>
      item
        ? mnemonicRequest(
            {
              lang: item.lang,
              itemText: forPrompt(item.text),
              meaningKo: item.meaning,
              confusedWith: confused.map((c) => `${forPrompt(c.text)} (${c.meaning})`).join(', '),
            },
            maxUrlLen,
          )
        : null,
    [item, confused, maxUrlLen],
  );
  const reading = item ? readingLine(item, furigana) : null;

  return (
    <li className={`card pr-leech ${card.lang}`}>
      <div className="row pr-leech-head">
        <div className="grow">
          {item ? (
            <a className="pr-leech-text" href={link('/item', id)}>
              <TargetText text={item.text} lang={item.lang} />
            </a>
          ) : (
            <span className="muted">{id}</span>
          )}
          {reading && (
            <div className="small muted" lang="ja">
              {reading}
            </div>
          )}
          <div className="pr-leech-meaning">{item ? listMeaning(item) : '내용을 찾을 수 없어요'}</div>
        </div>
        {item && <AudioButton text={audioText(item.ttsText ?? item.text, item.lang)} lang={item.lang} />}
      </div>
      <div className="row wrap pr-leech-meta">
        <span className="pill">{card.l}번 잊음</span>
        {confused.length > 0 && <span className="tiny muted">헷갈린 항목</span>}
        {confused.map((c) => (
          <a key={c.id} className="chip pr-conf" href={link('/item', c.id)}>
            <TargetText text={c.text} lang={c.lang} />
            <span className="muted">{listMeaning(c)}</span>
          </a>
        ))}
      </div>
      {item && <NoteEditor key={id} itemId={id} />}
      {item && fitted && (
        <AskClaudeLink fitted={fitted} label="Claude에게 기억법 물어보기" className="btn purple block" context={`약점 · ${plain(item.text)}`} />
      )}
    </li>
  );
}
