// @vitest-environment jsdom
// Smoke tests: render the Claude screens in jsdom (StrictMode) and drive their main flows.
import { StrictMode, act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { UnitContent } from '../types/content';
import type { Route } from '../lib/router';

const content = vi.hoisted(() => ({ units: new Map<string, UnitContent>() }));
vi.mock('../lib/content', async (importOriginal) => {
  const real = await importOriginal<typeof import('../lib/content')>();
  return {
    ...real,
    loadUnit: (id: string) => {
      const u = content.units.get(id);
      return u ? Promise.resolve(u) : Promise.reject(new Error(`unit not found: ${id}`));
    },
    loadBundledPractice: () => Promise.resolve(null),
  };
});

import { initialState, useStore } from '../state/store';
import { useToast } from '../components/ui';
import AiHub from '../screens/AiHub';
import Roleplay from '../screens/Roleplay';
import PracticeSet from '../screens/PracticeSet';
import ClaudeTest from '../screens/ClaudeTest';

const jaUnit = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'docs/examples/units/ja-u00.json'), 'utf8')) as UnitContent;
const enUnit: UnitContent = {
  id: 'en-c01',
  lang: 'en',
  title: 'Small talk at a conference',
  canDo: '학회에서 가볍게 대화를 시작할 수 있어요.',
  items: [
    { id: 'en-c01-e01', lang: 'en', kind: 'expression', text: 'touch base', meaning: '잠깐 연락하다', examples: [{ text: "Let's touch base next week.", translation: '다음 주에 연락해요.' }] },
    { id: 'en-c01-w01', lang: 'en', kind: 'word', text: 'follow up', pos: '구동사', meaning: '후속 조치하다', examples: [] },
  ],
  grammar: [{ id: 'en-c01-g01', title: 'Softening requests', explanation: '…', examples: [] }],
  lessons: [],
  dialogues: [],
  exercises: [],
  roleplay: { title: '커피 브레이크 대화', scenario: '학회 커피 브레이크에서 처음 만난 연구자와 대화해요.', myRole: '발표자', aiRole: '다른 연구자', goals: ['자기소개', '연락처 교환'] },
};

const route = (name: Route['name'], params: Record<string, string> = {}): Route => ({ name, params, path: '/' });

let root: Root | null = null;
let host: HTMLDivElement;

async function flush() {
  for (let i = 0; i < 4; i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
}

async function render(el: ReactElement) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(<StrictMode>{el}</StrictMode>));
  await flush();
}

async function unmount() {
  if (root) await act(async () => root!.unmount());
  root = null;
  host?.remove();
}

function find<T extends HTMLElement = HTMLElement>(selector: string, text: string, exact = false): T {
  const el = [...host.querySelectorAll<T>(selector)].find((e) => (exact ? e.textContent?.trim() === text : e.textContent?.includes(text)));
  if (!el) throw new Error(`no ${selector} with "${text}"`);
  return el;
}

async function click(el: HTMLElement) {
  await act(async () => el.click());
  await flush();
}

async function type(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function visibility(state: 'hidden' | 'visible') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  await act(async () => document.dispatchEvent(new Event('visibilitychange')));
  await flush();
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // not implemented by jsdom
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
  // jsdom cannot navigate to other origins: keep the link taps on the page (React handlers still run)
  window.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.('a');
    if (a && !a.getAttribute('href')?.startsWith('#')) e.preventDefault();
  });
});

beforeEach(() => {
  content.units.clear();
  content.units.set(jaUnit.id, jaUnit);
  content.units.set(enUnit.id, enUnit);
  localStorage.clear();
  const s = initialState();
  s.settings.claude = { ...s.settings.claude, explained: true };
  useStore.setState({ ...s, hydrated: true });
});

afterEach(unmount);

