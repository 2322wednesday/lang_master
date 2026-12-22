// Claude practice #/practice/:unitId (SPEC §3.11; research Recommendation 7): play the unit's extra
// practice (bundled with the app + pasted on this device), ask Claude for new items, paste its JSON back
// in, and send pasted packs to Claude Code so they become part of the app.
import { useMemo, useState } from 'react';
import type { UnitContent } from '../types/content';
import type { PracticePack } from '../types/state';
import { navigate, type Route } from '../lib/router';
import { loadBundledPractice, loadUnit, useAsync, type BundledPractice } from '../lib/content';
import { plain } from '../lib/ruby';
import { formatKoDate, dayKey } from '../lib/dates';
import { useStore } from '../state/store';
import { practiceSteps } from '../engine/build';
import { parsePractice } from '../ai/practice';
import { practiceRequest } from '../ai/templates';
import { LangPill, TopBar, toast } from '../components/ui';
import { confirmSheet } from '../components/common';
import { AskClaudeLink, CopyButton } from '../components/AskClaude';
import { Icon } from '../components/Icon';
import { duplicateIds, practiceCodeMessage, practiceJson, vocabLine } from '../aiui/helpers';
import { LoadError, Loading } from '../aiui/LoadState';

/** preparePractice samples at most this many steps per run */
const RUN_MAX = 15;
const EXAMPLES_MAX = 5;
const EMPTY_PACKS: PracticePack[] = [];

export default function PracticeSet({ route }: { route: Route }) {
  const unitId = route.params.unitId;
  const [nonce, setNonce] = useState(0);
  const data = useAsync(() => Promise.all([loadUnit(unitId), loadBundledPractice(unitId)]), [unitId, nonce]);

  return (
    <div className="ai-screen">
      <TopBar title="Claude 연습문제" back={`/unit/${unitId}`} />
      {data.loading ? (
        <Loading />
      ) : data.error || !data.data ? (
        <LoadError title="단원을 불러오지 못했어요" onRetry={() => setNonce((n) => n + 1)} />
      ) : (
        <PracticeBody unit={data.data[0]} bundled={data.data[1]} />
      )}
    </div>
  );
}

function PracticeBody({ unit, bundled }: { unit: UnitContent; bundled: BundledPractice | null }) {
  const packs = useStore((s) => s.practice[unit.id] ?? EMPTY_PACKS);
  const maxUrlLen = useStore((s) => s.settings.claude.maxUrlLen);

  const bundledCount = bundled?.items.length ?? 0;
  const localCount = packs.reduce((n, p) => n + p.items.length, 0);
  const bundledIds = useMemo(() => new Set((bundled?.items ?? []).map((it) => it.id)), [bundled]);
  const existingIds = useMemo(() => new Set([...bundledIds, ...packs.flatMap((p) => p.items.map((it) => it.id))]), [bundledIds, packs]);
  // items the session builder can actually turn into steps (a few item shapes cannot be played)
  const playable = useMemo(() => {
    const all = bundled ? [...packs, { unitId: unit.id, lang: unit.lang, addedAt: 0, items: bundled.items }] : packs;
    return all.reduce((n, p) => n + practiceSteps(p).length, 0);
  }, [packs, bundled, unit]);

  const fitted = useMemo(
    () =>
      practiceRequest(
        {
          lang: unit.lang,
          unitId: unit.id,
          unitTitle: unit.title,
          canDoKo: unit.canDo,
          vocabList: unit.items.map(vocabLine).join(', '),
          grammar: unit.grammar.map((g) => g.title).join(' / '),
          existingExamples: unit.items
            .flatMap((it) => it.examples.slice(0, 1))
            .slice(0, EXAMPLES_MAX)
            .map((ex) => plain(ex.text))
            .join(' / '),
        },
        maxUrlLen,
      ),
    [unit, maxUrlLen],
  );

  return (
    <div className="stack ps">
      <section className={`card stack ${unit.lang}`} aria-label="연습문제">
        <div className="row wrap">
          <LangPill lang={unit.lang} />
          <span className="tiny muted">{unit.id}</span>
        </div>
        <h1 className="h2">{unit.title}</h1>
        <p className="small muted">{unit.canDo}</p>
        <div className="ps-counts">
          <div>
            <span className="ps-num">{bundledCount}</span>
            <span className="tiny muted">앱에 들어 있는 문제</span>
          </div>
          <div>
            <span className="ps-num">{localCount}</span>
            <span className="tiny muted">이 기기에 추가한 문제</span>
          </div>
        </div>
        <button type="button" className={`btn block ${unit.lang}`} disabled={playable === 0} onClick={() => navigate(`/practice/${encodeURIComponent(unit.id)}/run`)}>
          <Icon name="play" /> 풀기{playable > 0 ? ` · ${Math.min(RUN_MAX, playable)}문제` : ''}
        </button>
        {playable === 0 && <p className="tiny muted center">아직 풀 문제가 없어요. 아래에서 Claude에게 새 문제를 만들어 달라고 해 보세요.</p>}
      </section>

      <h2 className="section-title">새 문제 만들기</h2>
      <section className="card stack" aria-label="Claude에게 새 문제 부탁하기">
        <ol className="ps-steps">
          <li>아래 버튼으로 Claude에게 이 단원 문제를 부탁해요.</li>
          <li>Claude 답변의 json 블록을 길게 눌러 복사해요.</li>
          <li>이 화면으로 돌아와 붙여넣고 추가해요.</li>
        </ol>
        <AskClaudeLink fitted={fitted} label="Claude에게 새 문제 만들어 달라기" className="btn purple block" context={`${unit.id} · 연습문제 만들기`} />
      </section>

      <PasteBox unit={unit} existingIds={existingIds} />

      <h2 className="section-title">이 기기에 추가한 문제</h2>
      <LocalPacks unit={unit} packs={packs} bundledIds={bundledIds} />
    </div>
  );
}

