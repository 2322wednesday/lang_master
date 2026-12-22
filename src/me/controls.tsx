// Settings-style building blocks used by Settings and Onboarding: grouped lists with the label on
// the left and the control on the right, iOS-like switches, segmented controls, goal-tier cards and
// the language-order picker. Styles: src/styles/me.css.
import { useId, type ReactNode } from 'react';
import type { Lang } from '../types/content';
import type { GoalTier } from '../types/state';
import { TIERS } from '../lib/gamify';
import { Icon, type IconName } from '../components/Icon';

export function SettingsGroup({
  title,
  id,
  className,
  children,
  footer,
}: {
  title: string;
  id?: string;
  className?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const hid = useId();
  return (
    <section className={`me-group ${className ?? ''}`} id={id} aria-labelledby={hid}>
      <h2 className="section-title" id={hid}>
        {title}
      </h2>
      <div className="list me-list">{children}</div>
      {footer && <p className="me-group-foot">{footer}</p>}
    </section>
  );
}

function RowText({ title, desc }: { title: ReactNode; desc?: ReactNode }) {
  return (
    <span className="me-row-text">
      <span className="me-row-title">{title}</span>
      {desc && <span className="me-row-desc">{desc}</span>}
    </span>
  );
}

/** A whole-row <label>, so the 56px row (not just the 32px switch) is the tap target. */
export function SwitchRow({
  title,
  desc,
  checked,
  onChange,
  disabled,
}: {
  title: ReactNode;
  desc?: ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={`me-row ${disabled ? 'disabled' : ''}`}>
      <RowText title={title} desc={desc} />
      <input
        type="checkbox"
        role="switch"
        className="switch me-switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.currentTarget.checked)}
      />
    </label>
  );
}

/** Label left, arbitrary control right (or below when `stacked`). */
export function ControlRow({ title, desc, children, stacked }: { title: ReactNode; desc?: ReactNode; children: ReactNode; stacked?: boolean }) {
  return (
    <div className={`me-row ${stacked ? 'stacked' : ''}`}>
      <RowText title={title} desc={desc} />
      <div className="me-row-control">{children}</div>
    </div>
  );
}

/** Navigation row (real <a href>, works with the hash router). */
export function LinkRow({ href, icon, title, desc, value }: { href: string; icon?: IconName; title: ReactNode; desc?: ReactNode; value?: ReactNode }) {
  return (
    <a className="me-row link" href={href}>
      {icon && (
        <span className="me-row-icon">
          <Icon name={icon} size={20} />
        </span>
      )}
      <RowText title={title} desc={desc} />
      {value != null && <span className="me-row-value">{value}</span>}
      <span className="me-row-chev">
        <Icon name="chev" size={20} />
      </span>
    </a>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="seg me-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={String(o.value)} type="button" role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const TIER_ORDER: GoalTier[] = ['light', 'steady', 'hard', 'intense'];

/** Goal tier cards from TIERS (label, minutes, XP goal, new items per day). */
export function TierPicker({ value, onChange }: { value: GoalTier; onChange: (t: GoalTier) => void }) {
  return (
    <div className="me-tier-grid" role="radiogroup" aria-label="하루 목표">
      {TIER_ORDER.map((t) => {
        const info = TIERS[t];
        const on = t === value;
        return (
          <button key={t} type="button" role="radio" aria-checked={on} className={`me-tier ${on ? 'on' : ''}`} onClick={() => onChange(t)}>
            <span className="me-tier-top">
              <span className="me-tier-label">{info.label}</span>
              {t === 'steady' && <span className="pill ok me-tier-rec">추천</span>}
              <span className="me-check" aria-hidden="true">
                {on && <Icon name="check" size={16} />}
              </span>
            </span>
            <span className="me-tier-min">하루 {info.minutes}</span>
            <span className="me-tier-xp">목표 {info.xp} XP</span>
            <span className="me-tier-new">
              <span>새 일본어 {info.newJa}</span>
              <span>영어 {info.newEn}</span>
              <span>단어 {info.newDeck}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

const ORDER_OPTIONS: { order: [Lang, Lang]; title: string; desc: string }[] = [
  { order: ['ja', 'en'], title: '일본어 먼저', desc: '새로 시작하는 일본어를 머리가 맑을 때 해요.' },
  { order: ['en', 'ja'], title: '영어 먼저', desc: '익숙한 영어로 가볍게 시작해요.' },
];

const LANG_LABEL: Record<Lang, string> = { en: '영어', ja: '일본어' };

/** Which language block comes first on 오늘 (settings.langOrder). */
export function LangOrderPicker({ value, onChange }: { value: [Lang, Lang]; onChange: (o: [Lang, Lang]) => void }) {
  return (
    <div className="me-order-grid" role="radiogroup" aria-label="학습 순서">
      {ORDER_OPTIONS.map((o) => {
        const on = o.order[0] === value[0];
        return (
          <button key={o.order[0]} type="button" role="radio" aria-checked={on} className={`me-order ${on ? 'on' : ''}`} onClick={() => onChange(o.order)}>
            <span className="me-order-flow" aria-hidden="true">
              <span className={`pill ${o.order[0]}`}>{LANG_LABEL[o.order[0]]}</span>
              <Icon name="chev" size={16} />
              <span className={`pill ${o.order[1]}`}>{LANG_LABEL[o.order[1]]}</span>
            </span>
            <span className="me-order-title">{o.title}</span>
            <span className="me-order-desc">{o.desc}</span>
            <span className="me-check" aria-hidden="true">
              {on && <Icon name="check" size={16} />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
