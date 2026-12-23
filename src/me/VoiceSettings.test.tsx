// @vitest-environment jsdom
// 설정 › 소리 with and without recordings: the choice of voice, samples in the voice that the button names, the speeds,
// and the download through all its states on one button. Runs on the real clips.ts, player.ts and tts.ts; the server,
// the storage, <audio> and the device voice are fakes (lib/media.fixture.ts).
import { StrictMode, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lang } from '../types/content';
import type { Settings } from '../types/state';
import { FakeAudio, fakePhone, record, type FakeCaches, type FakeLine } from '../lib/media.fixture';
import { VOICE_SAMPLES } from '../lib/spoken';

const samples = (lang: Lang): FakeLine[] => [
  { text: VOICE_SAMPLES[lang], lang, voice: 'f1', plain: true },
  { text: VOICE_SAMPLES[lang], lang, voice: 'm1' },
];
const PACKS: Record<string, FakeLine[]> = {
  'ja-app': samples('ja'),
  'en-app': samples('en'),
  'ja-u01': [{ text: 'こんばんは', lang: 'ja' }],
  'en-c01': [{ text: 'Fair enough.' }],
  'en-t01': [{ text: 'postpone' }],
};
const NAMES = {
  ja: { f1: { name: 'さくら', credit: 'ⓒ Voice A' }, m1: { name: 'Ren' } },
  en: { f1: { name: 'Emma' }, m1: { name: 'Easton' } },
};

/** The files on the server; `bytes`: what the index says a pack weighs (to look at numbers only, not to download). */
function published(packs: Record<string, FakeLine[]> = PACKS, bytes?: number) {
  const r = record(packs);
  r.index.voices = NAMES;
  if (bytes) r.index.packs.forEach((p) => (p.bytes = bytes / r.index.packs.length));
  r.files.set('index.json', new TextEncoder().encode(JSON.stringify(r.index)));
  return r.files;
}

let phone: ReturnType<typeof fakePhone>;
let store: typeof import('../state/store').useStore;
let root: Root | null = null;
let host: HTMLDivElement;

async function wait(ms = 0) {
  await act(async () => void (await new Promise((r) => setTimeout(r, ms))));
}
/** Waits until something is true (a download takes some 20 ms a pack, giving up a second or two). */
async function until(what: () => boolean) {
  for (const t0 = Date.now(); Date.now() - t0 < 4000 && !what(); ) await wait(5);
  expect(what()).toBe(true);
}

/** Opens 설정 › 소리 on a phone that has just started the app. */
async function open(files = published(), settings: Partial<Settings> = {}, storage?: FakeCaches) {
  vi.resetModules();
  phone = fakePhone(files, { storage });
  const { initialState, useStore } = await import('../state/store');
  const { VoiceSettings } = await import('./VoiceSettings');
  const { ConfirmHost } = await import('../components/common');
  const { ToastHost } = await import('../components/ui');
  store = useStore;
  const s = initialState();
  store.setState({ ...s, settings: { ...s.settings, ...settings }, hydrated: false });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <StrictMode>
        <VoiceSettings />
        <ConfirmHost />
        <ToastHost />
      </StrictMode>,
    ),
  );
  await wait(60);
}
const now = () => store.getState().settings;

const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('button')];
const button = (name: string) => {
  const b = buttons().find((x) => (x.getAttribute('aria-label') ?? x.textContent)?.trim() === name);
  if (!b) throw new Error(`no button "${name}" among: ${buttons().map((x) => x.getAttribute('aria-label') ?? x.textContent).join(' | ')}`);
  return b;
};
const tap = (b: HTMLButtonElement) =>
  act(async () => {
    b.focus();
    b.click();
  });
/** the row with the download: its text, its button's label, the bar, the warning, and what is read out */
const save = () => {
  const row = host.querySelector('.me-save')!.closest('.me-row')!;
  const bar = row.querySelector('[role="progressbar"]');
  return {
    text: row.querySelector('.me-row-text')!.textContent,
    label: main().textContent,
    bar: bar && Number(bar.getAttribute('aria-valuenow')),
    note: row.querySelector('.me-note')?.textContent ?? null,
    said: row.querySelector('[role="status"]')!.textContent,
  };
};
const main = () => host.querySelector<HTMLButtonElement>('.me-save .btn')!;
/** the button that was tapped is still there and still has the focus */
const kept = (b: HTMLButtonElement) => main() === b && document.activeElement === b;
/** 지우기 in the sheet that asks */
const confirm = () => tap(document.querySelector<HTMLButtonElement>('[role="dialog"] .btn.bad')!);
const slide = (id: string, value: number) =>
  act(async () => {
    const el = document.getElementById(id) as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, String(value));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => localStorage.clear());
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  host.remove();
  vi.unstubAllGlobals();
});

