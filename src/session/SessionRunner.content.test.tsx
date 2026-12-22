// @vitest-environment jsdom
// Integration: real lessons built from the example unit (docs/examples/units/ja-u00.json) are played
// to the end by a generic driver (any answer), then finished with the real engine.
import { StrictMode, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { UnitContent } from '../types/content';

const unit = vi.hoisted(() => ({ current: null as UnitContent | null }));
vi.mock('../lib/content', async (importOriginal) => {
  const real = await importOriginal<typeof import('../lib/content')>();
  return {
    ...real,
    loadUnit: (id: string) => (unit.current && unit.current.id === id ? Promise.resolve(unit.current) : Promise.reject(new Error(`unit not found: ${id}`))),
  };
});
vi.mock('../lib/tts', () => ({
  ttsSupported: () => false,
  voicesFor: async () => [],
  unlockTts: () => {},
  stopSpeaking: () => {},
  isSpeaking: () => false,
  speak: () => Promise.resolve(),
  speakLines: () => Promise.resolve(),
}));
vi.mock('../lib/sfx', () => ({ unlockAudio: () => {}, sfx: { correct: () => {}, wrong: () => {}, complete: () => {}, tap: () => {} } }));

import { initialState, useStore } from '../state/store';
import { prepareLesson, prepareUnitReview } from '../engine/prepare';
import { SessionRunner } from './SessionRunner';

const jaUnit = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'docs/examples/units/ja-u00.json'), 'utf8')) as UnitContent;

let root: Root | null = null;
let host: HTMLDivElement;

async function flush(ms = 0) {
  for (let i = 0; i < 3; i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, ms));
    });
}

const buttons = (sel = 'button') => [...host.querySelectorAll<HTMLButtonElement>(sel)].filter((b) => !b.disabled);
const button = (text: string) => buttons().find((b) => b.textContent?.trim().startsWith(text));

async function click(el: HTMLElement, wait = 0) {
  await act(async () => el.click());
  await flush(wait);
}

/** Answers whatever step is on screen; returns false when no step control is left. */
async function drive(): Promise<boolean> {
  const next = button('계속');
  if (host.querySelector('.ss-feedback') && next) return click(next).then(() => true);
  const intro = button('알겠어요');
  if (intro) return click(intro).then(() => true);
  const choice = buttons('button.ss-choice')[0];
  if (choice) {
    await click(choice);
    await click(button('확인') ?? button('다음')!);
    return true;
  }
  const tile = buttons('.ss-bank button.ss-tile')[0];
  if (tile) {
    await click(tile);
    await click(button('확인') ?? button('다음')!);
    return true;
  }
  const input = host.querySelector<HTMLInputElement>('input.ss-type-input:not([readonly])');
  if (input) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'x');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(button('확인') ?? button('다음')!);
    return true;
  }
  if (host.querySelector('.ss-match')) {
    const cols = [...host.querySelectorAll('.ss-match-col')];
    for (const l of [...cols[0].querySelectorAll<HTMLButtonElement>('button')]) {
      for (const r of [...cols[1].querySelectorAll<HTMLButtonElement>('button')]) {
        if (l.disabled) break;
        if (r.disabled) continue;
        await click(l);
        await click(r, 320);
      }
    }
    await flush(450);
    return true;
  }
  const said = button('말해 봤어요');
  if (said) {
    await click(said);
    await click(button('잘 말했어요')!);
    return true;
  }
  const line = button('다음 대사');
  if (line) return click(line).then(() => true);
  const done = button('계속') ?? button('확인');
  if (done) return click(done).then(() => true);
  return false;
}

async function play(prepare: () => Promise<import('../engine/types').Session>, routeKey: string) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <StrictMode>
        <SessionRunner prepare={prepare} routeKey={routeKey} onRestart={() => {}} />
      </StrictMode>,
    ),
  );
  await flush();
  const start = button('시작하기');
  if (!start) throw new Error(`no start button: ${host.textContent}`);
  await click(start);
  let guard = 0;
  while (guard++ < 120 && !host.querySelector('.ss-result') && (await drive()));
  await flush();
  if (!host.querySelector('.ss-result')) throw new Error(`stuck after ${guard} moves: ${host.textContent}`);
}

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
  unit.current = jaUnit;
  localStorage.clear();
  sessionStorage.clear();
  useStore.setState({ ...initialState(), hydrated: true });
});

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  host?.remove();
});

describe('SessionRunner with real content', () => {
  for (const lesson of jaUnit.lessons) {
    it(`plays ${lesson.id} to the result view`, async () => {
      await play(() => prepareLesson(lesson.id), `#/lesson/${lesson.id}`);
      expect(host.querySelector('.ss-result')).not.toBeNull();
      expect(host.textContent).toContain('완료!');
      expect(useStore.getState().stats.totalXp).toBeGreaterThan(0);
    }, 30_000);
  }

  it('plays the unit review to the result view', async () => {
    await play(() => prepareUnitReview(jaUnit.id), `#/unit-review/${jaUnit.id}`);
    expect(host.querySelector('.ss-result') ?? host.querySelector('.empty')).not.toBeNull();
  }, 30_000);
});
