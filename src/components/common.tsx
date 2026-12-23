// Small shared widgets: AudioButton, confirm sheet (promise API), StrengthDot, Chips.
import { useEffect, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import type { Lang } from '../types/content';
import type { CardState } from '../types/state';
import type { VoiceId } from '../lib/spoken';
import { speak, stopSpeaking, unlockTts } from '../lib/tts';
import { unlockAudio } from '../lib/sfx';
import { strength } from '../lib/srs';
import { Sheet } from './ui';
import { Icon } from './Icon';

// ---------------------------------------------------------------- audio

/** Unlocks Web Audio, recorded voices and speech synthesis; call from the first tap of a flow. */
export function unlockAllAudio() {
  unlockAudio();
  unlockTts();
}

export function AudioButton({
  text,
  lang,
  slow,
  label,
  size = 22,
  className = 'icon-btn',
  voice,
  onPlay,
}: {
  text: string;
  lang: Lang;
  slow?: boolean;
  label?: string;
  size?: number;
  className?: string;
  /** whose recording to play when there are several (dialogue lines) */
  voice?: VoiceId;
  onPlay?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  useEffect(() => () => stopSpeaking(), []);
  return (
    <button
      type="button"
      className={`${className} ${busy ? 'playing' : ''}`}
      aria-label={label ?? (slow ? '천천히 듣기' : '듣기')}
      onClick={() => {
        unlockAllAudio();
        onPlay?.();
        setBusy(true);
        void speak(text, lang, { slow, voice }).finally(() => setBusy(false));
      }}
    >
      <Icon name={slow ? 'turtle' : 'speaker'} size={size} />
    </button>
  );
}

// ---------------------------------------------------------------- confirm sheet

export interface ConfirmOpts {
  title: string;
  body?: ReactNode;
  ok?: string;
  cancel?: string;
  tone?: 'en' | 'ja' | 'ok' | 'bad' | 'purple';
}

interface ConfirmState {
  opts: ConfirmOpts | null;
  resolve: ((v: boolean) => void) | null;
  ask(o: ConfirmOpts): Promise<boolean>;
  done(v: boolean): void;
}

export const useConfirm = create<ConfirmState>()((set, get) => ({
  opts: null,
  resolve: null,
  ask(o) {
    get().resolve?.(false);
    return new Promise<boolean>((resolve) => set({ opts: o, resolve }));
  },
  done(v) {
    get().resolve?.(v);
    set({ opts: null, resolve: null });
  },
}));

/** await confirmSheet({title, body, ok}) → true when confirmed. */
export function confirmSheet(o: ConfirmOpts): Promise<boolean> {
  return useConfirm.getState().ask(o);
}

/** Mounted once in App. */
export function ConfirmHost() {
  const { opts, done } = useConfirm();
  return (
    <Sheet open={!!opts} onClose={() => done(false)} label={opts?.title}>
      {opts && (
        <div className="stack">
          <div className="h3">{opts.title}</div>
          {opts.body && <div className="small">{opts.body}</div>}
          {/* stretch: when one label wraps to two lines, both buttons keep the same height */}
          <div className="row" style={{ gap: 8, alignItems: 'stretch' }}>
            <button type="button" className="btn ghost" style={{ flex: 1 }} onClick={() => done(false)}>
              {opts.cancel ?? '취소'}
            </button>
            <button type="button" className={`btn ${opts.tone ?? 'ok'}`} style={{ flex: 1 }} onClick={() => done(true)}>
              {opts.ok ?? '확인'}
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------- memory strength

export const STRENGTH_LABEL: Record<ReturnType<typeof strength>, string> = {
  new: '새 항목',
  learning: '익히는 중',
  young: '기억 중',
  mature: '오래 기억',
  leech: '약점',
};

export function StrengthDot({ card, withLabel }: { card?: CardState; withLabel?: boolean }) {
  const s = card ? strength(card) : 'new';
  return (
    <span className={`strength s-${s}`} title={STRENGTH_LABEL[s]}>
      <i />
      {withLabel && <span>{STRENGTH_LABEL[s]}</span>}
    </span>
  );
}

// ---------------------------------------------------------------- chips

export function Chips<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="chips" role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={o.value === value} className={`chip ${o.value === value ? 'on' : ''}`} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
