import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { DeckSet, KanaContent, UnitContent } from '../types/content';
import type { DayStats } from '../types/state';
import type { Format } from '../lib/srs';
import { emptyDay, levelFor, TIERS, XP } from '../lib/gamify';
import { addDays, dayKey } from '../lib/dates';
import { buildDeck, buildKanaLesson, buildLesson, buildSpeaking, retryOf } from '../engine/build';
import { finishSession, firstAttempts, rightFirstTime, sessionXp } from '../engine/finish';
import { isGraded, type GradedStep, type Outcome, type Session, type SessionType, type SpeakStep, type TypeStep } from '../engine/types';
import { matchOutcomes, stepOutcome } from '../session/outcome';
import { MAX_REDRILLS, queueEntry, withRedrill } from '../session/queue';
import type { StepResult } from '../session/types';
import { initialState, useStore } from '../state/store';
import {
  answerReaction,
  answersXp,
  answerXp,
  clampPetName,
  daysToStage,
  DEFAULT_PET_NAME,
  EGG_CRACK_XP,
  eggCrackFor,
  FINAL_STAGE,
  growthEvents,
  growthMessage,
  HATCH_XP,
  isPetStage,
  josa,
  levelInfo,
  levelStartXp,
  liveXp,
  markGrowthSeen,
  moodExpression,
  moodFor,
  newPet,
  nextEvolution,
  pendingGrowth,
  petLabel,
  petLine,
  petLines,
  petSituation,
  RETURN_AFTER_DAYS,
  sanitizePet,
  STAGES,
  stageFor,
  validatePetName,
  type EggCrack,
  type GrowthStep,
  type PetLineCtx,
  type PetMood,
  type PetStage,
} from './pet';

// Timestamps carry an explicit +09:00 offset (also run with TZ=UTC and TZ=America/Los_Angeles).
const T = (iso: string) => Date.parse(iso);
const read = <X>(p: string): X => JSON.parse(fs.readFileSync(path.resolve(process.cwd(), p), 'utf8')) as X;

const kana = read<KanaContent>('src/content/ja/kana.json');
const firstHiragana = kana.lessons.find((l) => l.script === 'hiragana')!;
const fixture = read<UnitContent>('docs/examples/units/ja-u00.json');
const toeic = read<DeckSet>('src/content/en/deck/en-t01.json');

/** Session types that pay the completion bonus (engine/finish.ts LESSONISH). */
const LESSONISH: SessionType[] = ['lesson', 'story', 'kana', 'unitReview', 'deck'];
const STAGE_LIST: PetStage[] = [0, 1, 2, 3];
/** The growth line ends at 청소년: no adult / master stage anywhere. */
const REMOVED_STAGES = /어른|마스터/;

/** Deterministic PRNG for wrong-answer patterns. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Wrong-answer plan: (graded step, how many times this key was answered before) → wrong? */
type WrongPlan = (step: GradedStep, nth: number) => boolean;

/**
 * Plays a session like SessionRunner does (submit / matchDone): stepOutcome per answer, match boards as
 * one outcome per pair, re-drills via withRedrill(retryOf(step)) up to MAX_REDRILLS — and records the
 * XP answerXp / answersXp report at each answer.
 */
function play(session: Session, wrong: WrongPlan): { outcomes: Outcome[]; perAnswer: number[]; cuts: number[] } {
  let queue = session.steps.map((s) => queueEntry(s));
  const outcomes: Outcome[] = [];
  const perAnswer: number[] = [];
  const cuts: number[] = [];
  const retries = new Map<string, number>();
  for (let i = 0; i < queue.length; i++) {
    const e = queue[i];
    const step = e.step;
    if (!isGraded(step)) continue;
    if (step.kind === 'match') {
      const added = matchOutcomes(
        step,
        step.pairs.map((p, j) => ({ id: p.id, left: p.left, right: p.right, mismatched: wrong(step, j) })),
        e.redrill,
      );
      perAnswer.push(answersXp(added, outcomes, session.type));
      outcomes.push(...added);
      cuts.push(outcomes.length);
      continue;
    }
    const nth = outcomes.filter((o) => o.key === step.key).length;
    const correct = !wrong(step, nth);
    const r: StepResult = { correct, given: correct ? 'ok' : 'nope', expected: 'ok', selfGrade: step.kind === 'speak' ? (correct ? 3 : 1) : undefined };
    const o = stepOutcome(step, r, { redrill: e.redrill, rtMs: 2500, plays: 1 });
    perAnswer.push(answerXp(o, outcomes, session.type));
    outcomes.push(o);
    cuts.push(outcomes.length);
    if (!correct && session.type !== 'checkpoint' && session.retryWrong) {
      const n = retries.get(step.key) ?? 0;
      if (n < MAX_REDRILLS) {
        retries.set(step.key, n + 1);
        queue = withRedrill(queue, i, retryOf(step), n);
      }
    }
  }
  return { outcomes, perAnswer, cuts };
}

