// Path progress (unlocks, next lesson) and the daily plan ("오늘의 학습").
// Daily plan rules (docs/research/srs-gamification.md §2d-2g, §6): one block per language
// (Japanese first by default), each block = due reviews first, then the next lesson. New lessons are
// suggested only when that language has no backlog (all due done) and tomorrow's forecast is under 80%
// of its budget share; due > budget → "따라잡기 모드" (no new-lesson suggestions, estimate shown).
import type { CourseManifest, Lang, UnitMeta } from '../types/content';
import type { CardState, DayKey, PersistedState, Progress } from '../types/state';
import { isDue, retrievability } from '../lib/srs';
import { TIERS, dayXp, liveStreak, normDay, repairOpen, repairProgress } from '../lib/gamify';
import { dayKey, nextRollover } from '../lib/dates';
import { kanaPartCount, kanaPartRuns, kanaPartTitle, nextKanaPart } from './kana';

// ---------------------------------------------------------------- path

export function lessonDone(p: Progress, lessonId: string): boolean {
  return (p.lessons[lessonId] ?? 0) > 0;
}

export function unitDone(p: Progress, u: UnitMeta): boolean {
  return !u.pending && u.lessons.length > 0 && u.lessons.every((l) => lessonDone(p, l.id));
}

export function unitProgress(p: Progress, u: UnitMeta): { done: number; total: number } {
  return { done: u.lessons.filter((l) => lessonDone(p, l.id)).length, total: u.lessons.length };
}

/** First lesson of the unit not completed yet (null when the unit is done). */
export function nextLessonOf(p: Progress, u: UnitMeta): string | null {
  return u.lessons.find((l) => !lessonDone(p, l.id))?.id ?? null;
}

export type UnitStatus = 'pending' | 'locked' | 'available' | 'active' | 'done';

function units(m: CourseManifest, lang: Lang): UnitMeta[] {
  return m[lang].sections.flatMap((s) => s.units);
}

/**
 * Kana lessons that must be finished before a Japanese unit opens. The kana track runs alongside the
 * first units (docs/curriculum/ja.json "katakana_placement_ko"): a kana lesson that unlocks after unit N
 * (or at the start) must be done before unit N+2 opens, so units never outrun the kana they need.
 */
export function kanaBefore(m: CourseManifest, unitId: string): string[] {
  const order = units(m, 'ja').map((u) => u.id);
  const idx = order.indexOf(unitId);
  if (idx < 0) return [];
  return m.ja.kanaLessons
    .filter((k) => {
      const at = k.unlockAfterUnit ? order.indexOf(k.unlockAfterUnit) : -1;
      if (k.unlockAfterUnit && at < 0) return false;
      return at < idx - 1;
    })
    .map((k) => k.id);
}

/**
 * Japanese: strictly sequential, and kana must keep pace (kanaBefore).
 * English (B2 learner): every unit is open; status only reflects progress.
 */
export function unitStatuses(m: CourseManifest, s: PersistedState, lang: Lang): Map<string, UnitStatus> {
  const out = new Map<string, UnitStatus>();
  const p = s.progress;
  let open = true;
  for (const u of units(m, lang)) {
    if (u.pending) {
      out.set(u.id, 'pending');
      continue;
    }
    const done = unitDone(p, u);
    const started = u.lessons.some((l) => lessonDone(p, l.id));
    if (lang === 'en') {
      out.set(u.id, done ? 'done' : started ? 'active' : 'available');
      continue;
    }
    const kanaOk = kanaBefore(m, u.id).every((k) => (p.kana[k] ?? 0) > 0);
    if (done) out.set(u.id, 'done');
    else if (open && kanaOk) {
      out.set(u.id, started ? 'active' : 'available');
      open = false;
    } else {
      out.set(u.id, 'locked');
      open = false;
    }
  }
  return out;
}

export function lessonUnlocked(p: Progress, u: UnitMeta, lessonId: string): boolean {
  const i = u.lessons.findIndex((l) => l.id === lessonId);
  return i >= 0 && u.lessons.slice(0, i).every((l) => lessonDone(p, l.id));
}

/** Next lesson to suggest in a language. */
export function nextLesson(m: CourseManifest, s: PersistedState, lang: Lang): { unit: UnitMeta; lessonId: string } | null {
  const st = unitStatuses(m, s, lang);
  const list = units(m, lang);
  const last = s.progress.lastUnit[lang];
  const ordered = last ? [...list.filter((u) => u.id === last), ...list] : list;
  for (const u of ordered) {
    const status = st.get(u.id);
    if (status !== 'available' && status !== 'active') continue;
    const next = nextLessonOf(s.progress, u);
    if (next) return { unit: u, lessonId: next };
  }
  return null;
}

