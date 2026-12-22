// Shows a small banner when a new service-worker version (new content/app) is ready.
// Mounted once in App (the service worker registers on every screen), but the banner itself is only
// shown on 오늘 (docs/SPEC.md §3.2): never in the middle of a lesson.
import { useRegisterSW } from 'virtual:pwa-register/react';

export function UpdatePrompt({ show }: { show: boolean }) {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // iOS keeps installed PWAs alive for a long time: check for updates hourly and on focus.
      if (!reg) return;
      setInterval(() => void reg.update(), 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void reg.update();
      });
    },
  });
  if (!needRefresh || !show) return null;
  return (
    <div className="toast" role="alert" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <span>새 버전이 준비됐어요</span>
      <button type="button" className="btn ok" style={{ minHeight: 44, padding: '6px 14px' }} onClick={() => void updateServiceWorker(true)}>
        업데이트
      </button>
      <button type="button" className="btn text" style={{ minHeight: 44, color: 'inherit' }} onClick={() => setNeedRefresh(false)}>
        나중에
      </button>
    </div>
  );
}
