// Shared by the two halves of 설정 › 소리 (VoiceSettings, DeviceVoices): the ▶ sample and the speed slider.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Lang } from '../types/content';
import { lastSource } from '../lib/clips';
import { VOICE_SAMPLES, type VoiceId } from '../lib/spoken';
import { speak, stopSpeaking } from '../lib/tts';
import { unlockAllAudio } from '../components/common';
import { toast } from '../components/ui';

export const LANG_NAME: Record<Lang, string> = { en: '영어', ja: '일본어' };

const idOf = (lang: Lang, voice?: VoiceId) => `${lang}-${voice ?? 'device'}`;

/** Plays the sample sentence, in a recorded voice or (without `voice`) as the app speaks now, and knows which one is playing. */
export function useSample() {
  const [playing, setPlaying] = useState<string | null>(null);
  const run = useRef(0);
  useEffect(
    () => () => {
      run.current++;
      stopSpeaking();
    },
    [],
  );
  const play = (lang: Lang, voice?: VoiceId) => {
    unlockAllAudio();
    const my = ++run.current;
    setPlaying(idOf(lang, voice));
    void speak(VOICE_SAMPLES[lang], lang, { voice }).finally(() => {
      if (my !== run.current) return; // a newer one plays, or the screen is gone
      setPlaying(null);
      if (voice && lastSource() === 'device') toast('이 음성을 받지 못해서 기기 음성으로 들려 드렸어요.');
    });
  };
  return { play, isPlaying: (lang: Lang, voice?: VoiceId) => playing === idOf(lang, voice) };
}

const RATE_STEP = 0.05;

export function RateSlider({ id, value, min, max, onChange }: { id: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const change = (raw: string) => {
    const v = Math.round(Math.min(max, Math.max(min, Number(raw))) * 100) / 100;
    if (Number.isFinite(v)) onChange(v);
  };
  return (
    <div className="me-rate">
      <label htmlFor={id} className="me-row-desc">
        속도
      </label>
      <input
        id={id}
        type="range"
        className="me-range"
        style={{ '--fill': `${Math.round(((value - min) / (max - min)) * 100)}%` } as CSSProperties}
        min={min}
        max={max}
        step={RATE_STEP}
        value={value}
        onChange={(e) => change(e.currentTarget.value)}
        aria-valuetext={`${value.toFixed(2)}배`}
      />
      <output htmlFor={id} className="me-rate-value">
        {value.toFixed(2)}×
      </output>
    </div>
  );
}
