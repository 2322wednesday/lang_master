// 주간 리포트 (docs/SPEC.md §3.15): the previous Monday–Sunday — days studied, XP and minutes per
// language, reviews, true retention (revlog), new items, mistakes, longest run — with one calm,
// encouraging line and up to two suggestions. Opening it marks this week's report as seen.
import { useEffect, useMemo, useState } from 'react';
import type { Lang } from '../types/content';
import type { DayKey } from '../types/state';
import { useStore } from '../state/store';
import type { Route } from '../lib/router';
import { addDays, weekStart, weekdayKo } from '../lib/dates';
import { readRevlog, trueRetention } from '../lib/revlog';
import { useAsync } from '../lib/content';
import { EmptyState, LangPill, TopBar } from '../components/ui';
import { Icon } from '../components/Icon';
import { useStudyDay } from '../me/platform';
import {
  MIN_WEEK_RETENTION_N,
  dayStartMs,
  dueWithin,
  formatKoShortDate,
  formatMinutes,
  formatNumber,
  formatPercent,
  previousWeekMonday,
  weekHeadline,
  weekSummary,
  weekTips,
  type Retention,
  type WeekDay,
} from '../me/stats';

const NO_RETENTION: Retention = { n: 0, rate: null };

function firstStudyDay(days: Record<DayKey, { qualified: boolean; xp: { en: number; ja: number } }>): DayKey | null {
  let first: DayKey | null = null;
  for (const [k, d] of Object.entries(days)) {
    if (!(d.qualified || d.xp.en + d.xp.ja > 0)) continue;
    if (!first || k < first) first = k;
  }
  return first;
}

function DayChip({ d }: { d: WeekDay }) {
  const state = d.qualified ? '공부함' : d.frozen ? '보호권으로 이어짐' : d.xp > 0 ? '조금 공부함' : '쉼';
  return (
    <li className={`me-rep-day ${d.qualified ? 'on' : ''} ${d.frozen && !d.qualified ? 'frozen' : ''}`} aria-label={`${weekdayKo(d.key)}요일 ${state}`}>
      <span className="me-rep-day-name" aria-hidden="true">
        {weekdayKo(d.key)}
      </span>
      <span className="me-rep-day-mark" aria-hidden="true">
        {d.qualified ? <Icon name="check" size={16} /> : d.frozen ? <Icon name="shield" size={16} /> : null}
      </span>
      <span className="me-rep-day-dots" aria-hidden="true">
        {d.en && <i className="en" />}
        {d.ja && <i className="ja" />}
      </span>
    </li>
  );
}

