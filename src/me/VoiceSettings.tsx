// 설정 › 소리: which voice says the words and sentences. With recordings (lib/clips.ts) first the choice between
// 자연스러운 음성 and 기기 음성, then per language a sample in both voices and the speed, and the download for offline.
// Without any, or in a language that has none yet, the device voices (DeviceVoices.tsx).
import { useEffect } from 'react';
import type { Lang } from '../types/content';
import type { Settings } from '../types/state';
import { useStore } from '../state/store';
import { cancelDownload, findClip, hasClips, voices } from '../lib/clips';
import { loadRecordings, useRecordings } from '../lib/recordings';
import { lineKey, VOICE_SAMPLES } from '../lib/spoken';
import { stopSpeaking } from '../lib/tts';
import { LangPill, MixedText, TargetText } from '../components/ui';
import { Icon, type IconName } from '../components/Icon';
import { ControlRow } from './controls';
import { DeviceVoices } from './DeviceVoices';
import { SaveRecordings } from './SaveRecordings';
import { LANG_NAME, RateSlider, useSample } from './voiceParts';

/** Around the speed of the recording (1), as far as it still sounds natural. */
const RATE_MIN = 0.7;
const RATE_MAX = 1.3;

const MODES: { value: Settings['voiceMode']; icon: IconName; title: string; desc: string }[] = [
  { value: 'natural', icon: 'headphones', title: '자연스러운 음성', desc: '사람처럼 읽는 AI 음성이에요.' },
  { value: 'device', icon: 'speaker', title: '기기 음성', desc: '휴대폰에 들어 있는 음성이에요.' },
];

function VoiceModePicker({ value, onChange }: { value: Settings['voiceMode']; onChange: (v: Settings['voiceMode']) => void }) {
  return (
    <div className="me-order-grid" role="radiogroup" aria-label="음성">
      {MODES.map((m) => {
        const on = m.value === value;
        return (
          <button key={m.value} type="button" role="radio" aria-checked={on} className={`me-order ${on ? 'on' : ''}`} onClick={() => onChange(m.value)}>
            <span className="me-order-flow me-mode-top">
              <Icon name={m.icon} size={20} />
              {m.value === 'natural' && <span className="pill ok me-tier-rec">추천</span>}
            </span>
            <span className="me-order-title">{m.title}</span>
            <span className="me-order-desc">{m.desc}</span>
            <span className="me-check" aria-hidden="true">
              {on && <Icon name="check" size={16} />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const VOICES = [
  { id: 'f1', label: '여자 음성' },
  { id: 'm1', label: '남자 음성' },
] as const;

function RecordedVoice({ lang, sample }: { lang: Lang; sample: ReturnType<typeof useSample> }) {
  const rate = useStore((s) => s.settings.clipRate[lang]);
  const names = voices()[lang];
  const text = VOICE_SAMPLES[lang];
  // only a sample in exactly this voice will do
  const recorded = VOICES.filter((v) => findClip(lang, text, v.id)?.key === lineKey(lang, text, v.id));
  const setRate = (v: number) => useStore.getState().setSettings({ clipRate: { ...useStore.getState().settings.clipRate, [lang]: v } });
  return (
    <div className="me-row stacked me-voice">
      <div className="me-voice-head">
        <LangPill lang={lang} />
        <span className="me-row-title">{LANG_NAME[lang]} 음성</span>
      </div>
      {recorded.length > 0 && (
        <>
          <TargetText text={text} lang={lang} className="me-voice-text" />
          <div className="me-voice-picks">
            {recorded.map((v) => (
              <button
                key={v.id}
                type="button"
                className="btn ghost"
                aria-label={[LANG_NAME[lang], v.label, names?.[v.id]?.name, '들어보기'].filter(Boolean).join(' ')}
                onClick={() => sample.play(lang, v.id)}
              >
                <Icon name={sample.isPlaying(lang, v.id) ? 'wave' : 'speaker'} size={22} />
                <span className="me-voice-pick">
                  {v.label}
                  {names?.[v.id]?.name && <MixedText text={names[v.id]!.name} lang={lang} className="me-voice-name" />}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      <RateSlider id={`clip-rate-${lang}`} value={rate} min={RATE_MIN} max={RATE_MAX} onChange={setRate} />
    </div>
  );
}

export function VoiceSettings() {
  const langOrder = useStore((s) => s.settings.langOrder);
  const mode = useStore((s) => s.settings.voiceMode);
  const recordings = useRecordings((s) => !!s.status?.total);
  const sample = useSample();
  useEffect(() => void loadRecordings(), []);
  if (!recordings) return <DeviceVoices langs={langOrder} />;

  const natural = mode === 'natural';
  const recorded = natural ? langOrder.filter(hasClips) : [];
  const rest = langOrder.filter((l) => !recorded.includes(l));
  const choose = (voiceMode: Settings['voiceMode']) => {
    stopSpeaking();
    if (voiceMode === 'device') cancelDownload(); // its progress and 취소 go away with the other voices
    useStore.getState().setSettings({ voiceMode });
  };
  return (
    <>
      <ControlRow stacked title="음성" desc="단어와 문장을 읽어 주는 목소리예요.">
        <VoiceModePicker value={mode} onChange={choose} />
      </ControlRow>
      {recorded.map((lang) => (
        <RecordedVoice key={lang} lang={lang} sample={sample} />
      ))}
      {natural && <SaveRecordings />}
      {rest.length > 0 && <DeviceVoices langs={rest} />}
    </>
  );
}