describe('Roleplay screen', () => {
  it('builds the Japanese hand-off and records the check-in once', async () => {
    await render(<Roleplay route={route('roleplay', { unitId: 'ja-u00' })} />);
    expect(host.textContent).toContain('카페에서 주문하기');
    expect(host.textContent).toContain('받아쓰기'); // JA text mode: dictation tip
    const link = find<HTMLAnchorElement>('a', 'Claude에서 시작');
    const prompt = decodeURIComponent(link.href.split('?q=')[1]);
    expect(prompt).toContain('[Lang Master · 일본어 회화 연습]');
    expect(prompt).toContain('〜をください'); // fallback: the unit's expression items
    expect(prompt).toContain('②한글 발음'); // unit shows 한글 발음

    await click(link);
    await click(find('button', 'Claude와 연습했어요'));
    expect(useStore.getState().stats.totalXp).toBe(10);
    expect(useStore.getState().stats.achievements['ai-first']).toBeTypeOf('number');
    expect(useToast.getState().msg).toContain('+10 XP');
    expect(host.textContent).toContain('기록했어요');
  });

  it('switches English to text with a difficulty', async () => {
    await render(<Roleplay route={route('roleplay', { unitId: 'en-c01' })} />);
    await click(find('button[role="radio"]', '텍스트'));
    await click(find('button', '어려움', true));
    const prompt = decodeURIComponent(find<HTMLAnchorElement>('a', 'Claude에서 시작').href.split('?q=')[1]);
    expect(prompt).toContain('[Lang Master · 영어 롤플레이]');
    expect(prompt).toContain('어려움: 회의적인 상대처럼 강하게 반론');
    expect(prompt).not.toContain('음성 모드로 할 거야');
    expect(localStorage.getItem('lm:rp:mode:en')).toBe('text');
  });

  it('shows an empty state without a role-play and an error for missing units', async () => {
    content.units.set('ja-u00', { ...jaUnit, roleplay: undefined });
    await render(<Roleplay route={route('roleplay', { unitId: 'ja-u00' })} />);
    expect(host.textContent).toContain('롤플레이가 아직 없어요');
    await unmount();
    await render(<Roleplay route={route('roleplay', { unitId: 'ja-u99' })} />);
    expect(host.textContent).toContain('다시 시도');
  });
});

describe('PracticeSet screen', () => {
  it('adds a pasted pack, enables 풀기 and prepares the Claude Code message', async () => {
    await render(<PracticeSet route={route('practiceSet', { unitId: 'en-c01' })} />);
    expect(find<HTMLButtonElement>('button', '풀기').disabled).toBe(true);
    const ask = decodeURIComponent(find<HTMLAnchorElement>('a', '새 문제 만들어').href.split('?q=')[1]);
    expect(ask).toContain('touch base | 표현 | 잠깐 연락하다');

    await click(find('button', '클립보드에서 붙여넣기'));
    expect(useToast.getState().msg).toContain('붙여넣');

    const json = JSON.stringify({
      schema: 'langmaster.practice.v1',
      lang: 'en',
      unit_id: 'en-c01',
      items: [{ id: 'en-c01-ai01', type: 'translate', source_ko: '다음 주에 연락해요.', answer: "Let's touch base next week.", explain_ko: '기본 표현' }],
    });
    await type(host.querySelector('textarea')!, '```json\n' + json + '\n```');
    await click(find('button', '추가', true));
    expect(useStore.getState().practice['en-c01']).toHaveLength(1);
    expect(find<HTMLButtonElement>('button', '풀기').disabled).toBe(false);
    expect(host.textContent).toContain('1문제를 추가했어요');
    expect(find('pre', 'langmaster.practice.v1').textContent).toContain('en-c01-ai01');

    await type(host.querySelector('textarea')!, '{"schema":"nope"}');
    await click(find('button', '추가', true));
    expect(host.textContent).toContain('추가하지 못했어요');
  });
});

