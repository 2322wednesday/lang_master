// 오답 노트 (#/notes, SPEC §3.8): open mistakes, newest first, grouped by study day.
// Per row "Claude에게 묻기" (mistakeQuestion); per language "오답 다시 풀기" and "최근 오답 한꺼번에 해설".
import { useMemo, useState } from 'react';
import type { Lang } from '../types/content';
import { hashQuery, link, type Route } from '../lib/router';
import { useStore } from '../state/store';
import { dayKey } from '../lib/dates';
import { plain } from '../lib/ruby';
import { mistakeQuestion, mistakesQuestion } from '../ai/templates';
import { EmptyState, LangPill, MixedText, TopBar, toast } from '../components/ui';
import { Chips, confirmSheet } from '../components/common';
import { AskClaudeLink } from '../components/AskClaude';
import { Icon } from '../components/Icon';
import { dayLabel, forPrompt, groupByDay, openMistakes, type OpenMistake } from '../practice/helpers';
import { mistakeUnitTitle } from '../practice/source';
import { useNow } from '../practice/hooks';

type Filter = 'all' | Lang;
const PAGE = 30;
const LANG_NAME: Record<Lang, string> = { en: '영어', ja: '일본어' };

function initialFilter(): Filter {
  const q = hashQuery().get('lang');
  return q === 'en' || q === 'ja' ? q : 'all';
}

export default function Notes({ route: _route }: { route: Route }) {
  const mistakes = useStore((s) => s.mistakes);
  const fixed = useStore((s) => s.stats.counters.mistakesFixed ?? 0);
  const langOrder = useStore((s) => s.settings.langOrder);
  const maxUrlLen = useStore((s) => s.settings.claude.maxUrlLen);
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [limit, setLimit] = useState(PAGE);
  const now = useNow();
  const today = dayKey(now);

  const all = useMemo(() => openMistakes(mistakes), [mistakes]);
  const byLang = useMemo(
    () => ({ en: all.filter((r) => r.entry.lang === 'en'), ja: all.filter((r) => r.entry.lang === 'ja') }),
    [all],
  );
  const rows = filter === 'all' ? all : byLang[filter];
  const groups = useMemo(() => groupByDay(rows.slice(0, limit), (r) => r.entry.at), [rows, limit]);
  const actionLangs = langOrder.filter((l) => byLang[l].length > 0 && (filter === 'all' || filter === l));

  const pickFilter = (f: Filter) => {
    setFilter(f);
    setLimit(PAGE);
  };

  return (
    <div className="pr-screen">
      <TopBar title="오답 노트" back="/practice" />
      {all.length === 0 ? (
        <>
          <EmptyState icon="checkCircle" title="지금은 다시 볼 오답이 없어요">
            틀린 문제는 여기에 모여요. 다시 풀어서 맞히면 노트에서 빠져요.
          </EmptyState>
          {fixed > 0 && <FixedLine fixed={fixed} />}
        </>
      ) : (
        <div className="stack">
          <Chips<Filter>
            value={filter}
            onChange={pickFilter}
            options={[
              { value: 'all', label: `전체 ${all.length}` },
              { value: 'en', label: `영어 ${byLang.en.length}` },
              { value: 'ja', label: `일본어 ${byLang.ja.length}` },
            ]}
          />
          {actionLangs.map((l) => (
            <LangActions key={l} lang={l} rows={byLang[l]} maxUrlLen={maxUrlLen} />
          ))}
          {rows.length === 0 ? (
            <EmptyState icon="checkCircle" title={`${filter === 'all' ? '' : `${LANG_NAME[filter]} `}오답이 없어요`} />
          ) : (
            <>
              {groups.map((g) => (
                <section key={g.day} aria-label={dayLabel(g.day, today)}>
                  <h2 className="section-title">{dayLabel(g.day, today)}</h2>
                  <ul className="list pr-list">
                    {g.rows.map((r) => (
                      <MistakeRow key={r.entry.key} row={r} maxUrlLen={maxUrlLen} />
                    ))}
                  </ul>
                </section>
              ))}
              {rows.length > limit && (
                <button type="button" className="btn ghost block" onClick={() => setLimit(limit + PAGE)}>
                  더 보기 ({rows.length - limit}개 남음)
                </button>
              )}
            </>
          )}
          {fixed > 0 && <FixedLine fixed={fixed} />}
        </div>
      )}
    </div>
  );
}

