// Claude hand-off without an API key (docs/research/claude-handoff.md, Recommendations 1-4).
// Copy the full prompt during the tap, then let a real <a href> open https://claude.ai/new?q=… —
// the Claude app fills the input box and never sends on its own. Everything here is DOM-light so it
// can be unit-tested; the React link/sheet live in src/components/AskClaude.tsx.

export type ClaudeRoute = 'universal' | 'scheme' | 'copy';

export const MAX_URL_LEN_DEFAULT = 8000;
export const MAX_PROMPT_CHARS = 14000;
const NEW_CHAT = 'https://claude.ai/new';
const NEW_CHAT_SCHEME = 'claude://claude.ai/new';

/** https://claude.ai/new?q=… (space → %20, newline → %0A, NFC). `copy` route and null prompt open an empty chat. */
export function claudeNewChatUrl(prompt: string | null, route: ClaudeRoute = 'universal'): string {
  const base = route === 'scheme' ? NEW_CHAT_SCHEME : NEW_CHAT;
  if (prompt == null || route === 'copy') return base;
  return `${base}?q=${encodeURIComponent(prompt.normalize('NFC'))}`;
}

/** Safari fallback ("x-safari-https://…"): opens the link in Safari instead of an in-app view. */
export function safariUrl(prompt: string | null): string {
  return `x-safari-${claudeNewChatUrl(prompt, 'universal')}`;
}

/** NFC, angle brackets → full-width, trimmed, capped in code points (never splits surrogate pairs). */
export function cleanField(value: string | undefined | null, maxCodePoints: number): string {
  const s = (value ?? '').normalize('NFC').replace(/</g, '＜').replace(/>/g, '＞').trim();
  const cps = Array.from(s);
  return cps.length <= maxCodePoints ? s : cps.slice(0, Math.max(0, maxCodePoints - 1)).join('') + '…';
}

export interface Fitted {
  /** what goes on the clipboard (never shortened) */
  full: string;
  /** what goes into ?q= (null → open /new without q, the user pastes) */
  urlPrompt: string | null;
  /** urlPrompt is a shortened version of full */
  shortened: boolean;
}

/**
 * Renders with all fields; if the URL is too long, clips optional fields (least important first) to
 * 40 code points one by one; if it still does not fit, the hand-off becomes copy-only.
 */
export function fitPrompt(
  render: (v: Record<string, string>) => string,
  fields: Record<string, string>,
  shrinkOrder: string[],
  maxUrlLen = MAX_URL_LEN_DEFAULT,
): Fitted {
  const full = Array.from(render(fields)).slice(0, MAX_PROMPT_CHARS).join('');
  let cur = fields;
  let text = full;
  for (const k of shrinkOrder) {
    if (claudeNewChatUrl(text).length <= maxUrlLen) break;
    cur = { ...cur, [k]: cleanField(cur[k] ?? '', 40) };
    text = render(cur);
  }
  const fits = claudeNewChatUrl(text).length <= maxUrlLen;
  return { full, urlPrompt: fits ? text : null, shortened: fits && text !== full };
}

/** Must run synchronously inside the tap handler (iOS allows clipboard writes only during a user gesture). */
export function copyNow(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => true, () => legacyCopy(text));
  } catch {
    /* fall through */
  }
  return Promise.resolve(legacyCopy(text));
}

function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined') return false;
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.readOnly = true;
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

/**
 * onStillHere: Lang Master is still visible after `ms` → Claude did not come to the front (show the fallback sheet).
 * onCameBack: the page was hidden and came back within `returnMs` (e.g. a login page in an in-app view).
 * Returns a cancel function.
 */
export function watchHandoff(onStillHere: () => void, onCameBack: () => void, ms = 2500, returnMs = 60000): () => void {
  const t0 = Date.now();
  let left = false;
  let done = false;
  const onVis = () => {
    if (document.visibilityState === 'hidden') {
      left = true;
      return;
    }
    if (left && Date.now() - t0 < returnMs) {
      stop();
      onCameBack();
    }
  };
  const onHide = () => {
    left = true;
  };
  const timers: number[] = [];
  const stop = () => {
    if (done) return;
    done = true;
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('pagehide', onHide);
    timers.forEach((t) => window.clearTimeout(t));
  };
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('pagehide', onHide);
  timers.push(
    window.setTimeout(() => {
      if (!left) {
        stop();
        onStillHere();
      }
    }, ms),
    window.setTimeout(stop, returnMs),
  );
  return stop;
}

/** Share sheet with the full prompt (fallback 2). */
export async function shareText(text: string): Promise<boolean> {
  if (!navigator.share) return false;
  try {
    await navigator.share({ text });
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- "Claude 연결 테스트"

export const TEST_PROMPT = '[Lang Master 연결 테스트] 이 문장이 입력창에 보이면 성공이에요. 보내지 마세요.\n한국어·日本語(にほんご)·English · 끝';

/** ~1,500 Korean characters ending with the marker "끝-1500" (≈ 13.5K encoded) for the long-prompt step. */
export function longTestPrompt(): string {
  const head = '[Lang Master 긴 문장 테스트] 보내지 마세요.\n';
  const filler = '주소길이한도를확인하려고한글을길게반복해넣은테스트문장이에요';
  let body = '';
  while (Array.from(body).length < 1500) body += filler;
  return head + Array.from(body).slice(0, 1500).join('') + '\n끝-1500';
}

/** iOS version from the user agent ("17.4"), or '' */
export function iosVersion(ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''): string {
  const m = /OS (\d+)[_.](\d+)(?:[_.](\d+))? like Mac OS X/.exec(ua);
  return m ? `${m[1]}.${m[2]}${m[3] ? `.${m[3]}` : ''}` : '';
}
