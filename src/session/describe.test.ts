import { describe, expect, it } from 'vitest';
import type { BuildStep, ChoiceStep, TypeStep } from '../engine/types';
import type { PlanBlock, PlanTask, TodayPlan } from '../engine/plan';
import {
  answerSpeech,
  closestAnswer,
  exerciseLabel,
  expectedDisplay,
  formatDuration,
  hintFor,
  pickNextTask,
  promptText,
  streakEventText,
} from './describe';

const base = { key: 'k', lang: 'ja' as const, itemIds: ['ja-u01-w01'], instruction: '알맞은 뜻을 고르세요' };

const listen: ChoiceStep = {
  ...base,
  kind: 'choice',
  mode: 'listen',
  prompt: '{水|みず}',
  promptLang: 'ja',
  hidePromptUntilAnswered: true,
  audio: ['水'],
  choices: [
    { text: '{水|みず}', lang: 'ja', itemId: 'ja-u01-w01' },
    { text: 'コーヒー', lang: 'ja', itemId: 'ja-u01-w02' },
  ],
  answer: 0,
};

const fill: ChoiceStep = {
  ...base,
  kind: 'choice',
  mode: 'fill',
  sentence: '___をください。',
  translation: '물 주세요.',
  answerAudio: '水をください。',
  choices: [
    { text: '{水|みず}', lang: 'ja' },
    { text: 'お{茶|ちゃ}', lang: 'ja' },
  ],
  answer: 0,
};

const build: BuildStep = {
  ...base,
  kind: 'build',
  instruction: '문장을 완성하세요',
  prompt: '물 주세요.',
  promptLang: 'ko',
  bank: ['ください。', '{水|みず}を'],
  answers: [['{水|みず}を', 'ください。']],
};

const type: TypeStep = {
  key: 't',
  lang: 'en',
  itemIds: [],
  kind: 'type',
  instruction: '빈칸에 알맞은 표현을 입력하세요',
  prompt: '검토하다',
  sentence: 'Could you ___ the draft?',
  answers: ['look over', 'go over'],
};

describe('promptText', () => {
  it('describes listening, cloze and typing steps in plain text', () => {
    expect(promptText(listen)).toBe('(듣기) 水');
    expect(promptText(fill)).toBe('___をください。');
    expect(promptText(type)).toBe('Could you ___ the draft? (검토하다)');
    expect(promptText({ ...build, listenOnly: true, prompt: '{水|みず}をください。' })).toBe('(받아쓰기) 水をください。');
  });

  it('falls back to the instruction', () => {
    expect(promptText({ ...fill, sentence: undefined })).toBe('알맞은 뜻을 고르세요');
  });
});

