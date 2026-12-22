// Loading / error placeholders shared by the Claude screens (SPEC §3: "불러오는 중…" → error with "다시 시도").
import { Icon } from '../components/Icon';

export function Loading({ label = '불러오는 중…' }: { label?: string }) {
  return (
    <div className="empty" role="status" aria-live="polite">
      {label}
    </div>
  );
}

export function LoadError({ title = '내용을 불러오지 못했어요', onRetry }: { title?: string; onRetry: () => void }) {
  return (
    <div className="empty stack ai-error" role="alert">
      <Icon name="alert" size={36} />
      <div className="h3">{title}</div>
      <p className="small muted">연결 상태를 확인하고 다시 시도해 주세요.</p>
      <button type="button" className="btn ghost" onClick={onRetry}>
        <Icon name="refresh" /> 다시 시도
      </button>
    </div>
  );
}
