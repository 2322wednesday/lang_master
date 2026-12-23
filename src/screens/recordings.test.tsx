// @vitest-environment jsdom
// The recorded voices on the other screens: the sound check of onboarding (with and without a voice on the phone), the
// rows and the voice test of 진단, and the credits in 설정 › 정보. Runs on the real clips.ts, player.ts and tts.ts; the
// server, the storage, <audio> and the device voice are fakes (lib/media.fixture.ts).
import { StrictMode, act, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Route } from '../lib/router';
import { FakeAudio, fakePhone, record, type FakeLine } from '../lib/media.fixture';
import { SOUND_SAMPLES, VOICE_SAMPLES } from '../lib/spoken';

const PACKS: Record<string, FakeLine[]> = {
  'ja-app': [{ text: SOUND_SAMPLES.ja, lang: 'ja' }, { text: VOICE_SAMPLES.ja, lang: 'ja' }],
  'en-app': [{ text: SOUND_SAMPLES.en }, { text: VOICE_SAMPLES.en }],
};
function published(packs = PACKS) {
  const r = record(packs);
  r.index.voices = {
    ja: { f1: { name: 'さくら', model: 'Model A', credit: 'Voice A (CC BY 4.0)' }, m1: { name: 'Ren', credit: 'Voice A (CC BY 4.0)' } },
    en: { f1: { name: 'Emma', model: 'Model B' } },
  };
  r.files.set('index.json', new TextEncoder().encode(JSON.stringify(r.index)));
  return r.files;
}

let phone: ReturnType<typeof fakePhone>;
let root: Root | null = null;
let host: HTMLDivElement;

async function wait(ms = 0) {
  await act(async () => void (await new Promise((r) => setTimeout(r, ms))));
}
/** Waits until something is true (a phone without voices takes 1.5 s to say so). */
async function until(what: () => boolean) {
  for (let i = 0; i < 100 && !what(); i++) await wait(50);
  expect(what()).toBe(true);
}
type Screen = 'Onboarding' | 'Diagnostics' | 'Settings';
const SCREENS: Record<Screen, () => Promise<{ default: ComponentType<{ route: Route }> }>> = {
  Onboarding: () => import('./Onboarding'),
  Diagnostics: () => import('./Diagnostics'),
  Settings: () => import('./Settings'),
};
async function open(screen: Screen, files = published(), deviceVoices = true) {
  vi.resetModules();
  phone = fakePhone(files, { deviceVoices });
  const { initialState, useStore } = await import('../state/store');
  const View = (await SCREENS[screen]()).default;
  useStore.setState({ ...initialState(), hydrated: false });
  await (await import('../lib/clips')).ready(); // App.tsx has asked for it at the start
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <StrictMode>
        <View route={{ name: screen.toLowerCase(), params: {}, path: '/' } as Route} />
      </StrictMode>,
    ),
  );
  await wait(20);
}
async function tap(name: string) {
  const b = [...host.querySelectorAll('button')].find((x) => x.textContent!.trim() === name);
  if (!b) throw new Error(`no button "${name}" in: ${host.textContent}`);
  await act(async () => b.click());
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = () => {};
});
beforeEach(() => localStorage.clear());
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  host.remove();
  vi.unstubAllGlobals();
});

describe('onboarding · 소리를 확인해요', () => {
  const HEARD = '들렸나요? 안 들리면 볼륨과 무음 모드를 확인해 주세요.';
  const NONE = '이 기기에 음성이 없어요 — 글자로 학습할게요';
  const says = () => host.querySelector('.ob-sound.ja [role="status"]')!.textContent;
  async function soundStep(files = published(), deviceVoices = true) {
    await open('Onboarding', files, deviceVoices);
    await tap('시작해 볼게요');
    for (let i = 0; i < 3; i++) await tap('다음');
  }
  /** lets whatever is playing after `ms` end by itself */
  async function end(ms = 150) {
    await wait(ms);
    await act(async () => {
      if (FakeAudio.last && !FakeAudio.last.paused) FakeAudio.last.finish();
      if (phone.device.speaking) phone.device.finish();
    });
    await wait(20);
  }

  it('plays the recording, also on a phone without a voice of its own', async () => {
    await soundStep(published(), false);
    await tap('일본어 들어보기');
    await wait(1700); // by now it is clear that there is no voice
    expect(says()).toBe('재생 중…');
    await end();
    expect([says(), await phone.heard()]).toEqual([HEARD, [`|${SOUND_SAMPLES.ja}`]]);
  });

  it('neither a recording nor a voice: says so', async () => {
    await soundStep(published({}), false);
    await tap('일본어 들어보기');
    await until(() => says() !== '재생 중…');
    expect(says()).toBe(NONE);
  });

  it('a recording that cannot be fetched: the phone’s voice, or the same message without one', async () => {
    await soundStep();
    phone.server.state = 'down';
    await tap('일본어 들어보기');
    await end();
    expect([says(), phone.device.said.length]).toEqual([HEARD, 1]);
    await act(async () => root!.unmount());
    host.remove();

    await soundStep(published(), false);
    phone.server.state = 'down';
    await tap('일본어 들어보기');
    await end(1700);
    expect(says()).toBe(NONE);
  });

  it('without recordings the phone’s voice says it, as before', async () => {
    await soundStep(published({}));
    await tap('일본어 들어보기');
    await end();
    expect([says(), phone.device.said.length, await phone.heard()]).toEqual([HEARD, 1, []]);
  });
});

