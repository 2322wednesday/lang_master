// Small hooks shared by the home/learn screens.
import { useEffect, useState } from 'react';
import { nextRollover } from '../lib/dates';

/**
 * Current time that refreshes when the app comes back to the foreground (iOS keeps standalone apps
 * alive for days), every `tickMs` while visible (learning steps fall due by the minute) and right
 * after the 04:00 study-day rollover.
 */
export function useNow(tickMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      if (document.visibilityState === 'hidden') return;
      const untilRollover = nextRollover() - Date.now() + 1000;
      timer = setTimeout(() => {
        setNow(Date.now());
        schedule();
      }, Math.max(1000, Math.min(tickMs, untilRollover)));
    };
    const wake = () => {
      if (document.visibilityState !== 'hidden') setNow(Date.now());
      schedule();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', wake);
    schedule();
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pageshow', wake);
    };
  }, [tickMs]);
  return now;
}

/**
 * After navigating to a lazily loaded screen, scroll to the element with this id once it renders
 * (e.g. Settings' "backup" section). Gives up quietly after `timeoutMs`.
 */
export function scrollToElementWhenReady(id: string, timeoutMs = 4000, offset = 64): void {
  const start = Date.now();
  const scroll = () => {
    const el = document.getElementById(id);
    if (el) window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - offset) });
  };
  const tick = () => {
    // found: wait a moment so the screen's own mount effects (e.g. scroll to top) run first
    if (document.getElementById(id)) setTimeout(scroll, 80);
    else if (Date.now() - start < timeoutMs) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Start a newly opened screen at the top (the hash router keeps the previous scroll position). */
export function useScrollTop(key: string): void {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [key]);
}

/** localStorage-backed text (drafts). Storage failures (private mode, quota) are ignored. */
export function useStoredText(key: string): [string, (v: string) => void] {
  const [value, setValue] = useState(() => readStored(key));
  useEffect(() => {
    setValue(readStored(key));
  }, [key]);
  const update = (v: string) => {
    setValue(v);
    try {
      if (v) localStorage.setItem(key, v);
      else localStorage.removeItem(key);
    } catch {
      /* draft stays in memory */
    }
  };
  return [value, update];
}

function readStored(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}
