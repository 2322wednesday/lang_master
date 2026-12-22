// Presentational pieces shared by the pet screens: the sprite with its sleepy "z z", the growth bar and
// the card layout used on 오늘 and on the result screen. Styles: src/styles/pet-ui.css (".pt-*"). The
// Christmas skin adds a snow cap (.xm-snowcap on the card) and a wintry stage (.xm-pet-stage) — each on
// its own element, because both draw with ::before / ::after.
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { PixelPet, type PixelPetProps } from '../pet/PixelPet';
import { spriteBox } from '../pet/sprites';
import type { GrowthLine } from './model';

/** PixelPet in a fixed box, with a small "z z" by its head while it is sleepy. */
export function PetFigure({ sleepy, ...pet }: PixelPetProps & { sleepy?: boolean }) {
  const size = pet.size ?? 96;
  const stage = pet.stage;
  const skin = pet.skin ?? 'default';
  const box = useMemo(() => (sleepy && stage > 0 ? spriteBox({ stage, skin, expression: 'sleepy' }) : null), [sleepy, stage, skin]);
  const k = size / 32;
  return (
    <span className="pt-figure" style={{ width: size, height: size }}>
      <PixelPet {...pet} size={size} />
      {box && (
        <span className="pt-zz" aria-hidden="true" style={{ left: Math.round((box.x1 - 2) * k), top: Math.round(Math.max(0, box.y0 - 5) * k) }}>
          <i>z</i>
          <i>z</i>
        </span>
      )}
    </span>
  );
}

/**
 * Thin XP bar + its line ("어린이까지 320 XP · 약 3일"). `from` (0..1) starts the bar there and fills it to
 * `line.progress` after mounting (the result screen shows the XP just earned); no animation without it.
 */
export function GrowthBar({ line, from, className }: { line: GrowthLine; from?: number; className?: string }) {
  const id = useId();
  const target = Math.max(0, Math.min(1, line.progress));
  const [shown, setShown] = useState(from === undefined ? target : Math.max(0, Math.min(1, from)));
  useEffect(() => {
    if (shown === target) return;
    const t = window.setTimeout(() => setShown(target), 260);
    return () => window.clearTimeout(t);
  }, [shown, target]);
  return (
    <div className={`pt-grow ${className ?? ''}`}>
      <div className="progress thin xp pt-bar" role="progressbar" aria-labelledby={id} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(target * 100)}>
        <i style={{ width: `${Math.round(shown * 1000) / 10}%` }} />
      </div>
      <p className="pt-grow-text" id={id}>
        {line.text}
      </p>
    </div>
  );
}

/** The stage the cat sits on: a button when it can be tapped (pet it), otherwise a plain box. */
export function PetStage({ xmas, onPet, label, children, className }: { xmas: boolean; onPet?: () => void; label?: string; children: ReactNode; className?: string }) {
  const cls = `pt-stage ${xmas ? 'xm-pet-stage' : ''} ${className ?? ''}`;
  if (!onPet) return <div className={cls}>{children}</div>;
  return (
    <button type="button" className={cls} onClick={onPet} aria-label={label}>
      {children}
    </button>
  );
}

/** Card layout: stage left, name + stage/level + speech bubble right, growth bar below. */
export function PetCardView({
  xmas,
  stage,
  name,
  meta,
  line,
  grow,
  label,
  className,
  bubbleLabel,
}: {
  xmas: boolean;
  /** the <PetStage> element */
  stage: ReactNode;
  name: string;
  /** "아기 · Lv 3" */
  meta: string;
  /** speech bubble text */
  line: string | null;
  /** growth bar (or anything below) */
  grow?: ReactNode;
  /** aria-label of the section */
  label: string;
  className?: string;
  /** announced bubble (aria-live) */
  bubbleLabel?: string;
}) {
  return (
    <section className={`card pt-card ${xmas ? 'xm-snowcap' : ''} ${className ?? ''}`} aria-label={label}>
      <div className="pt-top">
        {stage}
        <div className="pt-body">
          <div className="pt-head">
            <span className="pt-name">{name}</span>
            <span className="pt-meta">{meta}</span>
          </div>
          {line && (
            <p className="pt-bubble" aria-live="polite" aria-label={bubbleLabel}>
              {line}
            </p>
          )}
        </div>
      </div>
      {grow}
    </section>
  );
}