export interface KanaLessonState {
  id: string;
  script: 'hiragana' | 'katakana';
  title: string;
  /** finished (its last part, for a lesson played in parts) */
  done: boolean;
  unlocked: boolean;
  /** parts the lesson is played in (1 = in one go) */
  parts: number;
  /** the part (1-based) its next session plays */
  part: number;
  /** some parts are finished, the lesson is not yet */
  started: boolean;
}

/**
 * Kana lessons in order with their unlock state and part progress. The part count comes from the
 * lesson's number of new characters: `chars` (lesson id → count, e.g. from the loaded kana content)
 * or the manifest's kanaLessons[].chars; unknown → one part.
 */
export function kanaLessons(m: CourseManifest, s: PersistedState, chars?: Readonly<Record<string, number>>): KanaLessonState[] {
  const unitById = new Map(units(m, 'ja').map((u) => [u.id, u]));
  let prevDone = true;
  const out: KanaLessonState[] = [];
  for (const k of m.ja.kanaLessons) {
    const gate = k.unlockAfterUnit ? unitById.get(k.unlockAfterUnit) : undefined;
    const gateOk = !k.unlockAfterUnit || (gate ? unitDone(s.progress, gate) : true);
    const done = (s.progress.kana[k.id] ?? 0) > 0;
    const parts = kanaPartCount(chars?.[k.id] ?? k.chars ?? 0);
    const started = !done && kanaPartRuns(s.progress.kana, k.id, parts).some((n) => n > 0);
    out.push({
      id: k.id,
      script: k.script,
      title: k.title,
      done,
      unlocked: gateOk && (prevDone || done),
      parts,
      part: nextKanaPart(s.progress.kana, k.id, parts),
      started,
    });
    prevDone = done;
  }
  return out;
}

export function nextKanaLesson(m: CourseManifest, s: PersistedState, chars?: Readonly<Record<string, number>>): KanaLessonState | null {
  return kanaLessons(m, s, chars).find((k) => k.unlocked && !k.done) ?? null;
}

/** Title of a kana lesson with the part its next session plays: "요음 ① (2/4)". */
export function kanaLessonTitle(k: Pick<KanaLessonState, 'title' | 'part' | 'parts'>): string {
  return kanaPartTitle(k.title, k.part, k.parts);
}

export function availableCheckpoints(m: CourseManifest, s: PersistedState) {
  const byId = new Map(units(m, 'ja').map((u) => [u.id, u]));
  return m.ja.checkpoints.filter((c) => {
    const u = byId.get(c.afterUnit);
    return !!u && unitDone(s.progress, u) && !s.progress.checkpoints[c.id]?.passedAt;
  });
}

export function deckRemaining(m: CourseManifest, s: PersistedState, setId: string): number {
  const d = m.en.deck.find((x) => x.id === setId);
  return d ? Math.max(0, d.count - (s.progress.deck[setId] ?? 0)) : 0;
}

/** Next deck set with words left (TOEIC sets "en-t…" or C1 sets "en-d…"). */
export function nextDeckSet(m: CourseManifest, s: PersistedState, prefix: 'en-t' | 'en-d') {
  return m.en.deck.find((d) => d.id.startsWith(prefix) && !d.pending && deckRemaining(m, s, d.id) > 0) ?? null;
}

// ---------------------------------------------------------------- reviews

const DAY = 86_400_000;

/** Due item ids in priority order: learning steps → recent mistakes (7 days) → lowest recall probability. */
export function dueQueue(cards: Record<string, CardState>, lang: Lang | undefined, now = Date.now(), prefix?: string): string[] {
  const due = Object.entries(cards).filter(([id, c]) => (!lang || c.lang === lang) && (!prefix || id.startsWith(prefix)) && isDue(c, now));
  const R = new Map(due.map(([id, c]) => [id, retrievability(id, c, now)]));
  const tier = (c: CardState) => (c.st === 1 || c.st === 3 ? 0 : c.wrongAt && now - c.wrongAt < 7 * DAY ? 1 : 2);
  due.sort((a, b) => tier(a[1]) - tier(b[1]) || (R.get(a[0]) ?? 0) - (R.get(b[0]) ?? 0));
  return due.map(([id]) => id);
}

/** Cards that will be due by the end of tomorrow's study day (today's leftovers included). */
export function forecastTomorrow(cards: Record<string, CardState>, now = Date.now()): { en: number; ja: number } {
  const end = nextRollover(now) + DAY;
  const n = { en: 0, ja: 0 };
  for (const c of Object.values(cards)) if (c.st !== 0 && c.ss !== 3 && !c.hidden && c.due < end) n[c.lang]++;
  return n;
}