export default function Report({ route: _route }: { route: Route }) {
  const today = useStudyDay();
  const stats = useStore((s) => s.stats);
  const mistakes = useStore((s) => s.mistakes);
  const cards = useStore((s) => s.cards);
  const goalTier = useStore((s) => s.settings.goalTier);
  const langOrder = useStore((s) => s.settings.langOrder);
  const [now] = useState(() => Date.now());

  const monday = previousWeekMonday(today);
  const sunday = addDays(monday, 6);

  useEffect(() => {
    useStore.getState().markWeeklySeen(weekStart(today));
  }, [today]);

  const week = useMemo(() => weekSummary(stats, mistakes, monday), [stats, mistakes, monday]);
  const before = useMemo(() => weekSummary(stats, mistakes, addDays(monday, -7)), [stats, mistakes, monday]);
  const from = dayStartMs(monday);
  const to = dayStartMs(addDays(monday, 7));
  const rows = useAsync(() => readRevlog(from).then((rs) => rs.filter((r) => r[1] < to)), [from, to]);
  const retention = useMemo(() => {
    const rs = rows.data ?? [];
    return { all: rows.data ? trueRetention(rs) : NO_RETENTION, en: trueRetention(rs, 'en'), ja: trueRetention(rs, 'ja') };
  }, [rows.data]);
  const dueNext7 = useMemo(() => dueWithin(cards, now, 7), [cards, now]);
  const duePerDay = Math.ceil(dueNext7 / 7);
  const openMistakes = useMemo(() => mistakes.filter((m) => !m.cleared).length, [mistakes]);
  const started = useMemo(() => firstStudyDay(stats.days), [stats.days]);

  const range = `${formatKoShortDate(monday)} – ${formatKoShortDate(sunday)}`;

  if (!started || started > sunday) {
    return (
      <>
        <TopBar title="주간 리포트" back="/me" />
        <div className="me-page">
          <EmptyState icon="chart" title="첫 리포트는 다음 주 월요일에 나와요">
            월요일부터 일요일까지의 기록을 모아 한 주를 돌아봐요. 이번 주 기록은 지금 차곡차곡 쌓이고 있어요.
          </EmptyState>
          <a className="btn ok block" href="#/">
            오늘 학습하러 가기
          </a>
        </div>
      </>
    );
  }

  const ret = (lang: Lang) => {
    const r = retention[lang];
    return r.rate !== null && r.n >= MIN_WEEK_RETENTION_N ? formatPercent(r.rate) : '—';
  };
  const headline = rows.loading ? null : weekHeadline(week, retention.all, before);
  const tips = rows.loading ? [] : weekTips(week, retention.all, { tier: goalTier, duePerDay });

  return (
    <>
      <TopBar title="주간 리포트" back="/me" />
      <div className="me-page">
        <section className="card me-rep-hero" aria-labelledby="rep-title">
          <span className="me-rep-kicker" id="rep-title">
            지난주 · {range}
          </span>
          <p className="me-rep-headline" aria-live="polite">
            {headline ?? '지난주를 정리하는 중…'}
          </p>
          <ul className="me-rep-week" aria-label="요일별 학습">
            {week.days.map((d) => (
              <DayChip key={d.key} d={d} />
            ))}
          </ul>
        </section>

        <section className="me-tiles" aria-label="한 주 요약">
          <div className="me-tile streak">
            <Icon name="calendar" size={22} />
            <span className="me-tile-num">{week.studied}/7일</span>
            <span className="me-tile-label">공부한 날</span>
          </div>
          <div className="me-tile both">
            <Icon name="sparkles" size={22} />
            <span className="me-tile-num">{week.bothDays}일</span>
            <span className="me-tile-label">두 언어 함께</span>
          </div>
          <div className="me-tile best">
            <Icon name="flame" size={22} />
            <span className="me-tile-num">{week.bestRun}일</span>
            <span className="me-tile-label">최고 연속</span>
          </div>
        </section>

        <section aria-labelledby="rep-langs">
          <h2 className="section-title" id="rep-langs">
            언어별 기록
          </h2>
          <div className="card me-rep-table-card">
            <table className="me-rep-table">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="me-sr">항목</span>
                  </th>
                  {langOrder.map((l) => (
                    <th key={l} scope="col">
                      <LangPill lang={l} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">XP</th>
                  {langOrder.map((l) => (
                    <td key={l}>{formatNumber(week.xp[l])}</td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">공부 시간</th>
                  {langOrder.map((l) => (
                    <td key={l}>{formatMinutes(week.seconds[l])}</td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">복습</th>
                  {langOrder.map((l) => (
                    <td key={l}>{formatNumber(week.reviews[l])}회</td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">새 항목</th>
                  {langOrder.map((l) => (
                    <td key={l}>{formatNumber(week.newItems[l])}개</td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">실제 기억률</th>
                  {langOrder.map((l) => (
                    <td key={l}>{rows.loading ? '…' : ret(l)}</td>
                  ))}
                </tr>
              </tbody>
            </table>
            <p className="me-lang-note">
              실제 기억률은 예정된 복습에서 기억해 낸 비율이에요. 90% 안팎이면 알맞아요
              {retention.all.n > 0 ? ` (지난주 ${formatNumber(retention.all.n)}회).` : '.'}
              {retention.all.n > 0 && retention.all.n < MIN_WEEK_RETENTION_N ? ` 복습이 ${MIN_WEEK_RETENTION_N}회 넘게 쌓이면 보여요.` : ''}
            </p>
          </div>
        </section>

        <section className="card me-rep-mistakes" aria-labelledby="rep-mis">
          <span className="me-rep-icon bad">
            <Icon name="pen" size={20} />
          </span>
          <span className="stack grow" style={{ gap: 2 }}>
            <span className="h3" id="rep-mis">
              오답 노트
            </span>
            <span className="small muted">
              {week.mistakesMade
                ? `지난주 오답 ${formatNumber(week.mistakesMade)}개 · 그중 ${formatNumber(week.mistakesFixed)}개를 다시 맞혔어요`
                : '지난주에는 새 오답이 없었어요.'}
            </span>
          </span>
          {openMistakes > 0 && (
            <a className="btn ghost me-rep-mis-btn" href="#/notes">
              다시 풀기
            </a>
          )}
        </section>

        <section className="card me-rep-tips" aria-labelledby="rep-next">
          <h2 className="h3" id="rep-next">
            이번 주는 이렇게 해 봐요
          </h2>
          {rows.loading ? (
            <p className="small muted">…</p>
          ) : tips.length ? (
            <ul className="me-rep-tip-list">
              {tips.map((t) => (
                <li key={t}>
                  <Icon name="sparkles" size={16} />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="small">지금 페이스가 좋아요. 이번 주도 같은 리듬으로 이어 가 봐요.</p>
          )}
          <p className="small muted">
            앞으로 7일 복습 예정 약 {formatNumber(dueNext7)}개{dueNext7 ? ` · 하루 약 ${formatNumber(duePerDay)}개` : ''}
          </p>
        </section>

        <a className="btn ok block" href="#/">
          이번 주 학습 시작하기
        </a>
      </div>
    </>
  );
}
