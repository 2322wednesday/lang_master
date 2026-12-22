// Small platform probes shared by Onboarding, Settings and Diagnostics (docs/research/ios-pwa.md §4, §6).
import { useEffect, useState } from 'react';
import type { DayKey } from '../types/state';
import { dayKey, nextRollover } from '../lib/dates';

/** Running as a Home Screen web app (iOS: navigator.standalone; others: display-mode). */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  const media = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  return media || nav.standalone === true;
}

/** iPhone / iPod / iPad (iPadOS reports a Mac UA with touch). */
export function isIos(ua: string = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean {
  if (/iPhone|iPad|iPod/.test(ua)) return true;
  return /Macintosh/.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1;
}

/** App version from the build env (VITE_APP_VERSION), falling back to package.json's 0.1.0. */
export function appVersion(): string {
  const v: unknown = import.meta.env.VITE_APP_VERSION;
  return typeof v === 'string' && v.trim() ? v.trim() : '0.1.0';
}

export function buildMode(): string {
  return import.meta.env.MODE;
}

/** The current study day; refreshes at the 04:00 rollover and when the app comes back to the front. */
export function useStudyDay(): DayKey {
  const [day, setDay] = useState(() => dayKey());
  useEffect(() => {
    const refresh = () => setDay(dayKey());
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setTimeout(refresh, Math.max(1000, nextRollover() - Date.now() + 1000));
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.clearTimeout(timer);
    };
  }, [day]);
  return day;
}

export type PersistState = 'granted' | 'not-granted' | 'unsupported';

/** navigator.storage.persisted() as a label-friendly state (never throws). */
export async function persistState(): Promise<PersistState> {
  try {
    if (!navigator.storage?.persisted) return 'unsupported';
    return (await navigator.storage.persisted()) ? 'granted' : 'not-granted';
  } catch {
    return 'unsupported';
  }
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}
