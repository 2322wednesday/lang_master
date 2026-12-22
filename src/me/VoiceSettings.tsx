// 설정 › 소리: per-language voice picker (voicesFor) with a preview sentence and a rate slider
// (0.6–1.2). iOS exposes only the built-in compact voices to web apps (docs/research/ios-pwa.md §1).
import { useEffect, useState, type CSSProperties } from 'react';
import type { Lang } from '../types/content';
import { useStore } from '../state/store';
import { speak, stopSpeaking, ttsSupported, voicesFor } from '../lib/tts';
import { unlockAllAudio } from '../components/common';
import { LangPill, TargetText } from '../components/ui';
import { Icon } from '../components/Icon';

export const VOICE_SAMPLES: Record<Lang, string> = {
  en: "Let's circle back on this after the meeting.",
  ja: '{今日|きょう}はいい{天気|てんき}ですね。',
};

const LANG_NAME: Record<Lang, string> = { en: '영어', ja: '일본어' };
export const RATE_MIN = 0.6;
export const RATE_MAX = 1.2;
const RATE_STEP = 0.05;

type VoiceLists = Record<Lang, SpeechSynthesisVoice[]>;

function sortVoices(list: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  return list.slice().sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
}

export function VoiceSettings() {
  const voiceURI = useStore((s) => s.settings.voiceURI);
  const ttsRate = useStore((s) => s.settings.ttsRate);
  const langOrder = useStore((s) => s.settings.langOrder);
  const supported = ttsSupported();
  const [voices, setVoices] = useState<VoiceLists | null>(supported ? null : { en: [], ja: [] });
  const [playing, setPlaying] = useState<Lang | null>(null);

  useEffect(() => {
    if (!supported) return;
    let alive = true;
    Promise.all([voicesFor('en'), voicesFor('ja')]).then(
      ([en, ja]) => alive && setVoices({ en: sortVoices(en), ja: sortVoices(ja) }),
      () => alive && setVoices({ en: [], ja: [] }),
    );
    return () => {
      alive = false;
      stopSpeaking();
    };
  }, [supported]);

  const setVoice = (lang: Lang, uri: string) => {
    const next = { ...useStore.getState().settings.voiceURI };
    if (uri) next[lang] = uri;
    else delete next[lang];
    useStore.getState().setSettings({ voiceURI: next });
  };

  const setRate = (lang: Lang, raw: string) => {
    const v = Math.round(Math.min(RATE_MAX, Math.max(RATE_MIN, Number(raw))) * 100) / 100;
    if (!Number.isFinite(v)) return;
    useStore.getState().setSettings({ ttsRate: { ...useStore.getState().settings.ttsRate, [lang]: v } });
  };

  const preview = (lang: Lang) => {
    unlockAllAudio();
    setPlaying(lang);
    void speak(VOICE_SAMPLES[lang], lang).finally(() => setPlaying((p) => (p === lang ? null : p)));
  };

  if (!supported) {
    return (
      <div className="me-row stacked">
        <p className="me-row-desc">이 브라우저는 음성 재생을 지원하지 않아요. 글자로 학습할 수 있어요.</p>
      </div>
    );
  }

  return (
    <>
      {langOrder.map((lang) => {
        const list = voices?.[lang] ?? [];
        const saved = voiceURI[lang];
        const value = saved && list.some((v) => v.voiceURI === saved) ? saved : '';
        const rate = ttsRate[lang];
        const selectId = `voice-${lang}`;
        const rateId = `rate-${lang}`;
        return (
          <div key={lang} className="me-row stacked me-voice">
            <div className="me-voice-head">
              <LangPill lang={lang} />
              <label className="me-row-title" htmlFor={selectId}>
                {LANG_NAME[lang]} 음성
              </label>
            </div>
            <select
              id={selectId}
              className="select"
              value={value}
              disabled={!voices || list.length === 0}
              onChange={(e) => setVoice(lang, e.currentTarget.value)}
            >
              <option value="">{voices ? '기본 음성 (자동 선택)' : '음성 목록을 불러오는 중…'}</option>
              {list.map((v, i) => (
                <option key={`${v.voiceURI}-${i}`} value={v.voiceURI}>
                  {v.name} · {v.lang}
                </option>
              ))}
            </select>
            {voices && list.length === 0 && (
              <p className="me-row-desc">이 기기에서 고를 수 있는 {LANG_NAME[lang]} 음성이 없어요. 기본 음성으로 들려 드려요.</p>
            )}
            <div className="me-voice-sample">
              <button
                type="button"
                className={`speaker small ${lang === 'ja' ? 'ja' : ''}`}
                aria-label={`${LANG_NAME[lang]} 음성 들어보기`}
                onClick={() => preview(lang)}
              >
                <Icon name={playing === lang ? 'wave' : 'speaker'} size={22} />
              </button>
              <TargetText text={VOICE_SAMPLES[lang]} lang={lang} className="me-voice-text" />
            </div>
            <div className="me-rate">
              <label htmlFor={rateId} className="me-row-desc">
                속도
              </label>
              <input
                id={rateId}
                type="range"
                className="me-range"
                style={{ '--fill': `${Math.round(((rate - RATE_MIN) / (RATE_MAX - RATE_MIN)) * 100)}%` } as CSSProperties}
                min={RATE_MIN}
                max={RATE_MAX}
                step={RATE_STEP}
                value={rate}
                onChange={(e) => setRate(lang, e.currentTarget.value)}
                aria-valuetext={`${rate.toFixed(2)}배`}
              />
              <output htmlFor={rateId} className="me-rate-value">
                {rate.toFixed(2)}×
              </output>
            </div>
          </div>
        );
      })}
      <div className="me-row stacked">
        <p className="me-row-desc">iPhone 설정에서 내려받은 고품질 음성은 웹 앱에서 쓸 수 없어요. 목록에 있는 음성 중에서 가장 자연스러운 것을 골라 주세요.</p>
      </div>
    </>
  );
}