describe('AiHub screen', () => {
  it('asks Claude, keeps notes for Claude Code and lists offline questions', async () => {
    useStore.getState().addRequest('question', '[Lang Master · 일본어 질문]\n테스트', 'offline:ja-u00 · 水');
    await render(<AiHub route={route('ai')} />);
    expect(host.textContent).toContain('보내지 않은 질문이 1개');
    expect(find<HTMLAnchorElement>('a', 'Claude에서 열기').href).toContain('claude.ai/new?q=');

    expect(find<HTMLButtonElement>('button', 'Claude에게 물어보기').disabled).toBe(true);
    await type(host.querySelector<HTMLTextAreaElement>('.ai-ask textarea')!, 'です와 ます는 어떻게 달라요?');
    const ask = decodeURIComponent(find<HTMLAnchorElement>('a', 'Claude에게 물어보기').href.split('?q=')[1]);
    expect(ask).toContain('내 질문: です와 ます는 어떻게 달라요?');

    await type(host.querySelector<HTMLTextAreaElement>('.ai-composer textarea')!, '듣기 문제를 더 만들어 줘');
    await click(find('.ai-composer button', '추가'));
    const notes = useStore.getState().requests.filter((r) => !r.context?.startsWith('offline:'));
    expect(notes.map((r) => r.text)).toEqual(['듣기 문제를 더 만들어 줘']);
    expect(find('pre', 'Lang Master → Claude Code').textContent).toContain('1) [요청');

    await click(find<HTMLButtonElement>('.ai-code button[aria-label="완료로 표시"]', ''));
    expect(useStore.getState().requests.find((r) => r.id === notes[0].id)?.done).toBe(true);
    expect(find('pre', 'Lang Master → Claude Code').textContent).toContain('따로 적은 요청 없음');
    expect(host.textContent).toContain('연결 테스트 하기');
  });
});

describe('ClaudeTest screen', () => {
  const openAndReturn = async (label: string) => {
    await click(find('a', label));
    await visibility('hidden');
    await visibility('visible');
  };

  it('walks the universal path and saves the result', async () => {
    useStore.getState().setSettings({ claude: { ...useStore.getState().settings.claude, fails: 3, explained: false } });
    await render(<ClaudeTest route={route('claudeTest')} />);
    await click(find('button', '테스트 시작'));
    await openAndReturn('Claude 열기');
    expect(host.textContent).toContain('테스트 문장이 그대로 들어 있었나요?');
    expect(host.textContent).not.toContain('아무것도 열리지 않았어요');
    await click(find('button.ct-answer', '예', true));
    await openAndReturn('Claude 다시 열기');
    await click(find('button.ct-answer', '예', true));
    expect(host.textContent).toContain('끝-1500');
    await openAndReturn('긴 문장으로 Claude 열기');
    await click(find('button.ct-answer', '예, 보여요'));
    await click(find('button', '건너뛰고 결과 보기'));
    expect(host.textContent).toContain('테스트를 마쳤어요');
    const claude = useStore.getState().settings.claude;
    expect(claude).toMatchObject({ route: 'universal', maxUrlLen: 12000, fails: 0, explained: true });
    expect(claude.testedAt).toBeTypeOf('number');
    expect(localStorage.getItem('lm:claude-test')).toBeNull();
  });

  it('falls back to copy-only and can step back', async () => {
    await render(<ClaudeTest route={route('claudeTest')} />);
    await click(find('button', '테스트 시작'));
    await openAndReturn('Claude 열기');
    await click(find('button.ct-answer', '비어 있었어요'));
    expect(host.textContent).toContain('Claude 앱 링크로 열기');
    await click(find('button', '이전 단계로'));
    expect(host.textContent).toContain('기본 링크로 열기');
    await openAndReturn('Claude 열기');
    await click(find('button.ct-answer', '비어 있었어요'));
    await openAndReturn('Claude 앱 링크로 열기');
    await click(find('button.ct-answer', '비어 있었어요'));
    await click(find('button', '결과 보기'));
    expect(useStore.getState().settings.claude).toMatchObject({ route: 'copy', maxUrlLen: 8000 });
  });

  it('resumes after a reload while Claude was open', async () => {
    await render(<ClaudeTest route={route('claudeTest')} />);
    await click(find('button', '테스트 시작'));
    await click(find('a', 'Claude 열기'));
    await unmount();
    await render(<ClaudeTest route={route('claudeTest')} />);
    await click(find('button', '하던 테스트 이어서 하기'));
    expect(host.textContent).toContain('테스트 문장이 그대로 들어 있었나요?');
  });
});
