// The learner's pixel pet (pure, unit-tested; no React, no store): ONE 치즈냥이 (orange tabby cat)
// that hatches from an egg and grows with every answered question. It is never punished and never
// dies: XP is never deducted (lib/gamify.ts), so it only grows, and its lines never guilt-trip (SPEC §5).
// Rendering: PixelPet.tsx. Persistence: state.pet (PetState) in the store.
//
// Growth follows total XP (stats.totalXp) through the gamify levels (level n needs 50·n·(n−1) XP):
//   0 알 → hatches at HATCH_XP (end of the very first lesson) → 1 아기 (levels 1-4, from 10 XP)
//   → 2 어린이 (levels 5-9, from 1,000 XP) → 3 청소년 (level 10 and up, from 4,500 XP; final form —
//   level-ups go on and are still celebrated).
//   Study day it happens at a steady daily XP (from 0 XP; hatching is always day 1):
//     60/day  → 어린이 day 17, 청소년 day 75
//     120/day → 어린이 day 9,  청소년 day 38
//     180/day → 어린이 day 6,  청소년 day 25
//     280/day → 어린이 day 4,  청소년 day 17
//   A 꾸준히 day usually ends a little above its 120 goal (sessions earn 25-45 XP, +15 for studying both
//   languages): at 135/day 어린이 comes on day 8 and 청소년 on day 34.
// Per-answer XP (answerXp / answersXp / liveXp) is exactly what engine/finish.ts sessionXp awards per
// answer (pet.test.ts runs real sessions through both).
import type { Outcome, SessionType } from '../engine/types';
import type { DayKey, DayStats, Streak } from '../types/state';
import { XP, dayXp, levelFor } from '../lib/gamify';
import { dayKey, diffDays } from '../lib/dates';
import { holidayOf, type Holiday, type Skin } from '../lib/season';

// ---------------------------------------------------------------- types

export type PetStage = 0 | 1 | 2 | 3;
export type PetExpression = 'normal' | 'blink' | 'happy' | 'sad' | 'sleepy';
export type PetMood = 'sleepy' | 'normal' | 'happy';
export type EggCrack = 0 | 1 | 2 | 3;

/** Persisted as state.pet (absent until the learner names the cat — the egg needs no name). */
export interface PetState {
  /** 1-8 characters (validatePetName) */
  name: string;
  /** epoch ms when this record was created (naming) */
  createdAt: number;
  /** epoch ms when the hatching was shown */
  hatchedAt?: number;
  /** highest stage whose hatch / evolution celebration was shown (missed ones replay: pendingGrowth) */
  seenStage?: PetStage;
}

export interface StageInfo {
  stage: PetStage;
  /** Korean stage name */
  name: string;
  /** one short line for a growth list (나 / pet sheet) */
  desc: string;
  /** first gamify level of the stage (the egg and 아기 both start at level 1; a stage ends one level before the next one's minLevel) */
  minLevel: number;
  /** total XP at which the stage starts */
  minXp: number;
}

// ---------------------------------------------------------------- constants

export const DEFAULT_PET_NAME = '치즈';
export const PET_NAME_MAX = 8;

/**
 * XP that hatches the egg: the completion bonus of a single lesson (XP.lesson = 10, pinned by a test),
 * so the egg always hatches at the end of the very first completed lesson-like session (lesson, story,
 * kana, unit review, vocabulary deck), however the answers went — or with a first Claude check-in (+10).
 * What a first session earns with today's content (all right / every answer missed once, then right
 * on its re-drill): first hiragana lesson 36-38 / 30-31, first JA unit lesson 35 / 24, first EN lesson
 * 42-48 / 29, a 5-word deck session 30-41 / 20-23, a 3-word deck session (가볍게 tier) 24-33 / 16-19 —
 * a threshold of 20 would leave that last one unhatched. An all-wrong lesson (re-drills used up) earns
 * 10-15.
 */
export const HATCH_XP = 10;

