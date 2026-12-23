// The card on 오늘 that says once that the voices have changed, and offers to keep them all on the phone. 설정 › 소리
// has the same download (me/SaveRecordings.tsx); both follow lib/recordings.ts. Styles: src/styles/home.css (".td-voice").
import { useEffect, useState } from 'react';
import type { AudioStatus } from '../lib/clips';
import { formatMb, loadRecordings, saveRecordings, stopSaving, useRecordingNews, useRecordings } from '../lib/recordings';
import { useStore } from '../state/store';
import { ProgressBar } from '../components/ui';
import { Icon } from '../components/Icon';

/** A card that turned up later than this would push the plan away under the learner's finger: it waits for the next visit. */
const LATE_MS = 700;

/** Something to offer: online, recordings that are not on the phone yet, and the card was never closed. */
function offers(s: AudioStatus | null, fresh: boolean): boolean {
  const { voiceMode, audioCardSeen } = useStore.getState().settings;
  return !fresh && voiceMode === 'natural' && !audioCardSeen && navigator.onLine !== false && !!s && s.have < s.total;
}

/** `fresh`: nothing learned yet — the first day has enough to look at. */
export function VoiceCard({ fresh }: { fresh: boolean }) {
  const { status, busy, error } = useRecordings();
  const news = useRecordingNews();
  // once it is there it stays until it is closed, through the download to its end
  const [shown, setShown] = useState(() => offers(status, fresh));

  useEffect(() => {
    let here = true;
    const opened = performance.now();
    void loadRecordings().then((s) => {
      if (here && offers(s, fresh) && performance.now() - opened < LATE_MS) setShown(true);
    });
    return () => {
      here = false;
    };
  }, [fresh]);

  if (!shown || !status) return null;
  const done = !busy && status.have === status.total;
  const part = !busy && !done && status.have > 0;
  const close = () => {
    useStore.getState().setSettings({ audioCardSeen: true });
    setShown(false);
  };

  return (
    <section className="td-note td-voice" aria-label="자연스러운 음성">
      <span className="td-note-ic">
        <Icon name={busy ? 'download' : done ? 'check' : 'headphones'} size={20} />
      </span>
      <div className="td-note-body">
        <div className="td-note-title">{busy ? '음성을 저장하고 있어요' : done ? '모든 음성이 저장됐어요' : '더 자연스러운 음성으로 바뀌었어요'}</div>
        <div className="td-note-sub">
          {busy ? `${formatMb(status.bytesHave)} / ${formatMb(status.bytes)}` : done ? '오프라인에서도 들려요' : (error ?? '모두 저장하면 오프라인에서도 들려요')}
        </div>
      </div>
      {(busy || status.have > 0) && <ProgressBar value={status.bytesHave} max={status.bytes} thin label="저장한 음성" />}
      <div className="td-voice-acts">
        {/* one button through every state, so that it keeps the focus; outlined, because the day's lesson comes first */}
        <button type="button" className="btn ghost" onClick={busy ? stopSaving : done ? close : saveRecordings}>
          {busy ? '취소' : done ? '확인' : `${error ? '다시 시도' : part ? '이어서 저장' : '모두 저장하기'} · ${formatMb(status.bytes - status.bytesHave)}`}
        </button>
        {!busy && !done && (
          <button type="button" className="btn text" onClick={close}>
            나중에
          </button>
        )}
      </div>
      <span className="td-sr" role="status">
        {news}
      </span>
    </section>
  );
}
