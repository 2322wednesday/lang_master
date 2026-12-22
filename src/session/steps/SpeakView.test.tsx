// @vitest-environment jsdom
// Speaking card with 자동 채점 (beta): while the recognizer listens nothing may play into the open
// microphone (no ▶, no flip with its auto-played model sentence); afterwards everything works again.
import { StrictMode, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpeakStep } from '../../engine/types';

const rec = vi.hoisted(() => ({
  resolve: null as ((alts: string[]) => void) | null,
  starts: 0,
}));

vi.mock('../../lib/tts', () => ({
  ttsSupported: () => true,
  voicesFor: async () => [],
  unlockTts: () => {},
  stopSpeaking: vi.fn(),
  isSpeaking: () => false,
  speak: vi.fn(() => Promise.resolve()),
  speakLines: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../lib/speech', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../lib/speech')>();
  return {
    ...real,
    recognitionSupported: () => true,
    recordingSupported: () => false,
    recognizeOnce: () => {
      rec.starts += 1;
      return { result: new Promise<string[]>((r) => (rec.resolve = r)), stop() {} };
    },
  };
});
vi.mock('../../lib/sfx', () => ({ unlockAudio: () => {}, sfx: { correct: vi.fn(), wrong: vi.fn(), complete: vi.fn(), tap: vi.fn() } }));

import { speak, speakLines } from '../../lib/tts';
import { SpeakView } from './SpeakView';

const step: SpeakStep = {
  kind: 'speak',
  mode: 'recall',
  key: 'gen:speak:ja-x-w01',
  lang: 'ja',
  itemIds: ['ja-x-w01'],
  instruction: '일본어로 말해 보세요',
  text: '{水|みず}をください',
  translation: '물을 주세요',
};

let host: HTMLDivElement;
let root: Root | null = null;

async function flush(ms = 0) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

function button(text: string, exact = false): HTMLButtonElement {
  const el = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => (exact ? b.textContent?.trim() === text : b.textContent?.includes(text)));
  if (!el) throw new Error(`no button "${text}" in: ${host.textContent}`);
  return el;
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(async () => {
  rec.resolve = null;
  rec.starts = 0;
  vi.mocked(speak).mockClear();
  vi.mocked(speakLines).mockClear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <StrictMode>
        <SpeakView step={step} autoplay speechAutoScore onSubmit={() => {}} />
      </StrictMode>,
    ),
  );
});

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  host.remove();
});

describe('SpeakView with speech recognition', () => {
  it('keeps the model voice away from a listening recognizer', async () => {
    await act(async () => button('말하고 자동 채점').click());
    expect(rec.starts).toBe(1);
    expect(button('듣는 중… 말해 보세요').disabled).toBe(true);

    // the bar waits for the recognizer: no flip, so no auto-played model sentence
    const said = button('듣는 중…', true);
    expect(said.classList.contains('grow')).toBe(true);
    expect(said.disabled).toBe(true);
    expect(button('모르겠어요').disabled).toBe(true);
    await act(async () => said.click());
    await flush(400);
    expect(host.querySelector('.ss-speak.back')).toBeNull();
    expect(speak).not.toHaveBeenCalled();

    // the recognizer hears the learner; then the card works as usual
    await act(async () => rec.resolve?.(['みずをください']));
    await flush();
    expect(host.textContent).toContain('들린 말');
    const done = button('말해 봤어요');
    expect(done.disabled).toBe(false);
    await act(async () => done.click());
    await flush(400);
    expect(host.querySelector('.ss-speak.back')).not.toBeNull();
    expect(speak).toHaveBeenCalledTimes(1); // the model sentence, after the mic closed
  });

  it('disables the shadowing ▶ buttons while listening', async () => {
    await act(async () =>
      root!.render(
        <StrictMode>
          <SpeakView step={{ ...step, mode: 'shadow' }} autoplay={false} speechAutoScore onSubmit={() => {}} />
        </StrictMode>,
      ),
    );
    const speakers = () => [...host.querySelectorAll<HTMLButtonElement>('button.ss-speaker')];
    expect(speakers().length).toBe(2);
    expect(speakers().every((b) => !b.disabled)).toBe(true);
    await act(async () => button('말하고 자동 채점').click());
    expect(speakers().every((b) => b.disabled)).toBe(true);
    await act(async () => rec.resolve?.(['みずをください']));
    await flush();
    expect(speakers().every((b) => !b.disabled)).toBe(true);
  });

  it('gives up waiting for a recognizer that never answers', async () => {
    vi.useFakeTimers();
    try {
      await act(async () => button('말하고 자동 채점').click());
      expect(button('듣는 중…', true).disabled).toBe(true);
      await act(async () => {
        vi.advanceTimersByTime(12_000);
      });
      expect(host.textContent).toContain('잘 듣지 못했어요');
      expect(button('말해 봤어요').disabled).toBe(false);
      // a late result of the abandoned run changes nothing
      await act(async () => rec.resolve?.(['みず']));
      expect(host.textContent).not.toContain('들린 말');
    } finally {
      vi.useRealTimers();
    }
  });
});