interface ParseResult {
  errors: string[];
  warnings: string[];
  added?: number;
}

function PasteBox({ unit, existingIds }: { unit: UnitContent; existingIds: ReadonlySet<string> }) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<ParseResult | null>(null);
  const [busy, setBusy] = useState(false);

  const pasteFromClipboard = () => {
    // readText must start inside the tap; iOS then shows its own "붙여넣기" bubble
    let reading: Promise<string> | undefined;
    try {
      reading = navigator.clipboard?.readText?.();
    } catch {
      reading = undefined;
    }
    if (!reading) {
      toast('이 기기에서는 바로 붙여넣기를 쓸 수 없어요. 입력칸을 길게 눌러 붙여넣어 주세요.', 3600);
      return;
    }
    reading.then(
      (clip) => {
        if (!clip.trim()) {
          toast('클립보드가 비어 있어요. Claude 답변의 json 블록을 먼저 복사해 주세요.', 3600);
          return;
        }
        setText(clip);
        setResult(null);
      },
      () => toast('클립보드를 읽지 못했어요. 입력칸을 길게 눌러 붙여넣어 주세요.', 3600),
    );
  };

  const add = async () => {
    if (busy) return;
    const parsed = parsePractice(text, unit.id);
    if (!parsed.pack) {
      setResult({ errors: parsed.errors, warnings: parsed.warnings });
      return;
    }
    const pack = parsed.pack;
    const dups = duplicateIds(pack, existingIds);
    if (dups.length) {
      setBusy(true);
      const ok = await confirmSheet({
        title: '이미 있는 문제예요',
        body: `${pack.items.length}문제 중 ${dups.length}문제의 id가 이미 있어요. 같은 문제가 두 번 나올 수 있어요. 그래도 추가할까요?`,
        ok: '그래도 추가',
        cancel: '그만두기',
      });
      setBusy(false);
      if (!ok) return;
    }
    useStore.getState().addPracticePack(pack);
    setText('');
    setResult({ errors: [], warnings: parsed.warnings, added: pack.items.length });
    toast(`${pack.items.length}문제를 추가했어요`);
  };

  return (
    <>
      <h2 className="section-title">답변 붙여넣기</h2>
      <section className="card stack" aria-label="답변 붙여넣기">
        <button type="button" className="btn ghost block" onClick={pasteFromClipboard}>
          <Icon name="copy" /> 클립보드에서 붙여넣기
        </button>
        <textarea
          className="textarea ps-paste"
          aria-label="Claude 답변(json)"
          placeholder={'Claude 답변의 json 블록을 여기에 붙여넣어 주세요.\n{"schema":"langmaster.practice.v1", …}'}
          value={text}
          rows={6}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            setResult(null);
          }}
        />
        <button type="button" className="btn ok block" disabled={!text.trim() || busy} onClick={() => void add()}>
          <Icon name="plus" /> 추가
        </button>
        {result && <ParseReport result={result} />}
      </section>
    </>
  );
}