describe('without recordings', () => {
  it.each([
    ['none have been made', () => published({})],
    ['the list of them cannot be loaded', () => new Map()],
  ])('%s: only the device voices, and not a word about others', async (_, files) => {
    await open(files());
    expect(host.querySelectorAll('select')).toHaveLength(2);
    expect(host.textContent).toContain('기본 음성 (자동 선택)');
    expect(host.textContent).toContain('iPhone 설정에서 내려받은 고품질 음성은 웹 앱에서 쓸 수 없어요');
    expect(host.textContent).not.toMatch(/자연스러운 음성|저장하기|기기 음성|추천/);
    expect(host.querySelector('[role="radiogroup"]')).toBeNull();
    await tap(button('일본어 음성 들어보기'));
    await wait(100);
    expect(phone.device.texts()).toEqual(['今日はいい天気ですね。']);
    expect(await phone.heard()).toEqual([]);
  });
});

const mode = (title: string) => buttons().find((b) => b.getAttribute('role') === 'radio' && b.textContent!.includes(title))!;

describe('with recordings', () => {
  it('has a sample in both voices, by name; each button plays its own recording', async () => {
    await open();
    expect(mode('자연스러운 음성').getAttribute('aria-checked')).toBe('true');
    expect(host.querySelectorAll('select')).toHaveLength(0);
    expect(host.textContent).not.toContain('iPhone 설정에서'); // belongs to the device voices
    for (const [name, sound] of [
      ['일본어 남자 음성 Ren 들어보기', 'm1|{今日|きょう}はいい{天気|てんき}ですね。'],
      ['일본어 여자 음성 さくら 들어보기', 'f1|{今日|きょう}はいい{天気|てんき}ですね。'],
      ['영어 여자 음성 Emma 들어보기', "f1|Let's circle back on this after the meeting."],
      ['영어 남자 음성 Easton 들어보기', "m1|Let's circle back on this after the meeting."],
    ]) {
      await tap(button(name));
      await wait(60);
      expect((await phone.heard()).at(-1)).toBe(sound);
    }
    expect(phone.device.said).toEqual([]);
  });

  it('shows which sample is playing, also when the same one is tapped twice', async () => {
    await open();
    const icon = (name: string) => button(name).querySelector('svg')!.innerHTML;
    const [emma, easton] = ['영어 여자 음성 Emma 들어보기', '영어 남자 음성 Easton 들어보기'];
    const quiet = icon(emma);
    await tap(button(emma));
    await wait(60);
    const playing = icon(emma);
    expect(playing).not.toBe(quiet);
    await tap(button(emma));
    await wait(60);
    expect(icon(emma)).toBe(playing);
    await tap(button(easton));
    await wait(60);
    expect([icon(emma), icon(easton)]).toEqual([quiet, playing]);
    await act(async () => FakeAudio.last.finish());
    await wait();
    expect(icon(easton)).toBe(quiet);
    expect(host.textContent).not.toContain('기기 음성으로 들려');
  });

  it('says so when the phone’s own voice had to step in for a sample', async () => {
    await open();
    phone.server.state = 'down';
    await tap(button('영어 여자 음성 Emma 들어보기'));
    await wait(150);
    expect(phone.device.texts()).toEqual(["Let's circle back on this after the meeting."]);
    await act(async () => phone.device.finish());
    await wait();
    expect(document.querySelector('.toast')?.textContent).toBe('이 음성을 받지 못해서 기기 음성으로 들려 드렸어요.');
  });

  it('기기 음성 brings back the picker and its speed, and the app speaks with it', async () => {
    await open();
    await tap(mode('기기 음성'));
    expect(now().voiceMode).toBe('device');
    expect(document.activeElement).toBe(mode('기기 음성'));
    expect(host.querySelectorAll('select')).toHaveLength(2);
    expect(host.textContent).toContain('iPhone 설정에서 내려받은');
    expect(host.querySelector('.me-save')).toBeNull();
    await tap(button('영어 음성 들어보기'));
    await wait(100);
    expect(phone.device.texts()).toEqual(["Let's circle back on this after the meeting."]);
    expect(await phone.heard()).toEqual([]);
    await tap(mode('자연스러운 음성'));
    expect(now().voiceMode).toBe('natural');
    expect(button('영어 여자 음성 Emma 들어보기')).toBeTruthy();
  });

  it('two speeds: one for the recordings, another for the device voice', async () => {
    await open();
    await slide('clip-rate-en', 1.15);
    expect(now()).toMatchObject({ clipRate: { en: 1.15, ja: 1 }, ttsRate: { en: 1, ja: 0.9 } });
    await tap(button('영어 여자 음성 Emma 들어보기'));
    await wait(60);
    expect(FakeAudio.last.playbackRate).toBe(1.15);
    await tap(mode('기기 음성'));
    await slide('rate-ja', 0.7);
    expect(now()).toMatchObject({ clipRate: { en: 1.15, ja: 1 }, ttsRate: { en: 1, ja: 0.7 } });
  });

  it('a language without recordings keeps its device voice', async () => {
    await open(published({ 'ja-app': PACKS['ja-app'], 'ja-u01': PACKS['ja-u01'] }));
    expect(button('일본어 여자 음성 さくら 들어보기')).toBeTruthy();
    expect([...host.querySelectorAll('select')].map((x) => x.id)).toEqual(['voice-en']);
    await tap(button('영어 음성 들어보기'));
    await wait(100);
    expect(phone.device.texts()).toEqual(["Let's circle back on this after the meeting."]);
  });

  it('offers a sample only in a voice that has one', async () => {
    await open(published({ ...PACKS, 'en-app': [samples('en')[0]] }));
    expect(button('영어 여자 음성 Emma 들어보기')).toBeTruthy();
    expect(buttons().some((b) => b.getAttribute('aria-label')?.includes('영어 남자'))).toBe(false);
  });
});

