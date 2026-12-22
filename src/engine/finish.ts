// Applies a finished session: FSRS ratings (lesson-end ratings, once-per-day reviews), revlog,
// mistakes (오답 노트), progress, XP / streak / both-languages bonus, counters, achievements.
import type { ItemKind } from '../types/content';
import type { CardState, MistakeEntry } from '../types/state';
import { useStore, persistNow } from '../state/store';
import { canLog, cardKind, langOfId, learn, lessonGrade, logReview, relearn, toRating, type Grade, type Signal } from '../lib/srs';
import { appendRevlog, flushRevlog, REV_FLAG, type RevRow } from '../lib/revlog';
import { ROUND_SIZE, TIERS, XP, dayXp, type StreakEvent } from '../lib/gamify';
import { dayKey, diffDays, kstHour } from '../lib/dates';
import { manifest } from '../lib/content';
import { newlyUnlocked, type AchievementDef } from '../lib/achievements';
import { dueCounts } from './plan';
import { kanaProgressKey } from './kana';
import type { Outcome, Session } from './types';

export interface FinishReport {
  /** total XP of the session, bonus included */
  xp: number;
  /** both-languages bonus included in xp */
  bonus: number;
  /** first-try accuracy 0..1 */
  accuracy: number;
  perfect: boolean;
  seconds: number;
  /** items that entered spaced repetition now */
  learned: number;
  /** FSRS-logged reviews */
  reviewed: number;
  streakEvents: StreakEvent[];
  achievements: AchievementDef[];
  /** checkpoint */
  score?: number;
  passed?: boolean;
  dayXp: number;
  goal: number;
  /** the daily goal was crossed by this session */
  goalReachedNow: boolean;
  /** the session counted for the streak */
  qualified: boolean;
  /** first-try mistakes (result screen, "Claude에게 물어보기") */
  wrong: Outcome[];
}

/** First outcome per step key (retries do not change accuracy). */
export function firstAttempts(outcomes: Outcome[]): Outcome[] {
  const seen = new Map<string, Outcome>();
  for (const o of outcomes) if (!seen.has(o.key)) seen.set(o.key, o);
  return [...seen.values()];
}

/** A first attempt that was right straight away (a match pair found only after a mismatch was not). */
export function rightFirstTime(o: Outcome): boolean {
  return o.correct && !o.mismatched;
}

const LESSONISH = new Set(['lesson', 'story', 'kana', 'unitReview', 'deck']);

/** A lesson-like session played to the end (a deck session can also end early: partial). */
function completedLesson(session: Session): boolean {
  return LESSONISH.has(session.type) && !session.partial;
}

/**
 * XP: 1/2/3 per first-try correct answer by format, +1 per corrected re-drill (or match pair found after
 * a mismatch), plus completion bonuses.
 */
export function sessionXp(session: Session, outcomes: Outcome[], opts: { round: boolean; passed?: boolean }): number {
  if (session.type === 'checkpoint') return opts.passed ? XP.checkpointPass : XP.checkpointDone;
  const firsts = new Set<Outcome>(firstAttempts(outcomes));
  let xp = 0;
  for (const o of outcomes) {
    if (!o.correct) continue;
    xp += firsts.has(o) && rightFirstTime(o) ? XP.format[o.format] : XP.redrill;
  }
  const fl = [...firsts];
  const perfect = fl.length >= 3 && fl.every(rightFirstTime);
  if (completedLesson(session)) xp += XP.lesson + (perfect ? XP.perfect : 0);
  if (session.type === 'review' && opts.round) xp += XP.round;
  return xp;
}

function signalOf(o: Outcome): Signal {
  return {
    format: o.format,
    correct: o.correct,
    gaveUp: o.gaveUp,
    hint: o.hint,
    nearMiss: o.nearMiss,
    hardCap: o.hardCap,
    rtMs: o.rtMs,
    slowMs: o.slowMs,
    selfGrade: o.selfGrade,
  };
}

function flagsOf(o: Outcome | undefined, extra = 0): number {
  if (!o) return extra;
  return (o.hint ? REV_FLAG.hint : 0) | (o.nearMiss ? REV_FLAG.nearMiss : 0) | (o.selfGrade ? REV_FLAG.self : 0) | extra;
}

