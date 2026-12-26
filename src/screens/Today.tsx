// Today (#/): greeting, streak, the 치즈냥이 card, XP goal ring, repair mission, weekly report, one block
// per language (docs/SPEC.md §3.2). In the Christmas skin: garland, snowfall and the greeting ribbon.
// The plan is engine/plan.ts todayPlan(), recomputed when the store changes, when the app returns to
// the foreground and at the 04:00 rollover (useNow).
import { useCallback, useMemo, type MouseEvent } from 'react';
import { navigate, type Route } from '../lib/router';
import { useStore } from '../state/store';
import { allUnits, manifest } from '../lib/content';
import { leechIds, todayPlan } from '../engine/plan';
import { deckQuotaLeft } from '../engine/prepare';
import { confirmSheet } from '../components/common';
import { formatKoDate, kstHour } from '../lib/dates';
import { normDay } from '../lib/gamify';
import { resolveSkin } from '../lib/season';
import { useWidgetLink } from '../lib/widgetLink';
import { Garland, HolidayRibbon, Snowfall } from '../components/Seasonal';
import { TodayPet } from '../petui/TodayPet';
import type { Lang } from '../types/content';
import { scrollToElementWhenReady, useNow, useScrollTop } from '../home/hooks';
import {
  BackupCard,
  BonusHint,
  FirstDayHero,
  GoalCard,
  LangBlock,
  RepairCard,
  Shortcuts,
  StreakChips,
  WeeklyReportCard,
  WidgetCard,
  type TaskTap,
} from '../home/TodayParts';
import { VoiceCard } from '../home/VoiceCard';
import {
  backupReminder,
  confirmedHref,
  greeting,
  isFreshStart,
  isStoryLesson,
  needsQuotaConfirm,
  nextSuggested,
  streakCaption,
  studiedLangs,
  weeklyReportCard,
} from '../home/todayModel';

function hasContent(lang: Lang): boolean {
  if (manifest[lang].sections.some((s) => s.units.some((u) => !u.pending))) return true;
  return lang === 'ja' ? manifest.ja.kanaLessons.length > 0 : manifest.en.deck.some((d) => !d.pending);
}

/** First-day call to action: the first hiragana lesson (or the first Japanese lesson) and the first English unit. */
function firstSteps(): { startHref: string | null; enHref: string } {
  const kana = manifest.ja.kanaLessons.find((k) => k.script === 'hiragana') ?? manifest.ja.kanaLessons[0];
  const jaLesson = allUnits('ja').find((u) => !u.pending && u.lessons.length > 0)?.lessons[0];
  const enUnit = allUnits('en').find((u) => !u.pending);
  return {
    startHref: kana ? `#/kana/${kana.id}` : jaLesson ? `#/lesson/${jaLesson.id}` : null,
    enHref: enUnit ? `#/unit/${enUnit.id}` : '#/learn/en',
  };
}

export default function Today({ route: _route }: { route: Route }) {
  useScrollTop('today');
  const settings = useStore((s) => s.settings);
  const progress = useStore((s) => s.progress);
  const cards = useStore((s) => s.cards);
  const stats = useStore((s) => s.stats);
  const mistakes = useStore((s) => s.mistakes);
  const now = useNow();
  const xmas = useStore((s) => resolveSkin(s.settings, now)) === 'christmas';

  // the slices above are the dependencies: any change yields a fresh snapshot and plan
  const snap = useMemo(() => useStore.getState().snapshot(), [settings, progress, cards, stats, mistakes]);
  const plan = useMemo(() => todayPlan(manifest, snap, now), [snap, now]);

  const openMistakes = useMemo(() => mistakes.filter((m) => !m.cleared).length, [mistakes]);
  const leeches = useMemo(() => leechIds(cards).length, [cards]);
  const fresh = isFreshStart(snap);
  const weekly = weeklyReportCard(snap, plan.today);
  const backup = backupReminder(snap, plan.today);
  const day = normDay(stats.days[plan.today]);
  const studied = studiedLangs(day);
  const next = fresh ? null : nextSuggested(plan);
  const nextBlock = next ? plan.blocks.find((b) => b.tasks.includes(next)) : undefined;
  const deckLeft = deckQuotaLeft();
  const widget = useWidgetLink((s) => s.problem);

  const onTask = useCallback<TaskTap>((e, task, block) => {
    if (!block || !needsQuotaConfirm(task, block, deckQuotaLeft(), isStoryLesson)) return; // plain link
    e.preventDefault();
    void confirmSheet({
      title: '오늘 새 항목 목표를 채웠어요',
      body: '더 배우면 3주쯤 뒤 복습이 늘어요. 계속할까요?',
      ok: '계속',
      cancel: '그만',
      tone: task.lang,
    }).then((ok) => {
      if (ok) navigate(confirmedHref(task));
    });
  }, []);

  const openBackup = useCallback((e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    navigate('/settings');
    scrollToElementWhenReady('backup');
  }, []);

  return (
    <div className="td">
      {xmas && (
        <>
          <Garland />
          <Snowfall />
        </>
      )}
      <header className="td-head">
        <div className="td-head-text">
          <div className="td-date">{formatKoDate(plan.today)}</div>
          {xmas && <HolidayRibbon now={now} />}
          <h1 className="td-hello">{greeting(kstHour(now))}</h1>
          <div className="td-streak-cap">{streakCaption(plan.streak, !!stats.streak.lastDay)}</div>
        </div>
        <StreakChips streak={plan.streak} />
      </header>

      <TodayPet now={now} />

      <GoalCard plan={plan} tier={settings.goalTier} next={next} block={nextBlock} onTask={onTask} />

      {plan.repair && <RepairCard repair={plan.repair} />}

      {weekly && <WeeklyReportCard card={weekly} onDismiss={() => useStore.getState().markWeeklySeen(weekly.monday)} />}

      <VoiceCard fresh={fresh} />

      {fresh ? (
        <FirstDayHero {...firstSteps()} />
      ) : (
        <>
          <h2 className="td-label">오늘의 계획</h2>
          {plan.blocks.map((b) => (
            <LangBlock key={b.lang} block={b} deckLeft={deckLeft} hasContent={hasContent(b.lang)} onTask={onTask} />
          ))}
        </>
      )}

      {!day.bonus && <BonusHint order={settings.langOrder} studied={studied} />}

      <Shortcuts mistakes={openMistakes} leeches={leeches} />

      {(widget === 'auth' || widget === 'gone') && <WidgetCard problem={widget} />}

      {backup && <BackupCard reminder={backup} onOpen={openBackup} />}
    </div>
  );
}