describe('모든 음성 저장하기', () => {
  const packs = () => phone.storage.files('lm-audio-packs').filter((f) => f.endsWith('.bin'));
  const FAILED = '음성을 다 받지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.';

  it('the size comes from the index', async () => {
    await open(published(PACKS, 38_400_000));
    expect(save().text).toBe('모든 음성 저장하기 · 38MB저장해 두면 오프라인에서도 들려요.');
    await act(async () => root!.unmount());
    host.remove();
    await open(published(PACKS, 9_420_000));
    expect(save().text).toContain('모든 음성 저장하기 · 9.4MB');
  });

  it('저장하기 → progress → saved → 지우기, all on one button that keeps the focus', async () => {
    await open();
    const b = main();
    expect(save()).toEqual({ text: '모든 음성 저장하기 · 0.1MB저장해 두면 오프라인에서도 들려요.', label: '저장하기', bar: null, note: null, said: '' });
    expect(now().audioOffline).toBe(false);

    await tap(b);
    expect(save()).toEqual({ text: expect.stringMatching(/^음성을 저장하고 있어요[\d.]+MB \/ 0\.1MB$/), label: '취소', bar: 0, note: null, said: '음성을 저장하고 있어요' });
    expect(now().audioOffline).toBe(true); // from now on new recordings come by themselves
    const said = new Set<string | null>();
    const bars = new Set<number | null>();
    await until(() => {
      said.add(save().said);
      bars.add(save().bar);
      return save().label !== '취소';
    });
    expect(bars.size).toBeGreaterThan(2);
    expect([...said].filter((x) => !/^(음성을 저장하고 있어요|(25|50|75)% 저장했어요|모든 음성이 저장됐어요)$/.test(x!))).toEqual([]);

    expect(save()).toEqual({ text: '모든 음성이 저장됐어요0.1MB · 오프라인에서도 들려요', label: '지우기', bar: 100, note: null, said: '모든 음성이 저장됐어요' });
    expect(kept(b)).toBe(true);
    expect(packs()).toHaveLength(5);
    expect(now()).toMatchObject({ audioOffline: true, audioCardSeen: true });

    await tap(b); // asks first
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('저장한 음성을 지울까요?휴대폰 공간 0.1MB가 비워져요. 인터넷이 될 때는 계속 이 음성으로 들려요.');
    await tap(button('취소'));
    await wait();
    expect([save().label, kept(b)]).toEqual(['지우기', true]);

    await tap(b);
    await confirm();
    await until(() => save().label === '저장하기');
    expect(save()).toMatchObject({ text: expect.stringContaining('모든 음성 저장하기 · 0.1MB'), bar: null, said: '저장한 음성을 지웠어요' });
    expect(kept(b)).toBe(true);
    expect(packs()).toEqual([]);
    expect(now()).toMatchObject({ audioOffline: false, audioCardSeen: true });
  });

  it('works offline afterwards', async () => {
    await open();
    await tap(main());
    await until(() => save().label === '지우기');
    phone.server.state = 'down';
    await tap(button('일본어 남자 음성 Ren 들어보기'));
    await wait(60);
    expect(await phone.heard()).toEqual(['m1|{今日|きょう}はいい{天気|てんき}ですね。']);
  });

  it('취소 keeps what is there, and 이어서 저장하기 goes on from it', async () => {
    await open();
    const b = main();
    await tap(b);
    await tap(b); // the second tap of a double tap
    expect([save().label, now().audioOffline]).toEqual(['취소', true]);
    await until(() => packs().length >= 2);
    phone.server.state = 'hang'; // the rest does not come
    await wait(500);
    await tap(b);
    await until(() => save().label !== '취소');
    expect(save()).toEqual({ text: expect.stringMatching(/^모든 음성 저장하기 · 남은 0\.1MB/), label: '이어서 저장하기', bar: expect.any(Number), note: null, said: '저장을 멈췄어요' });
    expect(save().bar).toBeGreaterThan(0);
    expect([now().audioOffline, kept(b)]).toEqual([false, true]);

    phone.server.state = 'up';
    const had = packs();
    phone.server.requests = [];
    await tap(b);
    await until(() => save().label === '지우기');
    expect(phone.server.asked().filter((f) => had.includes(f))).toEqual([]);
  });

  it('what a stopped download left can be deleted too', async () => {
    await open();
    phone.server.tamper = async (r) => (packs().length >= 2 ? new Response('?', { status: 500 }) : r);
    await tap(main());
    await until(() => save().label === '다시 시도');
    await tap(button('저장한 음성 지우기'));
    await confirm();
    await until(() => save().label === '저장하기');
    expect(packs()).toEqual([]);
    expect([save().note, document.activeElement === main()]).toEqual([null, true]);
  });

  it('no connection: says why, and 다시 시도 finishes it', async () => {
    await open();
    const b = main();
    phone.server.state = 'down';
    await tap(b);
    await until(() => save().label !== '취소');
    expect(save()).toMatchObject({ label: '다시 시도', note: FAILED, said: FAILED });
    expect([kept(b), now().audioOffline]).toEqual([true, true]); // the next start tries again by itself
    phone.server.state = 'up';
    await tap(b);
    expect(save()).toMatchObject({ label: '취소', note: null });
    await until(() => save().label === '지우기');
    expect(save().text).toContain('모든 음성이 저장됐어요');
  });

  it('no room on the phone: says so', async () => {
    await open();
    phone.storage.room = 60;
    await tap(main());
    await until(() => save().label !== '취소');
    expect(save().note).toBe('휴대폰에 남은 공간이 부족해서 음성을 다 저장하지 못했어요. 공간을 비우고 다시 시도해 주세요.');
  });

  it('follows a download that the app started by itself', async () => {
    await open(published(), { audioOffline: true });
    const { startClips } = await import('../lib/clips');
    await act(async () => void startClips(() => true));
    await until(() => save().label === '취소');
    await until(() => save().label === '지우기');
    expect(packs()).toHaveLength(5);
  });

  it('and can stop it: then it does not start by itself any more', async () => {
    await open(published(), { audioOffline: true });
    const { startClips } = await import('../lib/clips');
    await act(async () => void startClips(() => true));
    await until(() => save().label === '취소');
    phone.server.state = 'hang';
    await tap(main());
    await until(() => save().label !== '취소');
    expect(now().audioOffline).toBe(false);
  });

  it('stops when the learner goes back to the device voice; what is there stays', async () => {
    await open();
    await tap(main());
    await until(() => packs().length >= 2);
    phone.server.state = 'hang';
    const { currentDownload } = await import('../lib/clips');
    expect(currentDownload()).not.toBeNull();
    await tap(mode('기기 음성'));
    await until(() => currentDownload() === null);
    await tap(mode('자연스러운 음성'));
    expect([save().label, now().audioOffline]).toEqual(['이어서 저장하기', true]);
  });

  it('finds everything saved when the app starts again', async () => {
    await open();
    await tap(main());
    await until(() => save().label === '지우기');
    const { storage } = phone;
    await act(async () => root!.unmount());
    host.remove();
    await open(published(), { audioOffline: true }, storage);
    expect(save()).toMatchObject({ text: '모든 음성이 저장됐어요0.1MB · 오프라인에서도 들려요', said: '' });
  });
});