describe('labels and answers', () => {
  it('names exercise types in Korean', () => {
    expect(exerciseLabel(listen)).toBe('듣고 고르기');
    expect(exerciseLabel({ ...build, key: 'gen:kana-spell:x' })).toBe('가나 조각으로 단어 만들기');
    expect(exerciseLabel(type)).toBe('빈칸에 입력하기');
  });

  it('shows the canonical answer', () => {
    expect(expectedDisplay(build)).toEqual({ text: '{水|みず}をください。', lang: 'ja' });
    expect(expectedDisplay(listen)).toEqual({ text: '{水|みず}', lang: 'ja' });
  });

  it('auto-plays the answer only when it was not the prompt audio', () => {
    expect(answerSpeech(fill)).toEqual({ lines: ['水をください。'], lang: 'ja', auto: true });
    expect(answerSpeech(listen)?.auto).toBe(false);
    expect(answerSpeech(build)).toEqual({ lines: ['水をください。'], lang: 'ja', auto: true });
  });

  it('repeats a listening exercise line by line, each in its voice (no recording exists of the joined text)', () => {
    const dialogue: ChoiceStep = {
      ...base,
      kind: 'choice',
      mode: 'listen',
      prompt: '지금 몇 시인가요?',
      promptLang: 'ko',
      audio: ['今何時ですか。', ' ', '四時半です。'],
      choices: [
        { text: '4시 반', lang: 'ko' },
        { text: '9시 반', lang: 'ko' },
      ],
      answer: 0,
    };
    expect(answerSpeech(dialogue)).toEqual({ lines: ['今何時ですか。', '四時半です。'], lang: 'ja', auto: false });
    expect(answerSpeech({ ...dialogue, audio: ['今何時ですか。', '四時半です。'], voices: ['m', 'f'] })?.lines).toEqual([
      { text: '今何時ですか。', voice: 'm1' },
      { text: '四時半です。', voice: 'f1' },
    ]);
  });

  it('never plays っ, ッ or ー on their own (they make no sound)', () => {
    const read = (char: string, answerAudio?: string): ChoiceStep => ({
      ...base,
      kind: 'choice',
      mode: 'kana-read',
      key: `gen:kana-read:kana-${char}`,
      prompt: char,
      promptLang: 'ja',
      answerAudio,
      choices: [
        { text: '한 박자 쉼', lang: 'ko' },
        { text: '츠', lang: 'ko' },
      ],
      answer: 0,
    });
    for (const c of ['っ', 'ッ', 'ー']) {
      expect(answerSpeech(read(c))).toBeNull();
      expect(answerSpeech(read(c, c))).toBeNull();
    }
    expect(answerSpeech(read('つ', 'つ'))).toEqual({ lines: ['つ'], lang: 'ja', auto: true });
    expect(answerSpeech(read('つ'))).toEqual({ lines: ['つ'], lang: 'ja', auto: false });
    // a word with っ still has its sound
    expect(answerSpeech(read('きって', 'きって'))?.lines).toEqual(['きって']);
  });
});

describe('typing helpers', () => {
  it('makes first-letter hints', () => {
    expect(hintFor('Fair enough')).toBe('F___ e_____');
    expect(hintFor('  ')).toBe('');
  });

  it('finds the closest accepted answer', () => {
    expect(closestAnswer(type.answers, 'go ovr')).toBe('go over');
    expect(closestAnswer(type.answers, 'look ovr')).toBe('look over');
    expect(closestAnswer(['a', 'b'], 'zzz')).toBe('a');
  });
});

describe('copy helpers', () => {
  it('formats durations', () => {
    expect(formatDuration(45)).toBe('45초');
    expect(formatDuration(250)).toBe('4분 10초');
    expect(formatDuration(120)).toBe('2분');
    expect(formatDuration(3900)).toBe('1시간 5분');
  });

  it('words streak events calmly', () => {
    expect(streakEventText({ type: 'streak-extended', value: 12 }).text).toBe('연속 12일째!');
    expect(streakEventText({ type: 'freeze-used', value: 1 }).text).toBe('보호권을 사용했어요');
    expect(streakEventText({ type: 'freeze-earned', value: 2 }).text).toBe('보호권 +1 · 지금 2개');
    expect(streakEventText({ type: 'streak-repaired', value: 9 }).text).toContain('되살렸어요');
  });
});

describe('pickNextTask', () => {
  const task = (key: string, done: boolean, suggested: boolean): PlanTask => ({ key, lang: 'ja', kind: 'lesson', title: key, subtitle: '', href: `#/${key}`, done, suggested });
  const block = (tasks: PlanTask[]): PlanBlock => ({ lang: 'ja', due: 0, budget: 0, backlog: false, catchUp: false, catchUpDays: 0, newOk: true, newLeft: 3, tasks });
  const plan = (blocks: PlanBlock[]): TodayPlan => ({
    today: '2026-12-22',
    goal: 120,
    xp: 0,
    goalMet: false,
    blocks,
    streak: { current: 0, doneToday: false, atRisk: false, freezes: 0, longest: 0 },
    repair: null,
  });

  it('prefers suggested unfinished tasks across blocks', () => {
    const p = plan([block([task('a', true, true), task('b', false, false)]), block([task('c', false, true)])]);
    expect(pickNextTask(p)?.task.key).toBe('c');
  });

  it('falls back to any unfinished task, or none', () => {
    expect(pickNextTask(plan([block([task('a', true, true), task('b', false, false)])]))?.task.key).toBe('b');
    expect(pickNextTask(plan([block([task('a', true, true)])]))).toBeNull();
  });
});
