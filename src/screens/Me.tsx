// 나 (docs/SPEC.md §3.15): the 치즈냥이 profile, level + title, streak / longest / protections, a 12-week calendar,
// per-language stats (cards, 장기 기억, true retention of the last 30 days, minutes this week),
// achievements preview and links to the weekly report and settings.
import { useMemo, type CSSProperties } from 'react';
import type { Lang } from '../types/content';
import { useStore } from '../state/store';
import type { Route } from '../lib/router';
import { addDays, weekStart } from '../lib/dates';
import { consistency, FREEZE_WEEK_DAYS, levelFor, liveStreak, MAX_FREEZES, TIERS, totalStudyDays } from '../lib/gamify';
import { ACHIEVEMENTS } from '../lib/achievements';
import { readRevlog, trueRetention } from '../lib/revlog';
import { useAsync } from '../lib/content';
import { LangPill, ProgressBar, TopBar } from '../components/ui';
import { Icon } from '../components/Icon';
import { CalendarHeatmap } from '../me/Heatmap';
import { LinkRow } from '../me/controls';
import { achievementViews } from '../me/achievementInfo';
import { useStudyDay } from '../me/platform';
import { MePetCard } from '../petui/MePetCard';
import {
  MIN_RETENTION_N,
  dayRange,
  dayStartMs,
  formatMinutes,
  formatNumber,
  formatPercent,
  heatmapWeeks,
  langCardStats,
  sumDays,
  type Retention,
} from '../me/stats';

function LevelCard({ totalXp }: { totalXp: number }) {
  const lv = levelFor(totalXp);
  const pct = Math.round((lv.into / Math.max(1, lv.need)) * 100);
  return (
    <section className="card me-hero" aria-label="레벨">
      <div className="me-lv-ring" style={{ '--p': `${pct}%` } as CSSProperties} aria-hidden="true">
        <span className="me-lv-num">
          <small>Lv</small>
          {lv.level}
        </span>
      </div>
      <div className="me-hero-text">
        <span className="me-hero-kicker">레벨 {lv.level}</span>
        <span className="me-hero-title">{lv.title}</span>
        <ProgressBar value={lv.into} max={lv.need} tone="xp" thin label={`다음 레벨까지 ${pct}%`} />
        <span className="me-hero-meta">
          <span>총 {formatNumber(totalXp)} XP</span>
          <span>다음 레벨까지 {formatNumber(lv.need - lv.into)} XP</span>
        </span>
      </div>
    </section>
  );
}

function StreakTiles({ today }: { today: string }) {
  const streak = useStore((s) => s.stats.streak);
  const days = useStore((s) => s.stats.days);
  const live = liveStreak(streak, today, days);
  const studyDays = totalStudyDays(days);
  const last30 = consistency(days, today, 30);
  const sub = live.doneToday ? '오늘도 했어요' : live.atRisk ? `오늘 하면 ${live.current + 1}일째` : '오늘 시작해요';
  return (
    <section aria-label="연속 학습">
      <div className="me-tiles">
        <div className="me-tile streak">
          <Icon name="flame" size={22} />
          <span className="me-tile-num">{live.current}일</span>
          <span className="me-tile-label">연속 학습</span>
          <span className="me-tile-sub">{sub}</span>
        </div>
        <div className="me-tile best">
          <Icon name="trophy" size={22} />
          <span className="me-tile-num">{streak.longest}일</span>
          <span className="me-tile-label">최고 연속</span>
          <span className="me-tile-sub">지금까지 기록</span>
        </div>
        <div className="me-tile shield">
          <Icon name="shield" size={22} />
          <span className="me-tile-num">
            {live.freezes}/{MAX_FREEZES}
          </span>
          <span className="me-tile-label">보호권</span>
          <span className="me-tile-sub">{live.freezes >= MAX_FREEZES ? '가득 모였어요' : `한 주 ${FREEZE_WEEK_DAYS}일 공부하면 +1`}</span>
        </div>
      </div>
      <p className="me-tiles-foot">
        공부한 날 모두 {formatNumber(studyDays)}일 · 최근 30일 중 {last30}일
      </p>
    </section>
  );
}

