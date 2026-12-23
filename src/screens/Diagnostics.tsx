// 진단 (docs/SPEC.md §3.17): device/browser capabilities for this iPhone, plus optional hands-on
// tests (voice playback, speech recognition, a 3-second recording). "진단 결과 복사" copies the
// text that was computed before the tap (clipboard writes must happen inside the tap on iOS).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Lang } from '../types/content';
import type { Route } from '../lib/router';
import { lastSource } from '../lib/clips';
import { speak, stopSpeaking, ttsSupported } from '../lib/tts';
import { recognitionSupported, recognizeOnce, recordingSupported, startRecording, type Recording } from '../lib/speech';
import { TopBar, toast } from '../components/ui';
import { CopyButton } from '../components/AskClaude';
import { unlockAllAudio } from '../components/common';
import { Icon } from '../components/Icon';
import { collectDiagnostics, formatDiagnostics, SOURCE_KO, type DiagRow, type DiagSection } from '../me/diagnostics';
import { formatBytes } from '../me/platform';
import { VOICE_SAMPLES } from '../lib/spoken';

const LANG_NAME: Record<Lang, string> = { en: '영어', ja: '일본어' };
const RECORD_MS = 3000;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function errMessage(e: unknown): string {
  return e instanceof Error ? e.message || e.name : String(e);
}

