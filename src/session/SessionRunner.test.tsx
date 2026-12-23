// @vitest-environment jsdom
// Smoke tests of the session player in jsdom (StrictMode): every step view, grading, feedback,
// re-drill, match/speak outcomes, checkpoint exam mode, closing and in-flight resume.
import { StrictMode, act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item } from '../types/content';
import type { Outcome, Session, Step } from '../engine/types';
import type { FinishReport } from '../engine/finish';

const finish = vi.hoisted(() => ({ calls: [] as { session: Session; outcomes: Outcome[]; seconds: number }[], score: 50 }));
/** speak(): what it was given, and when it is over */
const speech = vi.hoisted(() => ({ said: [] as string[], over: Promise.resolve() as Promise<void> }));
vi.mock('../lib/clips', () => ({ prefetch: vi.fn(async () => {}) }));

vi.mock('../engine/finish', async (importOriginal) => {
  const real = await importOriginal<typeof import('../engine/finish')>();
  return {
    ...real,
    finishSession: async (session: Session, outcomes: Outcome[], seconds: number): Promise<FinishReport> => {
      finish.calls.push({ session, outcomes, seconds });
      const firsts = real.firstAttempts(outcomes);
      const wrong = firsts.filter((o) => !o.correct);
      return {
        xp: 23,
        bonus: 15,
        accuracy: firsts.length ? (firsts.length - wrong.length) / firsts.length : 0,
        perfect: !wrong.length,
        seconds,
        learned: session.newItemIds.length,
        reviewed: session.reviewItemIds.length,
        streakEvents: [{ type: 'streak-extended', value: 3 }],
        achievements: [],
        score: session.type === 'checkpoint' ? finish.score : undefined,
        passed: session.type === 'checkpoint' ? finish.score >= (session.passScore ?? 80) : undefined,
        dayXp: 40,
        goal: 30,
        goalReachedNow: true,
        qualified: true,
        wrong,
      };
    },
  };
});
vi.mock('../lib/tts', () => ({
  ttsSupported: () => false,
  voicesFor: async () => [],
  unlockTts: () => {},
  stopSpeaking: () => {},
  isSpeaking: () => false,
  speak: (text: string) => {
    speech.said.push(text);
    return speech.over;
  },
  speakLines: () => Promise.resolve(),
}));
vi.mock('../lib/sfx', () => ({
  unlockAudio: () => {},
  sfx: { correct: vi.fn(), wrong: vi.fn(), complete: vi.fn(), tap: vi.fn() },
}));

import { initialState, useStore } from '../state/store';
import { ConfirmHost } from '../components/common';
import { prefetch } from '../lib/clips';
import { sfx } from '../lib/sfx';
import { SessionRunner } from './SessionRunner';
import { INFLIGHT_KEY } from './inflight';

const water: Item = {
  id: 'ja-x-w01',
  lang: 'ja',
  kind: 'word',
  text: '{水|みず}',
  reading: 'みず',
  koPron: '미즈',
  meaning: '물',
  pos: '명사',
  examples: [{ text: '{水|みず}をください。', translation: '물을 주세요.' }],
};

const choice: Step = {
  kind: 'choice',
  mode: 'meaning',
  key: 'gen:meaning:ja-x-w01',
  lang: 'ja',
  itemIds: ['ja-x-w01'],
  instruction: '알맞은 뜻을 고르세요',
  prompt: '{水|みず}',
  promptLang: 'ja',
  audio: ['みず'],
  choices: [
    { text: '물', lang: 'ko', itemId: 'ja-x-w01' },
    { text: '불', lang: 'ko', itemId: 'ja-x-w02' },
  ],
  answer: 0,
  explanation: '**水**는 물이에요.',
};

