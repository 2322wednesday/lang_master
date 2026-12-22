// Small React hooks shared by the 연습 tab screens.
import { useCallback, useEffect, useState } from 'react';

/** Current time, refreshed every `refreshMs` and when the app comes back to the foreground (due counts roll over at 04:00). */
export function useNow(refreshMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, refreshMs);
    const onVis = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [refreshMs]);
  return now;
}

function readSession<T>(key: string, fallback: T, valid: (v: unknown) => v is T): T {
  try {
    const raw = sessionStorage.getItem(key);
    if (raw == null) return fallback;
    const v: unknown = JSON.parse(raw);
    return valid(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

/**
 * useState that survives leaving the screen for a moment (e.g. Words → item → back) via sessionStorage.
 * `valid` guards against stale shapes from older builds.
 */
export function useSessionState<T>(key: string, initial: T, valid: (v: unknown) => v is T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => readSession(key, initial, valid));
  const set = useCallback(
    (v: T) => {
      setValue(v);
      try {
        sessionStorage.setItem(key, JSON.stringify(v));
      } catch {
        /* private mode / quota: keep it in memory only */
      }
    },
    [key],
  );
  return [value, set];
}

/** Retry counter for useAsync deps: const [attempt, retry] = useRetry(). */
export function useRetry(): [number, () => void] {
  const [n, setN] = useState(0);
  return [n, useCallback(() => setN((x) => x + 1), [])];
}

/** Remembers the scroll position when leaving through a row tap and restores it once on the way back. */
export function rememberScroll(key: string): void {
  try {
    sessionStorage.setItem(key, String(Math.round(window.scrollY)));
  } catch {
    /* ignore */
  }
}

export function useRestoreScroll(key: string, ready: boolean): void {
  useEffect(() => {
    if (!ready) return;
    let y = 0;
    try {
      y = Number(sessionStorage.getItem(key) ?? 0);
      sessionStorage.removeItem(key);
    } catch {
      return;
    }
    if (y > 0) requestAnimationFrame(() => window.scrollTo(0, y));
  }, [key, ready]);
}
