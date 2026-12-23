// @vitest-environment jsdom
// "비교해서 듣기" plays the model sentence and then the learner's own recording. Interrupted by ▶ or by leaving the
// app, the own recording must not start afterwards.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { SpeakStep } from '../../engine/types';
import { FakeAudio, fakePhone, record } from '../../lib/media.fixture';

const MINE = 'blob:mine';
vi.mock('../../lib/speech', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/speech')>()),
  recognitionSupported: () => false,
  recordingSupported: () => true,
  startRecording: async () => ({ stop: async () => ({ url: 'blob:mine', blob: new Blob([]) }), cancel() {} }),
}));
vi.mock('../../lib/sfx', () => ({ unlockAudio: () => {}, sfx: { correct: vi.fn(), wrong: vi.fn(), complete: vi.fn(), tap: vi.fn() } }));

const step: SpeakStep = { kind: 'speak', mode: 'recall', key: 'k', lang: 'ja', itemIds: ['i'], instruction: '말해 보세요', text: '水をください', translation: '물을 주세요' };
let host: HTMLDivElement;
let root: Root;
let hidden = false;
/** starts of the own recording that can be heard (it is primed without sound inside the tap) */
let own: number;

const wait = (ms = 20) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const tap = async (label: string) => {
  const b = [...host.querySelectorAll('button')].find((x) => (x.getAttribute('aria-label') ?? x.textContent ?? '').includes(label));
  if (!b) throw new Error(`no "${label}" in: ${host.textContent}`);
  await act(async () => b.click());
  await wait();
};

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(async () => {
  vi.resetModules();
  fakePhone(record({ 'ja-u01': [{ text: '水をください', lang: 'ja' }] }).files);
  own = 0;
  const play = FakeAudio.prototype.play;
  vi.spyOn(FakeAudio.prototype, 'play').mockImplementation(function (this: FakeAudio) {
    if (this.src === MINE && !this.muted) own++;
    return play.call(this);
  });
  hidden = false;
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  const { useStore, initialState } = await import('../../state/store');
  useStore.setState({ ...initialState(), hydrated: true });
  const { SpeakView } = await import('./SpeakView');
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => root.render(<SpeakView step={step} autoplay={false} speechAutoScore={false} onSubmit={() => {}} />));
  await tap('녹음해서 비교');
  await tap('녹음 멈추기');
  await tap('말해 봤어요');
  await tap('비교해서 듣기');
  await wait(100);
  expect(own).toBe(0); // the model sentence comes first
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const model = () => FakeAudio.all.find((a) => a.src !== MINE && !a.paused);

it('plays the own recording after the model sentence', async () => {
  await act(async () => model()!.finish());
  await wait();
  expect(own).toBe(1);
});

it('interrupted half way, both can be heard again at once', async () => {
  const button = () => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('내 녹음 듣기'))!;
  await act(async () => model()!.finish());
  await wait();
  expect(button().disabled).toBe(true);
  await act(async () => FakeAudio.all.find((a) => a.src === MINE && !a.paused)!.interrupt()); // a call
  await wait();
  expect(button().disabled).toBe(false);
});

it('▶ stops it: only the model sentence is heard again', async () => {
  await tap('듣기');
  await act(async () => model()!.finish());
  await wait(100);
  expect(own).toBe(0);
});

it('leaving the app stops it', async () => {
  hidden = true;
  await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
  await act(async () => model()?.finish());
  await wait(100);
  expect(own).toBe(0);
});
