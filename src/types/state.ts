// Lang Master — persisted user state (device-local, IndexedDB). See docs/SPEC.md §State.
import type { Lang } from './content';
import type { PetState } from '../pet/pet';

/** Study day "YYYY-MM-DD" (Asia/Seoul, 04:00 rollover — lib/dates.ts). */
export type DayKey = string;

export type GoalTier = 'light' | 'steady' | 'hard' | 'intense';
export type CardKind = 'kana' | 'kanji' | 'word' | 'expr' | 'deck';

/** Packed FSRS-7 card (lib/srs.ts converts to/from ts-fsrs). ~160 bytes as JSON. */
export interface CardState {
  lang: Lang;
  k: CardKind;
  /** memory model version (7 = FSRS-7 default weights of ts-fsrs 6.0.1) */
  m: 7;
  /** stability (slow), stabilityFast, difficulty — 4 decimals */
  s: number;
  sf: number;
  d: number;
  /** state: 0 New, 1 Learning, 2 Review, 3 Relearning */
  st: 0 | 1 | 2 | 3;
  /** scheduleStatus: 0 new, 1 learning, 2 review, 3 suspended (leech) */
  ss: 0 | 1 | 2 | 3;
  /** dueAt, epoch ms */
  due: number;
  /** lastReviewAt, epoch ms (0 = never) */
  lr: number;
  /** scheduledDays (fractional) */
  sd: number;
  /** learningStep, reps, lapses */
  ls: number;
  r: number;
  l: number;
  /** when the introducing lesson was completed */
  intro: number;
  /** study day of the last FSRS-logged review (one logged review per item per day) */
  lastDay?: DayKey;
  /** time of the last Again (recent-mistake priority) */
  wrongAt?: number;
  /** up to 3 item ids this item was confused with at least twice (kept apart in review rounds) */
  conf?: string[];
  /** confusion candidates seen once (promoted to conf on the second time) */
  cc?: string[];
  /** "이미 알아요 — 복습 불필요" (EN deck triage only) */
  hidden?: boolean;
  /** re-taught as a leech at this time (약점 극복 achievement when it later reaches S ≥ 21) */
  rt?: number;
}

export interface Settings {
  onboarded: boolean;
  goalTier: GoalTier;
  /** study order of the language blocks (default Japanese first) */
  langOrder: [Lang, Lang];
  /** 'auto' = 한글 발음 only in units marked showKoPron; tap to reveal elsewhere */
  koPronMode: 'auto' | 'always' | 'never';
  /** furigana over kanji */
  furigana: boolean;
  /** 'natural' = recorded voices, with the device voice where there is no recording; 'device' = the device voice only */
  voiceMode: 'natural' | 'device';
  /** speed of the recorded voices (1 = as recorded) */
  clipRate: { en: number; ja: number };
  /** the learner asked to keep every recording on the phone: new ones are downloaded when the app starts online */
  audioOffline: boolean;
  /** the card about the recorded voices on 오늘 was closed */
  audioCardSeen: boolean;
  /** speed and voice of the device voice */
  ttsRate: { en: number; ja: number };
  voiceURI: { en?: string; ja?: string };
  sound: boolean;
  autoplayAudio: boolean;
  /** include speaking cards in lessons */
  speaking: boolean;
  /** beta: grade speaking with speech recognition when it works (off by default on iOS) */
  speechAutoScore: boolean;
  /** first review of lesson-taught items on the next study day */
  firstReviewNextDay: { en: boolean; ja: boolean };
  /** the learner's own description for Claude prompts (kept on this device only), e.g. "공학 연구자, 토익 850 목표" */
  profile?: { en?: string; ja?: string };
  /** Claude hand-off calibration ("Claude 연결 테스트"): route, URL budget, iOS version when tested, failure streak */
  claude: { route: 'universal' | 'scheme' | 'copy'; maxUrlLen: number; testedAt?: number; ios?: string; safariOk?: boolean; explained?: boolean; fails?: number };
  /** visual skin picked by the learner; absent = automatic (크리스마스 에디션 during Dec 1 – Jan 6, else 기본) — see lib/season.ts */
  skin?: 'default' | 'christmas';
  /** season key ("2026-27") whose one-time "back to 기본?" question was answered */
  skinAsked?: string;
  /** remind to back up after this many days */
  backupRemindDays: number;
  theme: 'system' | 'light' | 'dark';
}

