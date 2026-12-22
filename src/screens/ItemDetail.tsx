// Item page (#/item/:itemId, SPEC §3.14): the word/expression/kanji/kana with reading, 한글 발음
// (by settings + the unit's showKoPron; kana always), meaning, notes, examples ▶, avoid list, memory
// panel (strength, next review, recall chance, lapses), bookmark, my note, "Claude에게 묻기".
// EN examples are tap-to-gloss.
import { useMemo, useState } from 'react';
import type { Item } from '../types/content';
import { link, type Route } from '../lib/router';
import { useStore } from '../state/store';
import { loadItem, loadItems, loadUnit, useAsync } from '../lib/content';
import { plain } from '../lib/ruby';
import { dayKey, formatKoDate } from '../lib/dates';
import { retrievability } from '../lib/srs';
import { audioText } from '../engine/build';
import { silentKana } from '../engine/kana';
import { RichText } from '../session/RichText';
import { enQuestion, jaQuestion } from '../ai/templates';
import { LangPill, TargetText, TopBar, toast } from '../components/ui';
import { AudioButton, StrengthDot } from '../components/common';
import { AskClaudeLink } from '../components/AskClaude';
import { Icon } from '../components/Icon';
import { forPrompt, ITEM_KIND_LABEL, listMeaning, nextReviewText, percent, readingLine, REGISTER_LABEL, showKoPron } from '../practice/helpers';
import { itemOrigin, safeSource } from '../practice/source';
import { useNow, useRetry } from '../practice/hooks';
import { LoadError, Loading, NoteEditor } from '../practice/ui';

interface Detail {
  item: Item;
  /** the item's unit marks 한글 발음 as shown by default */
  unitShowsKoPron: boolean;
}

async function loadDetail(itemId: string): Promise<Detail> {
  const item = await loadItem(itemId);
  if (!item) throw new Error(`item not found: ${itemId}`);
  const src = safeSource(itemId);
  let unitShowsKoPron = false;
  if (item.lang === 'ja' && src?.type === 'unit') {
    try {
      unitShowsKoPron = !!(await loadUnit(src.id)).showKoPron; // already cached by loadItem
    } catch {
      /* keep the default */
    }
  }
  return { item, unitShowsKoPron };
}

export default function ItemDetail({ route }: { route: Route }) {
  const itemId = route.params.itemId ?? '';
  const [attempt, retry] = useRetry();
  const data = useAsync(() => loadDetail(itemId), [itemId, attempt]);

  if (data.loading)
    return (
      <div className="pr-screen">
        <TopBar title="단어" back="/words" />
        <Loading />
      </div>
    );
  if (!data.data)
    return (
      <div className="pr-screen">
        <TopBar title="단어" back="/words" />
        <LoadError title="항목을 찾을 수 없어요" onRetry={retry}>
          내용이 바뀌었거나 아직 불러오지 못했어요.
        </LoadError>
      </div>
    );
  // keyed so drafts and toggles never carry over when following a link to another item
  return <ItemView key={itemId} {...data.data} />;
}

