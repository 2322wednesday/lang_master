// 설정 › 소리: keeps every recording on the phone. One button goes 저장하기 → 취소 → 지우기, so that it keeps its
// place and its focus while the row changes around it.
import { useRef } from 'react';
import { formatMb, removeRecordings, saveRecordings, stopSaving, useRecordingNews, useRecordings } from '../lib/recordings';
import { ProgressBar } from '../components/ui';
import { confirmSheet } from '../components/common';
import { Icon } from '../components/Icon';
import { ControlRow } from './controls';

export function SaveRecordings() {
  const { status, busy, error } = useRecordings();
  const news = useRecordingNews();
  const button = useRef<HTMLButtonElement>(null);
  if (!status) return null;
  const all = !busy && status.have === status.total;
  const part = !busy && !all && status.have > 0;

  const remove = async () => {
    const sure = await confirmSheet({
      title: '저장한 음성을 지울까요?',
      body: <span className="me-words">휴대폰 공간 {formatMb(status.bytesHave)}가 비워져요. 인터넷이 될 때는 계속 이 음성으로 들려요.</span>,
      ok: '지우기',
      tone: 'bad',
    });
    if (sure) await removeRecordings();
    button.current?.focus({ preventScroll: true }); // the sheet took it
  };

  const size = formatMb(status.bytes);
  const title = busy ? '음성을 저장하고 있어요' : all ? '모든 음성이 저장됐어요' : `모든 음성 저장하기 · ${part ? `남은 ${formatMb(status.bytes - status.bytesHave)}` : size}`;
  const desc = busy ? `${formatMb(status.bytesHave)} / ${size}` : all ? `${size} · 오프라인에서도 들려요` : '저장해 두면 오프라인에서도 들려요.';

  return (
    <ControlRow stacked title={title} desc={desc}>
      <div className="me-save">
        {(busy || status.have > 0) && <ProgressBar value={status.bytesHave} max={status.bytes} thin label="저장한 음성" />}
        {error && (
          <p className="me-note warn">
            <Icon name="alert" size={18} />
            <span>{error}</span>
          </p>
        )}
        <button
          ref={button}
          type="button"
          className={`btn block ${busy ? 'ghost' : all ? 'ghost me-danger' : 'ok'}`}
          onClick={() => (busy ? stopSaving() : all ? void remove() : saveRecordings())}
        >
          <Icon name={busy ? 'x' : all ? 'trash' : error ? 'refresh' : 'download'} size={20} />
          {busy ? '취소' : all ? '지우기' : error ? '다시 시도' : part ? '이어서 저장하기' : '저장하기'}
        </button>
        {part && (
          <button type="button" className="btn text" onClick={() => void remove()}>
            저장한 음성 지우기
          </button>
        )}
        <span className="me-sr" role="status">
          {news}
        </span>
      </div>
    </ControlRow>
  );
}
