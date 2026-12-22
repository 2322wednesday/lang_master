// 내 단어 (#/words, SPEC §3.14): every item that has a card — search, filters (언어 · 상태 · 종류),
// 50 rows at a time. Items load chunk by chunk with a progress line; the view (filters, page) and the
// scroll position survive a trip to an item page and back.
import { useEffect, useMemo, useState } from 'react';
import type { Item, Lang } from '../types/content';
import type { CardKind, CardState } from '../types/state';
import { link, type Route } from '../lib/router';
import { useStore } from '../state/store';
import { loadItems } from '../lib/content';
import { EmptyState, ProgressBar, TargetText, TopBar } from '../components/ui';
import { Chips, STRENGTH_LABEL, StrengthDot } from '../components/common';
import { Icon } from '../components/Icon';
import { strength } from '../lib/srs';
import { chunked, KIND_LABEL, listMeaning, matchesQuery, searchIndex, statusMatches, type WordStatus } from '../practice/helpers';
import { rememberScroll, useRestoreScroll, useRetry, useSessionState } from '../practice/hooks';
import { LoadError, StrengthLegend } from '../practice/ui';

const PAGE = 50;
const CHUNK = 80;
const VIEW_KEY = 'lm:words:view';
const SCROLL_KEY = 'lm:words:scroll';

type LangFilter = 'all' | Lang;
type KindFilter = 'all' | CardKind;

interface View {
  q: string;
  lang: LangFilter;
  status: WordStatus;
  kind: KindFilter;
  limit: number;
}

const DEFAULT_VIEW: View = { q: '', lang: 'all', status: 'all', kind: 'all', limit: PAGE };
const STATUSES: WordStatus[] = ['all', 'learning', 'young', 'mature', 'leech', 'bookmark'];
const KINDS: CardKind[] = ['word', 'expr', 'kanji', 'kana', 'deck'];

function isView(v: unknown): v is View {
  const x = v as Partial<View> | null;
  return (
    !!x &&
    typeof x.q === 'string' &&
    (x.lang === 'all' || x.lang === 'en' || x.lang === 'ja') &&
    STATUSES.includes(x.status as WordStatus) &&
    (x.kind === 'all' || KINDS.includes(x.kind as CardKind)) &&
    typeof x.limit === 'number' &&
    x.limit >= PAGE
  );
}

const STATUS_OPTIONS: { value: WordStatus; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'learning', label: '익히는 중' },
  { value: 'young', label: '기억 중' },
  { value: 'mature', label: '오래 기억' },
  { value: 'leech', label: '약점' },
  { value: 'bookmark', label: '북마크' },
];

interface Loaded {
  items: Map<string, Item>;
  done: number;
  loading: boolean;
}

/** Loads the items behind the given ids in chunks (ids are sorted, so a chunk touches few content files). */
function useChunkedItems(idsKey: string, attempt: number): Loaded {
  const [state, setState] = useState<Loaded>({ items: new Map(), done: 0, loading: true });
  useEffect(() => {
    let alive = true;
    const ids = idsKey ? idsKey.split('\n') : [];
    // keep showing the previous list while a changed set of cards reloads
    setState((s) => ({ ...s, done: 0, loading: true }));
    const run = async () => {
      const out = new Map<string, Item>();
      let processed = 0;
      for (const part of chunked(ids, CHUNK)) {
        const got = await loadItems(part);
        if (!alive) return;
        got.forEach((item, id) => out.set(id, item));
        processed += part.length;
        const done = processed;
        setState((s) => ({ ...s, done }));
      }
      if (alive) setState({ items: out, done: ids.length, loading: false });
    };
    run().catch(() => {
      if (alive) setState((s) => ({ ...s, loading: false }));
    });
    return () => {
      alive = false;
    };
  }, [idsKey, attempt]);
  return state;
}

interface Row {
  id: string;
  item: Item;
  card: CardState;
  index: string;
}

