// 진단 (docs/SPEC.md §3.17, docs/research/ios-pwa.md Recommendation 11): one snapshot of what this
// device/browser offers — UA, iOS version, display mode, recorded voices (what is on the phone, where the last
// sound came from), device voices (+ load time), storage persistence and quota, recording/recognition support,
// service worker, state and revlog size, Claude settings.
// Every probe is guarded: a failing probe becomes a "확인 실패" row, never an exception.
import { iosVersion } from '../ai/handoff';
import { useStore } from '../state/store';
import { lastSource, ready, status, voices, type AudioSource } from '../lib/clips';
import { manifest } from '../lib/content';
import { formatMb } from '../lib/recordings';
import { exportRevlog } from '../lib/revlog';
import { ttsSupported, voicesFor } from '../lib/tts';
import { useWidgetLink } from '../lib/widgetLink';
import { recognitionSupported, recordingSupported } from '../lib/speech';
import { dayKey } from '../lib/dates';
import { appVersion, buildMode, formatBytes, isStandalone } from './platform';

export interface DiagRow {
  label: string;
  value: string;
}

export interface DiagSection {
  title: string;
  rows: DiagRow[];
}

const yesNo = (v: boolean) => (v ? '예' : '아니요');

function errText(e: unknown): string {
  return `확인 실패${e instanceof Error && e.message ? ` (${e.message})` : ''}`;
}

/** Runs a probe and turns any failure into a single error row. */
async function guard(label: string, probe: () => Promise<DiagRow[]> | DiagRow[]): Promise<DiagRow[]> {
  try {
    return await probe();
  } catch (e) {
    return [{ label, value: errText(e) }];
  }
}

const KST_MS = 9 * 3_600_000;

/** "2026-12-22 10:30 KST" */
export function kstStamp(t: number): string {
  return `${new Date(t + KST_MS).toISOString().slice(0, 16).replace('T', ' ')} KST`;
}

function deviceRows(): DiagRow[] {
  const nav = navigator as Navigator & { standalone?: boolean };
  const media = (q: string) => typeof window.matchMedia === 'function' && window.matchMedia(q).matches;
  let tz = '';
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    tz = '알 수 없음';
  }
  return [
    { label: 'UA', value: navigator.userAgent },
    { label: 'iOS 버전', value: iosVersion() || '(iOS 아님)' },
    { label: '홈 화면 앱(standalone)', value: yesNo(isStandalone()) },
    { label: 'display-mode: standalone', value: yesNo(media('(display-mode: standalone)')) },
    { label: 'navigator.standalone', value: nav.standalone === undefined ? '없음' : String(nav.standalone) },
    { label: '온라인', value: yesNo(navigator.onLine) },
    { label: '언어', value: [navigator.language, ...(navigator.languages ?? [])].filter((v, i, a) => v && a.indexOf(v) === i).join(', ') },
    { label: '시간대', value: tz },
    { label: '학습일(04:00 기준)', value: dayKey() },
    { label: '화면', value: `${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio}x` },
    { label: '다크 모드(시스템)', value: yesNo(media('(prefers-color-scheme: dark)')) },
    { label: '터치 포인트', value: String(navigator.maxTouchPoints ?? 0) },
  ];
}

export const SOURCE_KO: Record<AudioSource, string> = {
  memory: '녹음(메모리)',
  pack: '녹음(저장한 묶음)',
  clip: '녹음(받아 둔 문장)',
  network: '녹음(인터넷)',
  device: '기기 음성',
};

async function recordingRows(): Promise<DiagRow[]> {
  if (!(await ready())) return [{ label: '녹음 파일', value: '목록을 불러오지 못함' }];
  const st = await status();
  if (!st.total) return [{ label: '녹음 파일', value: '없음' }];
  const last = lastSource();
  const s = useStore.getState().settings;
  const names = (lang: 'en' | 'ja') =>
    Object.entries(voices()[lang] ?? {})
      .map(([id, v]) => `${id} ${v.name}${v.model ? ` (${v.model})` : ''}`)
      .join(', ') || '없음';
  return [
    { label: '녹음 파일', value: `${st.clips.toLocaleString('ko-KR')}개 · 묶음 ${st.total}개 · ${formatMb(st.bytes)}` },
    { label: '이 기기에 저장', value: `묶음 ${st.have}개 · ${formatMb(st.bytesHave)}` },
    { label: '영어 녹음 음성', value: names('en') },
    { label: '일본어 녹음 음성', value: names('ja') },
    { label: '마지막으로 들은 소리', value: last ? SOURCE_KO[last] : '아직 없음' },
    { label: '음성 설정', value: `${s.voiceMode === 'natural' ? '자연스러운 음성' : '기기 음성'} · 모두 저장 ${s.audioOffline ? '켬' : '끔'}` },
    { label: '녹음 속도', value: `영어 ${s.clipRate.en} · 일본어 ${s.clipRate.ja}` },
  ];
}