const allRight: WrongPlan = () => false;
const everyFirstTryWrong: WrongPlan = (_s, nth) => nth === 0;
const alwaysWrong: WrongPlan = () => true;
function someWrong(seed: number, p: number): WrongPlan {
  const r = rng(seed);
  return () => r() < p;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** finish.ts: at least 3 graded steps, every first attempt right the first time (a mismatched match pair is not). */
const perfectOf = (outcomes: Outcome[]) => {
  const f = firstAttempts(outcomes);
  return f.length >= 3 && f.every(rightFirstTime);
};

const ctx = { koPron: true, speaking: true };

// ---------------------------------------------------------------- stages & levels

describe('stages follow the gamify levels', () => {
  it('levelStartXp is exactly where levelFor changes level', () => {
    for (let n = 2; n <= 99; n++) {
      expect(levelFor(levelStartXp(n)).level).toBe(n);
      expect(levelFor(levelStartXp(n) - 1).level).toBe(n - 1);
    }
    expect(levelStartXp(1)).toBe(0);
  });

  it('알 → 아기 → 어린이 → 청소년 (final): names and minimum levels', () => {
    expect(STAGES.map((s) => [s.stage, s.name, s.minLevel])).toEqual([
      [0, '알', 1],
      [1, '아기', 1],
      [2, '어린이', 5],
      [3, '청소년', 10],
    ]);
    expect(STAGES.map((s) => s.minXp)).toEqual([0, HATCH_XP, 1000, 4500]);
    expect(FINAL_STAGE).toBe(3);
    expect(STAGES.at(-1)?.stage).toBe(FINAL_STAGE);
    for (const s of STAGES) expect(`${s.name} ${s.desc}`).not.toMatch(REMOVED_STAGES);
    expect([0, 1, 2, 3, 4, 5, -1, '1', null].map(isPetStage)).toEqual([true, true, true, true, false, false, false, false, false]);
  });

  it('every threshold, both sides', () => {
    const cases: [number, PetStage][] = [
      [0, 0],
      [HATCH_XP - 1, 0],
      [HATCH_XP, 1],
      [999, 1],
      [1000, 2],
      [4499, 2],
      [4500, 3],
      [1e7, 3],
      [-5, 0],
      [Number.NaN, 0],
    ];
    for (const [xp, stage] of cases) expect(stageFor(xp), `xp ${xp}`).toBe(stage);
  });

  it('agrees with the level ranges 아기 1-4 / 어린이 5-9 / 청소년 10+ everywhere', () => {
    for (let xp = HATCH_XP; xp <= 60000; xp += 7) {
      const { level } = levelFor(xp);
      const expected = level >= 10 ? 3 : level >= 5 ? 2 : 1;
      expect(stageFor(xp), `xp ${xp}`).toBe(expected);
    }
  });

  it('egg cracks: one per EGG_CRACK_XP, 0-3; an egg outside a session shows at most one', () => {
    expect(EGG_CRACK_XP).toBe(5);
    expect(Array.from({ length: 21 }, (_, xp) => eggCrackFor(xp))).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3]);
    expect(eggCrackFor(1e6)).toBe(3);
    expect(eggCrackFor(Number.NaN)).toBe(0);
    expect(eggCrackFor(-3)).toBe(0);
    expect(eggCrackFor(HATCH_XP - 1)).toBeLessThanOrEqual(1);
  });

  it('pacing: days per stage at each daily goal (60 / 120 / 180 / 280 XP)', () => {
    const paces = Object.values(TIERS).map((t) => t.xp);
    expect(paces).toEqual([60, 120, 180, 280]);
    const table = paces.map((r) => STAGES.map((s) => daysToStage(s.stage, r)));
    expect(table).toEqual([
      [0, 1, 17, 75],
      [0, 1, 9, 38],
      [0, 1, 6, 25],
      [0, 1, 4, 17],
    ]);
    // 꾸준히: the first evolution in about a week (day 9 at exactly 120, day 8 at a usual 135 with the
    // both-languages bonus), the final form after five to six weeks
    expect(daysToStage(2, 120)).toBeGreaterThanOrEqual(7);
    expect(daysToStage(2, 120)).toBeLessThanOrEqual(9);
    expect(daysToStage(2, 135)).toBe(8);
    expect(daysToStage(3, 120)).toBeGreaterThanOrEqual(35);
    expect(daysToStage(3, 120)).toBeLessThanOrEqual(42);
    expect(daysToStage(3, 135)).toBe(34);
    expect(daysToStage(2, 120, 1500)).toBe(0);
    expect(daysToStage(3, 0)).toBe(Infinity);
  });

  it('nextEvolution and levelInfo; nothing after the final stage', () => {
    expect(nextEvolution(0)).toEqual({ stage: 1, name: '아기', level: 1, xp: HATCH_XP, xpLeft: HATCH_XP, progress: 0 });
    expect(nextEvolution(HATCH_XP / 2)?.progress).toBe(0.5);
    expect(nextEvolution(HATCH_XP)).toMatchObject({ stage: 2, name: '어린이', level: 5, xp: 1000, xpLeft: 1000 - HATCH_XP, progress: 0 });
    expect(nextEvolution(HATCH_XP, 120)?.days).toBe(Math.ceil((1000 - HATCH_XP) / 120));
    expect(nextEvolution(2000, 0)?.days).toBeUndefined();
    expect(nextEvolution(4499)).toMatchObject({ stage: 3, name: '청소년', level: 10, xp: 4500, xpLeft: 1 });
    expect(nextEvolution(4500)).toBeNull();
    expect(nextEvolution(1e7, 120)).toBeNull();
    const info = levelInfo(1100, 120);
    expect(info).toMatchObject({ level: 5, stage: 2, stageName: '어린이', eggCrack: 3, final: false });
    expect(info.next).toMatchObject({ stage: 3, xp: 4500, days: Math.ceil((4500 - 1100) / 120) });
    expect(info.progress).toBeCloseTo(100 / 500);
    expect(levelInfo(0)).toMatchObject({ level: 1, stage: 0, eggCrack: 0, stageName: '알', final: false });
    expect(levelInfo(5000, 120)).toMatchObject({ level: 10, stage: 3, stageName: '청소년', final: true, next: null });
  });
});

// ---------------------------------------------------------------- growth events

