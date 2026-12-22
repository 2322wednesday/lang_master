// 연습 tab (#/practice, SPEC §3.7): focused practice entry points with live counts.
import { useMemo } from 'react';
import type { Lang } from '../types/content';
import type { Route } from '../lib/router';
import { useStore } from '../state/store';
import { manifest } from '../lib/content';
import { KANA_PREFIX } from '../lib/items';
import { dueQueue, leechIds } from '../engine/plan';
import { TopBar } from '../components/ui';
import { Icon, type IconName } from '../components/Icon';
import { openMistakes, splitDeck } from '../practice/helpers';
import { useNow } from '../practice/hooks';
import { useDeckQuota } from '../practice/deck';

const LANG_LABEL: Record<Lang, string> = { en: '영어', ja: '일본어' };
type Tone = 'en' | 'ja' | 'bad' | 'xp' | 'ok' | 'purple';

export default function Practice({ route: _route }: { route: Route }) {
  const cards = useStore((s) => s.cards);
  const mistakes = useStore((s) => s.mistakes);
  const bookmarks = useStore((s) => s.bookmarks.items);
  const deckProgress = useStore((s) => s.progress.deck);
  const langOrder = useStore((s) => s.settings.langOrder);
  const now = useNow();

  const counts = useMemo(() => {
    // listening / speaking practice draws from items in the review stage (same filter as prepareReview)
    const focus: Record<Lang, number> = { en: 0, ja: 0 };
    let kanaCards = 0;
    for (const [id, c] of Object.entries(cards)) {
      if (id.startsWith(KANA_PREFIX)) kanaCards++;
      else if (c.st === 2) focus[c.lang]++;
    }
    return {
      mistakes: openMistakes(mistakes).length,
      leeches: leechIds(cards).length,
      kanaDue: dueQueue(cards, 'ja', now, KANA_PREFIX).length,
      kanaCards,
      focus,
      words: Object.keys(cards).length,
    };
  }, [cards, mistakes, now]);

  const deck = useMemo(() => {
    const { toeic, c1 } = splitDeck(manifest.en.deck.filter((d) => !d.pending));
    const sum = (sets: typeof toeic) => ({
      total: sets.reduce((n, d) => n + d.count, 0),
      learned: sets.reduce((n, d) => n + Math.min(d.count, deckProgress[d.id] ?? 0), 0),
    });
    return { toeic: sum(toeic), c1: sum(c1), ready: toeic.length + c1.length > 0 };
  }, [deckProgress]);

  const quota = useDeckQuota(now);
  const bookmarkCount = Object.keys(bookmarks).length;
  const deckSub = !deck.ready
    ? '단어 세트를 준비하고 있어요'
    : [deck.toeic.total ? `TOEIC ${deck.toeic.learned}/${deck.toeic.total}` : '', deck.c1.total ? `C1 ${deck.c1.learned}/${deck.c1.total}` : '']
        .filter(Boolean)
        .join(' · ');

  return (
    <div className="pr-screen">
      <TopBar title="연습" />
      <p className="small muted pr-lead">약한 부분만 골라서 짧게 연습해요.</p>

      <div className="pr-grid">
        <HubTile
          href="#/notes"
          icon="book"
          tone="bad"
          title="오답 노트"
          count={counts.mistakes}
          sub={counts.mistakes ? `다시 볼 오답 ${counts.mistakes}개` : '틀린 문제가 여기에 모여요'}
        />
        <HubTile
          href="#/weak"
          icon="target"
          tone="xp"
          title="약점 카드"
          count={counts.leeches}
          sub={counts.leeches ? `자꾸 잊는 항목 ${counts.leeches}개` : '자꾸 잊는 항목이 여기에 모여요'}
        />
      </div>
      <RowLink
        href={counts.kanaDue ? '#/review/kana' : '#/kana'}
        icon="ja"
        tone="ja"
        title="가나 복습"
        sub={
          counts.kanaDue
            ? `복습할 가나 ${counts.kanaDue}개`
            : counts.kanaCards
              ? '지금 복습할 가나는 없어요 · 가나 표 보기'
              : '히라가나 · 가타카나 표 보기'
        }
        badge={counts.kanaDue || undefined}
      />

      <h2 className="section-title">듣기 · 말하기</h2>
      <div className="stack">
        <FocusCard
          icon="headphones"
          title="듣기 집중"
          sub="문장을 듣고 뜻 고르기 · 받아쓰기"
          mode="listening"
          counts={counts.focus}
          order={langOrder}
        />
        <FocusCard icon="mic" title="말하기 집중" sub="뜻을 보고 소리 내어 말하기" mode="speaking" counts={counts.focus} order={langOrder} />
      </div>

      <h2 className="section-title">단어</h2>
      <div className="stack">
        <RowLink
          href="#/deck"
          icon="cards"
          tone="en"
          title="단어장 (TOEIC 850 · C1 어휘)"
          sub={deck.ready && quota > 0 ? `${deckSub} · 오늘 새 단어 ${quota}개 남음` : deckSub}
        />
        <RowLink
          href="#/words"
          icon="list"
          tone="ok"
          title="내 단어"
          sub={counts.words ? `배운 항목 ${counts.words}개${bookmarkCount ? ` · 북마크 ${bookmarkCount}개` : ''}` : '배운 단어와 표현을 모아 봐요'}
        />
      </div>

      <h2 className="section-title">Claude</h2>
      <RowLink href="#/ai" icon="sparkles" tone="purple" title="Claude와 연습" sub="질문 · 롤플레이 · 오답 해설" />
    </div>
  );
}