export default function Words({ route: _route }: { route: Route }) {
  const cards = useStore((s) => s.cards);
  const bookmarks = useStore((s) => s.bookmarks.items);
  const [view, setView] = useSessionState<View>(VIEW_KEY, DEFAULT_VIEW, isView);
  const [attempt, retry] = useRetry();

  const ids = useMemo(() => Object.keys(cards).sort(), [cards]);
  const idsKey = useMemo(() => ids.join('\n'), [ids]);
  const { items, done, loading } = useChunkedItems(idsKey, attempt);

  // newest first (when the item entered spaced repetition)
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    for (const id of ids) {
      const item = items.get(id);
      const card = cards[id];
      if (item && card) out.push({ id, item, card, index: searchIndex(item) });
    }
    return out.sort((a, b) => b.card.intro - a.card.intro || a.id.localeCompare(b.id));
  }, [ids, items, cards]);

  const langCount = useMemo(() => ({ en: rows.filter((r) => r.card.lang === 'en').length, ja: rows.filter((r) => r.card.lang === 'ja').length }), [rows]);
  const inLang = useMemo(() => (view.lang === 'all' ? rows : rows.filter((r) => r.card.lang === view.lang)), [rows, view.lang]);
  const kinds = useMemo(() => KINDS.filter((k) => inLang.some((r) => r.card.k === k)), [inLang]);
  const kind = kinds.includes(view.kind as CardKind) ? view.kind : 'all';

  const filtered = useMemo(
    () =>
      inLang.filter(
        (r) => (kind === 'all' || r.card.k === kind) && statusMatches(view.status, r.card, !!bookmarks[r.id]) && matchesQuery(r.index, view.q),
      ),
    [inLang, kind, view.status, view.q, bookmarks],
  );
  const page = filtered.slice(0, view.limit);

  useRestoreScroll(SCROLL_KEY, !loading && rows.length > 0);

  const update = (patch: Partial<View>) => setView({ ...view, limit: PAGE, ...patch });

  if (ids.length === 0) {
    return (
      <div className="pr-screen">
        <TopBar title="내 단어" back="/practice" />
        <EmptyState icon="list" title="아직 배운 단어가 없어요">
          레슨을 마치면 배운 단어와 표현이 여기에 모여요.
        </EmptyState>
        <a className="btn en block" href="#/">
          오늘의 학습 보기
        </a>
      </div>
    );
  }

  const firstLoad = loading && rows.length === 0;
  return (
    <div className="pr-screen">
      <TopBar title="내 단어" back="/practice" />
      <div className="stack">
        <label className="pr-search">
          <Icon name="search" size={20} />
          <input
            type="search"
            className="input"
            value={view.q}
            onChange={(e) => update({ q: e.target.value })}
            placeholder="단어, 뜻, 읽기로 찾기"
            aria-label="단어 검색"
            enterKeyHint="search"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        <Chips<LangFilter>
          value={view.lang}
          onChange={(lang) => update({ lang })}
          options={[
            { value: 'all', label: `전체 ${rows.length}` },
            { value: 'en', label: `영어 ${langCount.en}` },
            { value: 'ja', label: `일본어 ${langCount.ja}` },
          ]}
        />
        <Chips<WordStatus> value={view.status} onChange={(status) => update({ status })} options={STATUS_OPTIONS} />
        {kinds.length > 1 && (
          <Chips<KindFilter>
            value={kind}
            onChange={(k) => update({ kind: k })}
            options={[{ value: 'all', label: '모든 종류' }, ...kinds.map((k) => ({ value: k, label: KIND_LABEL[k] }))]}
          />
        )}
        <StrengthLegend />

        {firstLoad ? (
          <div className="card flat stack" role="status" aria-live="polite">
            <div className="small muted">
              단어를 불러오는 중… {done}/{ids.length}
            </div>
            <ProgressBar value={done} max={ids.length} thin tone="ok" label="단어 불러오는 중" />
          </div>
        ) : !loading && rows.length === 0 ? (
          <LoadError title="단어를 불러오지 못했어요" onRetry={retry} />
        ) : (
          <>
            <div className="spread small muted">
              <span>
                {view.q.trim() ? '검색 결과 ' : ''}
                {filtered.length}개
              </span>
              {loading && <span>업데이트 중…</span>}
            </div>
            {filtered.length === 0 ? (
              <EmptyState icon="search" title="조건에 맞는 단어가 없어요">
                검색어나 필터를 바꿔 보세요.
              </EmptyState>
            ) : (
              <ul className="list pr-list">
                {page.map((r) => (
                  <li key={r.id}>
                    <a className={`li pr-word ${r.card.lang}`} href={link('/item', r.id)} onClick={() => rememberScroll(SCROLL_KEY)}>
                      <StrengthDot card={r.card} />
                      <span className="pr-sr">{STRENGTH_LABEL[strength(r.card)]}</span>
                      <div className="grow">
                        <div className="pr-word-text">
                          <TargetText text={r.item.text} lang={r.item.lang} />
                        </div>
                        <div className="small muted pr-ellipsis">{listMeaning(r.item)}</div>
                      </div>
                      {r.item.kind === 'kanji' && <span className="pill">한자</span>}
                      {r.card.hidden && <span className="pill">복습 안 함</span>}
                      {bookmarks[r.id] ? (
                        <span className="pr-bm-mark" title="북마크">
                          <Icon name="bookmark" size={18} title="북마크" />
                        </span>
                      ) : null}
                      <span className="pr-chev" aria-hidden="true">
                        <Icon name="chev" />
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {filtered.length > page.length && (
              <button type="button" className="btn ghost block" onClick={() => setView({ ...view, limit: view.limit + PAGE })}>
                더 보기 ({filtered.length - page.length}개 남음)
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
