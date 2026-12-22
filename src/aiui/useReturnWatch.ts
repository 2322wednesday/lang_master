// Detects the learner coming back to Lang Master after a link opened Claude (or Safari, or the share sheet).
// arm() runs inside the tap that follows the link; `phase` becomes 'back' when the page was hidden and is
// visible again, or after `stillMs` when the page never hid (nothing opened, or an in-app view that does
// not hide the page). Listeners stay attached while mounted so no visibility change can be missed.
import { useCallback, useEffect, useRef, useState } from 'react';

export type WatchPhase = 'idle' | 'waiting' | 'back';

export interface ReturnWatch {
  phase: WatchPhase;
  /** the page was hidden at least once since arm() (Claude or another view came to the front) */
  left: boolean;
  arm(): void;
  reset(): void;
}

/** `resumed`: the screen was reloaded while waiting (iOS may evict a background web app) — treat as back. */
export function useReturnWatch(resumed = false, stillMs = 3000): ReturnWatch {
  const [phase, setPhase] = useState<WatchPhase>(resumed ? 'back' : 'idle');
  const [left, setLeft] = useState(resumed);
  const armed = useRef(false);
  const leftRef = useRef(resumed);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const markLeft = () => {
      if (!armed.current) return;
      leftRef.current = true;
      setLeft(true);
    };
    const onVisibility = () => {
      if (!armed.current) return;
      if (document.visibilityState === 'hidden') markLeft();
      else if (leftRef.current) setPhase('back');
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', markLeft);
    window.addEventListener('pageshow', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', markLeft);
      window.removeEventListener('pageshow', onVisibility);
      window.clearTimeout(timer.current);
    };
  }, []);

  const arm = useCallback(() => {
    armed.current = true;
    leftRef.current = false;
    setLeft(false);
    setPhase('waiting');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (armed.current && !leftRef.current) setPhase('back');
    }, stillMs);
  }, [stillMs]);

  const reset = useCallback(() => {
    armed.current = false;
    leftRef.current = false;
    window.clearTimeout(timer.current);
    setLeft(false);
    setPhase('idle');
  }, []);

  return { phase, left, arm, reset };
}