/**
 * One egg crack per this much XP (cracks 1 / 2 / 3 at 5 / 10 / 15). A first lesson earns about 20 XP
 * from its answers before the completion bonus, so with eggCrackFor(totalXp + liveXp) on the session
 * screen the egg cracks step by step through the lesson and hatches on the result screen.
 */
export const EGG_CRACK_XP = 5;

/** The last stage (청소년): nextEvolution() is null there; level-ups go on. */
export const FINAL_STAGE: PetStage = 3;

/** A sleepy cat greets the learner with "보고 싶었어요" when the last study day is this many days ago. */
export const RETURN_AFTER_DAYS = 3;

/** Total XP at which gamify level n starts (levelFor: level n needs 50·n·(n−1)); pinned by a test. */
export function levelStartXp(level: number): number {
  const n = Math.max(1, Math.floor(level));
  return 50 * n * (n - 1);
}

export const STAGES: readonly StageInfo[] = [
  { stage: 0, name: '알', desc: '따뜻하게 품고 있는 알', minLevel: 1, minXp: 0 },
  { stage: 1, name: '아기', desc: '막 태어난 아기 치즈냥이', minLevel: 1, minXp: HATCH_XP },
  { stage: 2, name: '어린이', desc: '호기심 가득한 꼬마 냥이', minLevel: 5, minXp: levelStartXp(5) },
  { stage: 3, name: '청소년', desc: '함께 자란 씩씩한 청소년 냥이', minLevel: 10, minXp: levelStartXp(10) },
];

