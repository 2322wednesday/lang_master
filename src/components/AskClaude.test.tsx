// @vitest-environment jsdom
// Claude hand-off UI: the first-use explainer keeps the caller's onHandoff, and repeated failures
// point to the connection test (again, after an earlier test).
import { StrictMode, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Fitted } from '../ai/handoff';
import { initialState, useStore } from '../state/store';
import { AskClaudeLink, HandoffHost, useHandoff } from './AskClaude';

const fitted: Fitted = { full: '질문', urlPrompt: '질문', shortened: false };
let host: HTMLDivElement;
let root: Root | null = null;

function el<T extends HTMLElement>(selector: string, text: string): T {
  const found = [...document.body.querySelectorAll<T>(selector)].find((e) => e.textContent?.includes(text));
  if (!found) throw new Error(`no ${selector} with "${text}" in: ${document.body.textContent}`);
  return found;
}

async function render(onHandoff: () => void) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <StrictMode>
        <AskClaudeLink fitted={fitted} onHandoff={onHandoff} />
        <HandoffHost />
      </StrictMode>,
    ),
  );
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // jsdom cannot navigate: keep real links from trying
  window.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.('a');
    if (a && !a.getAttribute('href')?.startsWith('#')) e.preventDefault();
  });
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  useStore.setState({ ...initialState(), hydrated: true });
  useHandoff.getState().close();
});

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  host.remove();
  vi.useRealTimers();
});

describe('AskClaudeLink', () => {
  it('runs onHandoff when the first hand-off continues from the explainer', async () => {
    const onHandoff = vi.fn();
    await render(onHandoff);
    await act(async () => el<HTMLAnchorElement>('a', 'Claude에게 물어보기').click());
    expect(onHandoff).not.toHaveBeenCalled(); // only the explainer so far
    const go = el<HTMLAnchorElement>('a', '확인했어요, Claude 열기');
    expect(go.getAttribute('href')).toContain('claude.ai');
    await act(async () => go.click());
    expect(onHandoff).toHaveBeenCalledTimes(1);
    expect(useStore.getState().settings.claude.explained).toBe(true);
    // the next tap goes straight to Claude
    await act(async () => el<HTMLAnchorElement>('a', 'Claude에게 물어보기').click());
    expect(onHandoff).toHaveBeenCalledTimes(2);
  });

  it('suggests running the connection test again when Claude keeps not opening', async () => {
    const s = useStore.getState();
    s.setSettings({ claude: { ...s.settings.claude, explained: true, testedAt: 1, fails: 1 } });
    await render(() => {});
    await act(async () => el<HTMLAnchorElement>('a', 'Claude에게 물어보기').click());
    await act(async () => {
      vi.advanceTimersByTime(3000); // still here: Claude did not open
    });
    expect(useStore.getState().settings.claude.fails).toBe(2);
    expect(el('button', '연결 테스트 다시 하기')).toBeTruthy();
  });

  it('does not nag after a single failure', async () => {
    const s = useStore.getState();
    s.setSettings({ claude: { ...s.settings.claude, explained: true, testedAt: 1, fails: 0 } });
    await render(() => {});
    await act(async () => el<HTMLAnchorElement>('a', 'Claude에게 물어보기').click());
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(document.body.textContent).toContain('Claude가 열리지 않았나요?');
    expect(document.body.textContent).not.toContain('연결 테스트 다시 하기');
  });
});
