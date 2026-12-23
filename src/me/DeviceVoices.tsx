// 설정 › 소리 › 기기 음성: per-language voice picker (voicesFor) with a sample sentence and a rate slider
// (0.6–1.2). iOS exposes only the built-in compact voices to web apps (docs/research/ios-pwa.md §1).
import { useEffect, useState } from 'react';
import type { Lang } from '../types/content';
import { useStore } from '../state/store';
import { VOICE_SAMPLES } from '../lib/spoken';
import { ttsSupported, voicesFor } from '../lib/tts';
import { LangPill, TargetText } from '../components/ui';
import { Icon } from '../components/Icon';
import { LANG_NAME, RateSlider, useSample } from './voiceParts';

const RATE_MIN = 0.6;
const RATE_MAX = 1.2;

type VoiceLists = Record<Lang, SpeechSynthesisVoice[]>;

function sortVoices(list: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  return list.slice().sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
}

export function DeviceVoices({ langs }: { langs: readonly Lang[] }) {
  const voiceURI = useStore((s) => s.settings.voiceURI);
  const ttsRate = useStore((s) => s.settings.ttsRate);
  const supported = ttsSupported();
  const [voices, setVoices] = useState<VoiceLists | null>(supported ? null : { en: [], ja: [] });
  const sample = useSample();

  useEffect(() => {
    if (!supported) return;
    let alive = true;
    Promise.all([voicesFor('en'), voicesFor('ja')]).then(
      ([en, ja]) => alive && setVoices({ en: sortVoices(en), ja: sortVoices(ja) }),
      () => alive && setVoices({ en: [], ja: [] }),
    );
    return () => {
      alive = false;
    };
  }, [supported]);

  const setVoice = (lang: Lang, uri: string) => {
    const next = { ...useStore.getState().settings.voiceURI };
    if (uri) next[lang] = uri;
    else delete next[lang];
    useStore.getState().setSettings({ voiceURI: next });
  };

  const setRate = (lang: Lang, v: number) => useStore.getState().setSettings({ ttsRate: { ...useStore.getState().settings.ttsRate, [lang]: v } });

  if (!supported) {
    return (
      <div className="me-row stacked">
        <p className="me-row-desc">이 브라우저는 음성 재생을 지원하지 않아요. 글자로 학습할 수 있어요.</p>
      </div>
    );
  }

  return (
    <>
      {langs.map((lang) => {
        const list = voices?.[lang] ?? [];
        const saved = voiceURI[lang];
        const value = saved && list.some((v) => v.voiceURI === saved) ? saved : '';
        const selectId = `voice-${lang}`;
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
                onClick={() => sample.play(lang)}
              >
                <Icon name={sample.isPlaying(lang) ? 'wave' : 'speaker'} size={22} />
              </button>
              <TargetText text={VOICE_SAMPLES[lang]} lang={lang} className="me-voice-text" />
            </div>
            <RateSlider id={`rate-${lang}`} value={ttsRate[lang]} min={RATE_MIN} max={RATE_MAX} onChange={(v) => setRate(lang, v)} />
          </div>
        );
      })}
      <div className="me-row stacked">
        <p className="me-row-desc">iPhone 설정에서 내려받은 고품질 음성은 웹 앱에서 쓸 수 없어요. 목록에 있는 음성 중에서 가장 자연스러운 것을 골라 주세요.</p>
      </div>
    </>
  );
}
