// @vitest-environment jsdom
// App start and the recorded voices: what is new is only fetched by itself for a learner who keeps them all on the
// phone, and nothing at all is asked for with the device voice. What startClips does then: lib/clips.test.ts.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Settings } from './types/state';

const startClips = vi.hoisted(() => vi.fn(async (_offline: () => boolean) => {}));
vi.mock('./lib/clips', async (original) => ({ ...(await original<typeof import('./lib/clips')>()), startClips }));
vi.mock('./screens/registry', () => ({ FULLSCREEN: new Set(), RouteView: () => null }));
vi.mock('./components/UpdatePrompt', () => ({ UpdatePrompt: () => null }));

import App from './App';
import { initialState, useStore } from './state/store';

let root: Root | null = null;
async function openApp(settings: Partial<Settings>) {
  startClips.mockClear();
  const s = initialState();
  useStore.setState({ ...s, hydrated: false });
  // the saved state arrives a moment later, as from IndexedDB
  const hydrate = vi.fn(async () => useStore.setState({ settings: { ...s.settings, onboarded: true, skin: 'default', ...settings }, hydrated: true }));
  useStore.setState({ hydrate } as Partial<ReturnType<typeof useStore.getState>>);
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => root!.render(<App />));
  expect(hydrate).toHaveBeenCalled();
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(async () => {
  await act(async () => root!.unmount());
  document.body.replaceChildren();
});

describe('App start', () => {
  it('fetches new recordings by itself when they are all kept on the phone', async () => {
    await openApp({ audioOffline: true });
    expect(startClips).toHaveBeenCalledTimes(1);
    const [offline] = startClips.mock.calls[0];
    expect(offline()).toBe(true);
    // the server is slow, and the learner changes their mind in the meantime
    act(() => useStore.getState().setSettings({ voiceMode: 'device' }));
    expect(offline()).toBe(false);
    act(() => useStore.getState().setSettings({ voiceMode: 'natural', audioOffline: false }));
    expect(offline()).toBe(false);
  });

  it('else only looks what there is', async () => {
    await openApp({ audioOffline: false });
    expect(startClips.mock.calls.map(([offline]) => offline())).toEqual([false]);
  });

  it('and leaves the recordings alone with the device voice', async () => {
    await openApp({ audioOffline: true, voiceMode: 'device' });
    expect(startClips).not.toHaveBeenCalled();
  });
});