export function dueCounts(cards: Record<string, CardState>, now = Date.now()): { en: number; ja: number } {
  const n = { en: 0, ja: 0 };
  for (const c of Object.values(cards)) if (isDue(c, now)) n[c.lang]++;
  return n;
}

export function leechIds(cards: Record<string, CardState>, lang?: Lang): string[] {
  return Object.entries(cards)
    .filter(([, c]) => c.ss === 3 && (!lang || c.lang === lang))
    .map(([id]) => id);
}

/** Split the tier's review budget: each language with due items gets ≥ 30%, the rest by due count. */
export function reviewBudgets(budget: number, due: { en: number; ja: number }): { en: number; ja: number } {
  const total = Math.min(250, budget);
  const langs = (['en', 'ja'] as const).filter((l) => due[l] > 0);
  if (!langs.length) return { en: 0, ja: 0 };
  if (langs.length === 1) return { en: langs[0] === 'en' ? Math.min(due.en, total) : 0, ja: langs[0] === 'ja' ? Math.min(due.ja, total) : 0 };
  const floor = Math.round(total * 0.3);
  const rest = total - 2 * floor;
  const sum = due.en + due.ja;
  const en = Math.min(due.en, floor + Math.round((rest * due.en) / sum));
  const ja = Math.min(due.ja, total - en);
  return { en, ja };
}

// ---------------------------------------------------------------- today

export interface PlanTask {
  key: string;
  lang: Lang;
  kind: 'review' | 'kana' | 'lesson' | 'deck' | 'checkpoint';
  title: string;
  subtitle: string;
  href: string;
  done: boolean;
  /** recommended now (false = "복습을 먼저 하면 좋아요") */
  suggested: boolean;
}

export interface PlanBlock {
  lang: Lang;
  due: number;
  budget: number;
  /** due reviews not done yet (reviews come first) */
  backlog: boolean;
  /** more due than today's budget → 따라잡기 모드 */
  catchUp: boolean;
  /** rough days to clear the backlog at this budget */
  catchUpDays: number;
  /** a new lesson is recommended now */
  newOk: boolean;
  /** new items left in today's quota */
  newLeft: number;
  tasks: PlanTask[];
}

export interface TodayPlan {
  today: DayKey;
  goal: number;
  xp: number;
  goalMet: boolean;
  blocks: PlanBlock[];
  streak: { current: number; doneToday: boolean; atRisk: boolean; freezes: number; longest: number };
  repair: { rounds: number; lesson: boolean; value: number } | null;
}