const steps: Step[] = [
  { kind: 'intro', key: 'intro:ja-x-w01', lang: 'ja', itemIds: ['ja-x-w01'], item: water, showKoPron: true },
  choice,
  {
    kind: 'build',
    key: 'gen:build:ja-x-w01',
    lang: 'ja',
    itemIds: ['ja-x-w01'],
    instruction: '문장을 완성하세요',
    prompt: '물을 주세요',
    promptLang: 'ko',
    bank: ['ください', 'みず', 'が', 'を'],
    answers: [['みず', 'を', 'ください']],
  },
  {
    kind: 'type',
    key: 'gen:type:en-x-e01',
    lang: 'en',
    itemIds: ['en-x-e01'],
    instruction: '빈칸에 알맞은 표현을 입력하세요',
    prompt: '잠깐 연락하다',
    sentence: "Let's ___ next week.",
    translation: '다음 주에 잠깐 연락해요.',
    answers: ['touch base'],
  },
  {
    kind: 'match',
    key: 'gen:match:ja-x',
    lang: 'ja',
    itemIds: ['ja-x-w01', 'ja-x-w02'],
    instruction: '짝을 맞추세요',
    pairs: [
      { id: 'ja-x-w01', left: 'みず', leftLang: 'ja', right: '물', rightLang: 'ko' },
      { id: 'ja-x-w02', left: 'ひ', leftLang: 'ja', right: '불', rightLang: 'ko' },
    ],
  },
  { kind: 'speak', mode: 'recall', key: 'gen:speak:ja-x-w01', lang: 'ja', itemIds: ['ja-x-w01'], instruction: '일본어로 말해 보세요', text: '{水|みず}をください', translation: '물을 주세요' },
];

function lesson(over: Partial<Session> = {}): Session {
  return {
    id: 'lesson:ja-x-l1',
    type: 'lesson',
    lang: 'ja',
    title: '카페에서 주문하기',
    steps,
    newItemIds: ['ja-x-w01'],
    reviewItemIds: [],
    xpBase: 10,
    retryWrong: true,
    ...over,
  };
}

let root: Root | null = null;
let host: HTMLDivElement;

async function flush(ms = 0) {
  for (let i = 0; i < 4; i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, ms));
    });
}

async function render(el: ReactElement) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <StrictMode>
        {el}
        <ConfirmHost />
      </StrictMode>,
    ),
  );
  await flush();
}

async function unmount() {
  if (root) await act(async () => root!.unmount());
  root = null;
  host?.remove();
}

function all<T extends HTMLElement = HTMLElement>(selector: string): T[] {
  return [...document.body.querySelectorAll<T>(selector)];
}

function find<T extends HTMLElement = HTMLElement>(selector: string, text: string, exact = false): T {
  const el = all<T>(selector).find((e) => (exact ? e.textContent?.trim() === text : e.textContent?.includes(text)));
  if (!el) throw new Error(`no ${selector} with "${text}" in: ${host.textContent}`);
  return el;
}

async function click(el: HTMLElement, wait = 0) {
  await act(async () => el.click());
  await flush(wait);
}

async function typeInto(el: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const runner = (prepare: () => Promise<Session>, routeKey = '#/lesson/ja-x-l1') => <SessionRunner prepare={prepare} routeKey={routeKey} onRestart={() => {}} />;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
  window.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.('a');
    if (a && !a.getAttribute('href')?.startsWith('#')) e.preventDefault();
  });
});

beforeEach(() => {
  finish.calls.length = 0;
  finish.score = 50;
  speech.said.length = 0;
  speech.over = Promise.resolve();
  vi.mocked(prefetch).mockReset().mockResolvedValue();
  localStorage.clear();
  sessionStorage.clear();
  vi.mocked(sfx.correct).mockClear();
  vi.mocked(sfx.wrong).mockClear();
  vi.mocked(sfx.complete).mockClear();
  const s = initialState();
  s.settings.claude = { ...s.settings.claude, explained: true };
  useStore.setState({ ...s, hydrated: true });
});

afterEach(unmount);