function safeXp(v: number): number {
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

export function isPetStage(v: unknown): v is PetStage {
  return v === 0 || v === 1 || v === 2 || v === 3;
}

// ---------------------------------------------------------------- growth

export function stageFor(totalXp: number): PetStage {
  const xp = safeXp(totalXp);
  let s: PetStage = 0;
  for (const st of STAGES) if (xp >= st.minXp) s = st.stage;
  return s;
}

/**
 * Egg cracks 0-3, one per EGG_CRACK_XP (0-4 → 0, 5-9 → 1, 10-14 → 2, 15+ → 3). Outside a session an
 * egg has less than HATCH_XP, so it shows 0 or 1; on the session screen pass totalXp + liveXp(…):
 * the egg keeps cracking during the lesson and the hatching itself is left to the result screen.
 */
export function eggCrackFor(totalXp: number): EggCrack {
  return Math.min(3, Math.floor(safeXp(totalXp) / EGG_CRACK_XP)) as EggCrack;
}

export interface NextEvolution {
  /** the stage it grows into (1 = hatching) */
  stage: PetStage;
  name: string;
  /** gamify level at which it happens (1 for hatching) */
  level: number;
  /** total XP needed */
  xp: number;
  /** XP still to earn */
  xpLeft: number;
  /** 0..1 from the current stage's start to the next stage */
  progress: number;
  /** study days left at `xpPerDay` (only when a pace was given) */
  days?: number;
}

/** The next growth step, or null at the final stage (청소년). `xpPerDay` (e.g. the daily goal) adds a days estimate. */
export function nextEvolution(totalXp: number, xpPerDay?: number): NextEvolution | null {
  const xp = safeXp(totalXp);
  const cur = stageFor(xp);
  if (cur >= FINAL_STAGE) return null;
  const next = STAGES[cur + 1];
  const from = STAGES[cur].minXp;
  const xpLeft = Math.max(0, next.minXp - xp);
  const span = next.minXp - from;
  const out: NextEvolution = {
    stage: next.stage,
    name: next.name,
    level: next.minLevel,
    xp: next.minXp,
    xpLeft,
    progress: span > 0 ? Math.min(1, Math.max(0, (xp - from) / span)) : 1,
  };
  if (xpPerDay !== undefined && Number.isFinite(xpPerDay) && xpPerDay > 0) out.days = Math.ceil(xpLeft / xpPerDay);
  return out;
}

/** Study days from `fromXp` until `stage` at a steady `xpPerDay` (0 when already there). */
export function daysToStage(stage: PetStage, xpPerDay: number, fromXp = 0): number {
  if (!(xpPerDay > 0)) return Infinity;
  return Math.max(0, Math.ceil((STAGES[stage].minXp - safeXp(fromXp)) / xpPerDay));
}

export interface PetLevelInfo {
  /** gamify levelFor fields */
  level: number;
  into: number;
  need: number;
  title: string;
  /** 0..1 within the current level */
  progress: number;
  stage: PetStage;
  stageName: string;
  eggCrack: EggCrack;
  /** the final stage (청소년) is reached: next is null */
  final: boolean;
  next: NextEvolution | null;
}

export function levelInfo(totalXp: number, xpPerDay?: number): PetLevelInfo {
  const xp = safeXp(totalXp);
  const l = levelFor(xp);
  const stage = stageFor(xp);
  return {
    level: l.level,
    into: l.into,
    need: l.need,
    title: l.title,
    progress: l.need > 0 ? Math.min(1, Math.max(0, l.into / l.need)) : 1,
    stage,
    stageName: STAGES[stage].name,
    eggCrack: eggCrackFor(xp),
    final: stage >= FINAL_STAGE,
    next: nextEvolution(xp, xpPerDay),
  };
}

export type GrowthStep =
  | { kind: 'hatch'; stage: PetStage }
  | { kind: 'evolve'; stage: PetStage; name: string }
  | { kind: 'level'; level: number; gained: number };

export interface GrowthEvents {
  /** the egg hatched */
  hatched: boolean;
  /** grew into this stage beyond 아기 (only the last one when several were passed at once) */
  evolvedTo?: PetStage;
  levelsGained: number;
  /** level and stage after */
  level: number;
  stage: PetStage;
  /** celebrations in play order: hatch → evolve → level-up (an evolution always comes with a level-up) */
  steps: GrowthStep[];
}

function growth(fromStage: PetStage, fromLevel: number | null, afterXp: number): GrowthEvents {
  const xp = safeXp(afterXp);
  const stage = stageFor(xp);
  const level = levelFor(xp).level;
  const hatched = fromStage === 0 && stage >= 1;
  const evolvedTo = stage >= 2 && stage > Math.max(fromStage, 1) ? stage : undefined;
  const levelsGained = fromLevel === null ? 0 : Math.max(0, level - fromLevel);
  const steps: GrowthStep[] = [];
  if (hatched) steps.push({ kind: 'hatch', stage: 1 });
  if (evolvedTo !== undefined) steps.push({ kind: 'evolve', stage: evolvedTo, name: STAGES[evolvedTo].name });
  if (levelsGained > 0) steps.push({ kind: 'level', level, gained: levelsGained });
  return { hatched, ...(evolvedTo !== undefined ? { evolvedTo } : {}), levelsGained, level, stage, steps };
}

/**
 * What a result screen celebrates after XP went from beforeXp to afterXp (stats.totalXp before / after).
 * Level-ups keep coming after the final stage.
 */
export function growthEvents(beforeXp: number, afterXp: number): GrowthEvents {
  const before = safeXp(beforeXp);
  const after = Math.max(before, safeXp(afterXp)); // XP never goes down; an import that lowers it celebrates nothing
  return growth(stageFor(before), levelFor(before).level, after);
}

/**
 * Hatch / evolution celebrations not shown yet (XP from a Claude check-in, an imported backup, the app
 * closed before the result screen, or the first visit after this feature shipped). No level steps.
 * No pet record yet = nothing seen (stage 0).
 */
export function pendingGrowth(pet: PetState | undefined, totalXp: number): GrowthEvents {
  const seen = seenStageOf(pet);
  const g = growth(seen, null, totalXp);
  return g.stage > seen ? g : { hatched: false, levelsGained: 0, level: g.level, stage: g.stage, steps: [] };
}

/** Highest celebrated stage (a record with only hatchedAt counts as 1; no record = 0). */
function seenStageOf(pet: PetState | undefined): PetStage {
  return pet?.seenStage ?? (pet?.hatchedAt !== undefined ? 1 : 0);
}

/** Records that the celebrations up to `stage` were shown (same object when nothing changes). */
export function markGrowthSeen(pet: PetState, stage: PetStage, now: number = Date.now()): PetState {
  const prev = seenStageOf(pet);
  const seen = Math.min(FINAL_STAGE, Math.max(prev, stage)) as PetStage;
  const hatchedAt = pet.hatchedAt ?? (seen >= 1 ? now : undefined);
  if (seen === prev && hatchedAt === pet.hatchedAt) return pet;
  return { ...pet, seenStage: seen, ...(hatchedAt !== undefined ? { hatchedAt } : {}) };
}

/** Korean copy for one celebration step, e.g. "치즈가 어린이 치즈냥이로 자랐어요!". */
export function growthMessage(step: GrowthStep, name?: string): string {
  if (step.kind === 'hatch') return '알이 깨어났어요! 아기 치즈냥이가 태어났어요.';
  if (step.kind === 'level') return `레벨 ${step.level} 달성!`;
  const n = clampPetName(name);
  const grew = `${n}${josa(n, '이/가')} ${step.name} 치즈냥이로 자랐어요!`;
  return step.stage >= FINAL_STAGE ? `${grew} 함께 여기까지 왔어요.` : grew;
}

// ---------------------------------------------------------------- XP per answer (= finish.ts sessionXp)

/** The Outcome fields that decide its XP. */
export type XpOutcome = Pick<Outcome, 'key' | 'correct' | 'format' | 'mismatched'>;

function oneXp(o: XpOutcome, seen: ReadonlySet<string>): number {
  if (!o.correct) return 0;
  return seen.has(o.key) || o.mismatched ? XP.redrill : (XP.format[o.format] ?? 0);
}

/**
 * XP of one graded answer, exactly as engine/finish.ts sessionXp counts it: the first outcome of a
 * step key earns XP.format[format] when right the first time (recog 1 · guided 2 · recall 3 ·
 * speak 3); a later correct outcome of the same key (re-drill) and a match pair found only after a
 * mismatch earn XP.redrill; wrong answers earn 0. Checkpoints pay a lump sum at the end instead
 * (every answer 0). `earlier` = this session's outcomes before it (resumed ones included).
 */
export function answerXp(outcome: XpOutcome, earlier: readonly XpOutcome[], sessionType: SessionType): number {
  if (sessionType === 'checkpoint') return 0;
  return oneXp(outcome, new Set(earlier.map((o) => o.key)));
}

/** XP of several outcomes added at once (a match board = one outcome per pair). */
export function answersXp(added: readonly XpOutcome[], earlier: readonly XpOutcome[], sessionType: SessionType): number {
  if (sessionType === 'checkpoint') return 0;
  const seen = new Set(earlier.map((o) => o.key));
  let xp = 0;
  for (const o of added) {
    xp += oneXp(o, seen);
    seen.add(o.key);
  }
  return xp;
}

/**
 * Running session XP so far = sessionXp without the end bonuses (lesson +10, perfect +5, review round
 * +5; checkpoints: everything comes at the end). Live egg cracks: eggCrackFor(totalXp + liveXp(…)).
 */
export function liveXp(outcomes: readonly XpOutcome[], sessionType: SessionType): number {
  return answersXp(outcomes, [], sessionType);
}

// ---------------------------------------------------------------- mood & reactions

/** sleepy = nothing studied yet today (no XP, no session); happy = today's goal reached; normal otherwise. */
export function moodFor(today: DayStats | undefined, goalXp: number): PetMood {
  const xp = today?.xp ? dayXp(today) : 0;
  const studied = xp > 0 || (today?.sessions ?? 0) > 0 || (today?.ai ?? 0) > 0;
  if (!studied) return 'sleepy';
  return xp >= Math.max(1, goalXp) ? 'happy' : 'normal';
}

export function moodExpression(mood: PetMood): PetExpression {
  return mood === 'sleepy' ? 'sleepy' : mood === 'happy' ? 'happy' : 'normal';
}

/** Reaction to one graded answer in a session (PixelPet expression + motion). */
export function answerReaction(correct: boolean): { expression: PetExpression; motion: 'cheer' | 'shake' } {
  return correct ? { expression: 'happy', motion: 'cheer' } : { expression: 'sad', motion: 'shake' };
}

// ---------------------------------------------------------------- name

let segmenter: Intl.Segmenter | null | undefined;

/** User-perceived characters (Hangul syllables, emoji with modifiers …). */
function graphemes(s: string): string[] {
  if (segmenter === undefined) segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('ko', { granularity: 'grapheme' }) : null;
  return segmenter ? Array.from(segmenter.segment(s), (x) => x.segment) : Array.from(s);
}

// control characters, zero-width space/non-joiner, direction marks and overrides, BOM (ZWJ kept for emoji)
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

/** NFC, invisible characters removed, whitespace collapsed, trimmed. */
export function normalizePetName(raw: string): string {
  return String(raw ?? '')
    .normalize('NFC')
    .replace(INVISIBLE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export type NameCheck = { ok: true; name: string } | { ok: false; error: string };

/** 1-8 characters after trimming. */
export function validatePetName(raw: string): NameCheck {
  const name = normalizePetName(raw);
  const n = graphemes(name).length;
  if (n === 0) return { ok: false, error: '이름을 한 글자 이상 써 주세요.' };
  if (n > PET_NAME_MAX) return { ok: false, error: `이름은 ${PET_NAME_MAX}자까지 쓸 수 있어요.` };
  return { ok: true, name };
}

/** A usable name from anything: normalized, cut to 8 characters, 치즈 when empty. */
export function clampPetName(raw: string | undefined): string {
  const name = normalizePetName(raw ?? '');
  return name ? graphemes(name).slice(0, PET_NAME_MAX).join('').trim() : DEFAULT_PET_NAME;
}

export function newPet(name: string = DEFAULT_PET_NAME, now: number = Date.now()): PetState {
  return { name: clampPetName(name), createdAt: now };
}

/**
 * For migrate() / backups: a well-formed PetState, or undefined when absent or not an object.
 * A seenStage beyond the final stage (an earlier six-stage draft) counts as the final stage.
 */
export function sanitizePet(v: unknown, now: number = Date.now()): PetState | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
  const pet: PetState = { name: clampPetName(typeof o.name === 'string' ? o.name : ''), createdAt: num(o.createdAt) ?? now };
  const hatchedAt = num(o.hatchedAt);
  if (hatchedAt !== undefined) pet.hatchedAt = hatchedAt;
  const seen = num(o.seenStage);
  if (seen !== undefined && seen >= 0) pet.seenStage = Math.min(FINAL_STAGE, Math.floor(seen)) as PetStage;
  return pet;
}

/** Accessible name for PixelPet's title, e.g. "치즈 · 아기 치즈냥이 · 졸려요". */
export function petLabel(name: string | undefined, stage: PetStage, mood?: PetMood): string {
  if (stage === 0) return '치즈냥이 알';
  const m = mood === 'sleepy' ? ' · 졸려요' : mood === 'happy' ? ' · 기분 최고' : '';
  return `${clampPetName(name)} · ${STAGES[stage].name} 치즈냥이${m}`;
}

// ---------------------------------------------------------------- Korean particles

export type JosaPair = '은/는' | '이/가' | '을/를' | '과/와' | '이랑/랑' | '아/야';

/** Final consonant of the last character: true / false, or null when unknown (emoji, symbols). */
function hasBatchim(word: string): boolean | null {
  const ch = Array.from(word.trim()).pop();
  if (!ch) return null;
  const c = ch.codePointAt(0) ?? 0;
  if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 !== 0;
  if (/[0-9]/.test(ch)) return '013678'.includes(ch); // 영 일 삼 육 칠 팔 | 이 사 오 구
  if (/[a-z]/i.test(ch)) return /[lmn]/i.test(ch); // Tom, Bill, Ann … (heuristic)
  if (ch === 'ん' || ch === 'ン') return true;
  if (/[\u3041-\u30ff]/.test(ch)) return false; // other kana end in a vowel
  return null;
}

/** The particle that fits after `word`, e.g. josa('치즈', '은/는') → '는'; unknown endings → '은(는)'. */
export function josa(word: string, pair: JosaPair): string {
  const [withB, withoutB] = pair.split('/');
  const b = hasBatchim(word);
  if (b === true) return withB;
  if (b === false) return withoutB;
  return pair === '이랑/랑' ? '(이)랑' : `${withB}(${withoutB})`;
}

// ---------------------------------------------------------------- speech-bubble lines

export type PetSituation = 'egg' | 'egg-crack' | 'egg-ready' | 'sleepy' | 'returning' | 'normal' | 'happy';

export interface PetLineCtx {
  mood: PetMood;
  stage: PetStage;
  /** default 치즈 */
  name?: string;
  /** default 'default' */
  skin?: Skin;
  /** default Date.now(); the line changes at most once per study day (and with the situation) */
  now?: number;
  /** stats.streak: "보고 싶었어요" after a break; the streak count on good days */
  streak?: Pick<Streak, 'current' | 'lastDay'> | null;
  /** egg only (eggCrackFor): more excitement as it nears hatching */
  eggCrack?: EggCrack;
}

type Pool = readonly string[];
interface SkinPools {
  egg: Pool;
  eggCrack: Pool;
  eggReady: Pool;
  sleepy: Pool;
  returning: Pool;
  normal: Pool;
  happy: Pool;
}

// Tokens: {n} name · {n은} {n이} {n을} {n과} {n이랑} name + fitting particle · {k} streak days.
// Egg lines are narration (the egg cannot talk); the cat speaks 해요체. Never guilt, never pressure.
const LINES: Record<Skin, SkinPools> = {
  default: {
    egg: ['따뜻한 알이에요. 문제를 풀면 알이 조금씩 자라요.', '알 속에서 누군가 기다리고 있어요.', '첫 레슨을 마치면 알이 깨어날 거예요.'],
    eggCrack: ['톡톡… 안에서 뭔가 움직여요.', '알에 작은 금이 갔어요!', '따뜻한 기운이 느껴져요. 조금만 더 해 볼까요?'],
    eggReady: ['곧 태어날 것 같아요!', '콩콩! 알이 들썩들썩해요.', '레슨을 마치면 곧 만날 수 있어요.'],
    sleepy: ['하암… 오늘은 언제 같이 공부해요?', '{n은} 준비됐어요. 한 문제만 같이 풀어요!', '꾸벅꾸벅… 문제 하나 풀면 잠이 깰 것 같아요.'],
    returning: ['보고 싶었어요!', '다시 만나서 정말 기뻐요. 천천히 시작해요.', '오랜만이에요! 오늘은 가볍게 하나만 해 볼까요?'],
    normal: ['좋아요, 그 기세예요!', '{n이} 쑥쑥 자라고 있어요.', '오늘도 같이 공부해서 좋아요.'],
    happy: ['오늘 목표 달성! 정말 멋져요!', '기분이 좋아서 골골송이 절로 나와요.', '오늘도 해냈어요. 내일 또 만나요!'],
  },
  christmas: {
    egg: ['트리 아래에 따뜻한 알이 놓여 있어요.', '선물 상자 같은 알이에요. 문제를 풀면 자라요.', '첫 레슨을 마치면 알이 깨어날 거예요.'],
    eggCrack: ['톡톡… 종소리에 알이 움찔해요.', '알에 작은 금이 갔어요! 조금만 더요.', '눈송이처럼 살며시 알이 흔들려요.'],
    eggReady: ['곧 태어날 것 같아요! 크리스마스 선물처럼요.', '콩콩! 알이 신나게 흔들려요.', '레슨을 마치면 곧 만날 수 있어요.'],
    sleepy: ['하암… 산타 모자가 자꾸 흘러내려요. 같이 공부할래요?', '눈 오는 날엔 따뜻하게 한 문제 어때요?', '트리 옆에서 기다리고 있을게요.'],
    returning: ['보고 싶었어요! 같이 크리스마스 기분 내요.', '다시 와 준 게 최고의 선물이에요!', '오랜만이에요! 따뜻한 코코아처럼 천천히 시작해요.'],
    normal: ['산타 모자 쓰고 응원하고 있어요!', '실력이 눈처럼 소복소복 쌓여요.', '{n이} 루돌프보다 빨리 자라고 있어요.'],
    happy: ['오늘 목표 달성! 최고의 크리스마스 선물이에요.', '기분 최고! 트리보다 반짝반짝해요.', '징글벨~ 오늘 공부도 끝! 수고했어요.'],
  },
};

/** One extra line per stage and mood (both skins): 아기 babbles, 어린이 is curious, 청소년 (final) looks back. */
const STAGE_FLAVOR: Record<Exclude<PetStage, 0>, Record<PetMood, string>> = {
  1: { sleepy: '냐아… 아직 눈이 잘 안 떠져요.', normal: '냐아! 배우는 게 재밌어요.', happy: '냐아아! 신나요!' },
  2: { sleepy: '하품 한 번 하고… 같이 시작해 볼까요?', normal: '배울수록 궁금한 게 많아져요!', happy: '오늘 배운 거 자랑하고 싶어요!' },
  3: { sleepy: '알 때부터 늘 함께였죠. 오늘도 같이 해요.', normal: '알이었던 제가 이만큼 컸어요. 함께해 줘서 고마워요.', happy: '함께라서 여기까지 왔어요. 오늘도 멋졌어요!' },
};

/** Special dates (KST calendar date), both skins: before studying today / after. */
const HOLIDAY_LINES: Record<Holiday, { egg: string; before: Pool; after: Pool }> = {
  'christmas-eve': {
    egg: '크리스마스 이브예요. 알도 두근두근 설레요.',
    before: ['크리스마스 이브예요! 한 문제 풀고 파티해요.', '오늘 밤엔 산타가 올까요? 같이 공부하며 기다려요.'],
    after: ['이브에도 공부했어요! 산타가 꼭 들를 거예요.', '멋진 크리스마스 이브 보내세요!'],
  },
  christmas: {
    egg: '메리 크리스마스! 알이 반짝반짝 빛나요.',
    before: ['메리 크리스마스! 오늘도 한 문제 같이 해요.', '메리 크리스마스! 선물 같은 하루 보내요.'],
    after: ['메리 크리스마스! 오늘 공부는 스스로에게 주는 선물이에요.', '크리스마스에도 해냈어요. 최고예요!'],
  },
  'new-years-eve': {
    egg: '올해 마지막 날, 알도 새해를 기다려요.',
    before: ['올해 마지막 날이에요. 한 해 동안 고마웠어요!', '올해 마지막 공부, 같이 마무리해요.'],
    after: ['올해도 정말 수고 많았어요!', '멋진 한 해였어요. 내년에도 함께해요!'],
  },
  'new-year': {
    egg: '새해 복 많이 받으세요! 알도 새해를 맞았어요.',
    before: ['새해 복 많이 받으세요! 올해 첫 공부 같이 해요.', '새해에도 잘 부탁해요!'],
    after: ['새해 첫 공부 완료! 멋진 출발이에요.', '올해도 함께 쑥쑥 자라요!'],
  },
};

const STREAK_LINE = '벌써 {k}일 연속이에요!';
/** The streak line shows from this many days (studied today). */
const STREAK_LINE_MIN = 3;

const PARTICLE: Record<string, JosaPair> = { 은: '은/는', 이: '이/가', 을: '을/를', 과: '과/와', 이랑: '이랑/랑' };

function fill(t: string, name: string, k: number): string {
  return t.replace(/\{n(이랑|은|이|을|과)?\}/g, (_m, j: string | undefined) => (j ? name + josa(name, PARTICLE[j]) : name)).replace(/\{k\}/g, String(k));
}

/** Days since the last study day (0 when never studied or studied today). */
function daysAway(streak: PetLineCtx['streak'], today: DayKey): number {
  return streak?.lastDay ? Math.max(0, diffDays(streak.lastDay, today)) : 0;
}

export function petSituation(ctx: PetLineCtx): PetSituation {
  if (ctx.stage === 0) {
    const c = ctx.eggCrack ?? 0;
    return c >= 3 ? 'egg-ready' : c >= 1 ? 'egg-crack' : 'egg';
  }
  if (ctx.mood === 'sleepy') return daysAway(ctx.streak, dayKey(ctx.now ?? Date.now())) >= RETURN_AFTER_DAYS ? 'returning' : 'sleepy';
  return ctx.mood === 'happy' ? 'happy' : 'normal';
}

/** 2-4 short lines for the current situation (special dates, skin, stage, streak), name filled in. */
export function petLines(ctx: PetLineCtx): string[] {
  const now = ctx.now ?? Date.now();
  const today = dayKey(now);
  const name = clampPetName(ctx.name);
  const P = LINES[ctx.skin === 'christmas' ? 'christmas' : 'default'];
  const sit = petSituation({ ...ctx, now });
  const holiday = holidayOf(now);
  const k = ctx.streak?.current ?? 0;
  let lines: string[];
  if (sit === 'egg' || sit === 'egg-crack' || sit === 'egg-ready') {
    const pool = sit === 'egg' ? P.egg : sit === 'egg-crack' ? P.eggCrack : P.eggReady;
    lines = holiday ? [HOLIDAY_LINES[holiday].egg, ...pool.slice(0, 2)] : [...pool];
  } else if (sit === 'returning') {
    lines = holiday ? [P.returning[0], ...HOLIDAY_LINES[holiday].before] : [...P.returning];
  } else {
    const h = holiday ? HOLIDAY_LINES[holiday] : null;
    lines = h ? [...(sit === 'sleepy' ? h.before : h.after)] : [...P[sit]];
    if (h && sit === 'happy') lines.push(P.happy[0]); // "오늘 목표 달성! …" on holidays too
    const studied = sit !== 'sleepy';
    const streakLine = studied && ctx.streak?.lastDay === today && k >= STREAK_LINE_MIN ? STREAK_LINE : null;
    const flavor = isPetStage(ctx.stage) && ctx.stage > 0 ? STAGE_FLAVOR[ctx.stage as Exclude<PetStage, 0>][ctx.mood] : undefined;
    const extra = streakLine ?? flavor;
    if (extra) lines.push(extra);
  }
  return lines.map((t) => fill(t, name, k));
}

/** FNV-1a: a stable index from the study day, without Math.random in render paths. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * One line, fixed for the study day and situation (re-renders never flicker). `seed` (e.g. taps on the
 * cat) steps through the other lines in order.
 */
export function petLine(ctx: PetLineCtx, seed = 0): string {
  const now = ctx.now ?? Date.now();
  const lines = petLines({ ...ctx, now });
  const holiday = holidayOf(now) ?? '';
  const base = hash(`${dayKey(now)}|${petSituation({ ...ctx, now })}|${ctx.skin ?? 'default'}|${holiday}`);
  const step = Number.isFinite(seed) ? Math.abs(Math.floor(seed)) : 0;
  return lines[(base + step) % lines.length];
}
