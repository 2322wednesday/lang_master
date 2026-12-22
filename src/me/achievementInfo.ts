// Extra presentation data for achievements (lib/achievements.ts holds the rules): how to earn a
// locked one, and honest progress numbers for the countable ones.
import type { CourseManifest, Strand } from '../types/content';
import type { CardState, PersistedState } from '../types/state';
import { ACHIEVEMENTS, type AchievementDef } from '../lib/achievements';
import { totalStudyDays } from '../lib/gamify';

const HOW_TO: Record<string, string> = {
  'first-step': '레슨 하나를 끝까지 마치면 열려요.',
  'dual-morning': '하루에 영어와 일본어를 모두 공부하면 열려요.',
  hiragana: '히라가나 46자를 7일 이상 기억하게 되면 열려요.',
  katakana: '가타카나 46자를 7일 이상 기억하게 되면 열려요.',
  'kanji-10': '한자 10개를 7일 이상 기억하게 되면 열려요.',
  'streak-7': '7일 연속으로 공부하면 열려요.',
  'streak-30': '30일 연속으로 공부하면 열려요.',
  'days-100': '공부한 날이 모두 100일이 되면 열려요. 연속이 아니어도 괜찮아요.',
  'dual-week': '월요일부터 일요일까지 매일 두 언어를 공부하면 열려요.',
  'longterm-100': '21일 이상 기억하는 항목이 100개가 되면 열려요.',
  'longterm-500': '21일 이상 기억하는 항목이 500개가 되면 열려요.',
  'reviews-1000': '복습을 1,000번 하면 열려요.',
  'mistakes-50': '오답 노트에서 틀렸던 문제 50개를 맞히면 열려요.',
  'leech-rescued': '약점 카드를 다시 배워 21일 이상 기억하면 열려요.',
  'n5-first': 'JLPT N5 체크포인트를 하나 통과하면 열려요.',
  'n5-all': 'N5 체크포인트를 모두 통과하면 열려요.',
  'n4-first': 'N4 체크포인트를 하나 통과하면 열려요.',
  'en-conversation': '영어 회화 단원을 모두 마치면 열려요.',
  'en-academic': '영어 학술 단원을 모두 마치면 열려요.',
  'en-business': '영어 비즈니스 단원을 모두 마치면 열려요.',
  'speak-50': '말하기 문제를 50번 풀면 열려요.',
  'ai-first': "Claude와 연습한 뒤 '연습했어요'를 누르면 열려요.",
  comeback: '며칠 쉬었다가 다시 공부하면 열려요.',
  'steady-pace': '4주 연속, 복습을 밀리지 않고 한 주를 마치면 열려요.',
  'toeic-100': 'TOEIC 850 단어장에서 100개를 익히면 열려요.',
  'toeic-all': 'TOEIC 850 단어장의 단어를 모두 익히면 열려요.',
};

export function howToEarn(a: AchievementDef): string {
  return HOW_TO[a.id] ?? a.desc;
}

const HIRA = /^kana-[\u3041-\u3096]$/;
const KATA = /^kana-[\u30a1-\u30fa]$/;

/** The slices the achievement rules read. */
export type AchievementState = Pick<PersistedState, 'cards' | 'stats' | 'progress'>;

const countCards = (s: AchievementState, pred: (id: string, c: CardState) => boolean) =>
  Object.entries(s.cards).reduce((n, [id, c]) => (pred(id, c) ? n + 1 : n), 0);

function strandUnits(s: AchievementState, m: CourseManifest, strand: Strand): { value: number; max: number } | null {
  const units = m.en.sections.flatMap((x) => x.units).filter((u) => u.strand === strand && !u.pending);
  if (!units.length) return null;
  const done = units.filter((u) => u.lessons.length > 0 && u.lessons.every((l) => (s.progress.lessons[l.id] ?? 0) > 0)).length;
  return { value: done, max: units.length };
}

function checkpoints(s: AchievementState, m: CourseManifest, level: 'N5' | 'N4'): { value: number; max: number } | null {
  const ids = m.ja.checkpoints.filter((c) => c.level === level).map((c) => c.id);
  if (!ids.length) return null;
  return { value: ids.filter((id) => !!s.progress.checkpoints[id]?.passedAt).length, max: ids.length };
}

/** Progress toward a locked achievement (null when it is not a simple count). */
export function achievementProgress(id: string, s: AchievementState, m: CourseManifest): { value: number; max: number } | null {
  const of = (value: number, max: number) => ({ value: Math.min(value, max), max });
  const counters = s.stats.counters;
  switch (id) {
    case 'hiragana':
      return of(countCards(s, (cid, c) => HIRA.test(cid) && c.st === 2 && c.s >= 7), 46);
    case 'katakana':
      return of(countCards(s, (cid, c) => KATA.test(cid) && c.st === 2 && c.s >= 7), 46);
    case 'kanji-10':
      return of(countCards(s, (_, c) => c.k === 'kanji' && c.s >= 7), 10);
    case 'streak-7':
      return of(s.stats.streak.longest, 7);
    case 'streak-30':
      return of(s.stats.streak.longest, 30);
    case 'days-100':
      return of(totalStudyDays(s.stats.days), 100);
    case 'longterm-100':
      return of(countCards(s, (_, c) => c.s >= 21), 100);
    case 'longterm-500':
      return of(countCards(s, (_, c) => c.s >= 21), 500);
    case 'reviews-1000':
      return of(
        Object.values(s.stats.days).reduce((n, d) => n + (d.reviews?.en ?? 0) + (d.reviews?.ja ?? 0), 0),
        1000,
      );
    case 'mistakes-50':
      return of(counters.mistakesFixed ?? 0, 50);
    case 'speak-50':
      return of(counters.speak ?? 0, 50);
    case 'toeic-100':
      return of(countCards(s, (cid) => cid.startsWith('en-t')), 100);
    case 'toeic-all': {
      const total = m.en.deck.filter((d) => d.id.startsWith('en-t') && !d.pending).reduce((n, d) => n + d.count, 0);
      return total > 0 ? of(countCards(s, (cid) => cid.startsWith('en-t')), total) : null;
    }
    case 'n5-all':
      return checkpoints(s, m, 'N5');
    case 'en-conversation':
      return strandUnits(s, m, 'conversation');
    case 'en-academic':
      return strandUnits(s, m, 'academic');
    case 'en-business':
      return strandUnits(s, m, 'business');
    default:
      return null;
  }
}

export interface AchievementView {
  def: AchievementDef;
  /** epoch ms when unlocked */
  at: number | null;
}

/** All achievements with their unlock time (stats.achievements); unlocked ones sorted newest first. */
export function achievementViews(achievements: Record<string, number>): { unlocked: AchievementView[]; locked: AchievementView[] } {
  const unlocked: AchievementView[] = [];
  const locked: AchievementView[] = [];
  for (const def of ACHIEVEMENTS) {
    const at = achievements[def.id];
    if (typeof at === 'number') unlocked.push({ def, at });
    else locked.push({ def, at: null });
  }
  unlocked.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  return { unlocked, locked };
}