describe('recorded voices', () => {
  it('fetches what the session says while its start card is on screen', async () => {
    await render(runner(() => Promise.resolve(lesson())));
    expect(find('button', '시작하기')).toBeTruthy();
    const lines = vi.mocked(prefetch).mock.calls.at(-1)![0];
    expect([...new Set(lines.map((l) => `${l.lang} ${l.text}`))]).toEqual([
      'ja 水',
      'ja 水をください。',
      'ja みず',
      'ja みずをください',
      'en touch base', // (a generated step brings its whole sentence: answerAudio)
      'ja ひ',
      'ja 水をください',
    ]);
  });

  it('not with 기기 음성, and trouble with it never keeps a session from starting', async () => {
    useStore.getState().setSettings({ voiceMode: 'device' });
    await render(runner(() => Promise.resolve(lesson())));
    expect(prefetch).not.toHaveBeenCalled();
    await unmount();
    useStore.getState().setSettings({ voiceMode: 'natural' });
    vi.mocked(prefetch).mockRejectedValue(new Error('no storage'));
    await render(runner(() => Promise.resolve(lesson())));
    expect(prefetch).toHaveBeenCalled();
    await click(find('button', '시작하기'));
    expect(host.textContent).toContain('미즈');
  });

  it('the response time starts when the prompt has been heard: an answer before that has none', async () => {
    let end = () => {};
    speech.over = new Promise((r) => (end = r));
    const only = (key: string): Step => ({ ...choice, key }) as Step;
    await render(runner(() => Promise.resolve(lesson({ steps: [only('a'), only('b')], retryWrong: false }))));
    await click(find('button', '시작하기'));
    await flush(100);
    expect(speech.said).toEqual(['みず']);
    await click(find('button.ss-choice', '물'));
    await click(find('button', '확인', true)); // still talking
    speech.over = Promise.resolve();
    await click(find('button', '계속', true));
    await flush(100);
    await click(find('button.ss-choice', '물'));
    await click(find('button', '확인', true)); // after the end
    await click(find('button', '계속', true));
    end();
    const [a, b] = finish.calls[0].outcomes;
    expect([a.key, a.rtMs]).toEqual(['a', null]);
    expect(b.key).toBe('b');
    expect(b.rtMs).toBeGreaterThanOrEqual(0);
  });
});

