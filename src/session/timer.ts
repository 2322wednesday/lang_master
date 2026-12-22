// A stopwatch that can be paused for several independent reasons (page hidden, prompt audio playing).
// Response times and study seconds only count time the learner could actually act.

export type PauseReason = 'hidden' | 'audio';

const defaultNow = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class PausableClock {
  private acc = 0;
  private since: number | null;
  private readonly reasons: Set<PauseReason>;

  constructor(
    private readonly now: () => number = defaultNow,
    pausedFor: PauseReason[] = [],
  ) {
    this.reasons = new Set(pausedFor);
    this.since = this.reasons.size ? null : now();
  }

  pause(reason: PauseReason): void {
    if (!this.reasons.size && this.since != null) {
      this.acc += this.now() - this.since;
      this.since = null;
    }
    this.reasons.add(reason);
  }

  resume(reason: PauseReason): void {
    this.reasons.delete(reason);
    if (!this.reasons.size && this.since == null) this.since = this.now();
  }

  isPaused(reason?: PauseReason): boolean {
    return reason ? this.reasons.has(reason) : this.reasons.size > 0;
  }

  /** Running time in ms (paused spans excluded). */
  elapsed(): number {
    return this.acc + (this.since != null ? this.now() - this.since : 0);
  }
}

/** Clock for a new step: starts paused while the page is hidden. */
export function stepClock(): PausableClock {
  return new PausableClock(defaultNow, typeof document !== 'undefined' && document.hidden ? ['hidden'] : []);
}

/** Response times above this are not reliable (the learner probably looked away). */
export const MAX_RT_MS = 60_000;

/** Outcome.rtMs: null when unreliable (answered while the prompt audio was still playing, or > 60 s). */
export function responseTime(clock: PausableClock): number | null {
  if (clock.isPaused('audio')) return null;
  const ms = Math.round(clock.elapsed());
  return ms > MAX_RT_MS ? null : ms;
}