describe('진단', () => {
  const rows = (title: string) =>
    Object.fromEntries([...host.querySelectorAll(`section[aria-label="${title}"] dl > div`)].map((r) => [r.querySelector('dt')!.textContent, r.querySelector('dd')!.textContent]));
  const tests = () => [...host.querySelectorAll('section[aria-labelledby="diag-tests"] dd')].map((d) => d.textContent);

  it('shows what is recorded, what is on the phone and where the last sound came from', async () => {
    await open('Diagnostics');
    await wait(300);
    expect(rows('녹음된 음성')).toEqual({
      '녹음 파일': '4개 · 묶음 2개 · 0.1MB',
      '이 기기에 저장': '묶음 0개 · 0MB',
      '영어 녹음 음성': 'f1 Emma (Model B)',
      '일본어 녹음 음성': 'f1 さくら (Model A), m1 Ren',
      '마지막으로 들은 소리': '아직 없음',
      '음성 설정': '자연스러운 음성 · 모두 저장 끔',
      '녹음 속도': '영어 1 · 일본어 1',
    });
    const { downloadAll } = await import('../lib/clips');
    await act(async () => void (await downloadAll()));
    await tap('영어 음성');
    await wait(60);
    await act(async () => FakeAudio.last.finish());
    await wait(20);
    expect(tests()[0]).toMatch(/^\d+ ms 뒤 끝남 · 녹음\(저장한 묶음\) \(들렸는지 직접 확인해 주세요\)$/);
    await tap('다시 확인');
    await wait(300);
    expect(rows('녹음된 음성')).toMatchObject({ '이 기기에 저장': '묶음 2개 · 0.1MB', '마지막으로 들은 소리': '녹음(저장한 묶음)' });
  });

  it.each([
    ['there are no recordings', () => published({}), '없음'],
    ['the list of them cannot be loaded', () => new Map(), '목록을 불러오지 못함'],
  ])('one line when %s', async (_, files, value) => {
    await open('Diagnostics', files());
    await wait(300);
    expect(rows('녹음된 음성')).toEqual({ '녹음 파일': value });
    await tap('영어 음성');
    await wait(100);
    await act(async () => phone.device.finish());
    await wait(20);
    expect(tests()[0]).toMatch(/ ms 뒤 끝남 · 기기 음성 /);
  });

  it('the voice test works on a phone without speech synthesis: the recording plays, or it says 지원 안 함', async () => {
    await open('Diagnostics');
    vi.stubGlobal('speechSynthesis', undefined);
    Reflect.deleteProperty(globalThis, 'speechSynthesis');
    await wait(300);
    await tap('일본어 음성');
    await wait(60);
    await act(async () => FakeAudio.last.finish());
    await wait(20);
    expect(tests()[0]).toMatch(/녹음\(인터넷\)/);
    phone.server.state = 'down';
    await tap('영어 음성');
    await wait(200);
    expect(tests()[1]).toBe('지원 안 함');
  });
});

describe('설정 › 정보', () => {
  const info = () => [...host.querySelectorAll('p.me-row-desc')].map((p) => p.textContent!).filter((t) => t.includes('FSRS') || t.startsWith('음성:'));

  it('names the voices and their licences, each once', async () => {
    await open('Settings');
    expect(info()).toEqual([expect.stringContaining('소리는 미리 녹음한 AI 음성과 기기에 들어 있는 음성을 써요.'), '음성: Voice A (CC BY 4.0) · Model B']);
  });

  it('is as before without recordings', async () => {
    await open('Settings', published({}));
    expect(info()).toEqual([
      '복습 일정은 FSRS(ts-fsrs)로 계산하고, 소리는 기기에 들어 있는 음성을 써요. 콘텐츠와 앱은 Claude Code로 만들었어요. 기록은 서버 없이 이 기기에만 저장돼요.',
    ]);
    expect(host.textContent).not.toMatch(/자연스러운 음성|AI 음성|녹음/);
  });
});