describe('SessionRunner', () => {
  it('plays a lesson through every step kind and reports full outcomes', async () => {
    await render(runner(() => Promise.resolve(lesson())));
    expect(host.textContent).toContain('카페에서 주문하기');
    expect(host.textContent).toContain('새 항목 1 · 문제 5');
    await click(find('button', '시작하기'));

    // intro card: 한글 발음 allowed by the step
    expect(host.textContent).toContain('미즈');
    expect(host.querySelector('[lang="ja"] ruby')).not.toBeNull();
    await click(find('button', '알겠어요'));

    // choice, wrong pick → red sheet with Claude link, re-drill scheduled
    const confirm = find<HTMLButtonElement>('button', '확인', true);
    expect(confirm.disabled).toBe(true);
    await click(find('button.ss-choice', '불'));
    await click(find('button', '확인', true));
    expect(sfx.wrong).toHaveBeenCalledTimes(1);
    expect(host.querySelector('.ss-feedback.bad')).not.toBeNull();
    expect(host.textContent).toContain('정답은 이거예요');
    expect(find<HTMLAnchorElement>('a', 'Claude에게 물어보기').getAttribute('href')).toContain('claude');
    expect(host.querySelector('.ss-fb-expl strong')?.textContent).toBe('水');
    await click(find('button', '계속', true));

    // build: tap tiles up, one back down, then answer
    await click(find('button.ss-tile', 'が'));
    await click(find('.ss-answer button.ss-tile', 'が'));
    expect(host.querySelectorAll('.ss-answer button.ss-tile').length).toBe(0);
    for (const t of ['みず', 'を', 'ください']) await click(find('.ss-bank button.ss-tile', t, true));
    await click(find('button', '확인', true));
    expect(host.querySelector('.ss-feedback.ok')).not.toBeNull();
    await click(find('button', '계속', true));

    // type: a typo is a near miss (correct) with a diff
    const input = host.querySelector<HTMLInputElement>('input.ss-type-input')!;
    expect(input.getAttribute('autocapitalize')).toBe('off');
    expect(input.getAttribute('autocorrect')).toBe('off');
    expect(input.getAttribute('spellcheck')).toBe('false');
    expect(input.getAttribute('enterkeyhint')).toBe('done');
    await typeInto(input, 'touch bse');
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    await flush();
    expect(host.querySelector('.ss-feedback.near')).not.toBeNull();
    expect(host.querySelector('.ss-diff-add')?.textContent).toBe('a');
    await click(find('button', '계속', true));

    // re-drill of the wrong choice, 3 positions later
    expect(host.textContent).toContain('다시 풀어 봐요');
    await click(find('button.ss-choice', '물'));
    await click(find('button', '확인', true));
    expect(host.querySelector('.ss-feedback.ok')).not.toBeNull();
    await click(find('button', '계속', true));

    // match: one mismatch, then both pairs
    await click(find('button.ss-match-tile', 'みず'));
    await click(find('button.ss-match-tile', '불'));
    expect(host.querySelectorAll('.ss-match-tile.bad').length).toBe(2);
    await flush(320);
    await click(find('button.ss-match-tile', 'みず'));
    await click(find('button.ss-match-tile', '물'));
    await click(find('button.ss-match-tile', 'ひ'));
    await click(find('button.ss-match-tile', '불'), 450);

    // speak card: flip, self-grade
    await click(find('button', '말해 봤어요'));
    expect(host.textContent).toContain('물을 주세요');
    await click(find('button', '잘 말했어요'));
    await flush();

    expect(finish.calls).toHaveLength(1);
    const { outcomes, session } = finish.calls[0];
    expect(session.newItemIds).toEqual(['ja-x-w01']);
    expect(outcomes.map((o) => [o.key, o.correct, !!o.redrill])).toEqual([
      ['gen:meaning:ja-x-w01', false, false],
      ['gen:build:ja-x-w01', true, false],
      ['gen:type:en-x-e01', true, false],
      ['gen:meaning:ja-x-w01', true, true],
      ['gen:match:ja-x#ja-x-w01', true, false],
      ['gen:match:ja-x#ja-x-w02', true, false],
      ['gen:speak:ja-x-w01', true, false],
    ]);
    expect(outcomes[0].confusedWith).toBe('ja-x-w02');
    expect(outcomes[0].given).toBe('불');
    expect(outcomes[2]).toMatchObject({ nearMiss: true, given: 'touch bse', expected: 'touch base' });
    expect(outcomes[4].hardCap).toBe(true);
    expect(outcomes[5].hardCap).toBe(true);
    expect(outcomes[6]).toMatchObject({ selfGrade: 3, format: 'speak' });
    for (const o of outcomes) {
      expect(typeof o.prompt).toBe('string');
      expect(o).toHaveProperty('rtMs');
      expect(o).toHaveProperty('slowMs');
    }

    // result view
    expect(host.textContent).toContain('레슨 완료!');
    expect(host.textContent).toContain('+23');
    expect(host.textContent).toContain('두 언어 보너스 +15');
    expect(host.textContent).toContain('연속 3일째!');
    expect(host.textContent).toContain('오늘 목표 달성!');
    expect(sfx.complete).toHaveBeenCalledTimes(1);
    expect(find<HTMLAnchorElement>('a', '오답 해설 받기 (Claude)')).toBeTruthy();
    expect(find('button', '홈으로')).toBeTruthy();
    expect(sessionStorage.getItem(INFLIGHT_KEY)).toBeNull();
  });

  it('shows a friendly empty state when nothing is due', async () => {
    await render(runner(() => Promise.resolve(lesson({ type: 'review', id: 'review:ja', steps: [], newItemIds: [] })), '#/review/ja'));
    expect(host.textContent).toContain('지금 복습할 항목이 없어요');
    expect(find('button', '홈으로')).toBeTruthy();
  });

  it('offers a retry when preparing fails', async () => {
    let n = 0;
    await render(
      runner(() => {
        n += 1;
        return n <= 2 ? Promise.reject(new Error('unit not found')) : Promise.resolve(lesson());
      }),
    );
    expect(host.textContent).toContain('학습을 준비하지 못했어요');
    await click(find('button', '다시 시도'));
    expect(host.textContent).toContain('시작하기');
  });

  it('runs a checkpoint as an exam: no feedback, section scores, wrong-answer review', async () => {
    const q = (key: string, section: string, answer: number): Step => ({ ...(choice as Extract<Step, { kind: 'choice' }>), key, mode: 'test', section, answer, itemIds: [] });
    const exam = lesson({
      id: 'checkpoint:cp1',
      type: 'checkpoint',
      title: 'N5 체크포인트 1',
      steps: [q('a1', '어휘', 0), q('a2', '문법', 1)],
      newItemIds: [],
      retryWrong: false,
      passScore: 70,
    });
    await render(runner(() => Promise.resolve(exam), '#/test/cp1'));
    expect(host.textContent).toContain('합격 기준은 70점');
    await click(find('button', '시작하기'));
    expect(host.textContent).toContain('어휘');
    await click(find('button.ss-choice', '물'));
    await click(find('button', '다음', true));
    expect(host.querySelector('.ss-feedback')).toBeNull();
    expect(sfx.correct).not.toHaveBeenCalled();
    expect(host.textContent).toContain('문법');
    await click(find('button.ss-choice', '물'));
    await click(find('button', '다음', true));

    expect(finish.calls).toHaveLength(1);
    expect(host.textContent).toContain('50점');
    expect(host.textContent).toContain('조금만 더 하면 돼요');
    expect(host.textContent).toContain('틀린 문제 다시 보기 · 1');
    expect(host.textContent).toContain('1/1');
    expect(host.textContent).toContain('0/1');
    await click(find('button', '결과 보기'));
    expect(host.textContent).toContain('점검 완료!');
  });

  it('starts every step at the top of the page, and brings the answered choices up above the sheet', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo');
    const scrollByWas = window.scrollBy;
    const scrollBy = vi.fn();
    window.scrollBy = scrollBy as unknown as typeof window.scrollBy;
    try {
      await render(runner(() => Promise.resolve(lesson())));
      await click(find('button', '시작하기'));
      expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
      scrollTo.mockClear();
      await click(find('button', '알겠어요'));
      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo).toHaveBeenLastCalledWith(0, 0);

      // the picked choice sits under the sheet (jsdom has no layout: fixed boxes)
      const box = (top: number, bottom: number) => () => ({ left: 0, right: 390, top, bottom, width: 390, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
      find('button.ss-choice', '불').getBoundingClientRect = box(600, 680);
      find('button.ss-choice', '물').getBoundingClientRect = box(500, 580);
      const sheetBox = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('ss-feedback') ? box(560, 844)() : box(0, 56)();
      });
      try {
        await click(find('button.ss-choice', '불'));
        await click(find('button', '확인', true));
        expect(scrollTo).toHaveBeenCalledTimes(1); // still the same step
        await flush(450); // the sheet has slid up (no animation in jsdom: the 400 ms fallback)
        expect(scrollBy).toHaveBeenCalledTimes(1);
        expect(scrollBy.mock.calls[0][0]).toMatchObject({ top: 680 - (560 - 12) });
      } finally {
        sheetBox.mockRestore();
      }
      await click(find('button', '계속'));
      expect(scrollTo).toHaveBeenCalledTimes(2);
    } finally {
      scrollTo.mockRestore();
      window.scrollBy = scrollByWas;
    }
  });

  it('discards a lesson on close and saves a partial review', async () => {
    await render(runner(() => Promise.resolve(lesson())));
    await click(find('button', '시작하기'));
    await click(find('button', '알겠어요'));
    await click(find('button[aria-label="그만하기"]', ''));
    expect(document.body.textContent).toContain('그만하면 이번 레슨 기록은 저장되지 않아요.');
    await click(find('button', '그만하기', true));
    expect(finish.calls).toHaveLength(0);
    await unmount();

    const review = lesson({ type: 'review', id: 'review:ja', steps: [choice, steps[2]], newItemIds: [], reviewItemIds: ['ja-x-w01', 'ja-x-w09'] });
    await render(runner(() => Promise.resolve(review), '#/review/ja'));
    await click(find('button', '시작하기'));
    await click(find('button.ss-choice', '물'));
    await click(find('button', '확인', true));
    await click(find('button[aria-label="그만하기"]', ''));
    expect(document.body.textContent).toContain('지금까지 푼 것만 저장할까요?');
    await click(find('button', '저장하고 마치기'));
    expect(finish.calls).toHaveLength(1);
    expect(finish.calls[0].outcomes).toHaveLength(1);
    expect(finish.calls[0].session.reviewItemIds).toEqual(['ja-x-w01']);
    expect(host.textContent).toContain('여기까지 저장했어요');
  });

  it('offers to resume after a reload and skips answered steps', async () => {
    await render(runner(() => Promise.resolve(lesson())));
    await click(find('button', '시작하기'));
    await click(find('button', '알겠어요'));
    await click(find('button.ss-choice', '물'));
    await click(find('button', '확인', true));
    expect(sessionStorage.getItem(INFLIGHT_KEY)).toContain('gen:meaning:ja-x-w01');
    await unmount();

    await render(runner(() => Promise.resolve(lesson())));
    expect(host.textContent).toContain('하던 학습이 있어요');
    expect(host.textContent).toContain('1문제까지 풀었어요');
    await click(find('button', '이어서 하기'));
    // intro and the answered choice are skipped: the build step comes next
    expect(host.querySelector('.ss-bank')).not.toBeNull();
    expect(host.textContent).toContain('1/5');
  });
});
