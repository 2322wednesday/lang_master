import { useEffect } from 'react';
import { useStore } from './state/store';
import { navigate, useRoute } from './lib/router';
import { TabBar, ToastHost } from './components/ui';
import { UpdatePrompt } from './components/UpdatePrompt';
import { HandoffHost } from './components/AskClaude';
import { ConfirmHost } from './components/common';
import { FULLSCREEN, RouteView } from './screens/registry';

export default function App() {
  const hydrated = useStore((s) => s.hydrated);
  const theme = useStore((s) => s.settings.theme);
  const onboarded = useStore((s) => s.settings.onboarded);
  const route = useRoute();
  // First run (or after 초기화): every route except onboarding/diagnostics goes to the onboarding flow.
  const needsOnboarding = hydrated && !onboarded && route.name !== 'onboarding' && route.name !== 'diagnostics';

  useEffect(() => {
    void useStore.getState().hydrate();
  }, []);

  useEffect(() => {
    if (needsOnboarding) navigate('/onboarding', { replace: true });
  }, [needsOnboarding]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.dataset.theme = theme;
  }, [theme]);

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