describe('growthEvents', () => {
  it('hatches the egg', () => {
    expect(growthEvents(0, 38)).toEqual({ hatched: true, levelsGained: 0, level: 1, stage: 1, steps: [{ kind: 'hatch', stage: 1 }] });
    expect(growthEvents(HATCH_XP - 1, HATCH_XP).hatched).toBe(true);
    expect(growthEvents(HATCH_XP, HATCH_XP + 30).hatched).toBe(false);
  });

  it('evolves exactly at every stage threshold, with its level-up after it', () => {
    for (const s of STAGES.filter((x) => x.stage >= 2)) {
      const g = growthEvents(s.minXp - 1, s.minXp);
      expect(g.evolvedTo).toBe(s.stage);
      expect(g.stage).toBe(s.stage);
      expect(g.hatched).toBe(false);
      expect(g.levelsGained).toBe(1);
      expect(g.steps).toEqual([
        { kind: 'evolve', stage: s.stage, name: s.name },
        { kind: 'level', level: s.minLevel, gained: 1 },
      ]);
      expect(growthEvents(s.minXp - 40, s.minXp - 1).evolvedTo).toBeUndefined();
    }
  });

  it('level-ups without evolution, several stages at once, never backwards', () => {
    expect(growthEvents(90, 110)).toEqual({ hatched: false, levelsGained: 1, level: 2, stage: 1, steps: [{ kind: 'level', level: 2, gained: 1 }] });
    const jump = growthEvents(0, 4500);
    expect(jump).toMatchObject({ hatched: true, evolvedTo: 3, levelsGained: 9, level: 10, stage: 3 });
    expect(jump.steps.map((s) => s.kind)).toEqual(['hatch', 'evolve', 'level']);
    const down = growthEvents(1200, 900);
    expect(down).toMatchObject({ hatched: false, levelsGained: 0, stage: 2, steps: [] });
    expect(down.evolvedTo).toBeUndefined();
    expect(growthEvents(300, 300).steps).toEqual([]);
    expect(growthEvents(Number.NaN, 50).hatched).toBe(true);
  });

  it('after the final stage, level-ups keep coming (no more evolutions)', () => {
    expect(growthEvents(4500, 5600)).toEqual({ hatched: false, levelsGained: 1, level: 11, stage: 3, steps: [{ kind: 'level', level: 11, gained: 1 }] });
    expect(growthEvents(20000, 30000)).toEqual({ hatched: false, levelsGained: 5, level: 25, stage: 3, steps: [{ kind: 'level', level: 25, gained: 5 }] });
    for (let xp = 4500; xp < 60000; xp += 333) expect(growthEvents(xp, xp + 333).evolvedTo).toBeUndefined();
  });

  it('pendingGrowth replays only celebrations not seen yet; markGrowthSeen records them', () => {
    expect(pendingGrowth(undefined, 0).steps).toEqual([]);
    expect(pendingGrowth(undefined, HATCH_XP).steps).toEqual([{ kind: 'hatch', stage: 1 }]);
    expect(pendingGrowth(undefined, 4500)).toMatchObject({ hatched: true, evolvedTo: 3, levelsGained: 0 });
    const pet = newPet('치즈', 1000);
    expect(pendingGrowth(pet, 1200).steps.map((s) => s.kind)).toEqual(['hatch', 'evolve']);
    const seen = markGrowthSeen(pet, stageFor(1200), 2000);
    expect(seen).toEqual({ name: '치즈', createdAt: 1000, hatchedAt: 2000, seenStage: 2 });
    expect(pendingGrowth(seen, 1200).steps).toEqual([]);
    expect(pendingGrowth(seen, 4600)).toMatchObject({ hatched: false, evolvedTo: 3, steps: [{ kind: 'evolve', stage: 3, name: '청소년' }] });
    expect(markGrowthSeen(seen, 1, 3000)).toBe(seen); // never lowered, same object
    expect(markGrowthSeen(seen, 2, 3000)).toBe(seen);
    const grown = markGrowthSeen(seen, 3, 3000);
    expect(grown).toEqual({ name: '치즈', createdAt: 1000, hatchedAt: 2000, seenStage: 3 });
    expect(pendingGrowth(grown, 1e6).steps).toEqual([]); // the final stage: nothing more to replay
    expect(pendingGrowth(seen, 100).steps).toEqual([]); // XP lowered by an import: nothing to replay
    // an old record with only hatchedAt counts as hatched
    const legacy = { name: '치즈', createdAt: 1, hatchedAt: 2 };
    expect(pendingGrowth(legacy, HATCH_XP + 5).steps).toEqual([]);
    expect(markGrowthSeen(legacy, 1, 9)).toBe(legacy);
    // still an egg: nothing to record
    const egg = newPet('치즈', 5);
    expect(markGrowthSeen(egg, 0, 9)).toBe(egg);
  });

  it('growthMessage: Korean copy for every step, the right particle, a look back at the final stage', () => {
    expect(growthMessage({ kind: 'hatch', stage: 1 })).toBe('알이 깨어났어요! 아기 치즈냥이가 태어났어요.');
    expect(growthMessage({ kind: 'evolve', stage: 2, name: '어린이' })).toBe('치즈가 어린이 치즈냥이로 자랐어요!');
    expect(growthMessage({ kind: 'evolve', stage: 2, name: '어린이' }, '호떡')).toBe('호떡이 어린이 치즈냥이로 자랐어요!');
    expect(growthMessage({ kind: 'evolve', stage: 3, name: '청소년' }, '나비')).toBe('나비가 청소년 치즈냥이로 자랐어요! 함께 여기까지 왔어요.');
    expect(growthMessage({ kind: 'level', level: 11, gained: 1 })).toBe('레벨 11 달성!');
    const steps: GrowthStep[] = [...growthEvents(0, 4500).steps, ...growthEvents(4500, 30000).steps];
    for (const s of steps)
      for (const name of ['치즈', '가나다라마바사아', '🐱']) {
        const m = growthMessage(s, name);
        expect(Array.from(m).length, m).toBeLessThanOrEqual(45);
        expect(m).not.toMatch(REMOVED_STAGES);
      }
  });
});