function ItemView({ item, unitShowsKoPron }: Detail) {
  const card = useStore((s) => s.cards[item.id]);
  const bookmarked = useStore((s) => !!s.bookmarks.items[item.id]);
  const koPronMode = useStore((s) => s.settings.koPronMode);
  const furigana = useStore((s) => s.settings.furigana);
  const maxUrlLen = useStore((s) => s.settings.claude.maxUrlLen);
  const now = useNow();
  const [question, setQuestion] = useState('');

  const origin = useMemo(() => itemOrigin(item.id), [item.id]);
  // 한글 발음 only where the unit shows it or settings say always (kana always) — SPEC §3.14, §5
  const showPron = item.lang === 'ja' && showKoPron(koPronMode, item.kind, unitShowsKoPron);
  const reading = readingLine(item, furigana);
  const kindLabel = ITEM_KIND_LABEL[item.kind];
  const speech = audioText(item.ttsText ?? item.text, item.lang);

  // confusables from the content + confusions learned from answers (card.conf)
  const confIds = useMemo(
    () => [...new Set([...(item.confusables ?? []), ...(card?.conf ?? [])])].filter((id) => id !== item.id),
    [item, card?.conf],
  );
  const confKey = confIds.join('\n');
  const conf = useAsync(() => (confKey ? loadItems(confKey.split('\n')) : Promise.resolve(new Map<string, Item>())), [confKey]);
  const confItems = confIds.map((id) => conf.data?.get(id)).filter((x): x is Item => !!x);

  const fitted = useMemo(
    () =>
      item.lang === 'ja'
        ? jaQuestion(
            { unitTitle: origin?.label ?? '일본어', jaText: forPrompt(item.text), meaningKo: item.meaning, myQuestion: question, showKoPron: showPron },
            maxUrlLen,
          )
        : enQuestion({ expression: plain(item.text), exampleSentence: plain(item.examples[0]?.text ?? ''), myQuestion: question }, maxUrlLen),
    [item, origin, question, showPron, maxUrlLen],
  );

  const toggleBookmark = () => {
    useStore.getState().toggleBookmark(item.id);
    toast(bookmarked ? '북마크를 해제했어요' : '북마크했어요');
  };

  const hasKanjiInfo = !!item.hanja || !!item.on?.length || !!item.kun?.length;

  return (
    <div className="pr-screen">
      <TopBar
        title={origin?.label ?? '단어'}
        back="/words"
        right={
          <button
            type="button"
            className={`icon-btn pr-bm ${bookmarked ? 'on' : ''}`}
            aria-pressed={bookmarked}
            aria-label={bookmarked ? '북마크 해제' : '북마크'}
            onClick={toggleBookmark}
          >
            <Icon name="bookmark" />
          </button>
        }
      />
      <div className="stack">
        <section className={`card pr-hero ${item.lang}`} aria-label="항목">
          <div className="row wrap pr-tags">
            <LangPill lang={item.lang} />
            <span className="pill">{kindLabel}</span>
            {item.pos && item.pos !== kindLabel && <span className="pill">{item.pos}</span>}
            {item.register && <span className="pill purple">{REGISTER_LABEL[item.register]}</span>}
          </div>
          <div className="pr-hero-main">
            <TargetText text={item.text} lang={item.lang} className={item.kind === 'kana' ? 'kana-big' : 'pr-hero-text'} />
            {/* っ / ー make no sound on their own */}
            {!(item.kind === 'kana' && silentKana(item.text)) && (
              <div className="row pr-audio">
                <AudioButton text={speech} lang={item.lang} />
                <AudioButton text={speech} lang={item.lang} slow />
              </div>
            )}
          </div>
          {reading && (
            <div className="pr-reading" lang="ja">
              {reading}
            </div>
          )}
          {/* kana: the meaning line already is "시 (shi)" */}
          {item.kind !== 'kana' && item.koPron && showPron && <div className="pr-kopron">{item.koPron}</div>}
          <div className="pr-hero-meaning">{item.meaning}</div>
          {item.note && (
            <p className="small pr-note-text">
              <RichText text={item.note} lang={item.lang} />
            </p>
          )}
          {origin?.href && (
            <a className="pr-origin tiny" href={origin.href}>
              <Icon name={origin.type === 'deck' ? 'cards' : origin.type === 'kana' ? 'ja' : 'book'} size={16} /> {origin.label}
              <Icon name="chev" size={14} />
            </a>
          )}
        </section>

        {hasKanjiInfo && (
          <section className="card" aria-label="한자 정보">
            <dl className="pr-dl">
              {item.hanja && (
                <div>
                  <dt>한자음</dt>
                  <dd>{item.hanja}</dd>
                </div>
              )}
              {!!item.on?.length && (
                <div>
                  <dt>음독</dt>
                  <dd lang="ja">{item.on.join('・')}</dd>
                </div>
              )}
              {!!item.kun?.length && (
                <div>
                  <dt>훈독</dt>
                  <dd lang="ja">{item.kun.join('・')}</dd>
                </div>
              )}
            </dl>
          </section>
        )}

        {item.situation && (
          <section className="card flat" aria-label="쓰는 상황">
            <div className="tiny muted">이럴 때 써요</div>
            <p className="small">{item.situation}</p>
          </section>
        )}

        {item.examples.length > 0 && (
          <section aria-label="예문">
            <h2 className="section-title">예문</h2>
            <ul className="list pr-list">
              {item.examples.map((ex, i) => (
                <li key={i} className="pr-ex">
                  <div className="grow">
                    <TargetText text={ex.text} lang={item.lang} className="pr-ex-text" gloss />
                    {ex.koPron && showPron && <div className="pr-kopron small">{ex.koPron}</div>}
                    <div className="small muted">{ex.translation}</div>
                  </div>
                  <AudioButton text={audioText(ex.text, item.lang)} lang={item.lang} label="예문 듣기" />
                </li>
              ))}
            </ul>
          </section>
        )}

        {!!item.avoid?.length && (
          <section aria-label="자주 하는 실수">
            <h2 className="section-title">이렇게 말하면 어색해요</h2>
            <ul className="list pr-list">
              {item.avoid.map((a, i) => (
                <li key={i} className="pr-avoid">
                  <div className="pr-avoid-line bad">
                    <Icon name="xCircle" size={18} title="어색한 표현" />
                    <TargetText text={a.wrong} lang={item.lang} />
                  </div>
                  <div className="pr-avoid-line ok">
                    <Icon name="checkCircle" size={18} title="자연스러운 표현" />
                    <TargetText text={a.right} lang={item.lang} />
                  </div>
                  <div className="small muted">{a.why}</div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {confItems.length > 0 && (
          <section aria-label="헷갈리기 쉬운 항목">
            <h2 className="section-title">헷갈리기 쉬운 항목</h2>
            <div className="row wrap">
              {confItems.map((c) => (
                <a key={c.id} className="chip pr-conf" href={link('/item', c.id)}>
                  <TargetText text={c.text} lang={c.lang} />
                  <span className="muted">{listMeaning(c)}</span>
                </a>
              ))}
            </div>
          </section>
        )}

        <section aria-label="나의 기억">
          <h2 className="section-title">나의 기억</h2>
          {card ? (
            <div className="card stack">
              <div className="spread">
                <StrengthDot card={card} withLabel />
                {card.ss === 3 && (
                  <a className="btn text pr-sm" href="#/weak">
                    약점 카드 보기
                  </a>
                )}
              </div>
              <dl className="pr-dl">
                <div>
                  <dt>다음 복습</dt>
                  <dd>{nextReviewText(card, now)}</dd>
                </div>
                <div>
                  <dt>기억할 확률</dt>
                  <dd>{percent(retrievability(item.id, card, now))}%</dd>
                </div>
                <div>
                  <dt>잊은 횟수</dt>
                  <dd>{card.l}번</dd>
                </div>
                <div>
                  <dt>학습 횟수</dt>
                  <dd>{card.r}번</dd>
                </div>
                <div>
                  <dt>처음 배운 날</dt>
                  <dd>{formatKoDate(dayKey(card.intro))}</dd>
                </div>
              </dl>
              <p className="tiny muted">기억할 확률은 지금 이 항목을 떠올릴 가능성을 기억 모델로 추정한 값이에요.</p>
            </div>
          ) : (
            <div className="card flat small muted">아직 학습하지 않은 항목이에요. 레슨에서 배우면 복습 일정이 생겨요.</div>
          )}
        </section>

        <section aria-label="나의 기억법 · 메모">
          <h2 className="section-title">나의 기억법 · 메모</h2>
          <NoteEditor key={item.id} itemId={item.id} label="나의 기억법 · 메모" hideLabel />
        </section>

        <section aria-label="Claude에게 묻기">
          <h2 className="section-title">더 궁금하면</h2>
          <div className="card stack">
            <label className="field">
              <span className="small muted">궁금한 점 (선택)</span>
              <input
                className="input"
                value={question}
                maxLength={200}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={item.lang === 'ja' ? '예: 언제, 누구에게 쓰는 말이에요?' : '예: 비슷한 표현과 뭐가 달라요?'}
                enterKeyHint="done"
              />
            </label>
            <AskClaudeLink fitted={fitted} label="Claude에게 묻기" className="btn purple block" context={`${item.id} · ${plain(item.text)}`} />
          </div>
        </section>
      </div>
    </div>
  );
}
