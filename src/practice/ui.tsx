// Small UI pieces shared by the 연습 tab screens (styles: src/styles/practice.css, "pr-" prefix).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useStore } from '../state/store';
import { EmptyState, toast } from '../components/ui';
import { STRENGTH_LABEL } from '../components/common';
import { Icon } from '../components/Icon';

export function Loading({ label = '불러오는 중…' }: { label?: string }) {
  return (
    <div className="empty" role="status" aria-live="polite">
      {label}
    </div>
  );
}

export function LoadError({ title = '불러오지 못했어요', onRetry, children }: { title?: string; onRetry?: () => void; children?: ReactNode }) {
  return (
    <div className="stack pr-error">
      <EmptyState icon="alert" title={title}>
        {children ?? '잠시 후 다시 시도해 주세요.'}
      </EmptyState>
      {onRetry && (
        <button type="button" className="btn ghost" onClick={onRetry}>
          <Icon name="refresh" /> 다시 시도
        </button>
      )}
    </div>
  );
}

const LEGEND = ['new', 'learning', 'young', 'mature', 'leech'] as const;

/** Legend for StrengthDot (same markup/classes as the dot itself, so they always look alike). */
export function StrengthLegend({ withNew = false }: { withNew?: boolean }) {
  return (
    <div className="pr-legend" aria-label="기억 상태 표시">
      {LEGEND.filter((s) => withNew || s !== 'new').map((s) => (
        <span key={s} className={`strength s-${s}`}>
          <i />
          <span>{STRENGTH_LABEL[s]}</span>
        </span>
      ))}
    </div>
  );
}

/**
 * The learner's own note / mnemonic for an item (store.itemNotes), saved on blur and when leaving.
 * Mount with key={itemId} so a draft never carries over to another item.
 */
export function NoteEditor({
  itemId,
  label = '나의 기억법',
  hideLabel = false,
  placeholder = '소리, 이미지, 비슷한 한국어 단어로 나만의 연상을 적어 보세요',
}: {
  itemId: string;
  label?: string;
  /** keep the label for screen readers only (a section title already says it) */
  hideLabel?: boolean;
  placeholder?: string;
}) {
  const saved = useStore((s) => s.itemNotes[itemId]) ?? '';
  const [draft, setDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  // a draft still open when the screen goes away (navigation, app closed) is kept
  useEffect(() => {
    const keep = () => {
      const d = draftRef.current;
      const st = useStore.getState();
      if (d !== null && d.trim() !== (st.itemNotes[itemId] ?? '')) st.setItemNote(itemId, d);
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden') keep();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      keep();
    };
  }, [itemId]);

  const commit = () => {
    if (draft === null) return;
    if (draft.trim() !== saved) {
      useStore.getState().setItemNote(itemId, draft);
      toast(draft.trim() ? '기억법을 저장했어요' : '기억법을 지웠어요');
    }
    setDraft(null);
  };

  return (
    <label className="field pr-note">
      <span className={hideLabel ? 'pr-sr' : 'small muted'}>{label}</span>
      <textarea
        className="textarea"
        value={draft ?? saved}
        rows={3}
        maxLength={600}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
      />
    </label>
  );
}