export interface Progress {
  /** lessonId -> completions */
  lessons: Record<string, number>;
  /** unitId -> epoch ms when the unit review was completed */
  unitReviews: Record<string, number>;
  /** kana lesson id -> completions */
  kana: Record<string, number>;
  /** checkpoint id -> best score (%), pass time, attempts */
  checkpoints: Record<string, { best: number; passedAt?: number; attempts: number }>;
  /** deck set id -> items introduced from that set */
  deck: Record<string, number>;
  /** deck set id -> epoch ms when "이미 아는 단어 고르기" (triage) was done */
  triaged: Record<string, number>;
  /** last opened unit per language */
  lastUnit: Partial<Record<Lang, string>>;
  lastBackupAt?: number;
  /** Monday key of the last weekly report shown */
  weeklySeen?: DayKey;
}

export interface DayStats {
  xp: { en: number; ja: number };
  sessions: number;
  /** seconds studied per language */
  seconds: { en: number; ja: number };
  /** items that entered SRS (lessons, kana, deck) */
  newItems: { en: number; ja: number };
  /** of which vocabulary-deck words (TOEIC/어휘 단어장 — their own daily quota) */
  deckNew?: number;
  /** of which kana characters (the kana track has its own pace) */
  kanaNew?: number;
  /** FSRS-logged reviews */
  reviews: { en: number; ja: number };
  /** activity tags, e.g. "lesson:ja", "review:en" (Today checklist) */
  done: string[];
  /** a qualifying activity happened (streak) */
  qualified: boolean;
  /** completed review rounds (repair mission) */
  rounds: number;
  /** AI hand-offs marked done today (XP for at most 2) */
  ai: number;
  /** both-languages bonus already granted */
  bonus: boolean;
  /** no review backlog left after the last session of the day */
  clear?: boolean;
}

export interface Streak {
  current: number;
  longest: number;
  /** last study day that counted */
  lastDay: DayKey | null;
  /** earned streak protection (max 2) */
  freezes: number;
  /** days covered by a freeze or a repair */
  frozenDays: DayKey[];
  /** Monday of the last week already evaluated for a freeze reward */
  weekChecked?: DayKey;
  /** the streak broke: its value and the first day of the new streak */
  broken?: { value: number; on: DayKey };
  /** last repair mission completion */
  repairedOn?: DayKey;
}

export interface Stats {
  totalXp: number;
  days: Record<DayKey, DayStats>;
  streak: Streak;
  /** achievement id -> epoch ms unlocked */
  achievements: Record<string, number>;
  /** lifetime counters: perfect, early, speak, ai, mistakesFixed, sessions, leechRescued, returns ... */
  counters: Record<string, number>;
}

export interface MistakeEntry {
  itemId?: string;
  /** exercise identity, e.g. "auth:en-c01-x03" or "gen:reverse:ja-u01-w02" */
  key: string;
  lang: Lang;
  prompt: string;
  given: string;
  expected: string;
  at: number;
  /** answered correctly later in 오답 노트 */
  cleared?: boolean;
}

/** Notes for Claude Code (content requests) and saved questions (질문함). */
export interface ContentRequest {
  id: string;
  at: number;
  kind: 'request' | 'question';
  text: string;
  /** unit / item id */
  context?: string;
  done?: boolean;
}

export interface Bookmarks {
  items: Record<string, number>;
}

/** Practice items generated in the Claude app and pasted into Lang Master (schema langmaster.practice.v1). */
export interface PracticeItemV1 {
  id: string;
  type: 'mcq' | 'cloze' | 'order' | 'translate';
  prompt_ko?: string;
  question?: string;
  choices?: string[];
  /** mcq, optional: the Korean meaning of each choice (same order; "" for a choice that is already Korean), shown under the choices after answering */
  choices_ko?: string[];
  answer: number | string;
  sentence?: string;
  accept?: string[];
  tokens?: string[];
  source_ko?: string;
  explain_ko?: string;
  /** JA: full hiragana reading of the sentence */
  reading?: string;
  /** EN: casual | neutral | formal */
  register?: string;
}

export interface PracticePack {
  unitId: string;
  lang: Lang;
  addedAt: number;
  items: PracticeItemV1[];
}

export interface PersistedState {
  schemaVersion: number;
  settings: Settings;
  progress: Progress;
  cards: Record<string, CardState>;
  stats: Stats;
  mistakes: MistakeEntry[];
  requests: ContentRequest[];
  bookmarks: Bookmarks;
  /** unit id -> practice packs pasted from Claude */
  practice: Record<string, PracticePack[]>;
  /** item id -> the learner's own mnemonic (약점 카드 re-teach) */
  itemNotes: Record<string, string>;
  /** the learner's 치즈냥이 (created during onboarding; growth itself is derived from stats.xp) */
  pet?: PetState;
}
