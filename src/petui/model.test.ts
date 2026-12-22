// Pure helpers behind the pet screens: stage / level copy, the growth line, what a result screen
// celebrates, the session face, "함께한 지 n일" and the name counter. Timezone-independent: timestamps
// carry an explicit +09:00 offset and study days are compared as DayKeys.
import { describe, expect, it } from 'vitest';
import { levelInfo, type GrowthStep, type PetStage, type PetState } from '../pet/pet';
import type { DayStats } from '../types/state';
import {
  daysTogether,
  firstStudyDay,
  growthLine,
  growthTeaser,
  lineFor,
  nameLength,
  petProgress,
  readyLine,
  resultGrowth,
  seenStage,
  sessionRest,
  shownStage,
  stageAfterStep,
  stageBefore,
  stageMeta,
  stageRequirement,
} from './model';

const at = (iso: string) => Date.parse(iso);
const pet = (over: Partial<PetState> = {}): PetState => ({ name: '치즈', createdAt: at('2026-12-20T12:00:00+09:00'), ...over });
const day = (over: Partial<DayStats> = {}): DayStats => ({
  xp: { en: 0, ja: 0 },
  sessions: 0,
  seconds: { en: 0, ja: 0 },
  newItems: { en: 0, ja: 0 },
  reviews: { en: 0, ja: 0 },
  done: [],
  qualified: false,
  rounds: 0,
  ai: 0,
  bonus: false,
  ...over,
});

describe('stageMeta', () => {
  it('names the egg alone and a cat with its level', () => {
    expect(stageMeta(levelInfo(0))).toBe('알');
    expect(stageMeta(levelInfo(320))).toBe('아기 · Lv 3');
    expect(stageMeta(levelInfo(1025))).toBe('어린이 · Lv 5');
    expect(stageMeta(levelInfo(5600))).toBe('청소년 · Lv 11');
  });
});

describe('growth line', () => {
  it('egg: what hatches it, the bar filling toward the hatch', () => {
    expect(growthLine(levelInfo(4, 120))).toEqual({ progress: 0.4, text: '첫 레슨을 끝내면 알이 깨어나요' });
  });

  it('아기 / 어린이: XP to the next stage and about how many days at the daily goal', () => {
    expect(petProgress(320, 120).line.text).toBe('어린이까지 680 XP · 약 6일');
    expect(petProgress(1025, 120).line.text).toBe('청소년까지 3,475 XP · 약 29일');
    expect(petProgress(950, 120).line.text).toBe('어린이까지 50 XP · 거의 다 왔어요');
    expect(petProgress(320, 0).line.text).toBe('어린이까지 680 XP');
    const p = petProgress(550, 120).line.progress;
    expect(p).toBeCloseTo((550 - 10) / (1000 - 10), 5);
  });

  it('청소년 (final form): the next level only', () => {
    const p = petProgress(5600, 120);
    expect(p.final).toBe(true);
    expect(p.line.text).toBe('Lv 12까지 1,000 XP');
    expect(p.line.progress).toBeCloseTo(100 / 1100, 5);
  });

  it('a stage still on screen before its hatch / evolution: a full bar, "ready to grow" (with 로 / 으로)', () => {
    expect([0, 1, 2].map((s) => readyLine(s as PetStage))).toEqual([
      { progress: 1, text: '알이 깨어날 준비가 됐어요' },
      { progress: 1, text: '어린이로 자랄 준비가 됐어요' },
      { progress: 1, text: '청소년으로 자랄 준비가 됐어요' },
    ]);
    // the egg hatching on a result screen (33 XP): never "어린이까지 …" while the egg is still there
    const after = petProgress(33, 120);
    expect(lineFor(0, after)).toEqual(readyLine(0));
    expect(lineFor(1, after)).toBe(after.line);
    expect(lineFor(1, petProgress(1025, 120)).text).toBe('어린이로 자랄 준비가 됐어요');
    expect(lineFor(2, petProgress(1025, 120)).text).toBe('청소년까지 3,475 XP · 약 29일');
  });
});

describe('shownStage', () => {
  it('the XP stage once every hatch / evolution was celebrated', () => {
    expect(shownStage(undefined, 0)).toBe(0);
    expect(shownStage(pet({ seenStage: 1, hatchedAt: 1 }), 320)).toBe(1);
    expect(shownStage(pet({ seenStage: 2 }), 1600)).toBe(2);
    expect(shownStage(pet({ seenStage: 3 }), 9000)).toBe(3);
  });
  it('the last celebrated stage while one is still waiting (a result screen left mid-hatch)', () => {
    expect(shownStage(pet(), 33)).toBe(0); // hatched by XP, hatch not shown yet: still the egg
    expect(shownStage(undefined, 600)).toBe(0); // an old save without a pet record
    expect(shownStage(pet({ seenStage: 1, hatchedAt: 1 }), 1200)).toBe(1); // 어린이 by XP, not celebrated
    expect(shownStage(pet({ hatchedAt: 1 }), 5000)).toBe(1);
  });
});