// ---------------------------------------------------------------- XP per answer = sessionXp

describe('answerXp / liveXp match engine/finish.ts sessionXp', () => {
  const plans: [string, WrongPlan][] = [
    ['all right', allRight],
    ['some wrong', someWrong(7, 0.25)],
    ['many wrong', someWrong(11, 0.6)],
    ['every first try wrong', everyFirstTryWrong],
    ['always wrong (re-drills run out)', alwaysWrong],
  ];

  // lessons only generate recog/guided here (recall = EN typing, speak = speaking cards): add one of each
  const typeStep: TypeStep = { kind: 'type', key: 'auth:test-x01', lang: 'en', itemIds: ['en-test-w01'], instruction: '영어로 쓰세요', prompt: '사과', answers: ['apple'] };
  const speakCard: SpeakStep = { kind: 'speak', mode: 'recall', key: 'gen:speak:ja-u00-w01', lang: 'ja', itemIds: ['ja-u00-w01'], instruction: '일본어로 말해 보세요', text: 'みず', translation: '물' };

  /** Lesson-like sessions (completion bonus): first hiragana lesson, fixture lessons (one with typing + speaking). */
  function lessons(): Session[] {
    const l1 = buildLesson(fixture, fixture.lessons[0].id, ctx);
    const l2 = buildLesson(fixture, fixture.lessons[1].id, ctx);
    const mixed: Session = { ...l2, steps: [...l2.steps.slice(0, 2), typeStep, ...l2.steps.slice(2), speakCard] };
    return [buildKanaLesson(kana, firstHiragana.id), l1, mixed];
  }

  function sessions(): Session[] {
    return [...lessons(), buildSpeaking(fixture.items, 'ja', ctx)];
  }

  it('covers every format family, re-drills and mismatched match pairs in the simulated sessions', () => {
    const formats = new Set<Format>();
    let redrills = 0;
    let mismatched = 0;
    for (let k = 0; k < 5; k++)
      for (const s of sessions()) {
        const { outcomes } = play(s, everyFirstTryWrong);
        outcomes.forEach((o) => formats.add(o.format));
        redrills += outcomes.filter((o) => o.redrill && o.correct).length;
        mismatched += outcomes.filter((o) => o.mismatched).length;
      }
    expect([...formats].sort()).toEqual(['guided', 'recall', 'recog', 'speak']);
    expect(redrills).toBeGreaterThan(0);
    expect(mismatched).toBeGreaterThan(0);
  });

  it('lesson-like sessions (lesson, story, kana, unit review, deck): live XP + lesson/perfect bonus = sessionXp', () => {
    for (let k = 0; k < 6; k++)
      for (const base of lessons())
        for (const type of LESSONISH)
          for (const [label, plan] of plans) {
            const s: Session = { ...base, type };
            const { outcomes, perAnswer } = play(s, plan);
            const live = liveXp(outcomes, s.type);
            expect(sum(perAnswer), label).toBe(live);
            const bonus = XP.lesson + (perfectOf(outcomes) ? XP.perfect : 0);
            expect(sessionXp(s, outcomes, { round: false }) - live, `${type} ${label}`).toBe(bonus);
            // ended early (deck "지금까지 푼 것만 저장"): no completion bonus, live = sessionXp
            const partial: Session = { ...s, partial: true };
            expect(sessionXp(partial, outcomes, { round: false })).toBe(liveXp(outcomes, partial.type));
          }
  });

  it('after every single answer, the running total equals sessionXp of the answers so far', () => {
    const types: SessionType[] = ['practice', 'mistakes', 'listening', 'speaking', 'reteach', 'review'];
    for (let k = 0; k < 4; k++)
      for (const base of sessions())
        for (const type of types)
          for (const [label, plan] of plans) {
            const s: Session = { ...base, type };
            const { outcomes, perAnswer, cuts } = play(s, plan);
            let running = 0;
            cuts.forEach((cut, i) => {
              running += perAnswer[i];
              expect(running, `${type} ${label} answer ${i}`).toBe(sessionXp(s, outcomes.slice(0, cut), { round: false }));
            });
            if (type === 'review') expect(sessionXp(s, outcomes, { round: true }) - liveXp(outcomes, type)).toBe(XP.round);
          }
  });

  it('checkpoints pay at the end only', () => {
    const s: Session = { ...buildLesson(fixture, fixture.lessons[0].id, { koPron: true, speaking: false }), type: 'checkpoint', retryWrong: false };
    const { outcomes, perAnswer } = play(s, someWrong(3, 0.3));
    expect(perAnswer.every((x) => x === 0)).toBe(true);
    expect(liveXp(outcomes, 'checkpoint')).toBe(0);
    expect(sessionXp(s, outcomes, { round: false, passed: true })).toBe(XP.checkpointPass);
  });

  it('decides first try vs re-drill like sessionXp (by step key, not by the redrill flag)', () => {
    const o = (key: string, correct: boolean, format: Format) => ({ key, correct, format });
    expect(answerXp(o('a', true, 'recog'), [], 'lesson')).toBe(XP.format.recog);
    expect(answerXp(o('a', true, 'guided'), [], 'lesson')).toBe(XP.format.guided);
    expect(answerXp(o('a', true, 'recall'), [], 'lesson')).toBe(XP.format.recall);
    expect(answerXp(o('a', true, 'speak'), [], 'lesson')).toBe(XP.format.speak);
    expect(answerXp(o('a', false, 'recall'), [], 'lesson')).toBe(0);
    expect(answerXp(o('a', true, 'recall'), [o('a', false, 'recall')], 'lesson')).toBe(XP.redrill);
    expect(answerXp(o('a', true, 'recall'), [o('b', false, 'recall')], 'lesson')).toBe(XP.format.recall);
    expect(answerXp(o('a', true, 'recall'), [], 'checkpoint')).toBe(0);
    // a match board: one outcome per pair, all first tries
    const board = [o('m#1', true, 'recog'), o('m#2', true, 'recog'), o('m#3', true, 'recog')];
    expect(answersXp(board, [], 'kana')).toBe(3 * XP.format.recog);
    expect(answersXp([o('x', false, 'guided'), o('x', true, 'guided')], [], 'practice')).toBe(XP.redrill);
    // a match pair found only after a mismatch was not right the first time: re-drill XP
    const late = { ...o('m#4', true, 'recog'), mismatched: true };
    expect(answerXp(late, [], 'lesson')).toBe(XP.redrill);
    expect(answersXp([...board, late], [], 'kana')).toBe(3 * XP.format.recog + XP.redrill);
    expect(answerXp({ ...o('g', true, 'guided'), mismatched: false }, [], 'lesson')).toBe(XP.format.guided);
  });
});

