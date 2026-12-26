import { useEffect, useLayoutEffect, useRef } from 'react';
import { useStore } from './state/store';
import { navigate, useRoute } from './lib/router';
import { startClips } from './lib/clips';
import { buildFeed } from './lib/widgetFeed';
import { feedChanged, startWidgetLink } from './lib/widgetLink';
import { resolveSkin, seasonEndPatch, seasonOpenPatch, SEASON_END_COPY, shouldAskSeasonEnd } from './lib/season';
import { TabBar, ToastHost } from './components/ui';
import { UpdatePrompt } from './components/UpdatePrompt';
import { HandoffHost } from './components/AskClaude';
import { confirmSheet, ConfirmHost } from './components/common';
import { applySkin } from './components/Seasonal';
import { FULLSCREEN, RouteView } from './screens/registry';

export default function App() {
  const hydrated = useStore((s) => s.hydrated);
  const theme = useStore((s) => s.settings.theme);
  const onboarded = useStore((s) => s.settings.onboarded);
  // 기본 until the saved settings are in: someone who picked 기본 never sees a Christmas flash on the splash
  const skin = useStore((s) => (s.hydrated ? resolveSkin(s.settings) : 'default'));
  const route = useRoute();
  // First run (or after 초기화): every route except onboarding/diagnostics goes to the onboarding flow.
  const needsOnboarding = hydrated && !onboarded && route.name !== 'onboarding' && route.name !== 'diagnostics';
  const routeName = useRef(route.name);
  routeName.current = route.name;
  const asking = useRef(false);

  useEffect(() => {
    void useStore.getState().hydrate();
  }, []);

  // recorded voices: load their index, tidy up after a deploy, fetch new ones when the learner keeps them all offline
  useEffect(() => {
    if (!hydrated) return;
    const now = () => useStore.getState().settings;
    if (now().voiceMode !== 'device') void startClips(() => now().audioOffline && now().voiceMode !== 'device');
  }, [hydrated]);

  // the iPhone widget (설정 › 홈 화면 위젯): once connected, it hears about the streak, the cat and the skin
  useEffect(() => {
    if (!hydrated) return;
    void startWidgetLink(() => buildFeed(useStore.getState()));
    return useStore.subscribe((s, prev) => {
      if (s.stats !== prev.stats || s.pet !== prev.pet || s.settings !== prev.settings) feedChanged();
    });
  }, [hydrated]);

  useEffect(() => {
    if (needsOnboarding) navigate('/onboarding', { replace: true });
  }, [needsOnboarding]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.dataset.theme = theme;
  }, [theme]);

  // before paint, so the skin's decorations never flash unstyled
  useLayoutEffect(() => applySkin(skin), [skin]);

  // Season: the first open inside Dec 1 – Jan 6 turns the Christmas skin on (seasonOpenPatch); after the
  // season, ask once — on 오늘 only, never in a lesson or onboarding — whether to go back to 기본
  // (closing the sheet keeps the Christmas skin and still counts as the answer). Checked on hydrate, on every
  // route change and whenever the app comes back to the front.
  useEffect(() => {
    if (!hydrated) return;
    const check = () => {
      if (document.visibilityState === 'hidden') return;
      const st = useStore.getState();
      const patch = seasonOpenPatch(st.settings);
      if (patch) st.setSettings(patch);
      const settings = useStore.getState().settings;
      if (asking.current || !settings.onboarded || routeName.current !== 'today' || !shouldAskSeasonEnd(settings)) return;
      if (document.querySelector('.sheet')) return; // never stack on another sheet: asked on the next check
      asking.current = true;
      void confirmSheet({ title: SEASON_END_COPY.title, body: SEASON_END_COPY.body, ok: SEASON_END_COPY.back, cancel: SEASON_END_COPY.keep })
        .then((back) => useStore.getState().setSettings(seasonEndPatch(!back)))
        .finally(() => {
          asking.current = false;
        });
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [hydrated, route.name]);

  if (!hydrated || needsOnboarding) {
    return <div className="empty" style={{ paddingTop: '40dvh' }}>Lang Master</div>;
  }

  const full = FULLSCREEN.has(route.name);
  return (
    <>
      <main className={`app ${full ? 'fullscreen' : ''}`}>
        <RouteView route={route} />
      </main>
      {!full && <TabBar route={route} />}
      <ToastHost />
      <HandoffHost />
      <ConfirmHost />
      <UpdatePrompt show={route.name === 'today'} />
    </>
  );
}