export default function Diagnostics({ route: _route }: { route: Route }) {
  const [sections, setSections] = useState<DiagSection[] | null>(null);
  const [at, setAt] = useState(() => Date.now());
  const [failed, setFailed] = useState(false);
  const [tests, setTests] = useState<DiagRow[]>([]);
  const [running, setRunning] = useState<string | null>(null);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const alive = useRef(true);
  const recRef = useRef<Recording | null>(null);

  const run = useCallback(() => {
    setSections(null);
    setFailed(false);
    collectDiagnostics().then(
      (s) => {
        if (!alive.current) return;
        setSections(s);
        setAt(Date.now());
      },
      () => alive.current && setFailed(true),
    );
  }, []);

  useEffect(() => {
    alive.current = true;
    run();
    return () => {
      alive.current = false;
      stopSpeaking();
      recRef.current?.cancel();
    };
  }, [run]);

  useEffect(() => () => {
    if (clipUrl) URL.revokeObjectURL(clipUrl);
  }, [clipUrl]);

  const addTest = (label: string, value: string) => {
    if (!alive.current) return;
    setTests((t) => [...t.filter((r) => r.label !== label), { label, value }]);
  };

  const testVoice = (lang: Lang) => {
    if (running) return;
    unlockAllAudio(); // inside the tap: iOS needs a gesture for the first utterance
    const label = `${LANG_NAME[lang]} 음성 재생`;
    setRunning(label);
    const t0 = performance.now();
    speak(VOICE_SAMPLES[lang], lang).then(
      () => {
        const from = lastSource() ?? 'device';
        if (from === 'device' && !ttsSupported()) addTest(label, '지원 안 함');
        else addTest(label, `${Math.round(performance.now() - t0)} ms 뒤 끝남 · ${SOURCE_KO[from]} (들렸는지 직접 확인해 주세요)`);
      },
      (e: unknown) => addTest(label, `오류: ${errMessage(e)}`),
    ).finally(() => alive.current && setRunning(null));
  };

  const testRecognition = () => {
    if (running) return;
    const label = '음성 인식(영어)';
    if (!recognitionSupported()) {
      addTest(label, '지원 안 함');
      return;
    }
    setRunning(label);
    toast("영어로 'Good morning'이라고 말해 보세요", 3000);
    const t0 = performance.now();
    const h = recognizeOnce('en', 7000); // started inside the tap
    h.result.then(
      (alts) => addTest(label, `"${alts[0]}" (${Math.round(performance.now() - t0)} ms, 후보 ${alts.length}개)`),
      (e: unknown) => addTest(label, `오류: ${errMessage(e)}`),
    ).finally(() => alive.current && setRunning(null));
  };

  const testRecording = () => {
    if (running) return;
    const label = '녹음 3초';
    if (!recordingSupported()) {
      addTest(label, '지원 안 함');
      return;
    }
    setRunning(label);
    toast('3초 동안 아무 말이나 해 보세요', RECORD_MS);
    (async () => {
      const rec = await startRecording(RECORD_MS + 2000);
      recRef.current = rec;
      await sleep(RECORD_MS);
      const { blob, url } = await rec.stop();
      recRef.current = null;
      if (!alive.current) {
        URL.revokeObjectURL(url);
        return;
      }
      setClipUrl(url);
      addTest(label, `${blob.type || '형식 정보 없음'} · ${formatBytes(blob.size)}`);
    })()
      .catch((e: unknown) => addTest(label, `오류: ${errMessage(e)}`))
      .finally(() => alive.current && setRunning(null));
  };

  const playClip = () => {
    if (!clipUrl) return;
    const audio = new Audio(clipUrl);
    audio.play().then(
      () => addTest('녹음 다시 듣기', '재생됨 (소리가 들렸는지 확인해 주세요)'),
      (e: unknown) => addTest('녹음 다시 듣기', `재생 실패: ${errMessage(e)}`),
    );
  };

  return (
    <>
      <TopBar title="진단" back="/settings" />
      <div className="me-page">
        <p className="small muted">
          소리, 저장 공간, 음성 인식이 이 기기에서 어떻게 동작하는지 보여 줘요. 문제가 있으면 결과를 복사해 Claude Code에 보내 주세요. 학습한 단어나 오답 내용은 들어가지 않아요.
        </p>

        <div className="me-diag-actions">
          {sections ? (
            <CopyButton text={() => formatDiagnostics(sections, at, tests)} label="진단 결과 복사" done="진단 결과를 복사했어요" className="btn en block" />
          ) : (
            <button type="button" className="btn en block" disabled>
              {failed ? '진단을 마치지 못했어요' : '확인하는 중…'}
            </button>
          )}
          <button type="button" className="btn ghost block" onClick={run} disabled={!sections && !failed}>
            <Icon name="refresh" size={20} /> 다시 확인
          </button>
        </div>

        <section className="card me-diag-card" aria-labelledby="diag-tests">
          <h2 className="h3" id="diag-tests">
            직접 해 보기
          </h2>
          <p className="small muted">버튼을 누르면 실제로 소리를 내거나 마이크를 써요. 결과는 복사 내용에 함께 들어가요.</p>
          <div className="me-diag-test-grid">
            <button type="button" className="btn ghost" onClick={() => testVoice('en')} disabled={!!running}>
              <Icon name="speaker" size={22} /> 영어 음성
            </button>
            <button type="button" className="btn ghost" onClick={() => testVoice('ja')} disabled={!!running}>
              <Icon name="speaker" size={22} /> 일본어 음성
            </button>
            <button type="button" className="btn ghost" onClick={testRecognition} disabled={!!running}>
              <Icon name="mic" size={20} /> 음성 인식
            </button>
            <button type="button" className="btn ghost" onClick={testRecording} disabled={!!running}>
              <Icon name="wave" size={22} /> 녹음 3초
            </button>
          </div>
          {clipUrl && (
            <button type="button" className="btn text" onClick={playClip}>
              <Icon name="play" size={20} /> 녹음 다시 듣기
            </button>
          )}
          {running && (
            <p className="small" role="status">
              {running} 확인 중…
            </p>
          )}
          {tests.length > 0 && (
            <dl className="me-diag-rows">
              {tests.map((r) => (
                <div key={r.label}>
                  <dt>{r.label}</dt>
                  <dd>{r.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        {failed && <p className="small">진단 정보를 모으지 못했어요. 다시 확인을 눌러 주세요.</p>}
        {!sections && !failed && <div className="empty">확인하는 중…</div>}
        {sections?.map((s) => (
          <section key={s.title} className="card me-diag-card" aria-label={s.title}>
            <h2 className="h3">{s.title}</h2>
            <dl className="me-diag-rows">
              {s.rows.map((r, i) => (
                <div key={`${r.label}-${i}`}>
                  <dt>{r.label}</dt>
                  <dd>{r.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </>
  );
}
