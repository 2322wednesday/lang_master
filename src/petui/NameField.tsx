// Naming the 치즈냥이: the input (with a 1-8 character counter) used by onboarding, settings and the
// naming sheet, and the sheet itself (after hatching, or "이름 바꾸기" on 나).
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { DEFAULT_PET_NAME, PET_NAME_MAX, validatePetName, type PetStage } from '../pet/pet';
import { PixelPet } from '../pet/PixelPet';
import type { Skin } from '../lib/season';
import { Sheet } from '../components/ui';
import { nameLength } from './model';

export function PetNameField({
  value,
  onChange,
  error,
  label = '이름',
  onSubmit,
}: {
  value: string;
  onChange: (v: string) => void;
  /** validation message shown under the field */
  error?: string | null;
  label?: string;
  /** Enter on the keyboard */
  onSubmit?: () => void;
}) {
  const id = useId();
  const n = nameLength(value);
  return (
    <div className="pn-field">
      <div className="pn-label-row">
        <label className="pn-label" htmlFor={id}>
          {label}
        </label>
        <span className={`pn-count ${n > PET_NAME_MAX ? 'over' : ''}`} aria-hidden="true">
          {n}/{PET_NAME_MAX}
        </span>
      </div>
      <input
        id={id}
        className="input pn-input"
        type="text"
        value={value}
        placeholder={DEFAULT_PET_NAME}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        maxLength={40}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        onChange={(e) => onChange(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && onSubmit) {
            e.preventDefault();
            onSubmit();
          }
        }}
      />
      {error && (
        <p className="pn-error" id={`${id}-err`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Bottom sheet to name (or rename) the cat. `onSave` gets the validated name; closing the sheet without
 * saving keeps the current name (치즈 by default), so it never blocks anything. Sheet renders into <body>, so
 * on the result screen the session step's slide-in transform cannot trap it.
 */
export function NameSheet({
  open,
  initial,
  stage,
  skin,
  title = '이름을 지어 주세요',
  sub = '언제든 나 화면에서 바꿀 수 있어요.',
  saveLabel = '이 이름으로 할게요',
  onSave,
  onClose,
}: {
  open: boolean;
  initial: string;
  stage: PetStage;
  skin: Skin;
  title?: string;
  sub?: string;
  saveLabel?: string;
  onSave: (name: string) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    if (open) {
      setDraft(initial);
      setError(null);
    }
  }, [open, initial]);
  // screen readers start at the sheet's title (focusing the input would pop the keyboard up uninvited)
  useEffect(() => {
    if (open) titleRef.current?.focus({ preventScroll: true });
  }, [open]);

  const save = (e?: FormEvent) => {
    e?.preventDefault();
    const check = validatePetName(draft);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    onSave(check.name);
  };

  if (!open) return null;
  return (
    <Sheet open={open} onClose={onClose} label={title}>
      <form className="pn-sheet" onSubmit={save} noValidate>
        <div className="pn-sheet-pet" aria-hidden="true">
          <PixelPet stage={stage} expression="happy" skin={skin} size={96} />
        </div>
        <h2 className="pn-sheet-title" tabIndex={-1} ref={titleRef}>
          {title}
        </h2>
        <p className="pn-sheet-sub">{sub}</p>
        <PetNameField
          value={draft}
          error={error}
          onChange={(v) => {
            setDraft(v);
            if (error) setError(null);
          }}
        />
        <button type="submit" className="btn ok block">
          {saveLabel}
        </button>
      </form>
    </Sheet>
  );
}
