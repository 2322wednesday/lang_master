// Sticky bottom action area of a step (above the home-indicator safe area).
import type { ReactNode } from 'react';

export function ActionBar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={`ss-bar ${className ?? ''}`}>{children}</div>;
}

/** Secondary text link inside the action bar ("모르겠어요", "힌트"). */
export function BarLink({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="btn text ss-bar-link" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}
