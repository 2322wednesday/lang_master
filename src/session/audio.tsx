// Audio controls of the session player: ▶ / 🐢 buttons for one or more lines, and prompt auto-play.
import { useEffect, useRef, useState } from 'react';
import type { Lang } from '../types/content';
import { speak, speakLines } from '../lib/tts';
import { unlockAllAudio } from '../components/common';
import { Icon } from '../components/Icon';

/** Speaks one line or several in order (resolves when done or interrupted). */
export function playLines(lines: readonly string[], lang: Lang, slow = false): Promise<void> {
  const list = lines.filter((l) => l.trim());
  if (!list.length) return Promise.resolve();
  return list.length === 1 ? speak(list[0], lang, { slow }) : speakLines(list, lang, { slow, gapMs: 350 });
}

export function SpeakButton({
  lines,
  lang,
  slow,
  size = 'md',
  label,
  disabled,
  onPlay,
}: {
  lines: readonly string[];
  lang: Lang;
  slow?: boolean;
  /** md = 48px, lg = 88px (audio-only prompts) */
  size?: 'md' | 'lg';
  label?: string;
  disabled?: boolean;
  onPlay?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return (
    <button
      type="button"
      className={`ss-speaker ${lang} ${size} ${slow ? 'slow' : ''} ${busy ? 'playing' : ''}`}
      aria-label={label ?? (slow ? '천천히 듣기' : '듣기')}
      disabled={disabled}
      onClick={() => {
        unlockAllAudio();
        onPlay?.();
        setBusy(true);
        void playLines(lines, lang, slow).finally(() => {
          if (alive.current) setBusy(false);
        });
      }}
    >
      <Icon name={slow ? 'turtle' : 'speaker'} />
    </button>
  );
}

/** ▶ + 🐢 pair. */
export function AudioPair({ lines, lang, size = 'md', onPlay, disabled }: { lines: readonly string[]; lang: Lang; size?: 'md' | 'lg'; onPlay?: () => void; disabled?: boolean }) {
  return (
    <span className={`ss-audio-pair ${size}`}>
      <SpeakButton lines={lines} lang={lang} size={size} onPlay={onPlay} disabled={disabled} />
      <SpeakButton lines={lines} lang={lang} slow size="md" onPlay={onPlay} disabled={disabled} />
    </span>
  );
}

/**
 * Plays the prompt audio once when a step appears (if allowed). The short delay lets the step
 * transition start and makes StrictMode's double effect harmless.
 */
export function useAutoplay(lines: readonly string[] | undefined, lang: Lang, enabled: boolean, onPlay?: () => void, onAutoplay?: (done: Promise<void>) => void, delayMs = 280) {
  const first = useRef({ lines, lang, onPlay, onAutoplay });
  useEffect(() => {
    const { lines: l, lang: lg, onPlay: play, onAutoplay: started } = first.current;
    if (!enabled || !l?.some((x) => x.trim())) return;
    const t = setTimeout(() => {
      play?.();
      const done = playLines(l, lg);
      started?.(done);
    }, delayMs);
    return () => clearTimeout(t);
  }, [enabled, delayMs]);
}
