// Shared UI primitives: TopBar, TabBar, Sheet, Toast, ProgressBar, TargetText (ruby-aware), MixedText, EmptyState.
import { Fragment, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import type { Lang } from '../types/content';
import { segments, plain } from '../lib/ruby';
import { splitJa } from '../lib/richText';
import { goBack, type Route } from '../lib/router';
import { useStore } from '../state/store';
import { Icon, type IconName } from './Icon';
import { GlossedText } from './GlossText';

// ---------------------------------------------------------------- TopBar
export function TopBar({
  title,
  back,
  right,
}: {
  title?: ReactNode;
  /** fallback route used when there is no in-app history */
  back?: string | false;
  right?: ReactNode;
}) {
  return (
    <header className="topbar">
      {back !== false && back !== undefined && (
        <button className="icon-btn" aria-label="뒤로" onClick={() => goBack(back)}>
          <Icon name="back" />
        </button>
      )}
      <div className="tb-title">{title}</div>
      {right}
    </header>
  );
}

// ---------------------------------------------------------------- TabBar
/** The course a learn-tab screen belongs to: the path itself, a unit (ids are "en-…"/"ja-…"), or the kana chart. */
const inCourse = (r: Route, lang: Lang) =>
  (r.name === 'path' && r.params.lang === lang) ||
  (r.name === 'unit' && (r.params.unitId ?? '').startsWith(`${lang}-`)) ||
  (lang === 'ja' && r.name === 'kana');
const PRACTICE_ROUTES: readonly string[] = ['practice', 'ai', 'words', 'item', 'deck', 'deckSet', 'practiceSet', 'roleplay', 'mistakeList', 'leeches'];
const ME_ROUTES: readonly string[] = ['me', 'settings', 'achievements', 'report', 'diagnostics'];
const TABS: { route: string; label: string; icon: IconName; match: (r: Route) => boolean; cls?: string }[] = [
  { route: '#/', label: '오늘', icon: 'home', match: (r) => r.name === 'today' },
  { route: '#/learn/en', label: '영어', icon: 'en', match: (r) => inCourse(r, 'en'), cls: 'en' },
  { route: '#/learn/ja', label: '일본어', icon: 'ja', match: (r) => inCourse(r, 'ja'), cls: 'ja' },
  { route: '#/practice', label: '연습', icon: 'practice', match: (r) => PRACTICE_ROUTES.includes(r.name) },
  { route: '#/me', label: '나', icon: 'user', match: (r) => ME_ROUTES.includes(r.name) },
];

export function TabBar({ route }: { route: Route }) {
  return (
    <div className="tabbar">
      <nav aria-label="주요 메뉴">
        {TABS.map((t) => {
          const on = t.match(route);
          return (
            <a key={t.route} href={t.route} className={`tab ${on ? 'on' : ''} ${t.cls ?? ''}`} aria-current={on ? 'page' : undefined}>
              <Icon name={t.icon} />
              <span>{t.label}</span>
            </a>
          );
        })}
      </nav>
    </div>
  );
}

// ---------------------------------------------------------------- Sheet (bottom sheet dialog)
export function Sheet({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label?: string }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  const sheet = (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label}>
        <div className="grabber" />
        {children}
      </div>
    </>
  );
  // into <body>: an ancestor with a transform (a session step's slide-in) would trap the fixed sheet and scrim
  return typeof document === 'undefined' ? sheet : createPortal(sheet, document.body);
}

// ---------------------------------------------------------------- Toast
interface ToastState {
  msg: string | null;
  show(msg: string, ms?: number): void;
}
let toastTimer: ReturnType<typeof setTimeout> | undefined;
export const useToast = create<ToastState>()((set) => ({
  msg: null,
  show(msg, ms = 2600) {
    clearTimeout(toastTimer);
    set({ msg });
    toastTimer = setTimeout(() => set({ msg: null }), ms);
  },
}));
export function toast(msg: string, ms?: number) {
  useToast.getState().show(msg, ms);
}
export function ToastHost() {
  const msg = useToast((s) => s.msg);
  if (!msg) return null;
  return (
    <div className="toast" role="status" aria-live="polite">
      {msg}
    </div>
  );
}

// ---------------------------------------------------------------- ProgressBar
export function ProgressBar({ value, max = 1, tone, thin, label }: { value: number; max?: number; tone?: 'en' | 'ja' | 'xp' | 'ok'; thin?: boolean; label?: string }) {
  const pct = Math.max(0, Math.min(100, (value / (max || 1)) * 100));
  return (
    <div
      className={`progress ${thin ? 'thin' : ''} ${tone ?? ''}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
    >
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

// ---------------------------------------------------------------- TargetText
/**
 * Renders target-language text with the right `lang` attribute (CJK glyph selection) and,
 * for Japanese, ruby furigana from {漢字|かんじ} markup when furigana is enabled.
 * `gloss` (EN, opt-in): tap-to-gloss — the words of a sentence that has gloss entries become tappable
 * (components/GlossText.tsx); `true` looks the sentence up by its own text, a string by that key. Text
 * without entries (and all JA text) renders exactly as without it.
 */
export function TargetText({
  text,
  lang,
  className,
  furigana,
  gloss,
}: {
  text: string;
  lang: Lang;
  className?: string;
  furigana?: boolean;
  gloss?: boolean | string;
}) {
  const furiganaSetting = useStore((s) => s.settings.furigana);
  if (gloss && lang === 'en') return <GlossedText text={text} glossKey={gloss === true ? text : gloss} className={className} />;
  const showRuby = lang === 'ja' && (furigana ?? furiganaSetting);
  if (lang !== 'ja' || !showRuby) {
    return (
      <span lang={lang} className={className}>
        {plain(text)}
      </span>
    );
  }
  return (
    <span lang="ja" className={className}>
      {segments(text).map((seg, i) =>
        seg.rt ? (
          <ruby key={i}>
            {seg.base}
            <rt>{seg.rt}</rt>
          </ruby>
        ) : (
          <span key={i}>{seg.base}</span>
        ),
      )}
    </span>
  );
}

const HANGUL = /[\uac00-\ud7a3\u3131-\u318e]/;

/**
 * A line that is either target-language text or Korean text quoting it — mistake prompts and answers
 * such as "{水|みず}をください", "(듣기) みずをください", "상황: … / …". Without Hangul it is
 * target-language text (TargetText with `lang`); inside Korean text every Japanese run keeps
 * lang="ja" (Japanese glyphs for kanji, Japanese VoiceOver) and its furigana.
 */
export function MixedText({ text, lang, className }: { text: string; lang: Lang; className?: string }) {
  if (!HANGUL.test(text)) return <TargetText text={text} lang={lang} className={className} />;
  return (
    <span className={className}>
      {splitJa(text).map((p, i) => (p.ja ? <TargetText key={i} text={p.text} lang="ja" /> : <Fragment key={i}>{plain(p.text)}</Fragment>))}
    </span>
  );
}

// ---------------------------------------------------------------- EmptyState
export function EmptyState({ icon = 'info', title, children }: { icon?: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="empty stack" style={{ alignItems: 'center' }}>
      <Icon name={icon} size={40} />
      <div className="h3">{title}</div>
      {children && <div className="small muted">{children}</div>}
    </div>
  );
}

export function LangPill({ lang }: { lang: Lang }) {
  return <span className={`pill ${lang}`}>{lang === 'en' ? '영어' : '일본어'}</span>;
}