// ---------------------------------------------------------------- the first lesson hatches the egg

describe('the egg hatches at the end of the very first lesson', () => {
  beforeEach(() => useStore.setState({ ...initialState(), hydrated: true }));

  it('any completed lesson-like session hatches it, however the answers went (its completion bonus alone)', () => {
    expect(HATCH_XP).toBeGreaterThan(0);
    expect(HATCH_XP).toBeLessThanOrEqual(XP.lesson);
    expect(stageFor(0)).toBe(0);
    const base = buildLesson(fixture, fixture.lessons[0].id, ctx);
    for (const type of LESSONISH) {
      const s: Session = { ...base, type };
      for (const plan of [allRight, everyFirstTryWrong, alwaysWrong]) {
        const { outcomes } = play(s, plan);
        expect(growthEvents(0, sessionXp(s, outcomes, { round: false })).hatched, type).toBe(true);
      }
      expect(sessionXp(s, [], { round: false })).toBeGreaterThanOrEqual(HATCH_XP);
    }
  });

  it('first hiragana lesson and a first 3-word TOEIC deck session (가볍게 tier), any answers', () => {
    const plans: [string, WrongPlan][] = [
      ['all right', allRight],
      ['a few wrong', someWrong(5, 0.2)],
      ['half wrong', someWrong(13, 0.5)],
      ['every first try wrong', everyFirstTryWrong],
      ['always wrong', alwaysWrong],
    ];
    const firsts = (): Session[] => [
      buildKanaLesson(kana, firstHiragana.id),
      buildDeck(toeic, toeic.items.slice(0, TIERS.light.newDeck), [], { koPron: false, speaking: true }),
    ];
    for (let k = 0; k < 15; k++)
      for (const s of firsts())
        for (const [label, plan] of plans) {
          const { outcomes } = play(s, plan);
          const xp = sessionXp(s, outcomes, { round: false });
          expect(xp, `${s.type} ${label}`).toBeGreaterThanOrEqual(HATCH_XP);
          expect(growthEvents(0, xp).hatched, `${s.type} ${label}`).toBe(true);
        }
  });

  it('during the first lesson the egg cracks step by step (live XP), from 0 up to at least 2', () => {
    for (let k = 0; k < 15; k++)
      for (const plan of [allRight, someWrong(5 + k, 0.2), everyFirstTryWrong]) {
        const s = buildKanaLesson(kana, firstHiragana.id);
        const { outcomes, cuts } = play(s, plan);
        const cracks = cuts.map((cut) => eggCrackFor(liveXp(outcomes.slice(0, cut), s.type)));
        expect(eggCrackFor(0)).toBe(0);
        for (let i = 1; i < cracks.length; i++) expect(cracks[i]).toBeGreaterThanOrEqual(cracks[i - 1]);
        expect(cracks.at(-1)).toBeGreaterThanOrEqual(2);
      }
  });

  it('end to end through finishSession and the store', async () => {
    const s = buildKanaLesson(kana, firstHiragana.id);
    const { outcomes } = play(s, someWrong(9, 0.2));
    const before = useStore.getState().stats.totalXp;
    const report = await finishSession(s, outcomes, 150, T('2026-12-22T20:00:00+09:00'));
    const after = useStore.getState().stats.totalXp;
    expect(after - before).toBe(report.xp);
    expect(growthEvents(before, after)).toMatchObject({ hatched: true, stage: 1 });
    expect(pendingGrowth(undefined, after).hatched).toBe(true);
    expect(moodFor(useStore.getState().stats.days[dayKey(T('2026-12-22T20:00:00+09:00'))], TIERS.steady.xp)).toBe('normal');
  });
});

// ---------------------------------------------------------------- mood