function LangStats({ lang, retention, loading, seconds }: { lang: Lang; retention: Retention | null; loading: boolean; seconds: number }) {
  const cards = useStore((s) => s.cards);
  const st = useMemo(() => langCardStats(cards, lang), [cards, lang]);
  const shown = retention && retention.rate !== null && retention.n >= MIN_RETENTION_N ? formatPercent(retention.rate) : '—';
  const note = loading
    ? '복습 기록을 읽는 중…'
    : retention && retention.n >= MIN_RETENTION_N
      ? `최근 30일 복습 ${formatNumber(retention.n)}회 기준`
      : `복습이 ${MIN_RETENTION_N}회 넘게 쌓이면 보여요`;
  return (
    <div className={`card me-lang ${lang}`}>
      <LangPill lang={lang} />
      <dl className="me-stat-list">
        <div>
          <dt>카드</dt>
          <dd>{formatNumber(st.total)}</dd>
        </div>
        <div>
          <dt>장기 기억</dt>
          <dd>{formatNumber(st.mature)}</dd>
        </div>
        <div>
          <dt>실제 기억률</dt>
          <dd>{shown}</dd>
        </div>
        <div>
          <dt>이번 주</dt>
          <dd>{formatMinutes(seconds)}</dd>
        </div>
      </dl>
      <p className="me-lang-note">{note}</p>
    </div>
  );
}

function AchievementsPreview() {
  const achievements = useStore((s) => s.stats.achievements);
  const { unlocked } = useMemo(() => achievementViews(achievements), [achievements]);
  return (
    <a className="card tap me-ach" href="#/achievements">
      <span className="spread">
        <span className="h3">업적</span>
        <span className="small muted row" style={{ gap: 4 }}>
          {unlocked.length}/{ACHIEVEMENTS.length}
          <Icon name="chev" size={18} />
        </span>
      </span>
      {unlocked.length ? (
        <span className="me-ach-mini">
          {unlocked.slice(0, 4).map((v) => (
            <span key={v.def.id} className="me-ach-mini-item">
              <span className="me-ach-icon on">
                <Icon name={v.def.icon} size={22} />
              </span>
              <span className="me-ach-mini-title">{v.def.title}</span>
            </span>
          ))}
        </span>
      ) : (
        <span className="small muted">첫 레슨을 마치면 첫 업적 &lsquo;첫걸음&rsquo;이 열려요.</span>
      )}
    </a>
  );
}

export default function Me({ route: _route }: { route: Route }) {
  const today = useStudyDay();
  const totalXp = useStore((s) => s.stats.totalXp);
  const days = useStore((s) => s.stats.days);
  const frozenDays = useStore((s) => s.stats.streak.frozenDays);
  const goalTier = useStore((s) => s.settings.goalTier);
  const langOrder = useStore((s) => s.settings.langOrder);
  const goal = TIERS[goalTier].xp;

  const weeks = useMemo(() => heatmapWeeks(days, frozenDays, today, goal, 12), [days, frozenDays, today, goal]);
  const seconds = useMemo(() => sumDays(days, dayRange(weekStart(today), today), (d) => d.seconds), [days, today]);
  const since = dayStartMs(addDays(today, -29));
  const revlog = useAsync(() => readRevlog(since), [since]);
  const retention = (lang: Lang): Retention | null => (revlog.data ? trueRetention(revlog.data, lang) : null);

  return (
    <>
      <TopBar
        title="나"
        right={
          <a className="icon-btn" href="#/settings" aria-label="설정">
            <Icon name="gear" size={22} />
          </a>
        }
      />
      <div className="me-page">
        <MePetCard today={today} />
        <LevelCard totalXp={totalXp} />
        <StreakTiles today={today} />

        <section className="card me-cal" aria-labelledby="me-cal-title">
          <div className="spread">
            <h2 className="h3" id="me-cal-title">
              학습 달력
            </h2>
            <span className="tiny muted">최근 12주</span>
          </div>
          <CalendarHeatmap weeks={weeks} />
        </section>

        <section aria-labelledby="me-langs-title">
          <h2 className="section-title" id="me-langs-title">
            언어별 기록
          </h2>
          <div className="me-langs">
            {langOrder.map((lang) => (
              <LangStats key={lang} lang={lang} retention={retention(lang)} loading={revlog.loading} seconds={seconds[lang]} />
            ))}
          </div>
          <p className="me-hint">실제 기억률은 복습할 때 기억해 낸 비율이에요. 90% 안팎이면 알맞은 속도예요.</p>
        </section>

        <AchievementsPreview />

        <div className="list me-list">
          <LinkRow href="#/report" icon="chart" title="주간 리포트" desc="지난주 학습을 한눈에 돌아봐요." />
          <LinkRow href="#/settings" icon="gear" title="설정" desc="하루 목표, 소리, 백업" />
        </div>
      </div>
    </>
  );
}