function ctxOf(session: Session): RevRow[6] {
  if (session.type === 'review') return 'R';
  if (session.type === 'checkpoint') return 'C';
  if (LESSONISH.has(session.type)) return 'L';
  return 'P';
}

export async function finishSession(session: Session, outcomes: Outcome[], seconds: number, now = Date.now()): Promise<FinishReport> {
  const store = useStore.getState();
  const before = store.snapshot();
  const today = dayKey(now);
  const firsts = firstAttempts(outcomes);
  const graded = firsts.length;
  // first-try accuracy: a match pair found only after a mismatch was not right the first time
  const correct = firsts.filter(rightFirstTime).length;
  const accuracy = graded ? correct / graded : 1;
  const perfect = graded >= 3 && correct === graded;

  // ---- item kinds from intro cards
  const kinds = new Map<string, ItemKind>();
  for (const st of session.steps) if (st.kind === 'intro') kinds.set(st.item.id, st.item.kind);

  // ---- outcomes per item (in answer order)
  const byItem = new Map<string, Outcome[]>();
  for (const o of outcomes) for (const id of o.itemIds) byItem.set(id, [...(byItem.get(id) ?? []), o]);
  const firstByItem = new Map<string, Outcome[]>();
  for (const o of firsts) for (const id of o.itemIds) firstByItem.set(id, [...(firstByItem.get(id) ?? []), o]);

  const patch: Record<string, CardState> = {};
  const rev: RevRow[] = [];
  let learned = 0;
  let reviewed = 0;
  const ctx = ctxOf(session);

  // newly taught items → card + lesson-end rating
  for (const id of session.newItemIds) {
    if (before.cards[id]) continue;
    const outs = byItem.get(id) ?? [];
    const fs = (firstByItem.get(id) ?? []).map(signalOf);
    const grade: Grade = outs.length ? lessonGrade(fs, outs[outs.length - 1].correct) : 2;
    const lang = langOfId(id);
    const res = learn(id, cardKind(id, kinds.get(id)), grade, now, before.settings.firstReviewNextDay[lang]);
    patch[id] = res.card;
    rev.push([id, now, grade, 'lesson', null, REV_FLAG.lessonEnd, ctx, 0]);
    learned++;
  }

  if (session.type === 'reteach') {
    // leech re-teach → forget (lapses kept) + lesson-like rating
    for (const id of session.reviewItemIds) {
      const card = before.cards[id];
      const outs = byItem.get(id);
      if (!card || !outs?.length) continue;
      const grade = lessonGrade((firstByItem.get(id) ?? []).map(signalOf), outs[outs.length - 1].correct);
      const res = relearn(id, card, grade, now);
      patch[id] = { ...res.card, rt: now };
      rev.push([id, res.at, grade, 'lesson', null, REV_FLAG.reteach, 'L', card.st]);
      reviewed++;
    }
  } else {
    // existing cards: the day's first encounter is the review
    for (const [id, outs] of byItem) {
      const card = patch[id] ? undefined : before.cards[id];
      if (!card || card.hidden || card.ss === 3 || !canLog(card, now)) continue;
      const first = outs[0];
      const grade: Grade | null = session.type === 'checkpoint' ? (first.correct ? null : 1) : toRating(signalOf(first), card);
      if (grade == null) continue;
      const res = logReview(id, card, grade, now);
      patch[id] = res.card;
      rev.push([id, res.at, grade, first.format, first.rtMs, flagsOf(first), ctx, card.st]);
      reviewed++;
    }
  }

  // confusion pairs (the wrong choice was another learned item): candidate on the 1st time, pair on the 2nd
  for (const o of firsts) {
    if (o.correct || !o.confusedWith || !o.itemIds[0] || o.confusedWith === o.itemIds[0]) continue;
    for (const [a, b] of [
      [o.itemIds[0], o.confusedWith],
      [o.confusedWith, o.itemIds[0]],
    ]) {
      const c = patch[a] ?? before.cards[a];
      if (!c || c.conf?.includes(b)) continue;
      patch[a] = c.cc?.includes(b)
        ? { ...c, conf: [b, ...(c.conf ?? [])].slice(0, 3), cc: c.cc.filter((x) => x !== b) }
        : { ...c, cc: [b, ...(c.cc ?? [])].slice(0, 5) };
    }
  }
  if (Object.keys(patch).length) store.upsertCards(patch);
  appendRevlog(rev);

  // ---- mistakes (오답 노트)
  const wrong = firsts.filter((o) => !o.correct);
  if (session.type === 'mistakes') {
    const fixed = firsts.filter((o) => o.correct).map((o) => o.key);
    store.clearMistakes(fixed);
    if (fixed.length) store.bumpCounters({ mistakesFixed: fixed.length });
  } else if (session.type !== 'speaking') {
    const entries: MistakeEntry[] = wrong
      .filter((o) => o.format !== 'speak' && !o.hardCap)
      .map((o) => ({ key: o.key, itemId: o.itemIds[0], lang: session.lang, prompt: o.prompt, given: o.given, expected: o.expected, at: now }));
    store.addMistakes(entries);
  }

  // ---- progress
  let score: number | undefined;
  let passed: boolean | undefined;
  switch (session.type) {
    case 'lesson':
    case 'story':
      if (session.lessonId && session.unitId) store.completeLesson(session.lessonId, session.unitId, session.lang);
      break;
    case 'kana':
      // a part of a long lesson records "<lesson>#<part>"; the lesson itself counts as done after its last part
      if (session.kanaLessonId) store.completeKana(kanaProgressKey(session.kanaLessonId, session.kanaPart));
      break;
    case 'unitReview':
      if (session.unitId) store.completeUnitReview(session.unitId);
      break;
    case 'checkpoint':
      score = Math.round(accuracy * 100);
      passed = score >= (session.passScore ?? 80);
      if (session.checkpointId) store.recordCheckpoint(session.checkpointId, score, passed);
      break;
    case 'deck':
      if (session.deckSetId && learned) store.markDeckIntroduced(session.deckSetId, learned);
      break;
  }

  // ---- round / qualification / XP / streak
  const dueLeft = dueCounts(useStore.getState().cards, now);
  const round =
    session.type === 'review' && session.reviewItemIds.length > 0 && (session.reviewItemIds.length >= ROUND_SIZE || dueLeft[session.lang] === 0);
  const qualifies =
    completedLesson(session) || session.type === 'checkpoint' || session.type === 'reteach' || (session.type === 'review' ? round : graded >= 8);
  const xp = sessionXp(session, outcomes, { round, passed });
  const prevLast = before.stats.streak.lastDay;
  const firstToday = !(before.stats.days[today]?.sessions ?? 0);
  const dayXpBefore = dayXp(before.stats.days[today]);
  const { events, bonus } = useStore.getState().recordSession({
    lang: session.lang,
    xp,
    seconds,
    newItems: learned,
    deckNew: session.type === 'deck' ? learned : 0,
    kanaNew: session.type === 'kana' ? learned : 0,
    reviews: reviewed,
    act: qualifies ? `${session.type}:${session.lang}` : `practice:${session.lang}`,
    qualifies,
    round,
    day: today,
  });

  const counters: Record<string, number> = { sessions: 1 };
  if (perfect && completedLesson(session)) counters.perfect = 1;
  if (firstToday && kstHour(now) < 9) counters.early = 1;
  const spoke = firsts.filter((o) => o.format === 'speak').length;
  if (spoke) counters.speak = spoke;
  if (qualifies && prevLast && diffDays(prevLast, today) >= 4) counters.returns = 1;
  useStore.getState().bumpCounters(counters);
  useStore.getState().setDayClear(today, dueLeft.en + dueLeft.ja === 0);

  // ---- achievements
  const unlocked = newlyUnlocked(useStore.getState().snapshot(), manifest);
  if (unlocked.length) useStore.getState().unlockAchievements(unlocked.map((a) => a.id));

  await Promise.all([persistNow(), flushRevlog()]);
  const fin = useStore.getState();
  const goal = TIERS[fin.settings.goalTier].xp;
  const dayXpAfter = dayXp(fin.stats.days[today]);
  return {
    xp: xp + bonus,
    bonus,
    accuracy,
    perfect,
    seconds,
    learned,
    reviewed,
    streakEvents: events,
    achievements: unlocked,
    score,
    passed,
    dayXp: dayXpAfter,
    goal,
    goalReachedNow: dayXpBefore < goal && dayXpAfter >= goal,
    qualified: qualifies,
    wrong,
  };
}
