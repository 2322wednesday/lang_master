// The recorded voices as the screens show them (설정 › 소리, the card on 오늘): how much of them is on this phone, the
// download that is running — whoever started it, also the app itself (lib/clips.ts startClips) — and how it ended.
import { useState } from 'react';
import { create } from 'zustand';
import { useStore } from '../state/store';
import { cancelDownload, clear, currentDownload, downloadAll, status, subscribeDownload, voices, type AudioStatus } from './clips';

interface Recordings {
  /** null until it has been read; total 0 = this version of the app has no recordings */
  status: AudioStatus | null;
  /** a download is running */
  busy: boolean;
  /** why the last download stopped, ready to show */
  error: string | null;
  /** the last thing that happened, for screen readers (useRecordingNews) */
  news: { text: string } | null;
}

export const useRecordings = create<Recordings>()(() => ({ status: null, busy: false, error: null, news: null }));
const set = useRecordings.setState;
const tell = (text: string) => set({ news: { text } });

/** Reads what is on this phone now; a screen calls it when it opens. */
export async function loadRecordings(): Promise<AudioStatus> {
  const now = await status();
  // a running download knows better: it counts the bytes on their way too
  if (!useRecordings.getState().busy) set({ status: now });
  return now;
}

let following = false;
/** quarters of the download that are done; null = it has not reported yet */
let quarter: number | null = null;
let startedAt = -Infinity;

/** Starts the download, or joins the running one, and follows it to its end. */
async function follow(): Promise<void> {
  if (following) return;
  following = true;
  quarter = null;
  set({ busy: true, error: null });
  tell('음성을 저장하고 있어요');
  const r = await downloadAll();
  const now = await status();
  following = false;
  set({ status: now, busy: false, error: r.message ?? null });
  tell(r.ok ? '모든 음성이 저장됐어요' : (r.message ?? '저장을 멈췄어요'));
  if (r.ok) useStore.getState().setSettings({ audioCardSeen: true }); // nothing left to offer
}

function onReport() {
  const now = currentDownload();
  // follow() has the end of it; at every start the app also checks for new recordings, mostly without finding any
  if (!now || (!following && now.have === now.total)) return;
  void follow();
  set({ status: now });
  const q = Math.floor((4 * now.bytesHave) / (now.bytes || 1));
  if (quarter !== null && q > quarter && q < 4) tell(`${q * 25}% 저장했어요`);
  quarter = q;
}
subscribeDownload(onReport);
onReport(); // the app may have started one before the first screen asked

/** 저장하기: from now on new recordings also come by themselves (settings.audioOffline). */
export function saveRecordings(): void {
  if (following) return;
  startedAt = Date.now();
  useStore.getState().setSettings({ audioOffline: true });
  void follow();
}

/** 취소. It stands where 저장하기 was: the second tap of a double tap does not count. */
export function stopSaving(): void {
  if (Date.now() - startedAt < 500) return;
  useStore.getState().setSettings({ audioOffline: false });
  cancelDownload();
}

/** 지우기. */
export async function removeRecordings(): Promise<void> {
  useStore.getState().setSettings({ audioOffline: false, audioCardSeen: true });
  await clear();
  set({ status: await status(), error: null });
  tell('저장한 음성을 지웠어요');
}

/** What a screen reader hears while a screen is open: the start, each quarter and the end, not every percent. */
export function useRecordingNews(): string {
  const news = useRecordings((s) => s.news);
  const [old] = useState(news);
  return news && news !== old ? news.text : '';
}

/** "38MB", "9.4MB" (1 MB = 1,000,000 bytes, as iPhone counts). */
export function formatMb(bytes: number): string {
  const mb = bytes / 1e6;
  if (mb <= 0) return '0MB';
  return mb < 9.95 ? `${Math.max(0.1, mb).toFixed(1)}MB` : `${Math.round(mb)}MB`;
}

/** Credit lines of the voices, each once (설정 › 정보). */
export function voiceCredits(): string[] {
  const all = Object.values(voices()).flatMap((byId) => Object.values(byId));
  return [...new Set(all.map((v) => v.credit || v.model || '').filter(Boolean))];
}