function ParseReport({ result }: { result: ParseResult }) {
  return (
    <div className="stack ai-tight" role="status" aria-live="polite">
      {result.added !== undefined && (
        <p className="ps-msg ok">
          <Icon name="checkCircle" /> {result.added}문제를 추가했어요. 위의 '풀기'로 바로 풀 수 있어요.
        </p>
      )}
      {result.errors.length > 0 && (
        <div className="ps-msg bad">
          <div className="row">
            <Icon name="xCircle" /> <strong>추가하지 못했어요</strong>
          </div>
          <ul>
            {result.errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      {result.warnings.length > 0 && (
        <div className="ps-msg warn">
          <div className="row">
            <Icon name="alert" /> <strong>확인해 주세요</strong>
          </div>
          <ul>
            {result.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function LocalPacks({ unit, packs, bundledIds }: { unit: UnitContent; packs: PracticePack[]; bundledIds: ReadonlySet<string> }) {
  // built before the tap: the clipboard write has to happen synchronously inside it
  const message = useMemo(() => (packs.length ? practiceCodeMessage(unit.id, practiceJson(unit.id, unit.lang, packs)) : ''), [packs, unit]);

  if (!packs.length) {
    return (
      <p className="card flat small muted ai-hint">
        <Icon name="info" /> 아직 추가한 문제가 없어요. Claude 답변을 붙여넣으면 이 기기에 저장돼요.
      </p>
    );
  }

  const remove = async (p: PracticePack) => {
    const ok = await confirmSheet({
      title: '이 문제 묶음을 지울까요?',
      body: `${p.items.length}문제가 이 기기에서 지워져요.`,
      ok: '지우기',
      tone: 'bad',
    });
    if (ok) {
      useStore.getState().removePracticePack(unit.id, p.addedAt);
      toast('지웠어요');
    }
  };

  return (
    <div className="stack">
      <div className="list">
        {[...packs]
          .sort((a, b) => b.addedAt - a.addedAt)
          .map((p) => {
            const inApp = p.items.length > 0 && p.items.every((it) => bundledIds.has(it.id));
            return (
              <div key={p.addedAt} className="li ps-pack">
                <span className="ai-icon" aria-hidden="true">
                  <Icon name="layers" />
                </span>
                <span className="grow">
                  <span className="h3 ai-block">{p.items.length}문제</span>
                  <span className="tiny muted ai-block">
                    {formatKoDate(dayKey(p.addedAt))} {new Date(p.addedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  {inApp && <span className="tiny ai-block ps-inapp">앱에 들어갔어요 · 지워도 돼요</span>}
                </span>
                <button type="button" className="icon-btn" aria-label={`${p.items.length}문제 묶음 지우기`} onClick={() => void remove(p)}>
                  <Icon name="trash" />
                </button>
              </div>
            );
          })}
      </div>

      <section className="card stack" aria-label="Claude Code로 영구 추가">
        <div className="row">
          <span className="ai-icon" aria-hidden="true">
            <Icon name="upload" />
          </span>
          <div className="h3">Claude Code로 영구 추가</div>
        </div>
        <p className="small muted">추가한 문제는 이 기기에만 있어요. Claude Code로 보내면 검증한 뒤 앱에 넣어 줘요.</p>
        <ol className="ps-steps">
          <li>아래 버튼으로 보낼 내용을 복사해요.</li>
          <li>Claude Code에 붙여넣고 보내요.</li>
          <li>배포가 끝나면 앱을 새로고침해요.</li>
        </ol>
        <CopyButton text={message} label="보낼 내용 복사" done="복사했어요 — Claude Code에 붙여넣어 주세요" className="btn purple block" />
        <details className="ai-details">
          <summary>보낼 내용 미리 보기</summary>
          <pre className="ai-pre">{message}</pre>
        </details>
      </section>
    </div>
  );
}