function ToneIcon({ icon, tone }: { icon: IconName; tone: Tone }) {
  return (
    <span className={`pr-ico ${tone}`} aria-hidden="true">
      <Icon name={icon} size={22} />
    </span>
  );
}

function HubTile({ href, icon, tone, title, sub, count }: { href: string; icon: IconName; tone: Tone; title: string; sub: string; count: number }) {
  return (
    <a className="card tap pr-tile" href={href}>
      <div className="spread">
        <ToneIcon icon={icon} tone={tone} />
        <span className={`pr-tile-count ${count ? '' : 'zero'}`} aria-hidden="true">
          {count}
        </span>
      </div>
      <div className="h3">{title}</div>
      <div className="tiny muted">{sub}</div>
    </a>
  );
}

function RowLink({ href, icon, tone, title, sub, badge }: { href: string; icon: IconName; tone: Tone; title: string; sub: string; badge?: number }) {
  return (
    <a className="card tap pr-row" href={href}>
      <ToneIcon icon={icon} tone={tone} />
      <div className="grow">
        <div className="h3">{title}</div>
        <div className="tiny muted">{sub}</div>
      </div>
      {badge ? <span className={`pill ${tone === 'ja' || tone === 'en' ? tone : ''}`}>{badge}</span> : null}
      <span className="pr-chev" aria-hidden="true">
        <Icon name="chev" />
      </span>
    </a>
  );
}

function FocusCard({
  icon,
  title,
  sub,
  mode,
  counts,
  order,
}: {
  icon: IconName;
  title: string;
  sub: string;
  mode: 'listening' | 'speaking';
  counts: Record<Lang, number>;
  order: [Lang, Lang];
}) {
  const none = order.every((l) => counts[l] === 0);
  return (
    <section className="card pr-focus" aria-label={title}>
      <div className="row">
        <ToneIcon icon={icon} tone="purple" />
        <div className="grow">
          <div className="h3">{title}</div>
          <div className="tiny muted">{sub}</div>
        </div>
      </div>
      <div className="pr-two">
        {order.map((l) =>
          counts[l] > 0 ? (
            <a key={l} className={`btn ${l} pr-sm`} href={`#/review/${mode}?lang=${l}`}>
              {LANG_LABEL[l]}
            </a>
          ) : (
            <button key={l} type="button" className="btn pr-sm" disabled>
              {LANG_LABEL[l]}
            </button>
          ),
        )}
      </div>
      {none ? (
        <p className="tiny muted">레슨에서 배운 단어가 복습 단계에 들어가면 열려요.</p>
      ) : (
        order.some((l) => counts[l] === 0) && <p className="tiny muted">복습 단계에 들어간 단어가 있는 언어만 열려요.</p>
      )}
    </section>
  );
}
