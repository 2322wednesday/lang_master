// Loading and error states for lazily loaded content (unit, kana).
import { Icon } from '../components/Icon';

export function Loading() {
  return (
    <div className="empty" role="status" aria-live="polite">
      불러오는 중…
    </div>
  );
}

export function LoadError({ title, error, onRetry }: { title: string; error?: Error; onRetry: () => void }) {
  return (
    <div className="empty stack ld-error" role="alert">
      <Icon name="alert" size={36} />
      <div className="h3">{title}</div>
      <p className="small muted">
        {typeof navigator !== 'undefined' && !navigator.onLine
          ? '오프라인이에요. 연결되면 다시 시도해 주세요.'
          : '잠시 후 다시 시도해 주세요. 계속 안 되면 앱을 새로 고쳐 보세요.'}
      </p>
      {error?.message && <p className="tiny faint">{error.message}</p>}
      <button type="button" className="btn ghost" onClick={onRetry}>
        <Icon name="refresh" size={20} /> 다시 시도
      </button>
    </div>
  );
}
