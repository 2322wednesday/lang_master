// Achievements: permanent once earned, none can be lost (docs/research/srs-gamification.md §5, adapted).
import type { CourseManifest, Strand } from '../types/content';
import type { CardState, PersistedState } from '../types/state';
import type { IconName } from '../components/Icon';
import { totalStudyDays } from './gamify';
import { addDays, weekStart } from './dates';

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  icon: IconName;
  check: (s: PersistedState, m: CourseManifest) => boolean;
}

const count = (s: PersistedState, pred: (id: string, c: CardState) => boolean) =>
  Object.entries(s.cards).reduce((n, [id, c]) => (pred(id, c) ? n + 1 : n), 0);

const HIRA = /^kana-[\u3041-\u3096]$/;
const KATA = /^kana-[\u30a1-\u30fa]$/;

function unitsDone(s: PersistedState, m: CourseManifest, strand: Strand): boolean {
  const units = m.en.sections.flatMap((x) => x.units).filter((u) => u.strand === strand && !u.pending);
  return units.length > 0 && units.every((u) => u.lessons.every((l) => (s.progress.lessons[l.id] ?? 0) > 0));
}

function checkpointsPassed(s: PersistedState, m: CourseManifest, level: 'N5' | 'N4'): { any: boolean; all: boolean } {
  const ids = m.ja.checkpoints.filter((c) => c.level === level).map((c) => c.id);
  const passed = ids.filter((id) => !!s.progress.checkpoints[id]?.passedAt);
  return { any: passed.length > 0, all: ids.length > 0 && passed.length === ids.length };
}

function dualWeek(s: PersistedState): boolean {
  const weeks = new Map<string, number>();
  for (const [day, d] of Object.entries(s.stats.days)) {
    if (d.xp.en > 0 && d.xp.ja > 0) {
      const w = weekStart(day);
      weeks.set(w, (weeks.get(w) ?? 0) + 1);
    }
  }
  return [...weeks.values()].some((n) => n >= 7);
}