function FixedLine({ fixed }: { fixed: number }) {
  return (
    <p className="small muted pr-fixed">
      <Icon name="checkCircle" size={18} /> 지금까지 다시 맞힌 오답 {fixed}개
    </p>
  );
}

/** "오답 다시 풀기" + "최근 오답 한꺼번에 해설" (latest 5) for one language. */
function LangActions({ lang, rows, maxUrlLen }: { lang: Lang; rows: OpenMistake[]; maxUrlLen: number }) {
  const fitted = useMemo(
    () =>
      mistakesQuestion(
        lang,
        rows.slice(0, 5).map(({ entry: m }) => ({ question: forPrompt(m.prompt), myAnswer: forPrompt(m.given), correctAnswer: forPrompt(m.expected) })),
        maxUrlLen,
      ),
    [lang, rows, maxUrlLen],
  );
  return (
    <section className={`card pr-langact ${lang}`} aria-label={`${LANG_NAME[lang]} 오답`}>
      <div className="spread">
        <LangPill lang={lang} />
        <span className="small muted">오답 {rows.length}개</span>
      </div>
      <a className={`btn ${lang} block`} href={`#/review/mistakes?lang=${lang}`}>
        <Icon name="refresh" size={20} /> 오답 다시 풀기
      </a>
      <AskClaudeLink fitted={fitted} label="최근 오답 한꺼번에 해설" className="btn ghost block pr-sm pr-claude-ghost" context={`오답 노트 · ${LANG_NAME[lang]}`} />
      <p className="tiny muted">다시 풀기는 최근 오답 12개까지, 해설은 최근 {Math.min(5, rows.length)}개를 한 번에 Claude에게 보내요.</p>
    </section>
  );
}

function MistakeRow({ row, maxUrlLen }: { row: OpenMistake; maxUrlLen: number }) {
  const m = row.entry;
  const fitted = useMemo(
    () =>
      mistakeQuestion(
        {
          lang: m.lang,
          unitTitle: mistakeUnitTitle(m),
          exerciseType: '복습 문제',
          question: forPrompt(m.prompt),
          myAnswer: forPrompt(m.given),
          correctAnswer: forPrompt(m.expected),
        },
        maxUrlLen,
      ),
    [m, maxUrlLen],
  );

  const remove = async () => {
    const ok = await confirmSheet({
      title: '오답 노트에서 뺄까요?',
      body: '이미 아는 문제라면 노트에서 빼도 돼요. 복습 일정은 그대로예요.',
      ok: '빼기',
      cancel: '그대로 두기',
    });
    if (!ok) return;
    useStore.getState().clearMistakes([m.key]);
    toast('오답 노트에서 뺐어요');
  };

  return (
    <li className={`pr-mistake ${m.lang}`}>
      <div className="pr-mhead">
        <div className="pr-mq grow">
          <MixedText text={m.prompt} lang={m.lang} />
        </div>
        {row.count > 1 && <span className="pill">{row.count}번 틀림</span>}
      </div>
      <dl className="pr-answers">
        <div className="pr-ans bad">
          <dt>
            <Icon name="xCircle" size={16} /> 내 답
          </dt>
          <dd>{m.given.trim() ? <MixedText text={m.given} lang={m.lang} /> : <span className="muted">답하지 않았어요</span>}</dd>
        </div>
        <div className="pr-ans ok">
          <dt>
            <Icon name="checkCircle" size={16} /> 정답
          </dt>
          <dd>
            <MixedText text={m.expected} lang={m.lang} />
          </dd>
        </div>
      </dl>
      <div className="pr-mrow">
        <AskClaudeLink fitted={fitted} label="Claude에게 묻기" className="btn purple pr-sm" context={`오답 · ${plain(m.prompt).slice(0, 40)}`} />
        {m.itemId && (
          <a className="btn text pr-sm" href={link('/item', m.itemId)}>
            단어 보기
          </a>
        )}
        <span className="grow" />
        <button type="button" className="icon-btn" aria-label="오답 노트에서 빼기" onClick={() => void remove()}>
          <Icon name="trash" size={20} />
        </button>
      </div>
    </li>
  );
}