async function voiceRows(): Promise<DiagRow[]> {
  if (!ttsSupported()) return [{ label: '음성 합성(speechSynthesis)', value: '지원 안 함' }];
  const immediate = speechSynthesis.getVoices().length;
  const t0 = performance.now();
  const [en, ja] = await Promise.all([voicesFor('en'), voicesFor('ja')]);
  const ms = Math.round(performance.now() - t0);
  const total = speechSynthesis.getVoices().length;
  const names = (vs: SpeechSynthesisVoice[]) =>
    vs.length ? vs.map((v) => `${v.name} (${v.lang}${v.localService ? '' : ', 온라인'})`).join(', ') : '없음';
  const s = useStore.getState().settings;
  return [
    { label: '음성 합성(speechSynthesis)', value: '지원' },
    { label: '처음 getVoices()', value: `${immediate}개` },
    { label: '목록 준비 시간', value: `${ms} ms${immediate ? ' (이미 불러온 목록)' : ''}` },
    { label: '전체 음성', value: `${total}개` },
    { label: `영어 음성 ${en.length}개`, value: names(en) },
    { label: `일본어 음성 ${ja.length}개`, value: names(ja) },
    { label: '고른 음성', value: `영어 ${s.voiceURI.en ?? '기본'} · 일본어 ${s.voiceURI.ja ?? '기본'}` },
    { label: '속도', value: `영어 ${s.ttsRate.en} · 일본어 ${s.ttsRate.ja}` },
  ];
}

async function storageRows(): Promise<DiagRow[]> {
  const rows: DiagRow[] = [];
  const st = navigator.storage;
  rows.push(
    ...(await guard('저장 공간 보호(persisted)', async () => [
      { label: '저장 공간 보호(persisted)', value: st?.persisted ? yesNo(await st.persisted()) : '지원 안 함' },
    ])),
  );
  rows.push(
    ...(await guard('사용량 / 한도', async () => {
      if (!st?.estimate) return [{ label: '사용량 / 한도', value: '지원 안 함' }];
      const e = await st.estimate();
      return [{ label: '사용량 / 한도', value: `${formatBytes(e.usage ?? NaN)} / ${formatBytes(e.quota ?? NaN)}` }];
    })),
  );
  const s = useStore.getState();
  const snap = s.snapshot();
  const json = JSON.stringify(snap);
  rows.push(
    { label: '학습 상태 크기', value: `${formatBytes(new Blob([json]).size)} (JSON ${json.length.toLocaleString('ko-KR')}자)` },
    {
      label: '기록 개수',
      value: `카드 ${Object.keys(snap.cards).length} · 학습일 ${Object.keys(snap.stats.days).length} · 오답 ${snap.mistakes.length} · 요청 ${snap.requests.length}`,
    },
    { label: '스키마 버전', value: String(snap.schemaVersion) },
    { label: '마지막 백업', value: snap.progress.lastBackupAt ? kstStamp(snap.progress.lastBackupAt) : '없음' },
  );
  rows.push(
    ...(await guard('복습 기록(revlog)', async () => {
      const months = await exportRevlog();
      const n = Object.values(months).reduce((a, r) => a + r.length, 0);
      return [{ label: '복습 기록(revlog)', value: `${n.toLocaleString('ko-KR')}개 · ${Object.keys(months).length}개월` }];
    })),
  );
  return rows;
}