/** 4 consecutive weeks whose last study day ended with no review backlog. */
function steadyPace(s: PersistedState): boolean {
  const lastOfWeek = new Map<string, string>();
  for (const [day, d] of Object.entries(s.stats.days)) {
    if (!d.qualified) continue;
    const w = weekStart(day);
    const prev = lastOfWeek.get(w);
    if (!prev || day > prev) lastOfWeek.set(w, day);
  }
  const good = new Set([...lastOfWeek].filter(([, day]) => s.stats.days[day]?.clear).map(([w]) => w));
  for (const w of good) {
    if ([1, 2, 3].every((i) => good.has(addDays(w, 7 * i)))) return true;
  }
  return false;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first-step',
    title: '첫걸음',
    desc: '첫 레슨을 마쳤어요.',
    icon: 'star',
    check: (s) => Object.keys(s.progress.lessons).length + Object.keys(s.progress.kana).length > 0,
  },
  {
    id: 'dual-morning',
    title: '두 언어의 아침',
    desc: '하루에 영어와 일본어를 모두 공부했어요.',
    icon: 'sparkles',
    check: (s) => Object.values(s.stats.days).some((d) => d.bonus),
  },
  {
    id: 'hiragana',
    title: '히라가나 정복',
    desc: '히라가나 46자를 장기 복습 단계(7일 이상)로 올렸어요.',
    icon: 'ja',
    check: (s) => count(s, (id, c) => HIRA.test(id) && c.st === 2 && c.s >= 7) >= 46,
  },
  {
    id: 'katakana',
    title: '가타카나 정복',
    desc: '가타카나 46자를 장기 복습 단계(7일 이상)로 올렸어요.',
    icon: 'ja',
    check: (s) => count(s, (id, c) => KATA.test(id) && c.st === 2 && c.s >= 7) >= 46,
  },
  {
    id: 'kanji-10',
    title: '첫 한자 10',
    desc: '한자 10개를 7일 이상 기억하게 됐어요.',
    icon: 'book',
    check: (s) => count(s, (_, c) => c.k === 'kanji' && c.s >= 7) >= 10,
  },
  { id: 'streak-7', title: '일주일의 약속', desc: '7일 연속으로 공부했어요.', icon: 'flame', check: (s) => s.stats.streak.longest >= 7 },
  { id: 'streak-30', title: '한 달의 습관', desc: '30일 연속으로 공부했어요.', icon: 'flame', check: (s) => s.stats.streak.longest >= 30 },
  { id: 'days-100', title: '누적 100일', desc: '공부한 날이 모두 100일이 됐어요.', icon: 'calendar', check: (s) => totalStudyDays(s.stats.days) >= 100 },
  { id: 'dual-week', title: '완벽한 듀얼 주간', desc: '한 주 7일 내내 두 언어를 모두 공부했어요.', icon: 'crown', check: dualWeek },
  {
    id: 'longterm-100',
    title: '장기 기억 100',
    desc: '21일 이상 기억하는 항목이 100개예요.',
    icon: 'trophy',
    check: (s) => count(s, (_, c) => c.s >= 21) >= 100,
  },
  {
    id: 'longterm-500',
    title: '장기 기억 500',
    desc: '21일 이상 기억하는 항목이 500개예요.',
    icon: 'trophy',
    check: (s) => count(s, (_, c) => c.s >= 21) >= 500,
  },
  {
    id: 'reviews-1000',
    title: '복습 1,000',
    desc: '복습을 1,000번 했어요.',
    icon: 'refresh',
    check: (s) => Object.values(s.stats.days).reduce((n, d) => n + d.reviews.en + d.reviews.ja, 0) >= 1000,
  },
  {
    id: 'mistakes-50',
    title: '실수 환영',
    desc: '오답 노트에서 틀렸던 문제 50개를 맞혔어요.',
    icon: 'check',
    check: (s) => (s.stats.counters.mistakesFixed ?? 0) >= 50,
  },
  {
    id: 'leech-rescued',
    title: '약점 극복',
    desc: '약점 카드였던 항목을 21일 이상 기억하게 됐어요.',
    icon: 'target',
    check: (s) => count(s, (_, c) => !!c.rt && c.s >= 21) >= 1,
  },
  { id: 'n5-first', title: 'N5 첫 관문', desc: 'JLPT N5 체크포인트를 처음 통과했어요.', icon: 'check', check: (s, m) => checkpointsPassed(s, m, 'N5').any },
  { id: 'n5-all', title: 'N5 완주', desc: 'N5 체크포인트를 모두 통과했어요.', icon: 'crown', check: (s, m) => checkpointsPassed(s, m, 'N5').all },
  { id: 'n4-first', title: 'N4 도전자', desc: 'N4 체크포인트를 처음 통과했어요.', icon: 'crown', check: (s, m) => checkpointsPassed(s, m, 'N4').any },
  { id: 'en-conversation', title: '스몰토크 장인', desc: '영어 회화 단원을 모두 마쳤어요.', icon: 'chat', check: (s, m) => unitsDone(s, m, 'conversation') },
  { id: 'en-academic', title: '리뷰어의 언어', desc: '영어 학술 단원을 모두 마쳤어요.', icon: 'book', check: (s, m) => unitsDone(s, m, 'academic') },
  { id: 'en-business', title: '회의실의 프로', desc: '영어 비즈니스 단원을 모두 마쳤어요.', icon: 'target', check: (s, m) => unitsDone(s, m, 'business') },
  { id: 'speak-50', title: '말문 트임', desc: '말하기 문제를 50번 풀었어요.', icon: 'mic', check: (s) => (s.stats.counters.speak ?? 0) >= 50 },
  { id: 'ai-first', title: 'Claude와 첫 대화', desc: 'Claude와 처음 연습했어요.', icon: 'chat', check: (s) => (s.stats.counters.ai ?? 0) >= 1 },
  {
    id: 'comeback',
    title: '다시 돌아온 학습자',
    desc: '며칠 쉬었다가 다시 공부를 시작했어요.',
    icon: 'sparkles',
    check: (s) => (s.stats.counters.returns ?? 0) >= 1,
  },
  { id: 'steady-pace', title: '균형 잡힌 페이스', desc: '4주 연속, 복습을 밀리지 않고 한 주를 마쳤어요.', icon: 'clock', check: steadyPace },
  {
    id: 'toeic-100',
    title: 'TOEIC 단어 100',
    desc: 'TOEIC 850 단어장에서 100개를 익혔어요.',
    icon: 'target',
    check: (s) => count(s, (id) => id.startsWith('en-t')) >= 100,
  },
  {
    id: 'toeic-all',
    title: 'TOEIC 단어장 완주',
    desc: 'TOEIC 850 단어장의 모든 단어를 익혔어요.',
    icon: 'trophy',
    check: (s, m) => {
      const total = m.en.deck.filter((d) => d.id.startsWith('en-t') && !d.pending).reduce((n, d) => n + d.count, 0);
      return total > 0 && count(s, (id) => id.startsWith('en-t')) >= total;
    },
  },
];

export function newlyUnlocked(s: PersistedState, m: CourseManifest): AchievementDef[] {
  return ACHIEVEMENTS.filter((a) => !s.stats.achievements[a.id] && a.check(s, m));
}