export function todayPlan(m: CourseManifest, s: PersistedState, now = Date.now()): TodayPlan {
  const today = dayKey(now);
  const day = normDay(s.stats.days[today]);
  const tier = TIERS[s.settings.goalTier];
  const due = dueCounts(s.cards, now);
  // The day's budget is shared out on the whole day's load (still due + already reviewed today). Shared out
  // on what is left, it shrank with every round, so one round marked the reviews done while due items
  // remained within the budget (and new lessons were suggested over them).
  const budgets = reviewBudgets(tier.budget, { en: due.en + day.reviews.en, ja: due.ja + day.reviews.ja });
  const fc = forecastTomorrow(s.cards, now);
  const shares = reviewBudgets(tier.budget, { en: Math.max(1, fc.en), ja: Math.max(1, fc.ja) });
  const blocks: PlanBlock[] = s.settings.langOrder.map((lang) => {
    const quota = lang === 'ja' ? tier.newJa : tier.newEn;
    const lessonNew = day.newItems[lang] - (lang === 'en' ? (day.deckNew ?? 0) : (day.kanaNew ?? 0));
    const newLeft = Math.max(0, quota - lessonNew);
    const reviewsDone = day.reviews[lang];
    const left = Math.max(0, budgets[lang] - reviewsDone);
    const backlog = due[lang] > 0 && left > 0;
    // more due than today's remaining budget (at the start of the day: more due than the budget)
    const catchUp = due[lang] > left;
    const catchUpDays = catchUp ? Math.max(2, Math.ceil(due[lang] / Math.max(1, budgets[lang]))) : 0;
    const newOk = !backlog && !catchUp && newLeft > 0 && fc[lang] < 0.8 * Math.max(10, shares[lang]);
    const tasks: PlanTask[] = [];
    const reviewedToday = day.done.includes(`review:${lang}`);
    if (due[lang] > 0 || reviewedToday)
      tasks.push({
        key: `review:${lang}`,
        lang,
        kind: 'review',
        title: due[lang] > 0 && left > 0 ? `복습 ${Math.min(due[lang], left)}개` : '복습 완료',
        subtitle: catchUp ? `따라잡기 모드 · 밀린 복습 ${due[lang]}개, 약 ${catchUpDays}일이면 따라잡아요` : '잊을 때쯤 다시 보는 단어·표현',
        href: `#/review/${lang}`,
        done: reviewedToday && (due[lang] === 0 || left === 0),
        suggested: true,
      });
    const lessonDoneToday = day.done.some((t) => /^(lesson|story):/.test(t) && t.endsWith(`:${lang}`));
    if (lang === 'ja') {
      // kana track (its own pace: one kana lesson a day is suggested) + the unit path, side by side
      const kana = nextKanaLesson(m, s);
      const kanaToday = day.done.includes('kana:ja');
      if (kana)
        tasks.push({
          key: `kana:${kana.id}`,
          lang,
          kind: 'kana',
          title: kanaLessonTitle(kana),
          subtitle: kanaToday ? '오늘 가나 레슨 완료 · 더 하려면 누르세요' : kana.script === 'hiragana' ? '히라가나 익히기' : '가타카나 익히기',
          href: `#/kana/${kana.id}`,
          done: kanaToday,
          suggested: !backlog && !catchUp && !kanaToday,
        });
      else if (kanaToday)
        tasks.push({ key: 'kana:done', lang, kind: 'kana', title: '가나 레슨 완료', subtitle: '오늘의 가나 학습을 마쳤어요', href: '#/kana', done: true, suggested: false });
      const next = nextLesson(m, s, 'ja');
      if (next)
        tasks.push({
          key: `lesson:${next.lessonId}`,
          lang,
          kind: 'lesson',
          title: next.unit.lessons.find((l) => l.id === next.lessonId)?.title ?? next.unit.title,
          subtitle: lessonDoneToday ? `오늘 레슨 완료 · 다음: ${next.unit.title}` : next.unit.title,
          href: `#/lesson/${next.lessonId}`,
          done: lessonDoneToday,
          suggested: newOk && !lessonDoneToday,
        });
      const cp = availableCheckpoints(m, s)[0];
      if (cp)
        tasks.push({
          key: `checkpoint:${cp.id}`,
          lang,
          kind: 'checkpoint',
          title: cp.title,
          subtitle: `JLPT ${cp.level} 실력 점검`,
          href: `#/test/${cp.id}`,
          done: day.done.includes('checkpoint:ja'),
          suggested: !backlog,
        });
    } else {
      const next = nextLesson(m, s, 'en');
      if (next)
        tasks.push({
          key: `lesson:${next.lessonId}`,
          lang,
          kind: 'lesson',
          title: next.unit.lessons.find((l) => l.id === next.lessonId)?.title ?? next.unit.title,
          subtitle: lessonDoneToday ? `오늘 레슨 완료 · 다음: ${next.unit.title}` : next.unit.title,
          href: `#/lesson/${next.lessonId}`,
          done: lessonDoneToday,
          suggested: newOk && !lessonDoneToday,
        });
      const set = nextDeckSet(m, s, 'en-t') ?? nextDeckSet(m, s, 'en-d');
      const deckLeft = Math.max(0, tier.newDeck - (day.deckNew ?? 0));
      if (set)
        tasks.push({
          key: `deck:${set.id}`,
          lang,
          kind: 'deck',
          title: set.id.startsWith('en-t') ? `TOEIC 단어 · ${set.title}` : `어휘 · ${set.title}`,
          subtitle: deckLeft > 0 ? `새 단어 ${Math.min(deckLeft, deckRemaining(m, s, set.id))}개` : '오늘 새 단어 목표 완료',
          href: `#/deck/${set.id}`,
          done: day.done.includes('deck:en') && deckLeft === 0,
          suggested: !backlog && !catchUp && deckLeft > 0,
        });
    }
    return { lang, due: due[lang], budget: budgets[lang], backlog, catchUp, catchUpDays, newOk, newLeft, tasks };
  });
  const live = liveStreak(s.stats.streak, today);
  const xp = dayXp(day);
  const rp = repairOpen(s.stats.streak, today) ? repairProgress(day) : null;
  return {
    today,
    goal: tier.xp,
    xp,
    goalMet: xp >= tier.xp,
    blocks,
    streak: { ...live, freezes: s.stats.streak.freezes, longest: s.stats.streak.longest },
    repair: rp && s.stats.streak.broken ? { rounds: rp.rounds, lesson: rp.lesson, value: s.stats.streak.broken.value } : null,
  };
}