function mediaRows(): DiagRow[] {
  const hasRecorder = typeof MediaRecorder !== 'undefined';
  const supports = (t: string) => {
    try {
      return hasRecorder && typeof MediaRecorder.isTypeSupported === 'function' ? yesNo(MediaRecorder.isTypeSupported(t)) : '확인 불가';
    } catch {
      return '확인 불가';
    }
  };
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  const session = (navigator as Navigator & { audioSession?: { type?: string } }).audioSession;
  return [
    { label: 'getUserMedia', value: yesNo(!!navigator.mediaDevices?.getUserMedia) },
    { label: 'MediaRecorder', value: yesNo(hasRecorder) },
    { label: "isTypeSupported('audio/mp4')", value: supports('audio/mp4') },
    { label: "isTypeSupported('audio/webm')", value: supports('audio/webm') },
    { label: '녹음 기능(앱 판단)', value: yesNo(recordingSupported()) },
    {
      label: '음성 인식',
      value: recognitionSupported() ? (w.SpeechRecognition ? 'SpeechRecognition 있음' : 'webkitSpeechRecognition 있음') : '없음',
    },
    { label: '자동 채점(베타) 설정', value: useStore.getState().settings.speechAutoScore ? '켬' : '끔' },
    { label: 'audioSession', value: session ? `있음 (type: ${session.type ?? '—'})` : '없음' },
    { label: '화면 켜 두기(Wake Lock)', value: yesNo('wakeLock' in navigator) },
  ];
}

async function appRows(): Promise<DiagRow[]> {
  const rows: DiagRow[] = [
    { label: '앱 버전', value: appVersion() },
    { label: '빌드 모드', value: buildMode() },
    { label: 'BASE_URL', value: import.meta.env.BASE_URL },
    { label: '콘텐츠', value: `${manifest.version} · ${manifest.generatedAt}` },
    widgetRow(),
  ];
  if (!('serviceWorker' in navigator)) return [...rows, { label: '서비스 워커', value: '지원 안 함' }];
  rows.push(
    ...(await guard('서비스 워커', async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return [{ label: '서비스 워커', value: '등록 안 됨' }];
      return [
        {
          label: '서비스 워커',
          value: `활성 ${reg.active?.state ?? '없음'} · 대기 ${reg.waiting ? '있음' : '없음'} · 설치 중 ${reg.installing ? '있음' : '없음'}`,
        },
        { label: 'SW 범위', value: reg.scope },
        { label: '페이지 제어', value: navigator.serviceWorker.controller ? '예' : '아니요' },
      ];
    })),
  );
  return rows;
}

/** Never the token or the address of the file. */
function widgetRow(): DiagRow {
  const w = useWidgetLink.getState();
  return {
    label: '홈 화면 위젯',
    value: w.status === 'on' ? `연결됨 · 마지막 전송 ${w.sentAt ? kstStamp(w.sentAt) : '없음'} · 문제 ${w.problem ?? '없음'}` : '연결 안 함',
  };
}

function claudeRows(): DiagRow[] {
  const c = useStore.getState().settings.claude;
  return [
    { label: '경로(route)', value: c.route },
    { label: 'maxUrlLen', value: String(c.maxUrlLen) },
    { label: '테스트한 때', value: c.testedAt ? kstStamp(c.testedAt) : '안 함' },
    { label: '테스트 때 iOS', value: c.ios || '—' },
    { label: 'Safari 열기', value: c.safariOk === undefined ? '확인 전' : yesNo(c.safariOk) },
    { label: '안내 봄', value: yesNo(!!c.explained) },
    { label: '연속 실패', value: String(c.fails ?? 0) },
  ];
}

export async function collectDiagnostics(): Promise<DiagSection[]> {
  const [device, recordings, tts, storage, app] = await Promise.all([
    guard('기기', deviceRows),
    guard('녹음 파일', recordingRows),
    guard('음성', voiceRows),
    guard('저장 공간', storageRows),
    guard('앱', appRows),
  ]);
  return [
    { title: '기기·브라우저', rows: device },
    { title: '녹음된 음성', rows: recordings },
    { title: '음성(TTS)', rows: tts },
    { title: '저장 공간', rows: storage },
    { title: '녹음·음성 인식', rows: await guard('녹음', mediaRows) },
    { title: '앱·서비스 워커', rows: app },
    { title: 'Claude 연결 설정', rows: await guard('Claude', claudeRows) },
  ];
}

/** Plain text for "진단 결과 복사" (pasted into Claude Code / an issue). */
export function formatDiagnostics(sections: DiagSection[], at: number, tests: DiagRow[] = []): string {
  const lines = [`Lang Master 진단 · ${kstStamp(at)}`];
  const all = tests.length ? [...sections, { title: '직접 테스트', rows: tests }] : sections;
  for (const s of all) {
    lines.push('', `[${s.title}]`);
    for (const r of s.rows) lines.push(`${r.label}: ${r.value}`);
  }
  return lines.join('\n');
}