describe('resultGrowth', () => {
  it('first lesson: the egg hatches (no level line at Lv 1)', () => {
    expect(resultGrowth(pet(), 0, 33)).toEqual({ steps: [{ kind: 'hatch', stage: 1 }], start: 0, stage: 1, hatches: true });
  });

  it('an evolution already says its level-up: no extra "레벨 5 달성!"', () => {
    const g = resultGrowth(pet({ seenStage: 1, hatchedAt: 1 }), 985, 1025);
    expect(g.steps).toEqual([{ kind: 'evolve', stage: 2, name: '어린이' }]);
    expect(g).toMatchObject({ start: 1, stage: 2, hatches: false });
  });

  it('levels beyond the evolution still get their line', () => {
    const g = resultGrowth(pet({ seenStage: 1 }), 950, 1600);
    expect(g.steps).toEqual([
      { kind: 'evolve', stage: 2, name: '어린이' },
      { kind: 'level', level: 6, gained: 2 },
    ]);
  });

  it('plain level-ups once the stage was celebrated; nothing at all without growth', () => {
    expect(resultGrowth(pet({ seenStage: 2 }), 1100, 1600).steps).toEqual([{ kind: 'level', level: 6, gained: 1 }]);
    expect(resultGrowth(pet({ seenStage: 1 }), 120, 150)).toEqual({ steps: [], start: 1, stage: 1, hatches: false });
  });

  it('a hatch missed earlier (no pet record, XP from elsewhere) plays here, once', () => {
    expect(resultGrowth(undefined, 600, 650)).toEqual({ steps: [{ kind: 'hatch', stage: 1 }], start: 0, stage: 1, hatches: true });
    expect(resultGrowth(pet({ seenStage: 1 }), 600, 650).steps).toEqual([]);
  });

  it('XP that went down (an older backup) celebrates nothing', () => {
    expect(resultGrowth(pet({ seenStage: 2 }), 2000, 900).steps).toEqual([]);
  });
});

describe('celebration stages', () => {
  const steps: GrowthStep[] = [
    { kind: 'hatch', stage: 1 },
    { kind: 'evolve', stage: 2, name: '어린이' },
    { kind: 'level', level: 6, gained: 2 },
  ];
  it('walks hatch → evolve → level from the last celebrated stage', () => {
    expect([0, 1, 2, 3].map((i) => stageBefore(steps, i, 0))).toEqual([0, 1, 2, 2]);
    expect(steps.map((s) => stageAfterStep(s, 0))).toEqual([1, 2, 0]);
  });
  it('seenStage: none → 0, hatchedAt only → 1, else the record', () => {
    expect(seenStage(undefined)).toBe(0);
    expect(seenStage(pet())).toBe(0);
    expect(seenStage(pet({ hatchedAt: 5 }))).toBe(1);
    expect(seenStage(pet({ hatchedAt: 5, seenStage: 3 }))).toBe(3);
  });
  it('teasers while the motion runs, with the right particle', () => {
    expect(growthTeaser(steps[0], '치즈')).toBe('어? 알이 흔들려요…!');
    expect(growthTeaser(steps[1], '나비')).toBe('나비가 반짝반짝 빛나요…!');
    expect(growthTeaser(steps[1], '치즈냥냥')).toBe('치즈냥냥이 반짝반짝 빛나요…!');
    expect(growthTeaser(steps[2], '치즈')).toBe('레벨 6 달성!');
  });
  it('requirements in the growth list', () => {
    expect([0, 1, 2, 3].map((s) => stageRequirement(s as 0 | 1 | 2 | 3))).toEqual(['처음', '첫 레슨', 'Lv 5부터', 'Lv 10부터']);
  });
});

describe('sessionRest', () => {
  it('never sleepy while studying; happy once today reaches the goal', () => {
    expect(sessionRest(0, 10, 120)).toBe('normal');
    expect(sessionRest(110, 10, 120)).toBe('happy');
    expect(sessionRest(0, 0, 0)).toBe('normal');
  });
});

describe('daysTogether', () => {
  const today = '2026-12-22';
  it('counts the first day as day 1, from the pet record', () => {
    expect(daysTogether(pet(), { days: {} }, today)).toBe(3);
    expect(daysTogether(pet({ createdAt: at('2026-12-22T03:59:00+09:00') }), { days: {} }, today)).toBe(2); // 04:00 rollover
    expect(daysTogether(undefined, { days: {} }, today)).toBe(1);
  });
  it('or from an earlier study day (the cat grows with all XP)', () => {
    const days = { '2026-12-18': day({ sessions: 1 }), '2026-12-10': day() };
    expect(firstStudyDay({ days })).toBe('2026-12-18');
    expect(daysTogether(pet(), { days }, today)).toBe(5);
    expect(firstStudyDay({ days: { '2026-12-01': day({ ai: 1 }) } })).toBe('2026-12-01');
  });
  it('never below 1 for a record from the future (a clock that was ahead)', () => {
    expect(daysTogether(pet({ createdAt: at('2027-01-03T12:00:00+09:00') }), { days: {} }, today)).toBe(1);
  });
});

describe('nameLength', () => {
  it('counts what the learner sees (graphemes), trimmed', () => {
    expect(nameLength('치즈')).toBe(2);
    expect(nameLength('  치즈  ')).toBe(2);
    expect(nameLength('🐱치즈')).toBe(3);
    expect(nameLength('👨‍👩‍👧')).toBe(1);
    expect(nameLength('   ')).toBe(0);
  });
});
