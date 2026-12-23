// Tap the pairs: two shuffled columns (≤ 5 pairs). A correct pair greys out with a soft sound;
// a wrong pair flashes red for 300 ms and both of its items are capped at Hard (never Again).
import { useEffect, useRef, useState } from 'react';
import type { MatchStep } from '../../engine/types';
import { audioText } from '../../engine/build';
import { silentKana } from '../../engine/kana';
import { shuffle } from '../../lib/id';
import { plain } from '../../lib/ruby';
import { speak } from '../../lib/tts';
import { sfx } from '../../lib/sfx';
import { Icon } from '../../components/Icon';
import type { MatchPairResult } from '../types';
import { Instruction, TextIn } from './parts';

type Side = 'l' | 'r';

const FLASH_MS = 300;

export function MatchView({ step, autoplay, onDone }: { step: MatchStep; autoplay: boolean; onDone: (pairs: MatchPairResult[]) => void }) {
  const [left] = useState(() => shuffle(step.pairs));
  const [right] = useState(() => shuffle(step.pairs));
  const [sel, setSel] = useState<{ side: Side; id: string } | null>(null);
  const [matched, setMatched] = useState<ReadonlySet<string>>(() => new Set());
  const [flash, setFlash] = useState<{ l: string; r: string } | null>(null);
  const missed = useRef(new Set<string>());
  const timers = useRef<number[]>([]);
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((t) => window.clearTimeout(t));
  }, []);

  const total = step.pairs.length;
  const finished = matched.size === total;

  const tap = (side: Side, id: string) => {
    if (finished || flash || matched.has(id)) return;
    const pair = step.pairs.find((p) => p.id === id);
    if (!pair) return;
    const text = side === 'l' ? (pair.say ?? pair.left) : pair.right;
    const tl = side === 'l' ? pair.leftLang : pair.rightLang;
    // っ / ー alone make no sound: nothing to say
    if (autoplay && tl !== 'ko' && !silentKana(text)) void speak(audioText(text, tl), tl);
    if (!sel || sel.side === side) {
      setSel(sel && sel.side === side && sel.id === id ? null : { side, id });
      return;
    }
    const l = side === 'l' ? id : sel.id;
    const r = side === 'r' ? id : sel.id;
    setSel(null);
    if (l === r) {
      const next = new Set(matched);
      next.add(l);
      setMatched(next);
      sfx.tap();
      if (next.size === total) {
        timers.current.push(
          window.setTimeout(
            () => onDone(step.pairs.map((p) => ({ id: p.id, left: plain(p.left), right: plain(p.right), mismatched: missed.current.has(p.id) }))),
            420,
          ),
        );
      }
      return;
    }
    missed.current.add(l);
    missed.current.add(r);
    setFlash({ l, r });
    timers.current.push(window.setTimeout(() => setFlash(null), FLASH_MS));
  };

  const tile = (side: Side, p: MatchStep['pairs'][number]) => {
    const done = matched.has(p.id);
    const bad = !!flash && (side === 'l' ? flash.l : flash.r) === p.id;
    const on = sel?.side === side && sel.id === p.id;
    const lang = side === 'l' ? p.leftLang : p.rightLang;
    return (
      <button
        key={p.id}
        type="button"
        className={`ss-match-tile ${done ? 'done' : ''} ${bad ? 'bad' : ''} ${on ? 'sel' : ''} ${lang}`}
        aria-pressed={on}
        disabled={done}
        onClick={() => tap(side, p.id)}
      >
        <TextIn text={side === 'l' ? p.left : p.right} lang={lang} />
        {done && <Icon name="check" size={16} title="맞힌 짝" />}
      </button>
    );
  };

  return (
    <div className="step">
      <div className="step-body">
        <div className="spread">
          <Instruction text={step.instruction || '짝을 맞추세요'} lang={step.lang} />
          <span className="pill" aria-live="polite">
            {matched.size}/{total}
          </span>
        </div>
        <div className="ss-match">
          <div className="ss-match-col">{left.map((p) => tile('l', p))}</div>
          <div className="ss-match-col">{right.map((p) => tile('r', p))}</div>
        </div>
      </div>
    </div>
  );
}
