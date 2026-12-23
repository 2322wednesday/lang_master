// Audio controls of the session player: ▶ / 🐢 buttons for one or more lines, and prompt auto-play.
import { useEffect, useRef, useState } from 'react';
import type { Lang } from '../types/content';
import { textOf, type Line } from '../lib/spoken';
import { speak, speakLines } from '../lib/tts';
import { unlockAllAudio } from '../components/common';
import { Icon } from '../components/Icon';

/** Speaks one line or several in order (resolves when done or interrupted). */
export function playLines(lines: readonly Line[], lang: Lang, slow = false): Promise<void> {
  const list = lines.filter((l) => textOf(l).trim());
  if (!list.length) return Promise.resolve();
  const only = list[0];
  if (list.length > 1) return speakLines(list, lang, { slow, gapMs: 350 });
  return typeof only === 'string' ? speak(only, lang, { slow }) : speak(only.text, lang, { slow, voice: only.voice });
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
  lines: readonly Line[];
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
export function AudioPair({ lines, lang, size = 'md', onPlay, disabled }: { lines: readonly Line[]; lang: Lang; size?: 'md' | 'lg'; onPlay?: () => void; disabled?: boolean }) {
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
export function useAutoplay(lines: readonly Line[] | undefined, lang: Lang, enabled: boolean, onPlay?: () => void, onAutoplay?: (done: Promise<void>) => void, delayMs = 280) {
  const first = useRef({ lines, lang, onPlay, onAutoplay });
  useEffect(() => {
    const { lines: l, lang: lg, onPlay: play, onAutoplay: started } = first.current;
    if (!enabled || !l?.some((x) => textOf(x).trim())) return;
    const t = setTimeout(() => {
      play?.();
      const done = playLines(l, lg);
      started?.(done);
    }, delayMs);
    return () => clearTimeout(t);
  }, [enabled, delayMs]);
}