describe('mood', () => {
  const day = (en: number, ja: number): DayStats => ({ ...emptyDay(), sessions: en + ja > 0 ? 1 : 0, xp: { en, ja } });

  it('sleepy until the first study of the day, happy at the goal', () => {
    expect(moodFor(undefined, 120)).toBe('sleepy');
    expect(moodFor(emptyDay(), 120)).toBe('sleepy');
    expect(moodFor(day(3, 0), 120)).toBe('normal');
    expect(moodFor(day(60, 59), 120)).toBe('normal');
    expect(moodFor(day(60, 60), 120)).toBe('happy');
    expect(moodFor(day(0, 300), 120)).toBe('happy');
    expect(moodFor({ ...emptyDay(), ai: 1, xp: { en: 10, ja: 0 } }, 60)).toBe('normal'); // a Claude check-in counts
    expect(moodFor({ ...emptyDay(), sessions: 1 }, 120)).toBe('normal'); // studied, even if it earned no XP
    expect(moodFor(day(1, 0), 0)).toBe('happy');
  });

  it('expressions and answer reactions', () => {
    expect((['sleepy', 'normal', 'happy'] as PetMood[]).map(moodExpression)).toEqual(['sleepy', 'normal', 'happy']);
    expect(answerReaction(true)).toEqual({ expression: 'happy', motion: 'cheer' });
    expect(answerReaction(false)).toEqual({ expression: 'sad', motion: 'shake' });
  });
});

// ---------------------------------------------------------------- name

describe('pet name', () => {
  it('validates 1-8 characters after trimming', () => {
    expect(validatePetName(DEFAULT_PET_NAME)).toEqual({ ok: true, name: '치즈' });
    expect(validatePetName('  치즈냥  ')).toEqual({ ok: true, name: '치즈냥' });
    expect(validatePetName('치   즈')).toEqual({ ok: true, name: '치 즈' });
    expect(validatePetName('가나다라마바사아')).toEqual({ ok: true, name: '가나다라마바사아' });
    expect(validatePetName('가나다라마바사아자').ok).toBe(false);
    expect(validatePetName('').ok).toBe(false);
    expect(validatePetName('   ').ok).toBe(false);
    expect(validatePetName('\u200b').ok).toBe(false);
    const bad = validatePetName('가나다라마바사아자차');
    expect(!bad.ok && bad.error).toBe('이름은 8자까지 쓸 수 있어요.');
  });

  it('counts what the learner sees as one character', () => {
    expect(validatePetName('치즈'.normalize('NFD'))).toEqual({ ok: true, name: '치즈' });
    expect(validatePetName('🐱🐱🐱🐱🐱🐱🐱🐱').ok).toBe(true);
    expect(validatePetName('👨‍👩‍👧치즈')).toEqual({ ok: true, name: '👨‍👩‍👧치즈' });
    expect(validatePetName('Tom').ok).toBe(true);
  });

  it('clamps, defaults and sanitizes stored records', () => {
    expect(clampPetName(undefined)).toBe('치즈');
    expect(clampPetName('   ')).toBe('치즈');
    expect(clampPetName('아주아주긴고양이이름이에요')).toBe('아주아주긴고양이');
    expect(newPet(undefined, 42)).toEqual({ name: '치즈', createdAt: 42 });
    expect(newPet('  호떡 ', 42)).toEqual({ name: '호떡', createdAt: 42 });
    for (const junk of [undefined, null, 'x', 3, []]) expect(sanitizePet(junk, 5)).toBeUndefined();
    expect(sanitizePet({}, 5)).toEqual({ name: '치즈', createdAt: 5 });
    expect(sanitizePet({ name: '나비', createdAt: 'yesterday', hatchedAt: Number.NaN, seenStage: 3 }, 5)).toEqual({ name: '나비', createdAt: 5, seenStage: 3 });
    expect(sanitizePet({ name: '아주아주긴고양이이름이에요', createdAt: 1, hatchedAt: 2, seenStage: 2 }, 5)).toEqual({ name: '아주아주긴고양이', createdAt: 1, hatchedAt: 2, seenStage: 2 });
    // beyond the final stage (a six-stage draft): seen everything up to 청소년
    expect(sanitizePet({ name: '치즈', createdAt: 1, hatchedAt: 2, seenStage: 5 }, 5)).toEqual({ name: '치즈', createdAt: 1, hatchedAt: 2, seenStage: 3 });
    expect(sanitizePet({ seenStage: 4 }, 5)?.seenStage).toBe(3);
    for (const bad of [-1, '2', Number.NaN, null]) expect(sanitizePet({ seenStage: bad }, 5)?.seenStage).toBeUndefined();
  });

  it('labels and Korean particles', () => {
    expect(petLabel('치즈', 0)).toBe('치즈냥이 알');
    expect(petLabel('치즈', 2, 'sleepy')).toBe('치즈 · 어린이 치즈냥이 · 졸려요');
    expect(petLabel(undefined, 3)).toBe('치즈 · 청소년 치즈냥이');
    expect(petLabel('호떡', 1, 'happy')).toBe('호떡 · 아기 치즈냥이 · 기분 최고');
    expect(josa('치즈', '은/는')).toBe('는');
    expect(josa('호떡', '은/는')).toBe('은');
    expect(josa('냥이', '이/가')).toBe('가');
    expect(josa('달', '이랑/랑')).toBe('이랑');
    expect(josa('나비', '을/를')).toBe('를');
    expect(josa('Tom', '은/는')).toBe('은');
    expect(josa('Kitty', '은/는')).toBe('는');
    expect(josa('1', '이/가')).toBe('이');
    expect(josa('2', '이/가')).toBe('가');
    expect(josa('ミケ', '이/가')).toBe('가');
    expect(josa('🐱', '은/는')).toBe('은(는)');
    expect(josa('🐱', '이랑/랑')).toBe('(이)랑');
  });
});

// ---------------------------------------------------------------- speech bubble lines

