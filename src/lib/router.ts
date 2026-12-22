// Minimal hash router (GitHub Pages friendly): "#/learn/ja", "#/lesson/ja-u01-l1", ...
import { useSyncExternalStore } from 'react';

export type RouteName =
  | 'today'
  | 'path'
  | 'unit'
  | 'lesson'
  | 'unitReview'
  | 'kana'
  | 'kanaLesson'
  | 'checkpoint'
  | 'practice'
  | 'review'
  | 'deck'
  | 'deckSet'
  | 'deckLearn'
  | 'deckTriage'
  | 'practiceSet'
  | 'practiceRun'
  | 'mistakeList'
  | 'leeches'
  | 'roleplay'
  | 'achievements'
  | 'report'
  | 'diagnostics'
  | 'claudeTest'
  | 'words'
  | 'item'
  | 'ai'
  | 'me'
  | 'settings'
  | 'onboarding'
  | 'notFound';

export interface Route {
  name: RouteName;
  params: Record<string, string>;
  path: string;
}

const TABLE: [RegExp, RouteName, string[]][] = [
  [/^\/$/, 'today', []],
  [/^\/learn\/(en|ja)$/, 'path', ['lang']],
  [/^\/unit\/([^/]+)$/, 'unit', ['unitId']],
  [/^\/lesson\/([^/]+)$/, 'lesson', ['lessonId']],
  [/^\/unit-review\/([^/]+)$/, 'unitReview', ['unitId']],
  [/^\/kana$/, 'kana', []],
  [/^\/kana\/([^/]+)$/, 'kanaLesson', ['lessonId']],
  [/^\/test\/([^/]+)$/, 'checkpoint', ['testId']],
  [/^\/practice$/, 'practice', []],
  [/^\/review\/(all|en|ja|mistakes|kana|listening|speaking|leeches)$/, 'review', ['mode']],
  [/^\/deck$/, 'deck', []],
  [/^\/deck\/([^/]+)$/, 'deckSet', ['setId']],
  [/^\/deck\/([^/]+)\/learn$/, 'deckLearn', ['setId']],
  [/^\/deck\/([^/]+)\/triage$/, 'deckTriage', ['setId']],
  [/^\/practice\/([^/]+)$/, 'practiceSet', ['unitId']],
  [/^\/practice\/([^/]+)\/run$/, 'practiceRun', ['unitId']],
  [/^\/notes$/, 'mistakeList', []],
  [/^\/weak$/, 'leeches', []],
  [/^\/roleplay\/([^/]+)$/, 'roleplay', ['unitId']],
  [/^\/achievements$/, 'achievements', []],
  [/^\/report$/, 'report', []],
  [/^\/diagnostics$/, 'diagnostics', []],
  [/^\/claude-test$/, 'claudeTest', []],
  [/^\/words$/, 'words', []],
  [/^\/item\/([^/]+)$/, 'item', ['itemId']],
  [/^\/ai$/, 'ai', []],
  [/^\/me$/, 'me', []],
  [/^\/settings$/, 'settings', []],
  [/^\/onboarding$/, 'onboarding', []],
];

export function parseHash(hash: string): Route {
  const path = (hash.replace(/^#/, '') || '/').split('?')[0];
  for (const [re, name, keys] of TABLE) {
    const m = re.exec(path);
    if (m) {
      const params: Record<string, string> = {};
      keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      return { name, params, path };
    }
  }
  return { name: 'notFound', params: {}, path };
}

/** Query parameters after "?" in the hash, e.g. "#/review/all?n=20". */
export function hashQuery(): URLSearchParams {
  const q = location.hash.split('?')[1] ?? '';
  return new URLSearchParams(q);
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

let cachedHash = '';
let cachedRoute: Route = parseHash('');
function getSnapshot(): Route {
  if (location.hash !== cachedHash) {
    cachedHash = location.hash;
    cachedRoute = parseHash(cachedHash);
  }
  return cachedRoute;
}

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Build a hash link: link('/item', id) → "#/item/<encoded id>". */
export function link(...parts: string[]): string {
  const [first, ...rest] = parts;
  return '#' + [first, ...rest.map(encodeURIComponent)].join('/');
}

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  const hash = to.startsWith('#') ? to : '#' + to;
  if (opts.replace) {
    history.replaceState(history.state, '', hash);
    if (stack.length) stack[stack.length - 1] = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    location.hash = hash;
  }
}

// In-app history stack so "back" never leaves the app (standalone PWAs have no browser back button).
const stack: string[] = typeof location !== 'undefined' ? [location.hash || '#/'] : [];
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    const h = location.hash || '#/';
    if (stack.length > 1 && stack[stack.length - 2] === h) stack.pop();
    else if (stack[stack.length - 1] !== h) stack.push(h);
  });
}

/** Go back inside the app if there is in-app history, otherwise replace with a fallback route. */
export function goBack(fallback = '/') {
  if (stack.length > 1) history.back();
  else navigate(fallback, { replace: true });
}