describe('petLines / petLine', () => {
  const plainDay = T('2026-12-15T19:00:00+09:00');
  const today = dayKey(plainDay);
  const studied = { current: 5, lastDay: today };
  const yesterday = { current: 4, lastDay: addDays(today, -1) };
  const away = (days: number) => ({ current: 1, lastDay: addDays(today, -days) });

  let randomSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    randomSpy = vi.spyOn(Math, 'random');
  });
  afterEach(() => randomSpy.mockRestore());

  const GUILT = ['잃', '실망', '포기', '왜 안', '슬퍼', '배고파', '아파', '죽', '떠나', '혼자', '서운', '외로', '기다렸잖', '벌칙', '경고', '안 하면'];
  const DATES = {
    plain: plainDay,
    eve: T('2026-12-24T19:00:00+09:00'),
    xmas: T('2026-12-25T19:00:00+09:00'),
    nye: T('2026-12-31T19:00:00+09:00'),
    newYear: T('2027-01-01T19:00:00+09:00'),
    summer: T('2027-07-10T19:00:00+09:00'),
  };

  it('2-4 short, filled-in, guilt-free lines for every situation, never an adult / master stage', () => {
    const names = ['치즈', '호떡', 'Tom', '🐱', '가나다라마바사아'];
    for (const [dateLabel, now] of Object.entries(DATES))
      for (const skin of ['default', 'christmas'] as const)
        for (const stage of STAGE_LIST)
          for (const mood of ['sleepy', 'normal', 'happy'] as PetMood[])
            for (const eggCrack of (stage === 0 ? [0, 1, 2, 3] : [0]) as EggCrack[])
              for (const streak of [null, { current: 5, lastDay: dayKey(now) }, { current: 1, lastDay: addDays(dayKey(now), -6) }])
                for (const name of names) {
                  const ctx: PetLineCtx = { mood, stage, name, skin, now, streak, eggCrack };
                  const lines = petLines(ctx);
                  const where = `${dateLabel} ${skin} stage ${stage} ${mood} crack ${eggCrack} ${JSON.stringify(streak)} ${name}`;
                  expect(lines.length, where).toBeGreaterThanOrEqual(2);
                  expect(lines.length, where).toBeLessThanOrEqual(4);
                  for (const l of lines) {
                    expect(l.trim().length, where).toBeGreaterThan(0);
                    expect(Array.from(l).length, `${where}: ${l}`).toBeLessThanOrEqual(40);
                    expect(l, where).not.toMatch(/[{}]/);
                    expect(l, where).not.toMatch(REMOVED_STAGES);
                    for (const g of GUILT) expect(l, `${where}: ${l}`).not.toContain(g);
                  }
                  expect(lines).toContain(petLine(ctx));
                }
    expect(randomSpy).not.toHaveBeenCalled();
  });

  it('egg narration grows more excited with the cracks', () => {
    const egg = (eggCrack: EggCrack, skin: 'default' | 'christmas' = 'default') => petLines({ mood: 'sleepy', stage: 0, eggCrack, now: plainDay, skin });
    expect(egg(0)).toContain('첫 레슨을 마치면 알이 깨어날 거예요.');
    expect(egg(1)).toContain('톡톡… 안에서 뭔가 움직여요.');
    expect(egg(2)).toEqual(egg(1));
    expect(egg(3)).toContain('곧 태어날 것 같아요!');
    expect(egg(0, 'christmas')).toContain('트리 아래에 따뜻한 알이 놓여 있어요.');
    expect(petSituation({ mood: 'happy', stage: 0, eggCrack: 3 })).toBe('egg-ready');
  });

  it('sleepy nudges gently; after a break it says it missed the learner', () => {
    const sleepy = (streak: PetLineCtx['streak'], skin: 'default' | 'christmas' = 'default') =>
      petLines({ mood: 'sleepy', stage: 2, name: '치즈', now: plainDay, streak, skin });
    expect(sleepy(yesterday)).toContain('치즈는 준비됐어요. 한 문제만 같이 풀어요!');
    expect(sleepy(away(RETURN_AFTER_DAYS - 1))).not.toContain('보고 싶었어요!');
    expect(sleepy(away(RETURN_AFTER_DAYS))[0]).toBe('보고 싶었어요!');
    expect(sleepy(away(30))[0]).toBe('보고 싶었어요!');
    expect(sleepy(away(30), 'christmas')[0]).toContain('보고 싶었어요!');
    expect(sleepy(null)).not.toContain('보고 싶었어요!');
    expect(petSituation({ mood: 'sleepy', stage: 1, now: plainDay, streak: away(RETURN_AFTER_DAYS) })).toBe('returning');
    // once the learner studies, the cat is simply glad
    expect(petSituation({ mood: 'normal', stage: 1, now: plainDay, streak: away(10) })).toBe('normal');
  });

  it('fills the name with the right particle', () => {
    const lines = (name: string, mood: PetMood) => petLines({ mood, stage: 3, name, now: plainDay, streak: yesterday });
    expect(lines('호떡', 'sleepy')).toContain('호떡은 준비됐어요. 한 문제만 같이 풀어요!');
    expect(lines('치즈', 'normal')).toContain('치즈가 쑥쑥 자라고 있어요.');
    expect(lines('호떡', 'normal')).toContain('호떡이 쑥쑥 자라고 있어요.');
    expect(petLines({ mood: 'normal', stage: 3, name: '호떡', now: plainDay, skin: 'christmas' })).toContain('호떡이 루돌프보다 빨리 자라고 있어요.');
  });

  it('Christmas skin has its own lines (only the stage line is shared)', () => {
    for (const stage of [1, 2, 3] as PetStage[])
      for (const mood of ['sleepy', 'normal', 'happy'] as PetMood[]) {
        const d = petLines({ mood, stage, now: plainDay, skin: 'default' });
        const c = petLines({ mood, stage, now: plainDay, skin: 'christmas' });
        expect(c.filter((l) => d.includes(l))).toEqual([c.at(-1)]);
      }
    expect(petLines({ mood: 'sleepy', stage: 2, now: plainDay, skin: 'christmas' }).join(' ')).toContain('산타 모자');
  });

  it('special dates (KST calendar date): Dec 24, Dec 25, Dec 31, Jan 1', () => {
    const at = (now: number, mood: PetMood, skin: 'default' | 'christmas' = 'default') => petLines({ mood, stage: 2, now, skin, streak: yesterday }).join(' / ');
    expect(at(DATES.eve, 'sleepy')).toContain('크리스마스 이브예요!');
    expect(at(DATES.eve, 'happy')).toContain('이브에도 공부했어요!');
    expect(at(DATES.xmas, 'sleepy')).toContain('메리 크리스마스! 오늘도 한 문제 같이 해요.');
    expect(at(DATES.xmas, 'normal', 'christmas')).toContain('크리스마스에도 해냈어요. 최고예요!');
    expect(at(DATES.xmas, 'happy')).toContain('오늘 목표 달성!'); // the goal is still celebrated on holidays
    expect(at(DATES.xmas, 'normal')).not.toContain('오늘 목표 달성!');
    expect(at(DATES.nye, 'sleepy')).toContain('올해 마지막 날이에요.');
    expect(at(DATES.nye, 'happy')).toContain('올해도 정말 수고 많았어요!');
    expect(at(DATES.newYear, 'sleepy')).toContain('새해 복 많이 받으세요!');
    expect(at(DATES.newYear, 'happy')).toContain('새해 첫 공부 완료!');
    // midnight, not the 04:00 study-day rollover: 00:30 on Jan 1 is New Year already
    expect(at(T('2027-01-01T00:30:00+09:00'), 'sleepy')).toContain('새해 복 많이 받으세요!');
    expect(at(T('2026-12-23T23:00:00+09:00'), 'sleepy')).not.toContain('이브');
    expect(petLines({ mood: 'sleepy', stage: 0, now: DATES.xmas })[0]).toBe('메리 크리스마스! 알이 반짝반짝 빛나요.');
    expect(petLines({ mood: 'happy', stage: 3, now: DATES.nye })).toContain('함께라서 여기까지 왔어요. 오늘도 멋졌어요!');
    const back = petLines({ mood: 'sleepy', stage: 2, now: DATES.newYear, streak: { current: 1, lastDay: '2026-12-20' } });
    expect(back[0]).toBe('보고 싶었어요!');
    expect(back.join(' ')).toContain('새해');
  });

  it('streak count on good days; a line per stage — the 청소년 (final form) looks back on the way together', () => {
    const happy = petLines({ mood: 'happy', stage: 2, now: plainDay, streak: studied });
    expect(happy).toContain('벌써 5일 연속이에요!');
    expect(petLines({ mood: 'happy', stage: 2, now: plainDay, streak: { current: 2, lastDay: today } }).join(' ')).not.toContain('연속');
    expect(petLines({ mood: 'sleepy', stage: 2, now: plainDay, streak: yesterday }).join(' ')).not.toContain('연속');
    expect(petLines({ mood: 'happy', stage: 1, now: plainDay })).toContain('냐아아! 신나요!');
    expect(petLines({ mood: 'normal', stage: 2, now: plainDay })).toContain('배울수록 궁금한 게 많아져요!');
    expect(petLines({ mood: 'sleepy', stage: 3, now: plainDay, streak: yesterday })).toContain('알 때부터 늘 함께였죠. 오늘도 같이 해요.');
    expect(petLines({ mood: 'normal', stage: 3, now: plainDay })).toContain('알이었던 제가 이만큼 컸어요. 함께해 줘서 고마워요.');
    expect(petLines({ mood: 'happy', stage: 3, now: plainDay })).toContain('함께라서 여기까지 왔어요. 오늘도 멋졌어요!');
    expect(petLines({ mood: 'happy', stage: 1, now: plainDay, streak: studied })).toContain('벌써 5일 연속이에요!');
    // each stage sounds different
    const flavor = (stage: PetStage) => petLines({ mood: 'normal', stage, now: plainDay }).at(-1);
    expect(new Set([1, 2, 3].map((s) => flavor(s as PetStage))).size).toBe(3);
  });

  it('one line per study day: stable across re-renders and midnight, changes with the 04:00 rollover only', () => {
    const ctx: PetLineCtx = { mood: 'normal', stage: 3, name: '치즈', skin: 'default', streak: yesterday };
    const a = petLine({ ...ctx, now: T('2026-12-15T05:00:00+09:00') });
    expect(petLine({ ...ctx, now: T('2026-12-15T21:00:00+09:00') })).toBe(a);
    expect(petLine({ ...ctx, now: T('2026-12-16T03:59:00+09:00') })).toBe(a); // same study day after midnight
    const picks = new Set<string>();
    for (let d = 0; d < 30; d++) picks.add(petLine({ ...ctx, now: T('2026-11-01T12:00:00+09:00') + d * 86_400_000 }));
    expect(picks.size).toBeGreaterThan(1);
    // taps step through every line in order
    const lines = petLines({ ...ctx, now: plainDay });
    const tapped = lines.map((_, i) => petLine({ ...ctx, now: plainDay }, i));
    expect(new Set(tapped).size).toBe(lines.length);
    expect(petLine({ ...ctx, now: plainDay }, lines.length)).toBe(tapped[0]);
    expect(petLine({ ...ctx, now: plainDay }, Number.NaN)).toBe(tapped[0]);
    expect(randomSpy).not.toHaveBeenCalled();
  });
});
