// Regressions for the native-speaker content QA: same-sounding kana by ear, silent kana, kana lesson
// notes and parts, distractors that would be a second right answer, exercise instructions, deck Part 5 order.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { DeckSet, Exercise, Item, KanaContent, UnitContent } from '../types/content';
import { kanaItem } from '../lib/items';
import { plain } from '../lib/ruby';
import {
  buildDeck,
  buildKanaLesson,
  buildMistakes,
  buildReteach,
  buildReview,
  conflicting,
  deckExercises,
  distractorItems,
  fillStep,
  fromExercise,
  kanaLessonChars,
  kanaLessonParts,
  kanaLessonWords,
  kanaListenStep,
  kanaReadStep,
  kanaWordListenStep,
  listenMeaningStep,
  listenStep,
  matchStep,
  meaningSenses,
  meaningStep,
  morae,
  reverseStep,
} from './build';
import { silentKana, soundsSame } from './kana';
import { isGraded, type ChoiceStep, type Session, type Step } from './types';

const CONTENT = path.resolve(process.cwd(), 'src/content');
const json = <T,>(p: string) => JSON.parse(fs.readFileSync(path.join(CONTENT, p), 'utf8')) as T;
const files = (dir: string) => fs.readdirSync(path.join(CONTENT, dir)).filter((f) => f.endsWith('.json')).sort();
const kana = json<KanaContent>('ja/kana.json');
const decks = files('en/deck').map((f) => json<DeckSet>(`en/deck/${f}`));
const enUnits = files('en/units').map((f) => json<UnitContent>(`en/units/${f}`));
const jaUnits = files('ja/units').map((f) => json<UnitContent>(`ja/units/${f}`));
const ctx = { koPron: true, speaking: false };
const REPEAT = 12;

const choiceSteps = (steps: Step[]) => steps.filter((s): s is ChoiceStep => s.kind === 'choice');
const lessonParts = (id: string) => kanaLessonParts(kana, id).length;
const allParts = (id: string): Session[] => Array.from({ length: lessonParts(id) }, (_, i) => buildKanaLesson(kana, id, i + 1));

/** Kana / kana words offered by ear: none sounds like the answer, none is silent on its own. */
function expectDistinctByEar(s: ChoiceStep | null, what: string) {
  if (!s) return;
  const answer = s.choices[s.answer].text;
  for (const [i, c] of s.choices.entries()) {
    if (i === s.answer) continue;
    expect(soundsSame({ text: c.text }, { text: answer }), `${what}: ${c.text} sounds like ${answer}`).toBe(false);
    expect(silentKana(c.text), `${what}: silent ${c.text}`).toBe(false);
  }
}

describe('kana by ear', () => {
  const chars = (script: 'hiragana' | 'katakana') => kana.chars.filter((c) => c.script === script);

  it('never offers a character that sounds like the answer (お/を, じ/ぢ, ず/づ, えい/ええ, おう/おお, ヲ/オ, ジ/ヂ, ズ/ヅ)', () => {
    for (const c of kana.chars) {
      if (silentKana(c.char)) continue;
      for (let r = 0; r < REPEAT; r++) {
        const s = kanaListenStep(c, chars(c.script));
        expect(s, c.char).not.toBeNull();
        expectDistinctByEar(s, c.char);
        // the koPron/romaji of a same-sounding character would also be a second right answer
        for (const ch of s!.choices) {
          if (ch.text === c.char) continue;
          const other = kana.chars.find((x) => x.char === ch.text && x.script === c.script)!;
          expect(other.koPron.replace(/\s/g, ''), `${c.char}/${other.char}`).not.toBe(c.koPron.replace(/\s/g, ''));
        }
      }
    }
    const o = kana.chars.find((c) => c.char === 'お')!;
    const wo = kana.chars.find((c) => c.char === 'を')!;
    for (let r = 0; r < 40; r++) {
      expect(kanaListenStep(o, [o, wo, ...chars('hiragana').slice(0, 6)])!.choices.map((x) => x.text)).not.toContain('を');
      expect(kanaListenStep(wo, [o, wo, ...chars('hiragana').slice(0, 6)])!.choices.map((x) => x.text)).not.toContain('お');
    }
  });

  it('never offers a practice word that sounds like the answer', () => {
    const words: Item[] = [
      { id: 'w1', lang: 'ja', kind: 'word', text: 'おう', meaning: '왕', koPron: '오-', examples: [] },
      { id: 'w2', lang: 'ja', kind: 'word', text: 'おお', meaning: '오오', koPron: '오-', examples: [] },
      { id: 'w3', lang: 'ja', kind: 'word', text: 'せんせい', meaning: '선생님', koPron: '센세-', examples: [] },
      { id: 'w4', lang: 'ja', kind: 'word', text: 'センセー', meaning: '선생', koPron: '센세-', examples: [] },
      { id: 'w5', lang: 'ja', kind: 'word', text: 'あか', meaning: '빨강', koPron: '아카', examples: [] },
      { id: 'w6', lang: 'ja', kind: 'word', text: 'いえ', meaning: '집', koPron: '이에', examples: [] },
    ];
    for (let r = 0; r < 40; r++) {
      expect(kanaWordListenStep(words[0], words)!.choices.map((c) => c.text)).not.toContain('おお');
      expect(kanaWordListenStep(words[2], words)!.choices.map((c) => c.text)).not.toContain('センセー');
    }
    for (const l of kana.lessons) {
      const ws = kanaLessonWords(l);
      for (const w of ws) for (let r = 0; r < 4; r++) expectDistinctByEar(kanaWordListenStep(w, ws), `${l.id} ${w.text}`);
    }
  });

  it('never offers same-sounding Japanese words by ear (homophones in units)', () => {
    const pool: Item[] = [
      { id: 'j1', lang: 'ja', kind: 'word', text: '{橋|はし}', reading: 'はし', meaning: '다리', examples: [] },
      { id: 'j2', lang: 'ja', kind: 'word', text: '{箸|はし}', reading: 'はし', meaning: '젓가락', examples: [] },
      { id: 'j3', lang: 'ja', kind: 'word', text: '{山|やま}', reading: 'やま', meaning: '산', examples: [] },
      { id: 'j4', lang: 'ja', kind: 'word', text: '{川|かわ}', reading: 'かわ', meaning: '강', examples: [] },
    ];
    for (let r = 0; r < 30; r++) {
      expect(listenStep(pool[0], pool)!.choices.map((c) => c.itemId)).not.toContain('j2');
      expect(listenMeaningStep(pool[0], pool)!.choices.map((c) => c.text)).not.toContain('젓가락');
    }
  });

  it('plays every bundled kana lesson part without same-sounding choices', () => {
    for (const l of kana.lessons)
      for (const s of allParts(l.id))
        for (const st of choiceSteps(s.steps))
          if (st.mode === 'kana-listen' || st.key.startsWith('gen:kana-word-listen:')) expectDistinctByEar(st, `${s.title} ${st.key}`);
  });
});

describe('silent kana (っ, ッ, ー)', () => {
  const silent = kana.chars.filter((c) => silentKana(c.char));

  it('are in the bundled kana and never asked by ear', () => {
    expect(silent.map((c) => c.char).sort()).toEqual(['っ', 'ッ', 'ー'].sort());
    for (const c of silent) expect(kanaListenStep(c, kana.chars)).toBeNull();
    for (const l of ['kana-h15', 'kana-k01', 'kana-k06'])
      for (const s of allParts(l))
        for (const st of choiceSteps(s.steps)) {
          if (st.mode !== 'kana-listen') continue;
          expect(silentKana(st.choices[st.answer].text), `${l} ${st.key}`).toBe(false);
        }
  });

  it('are read without their own audio; the intro card carries a word to listen to instead', () => {
    for (const c of silent) {
      const r = kanaReadStep(c, kana.chars)!;
      expect(r.answerAudio).toBeUndefined();
      expect(r.prompt).toBe(c.char);
    }
    const h15 = buildKanaLesson(kana, 'kana-h15');
    const intro = h15.steps.find((s) => s.kind === 'intro' && s.item.text === 'っ');
    expect(intro?.kind === 'intro' && intro.item.examples[0]?.text).toContain('っ');
    expect(intro?.kind === 'intro' && intro.item.id).toBe('kana-っ');
    const k01 = allParts('kana-k01').flatMap((s) => s.steps);
    const bar = k01.find((s) => s.kind === 'intro' && s.item.text === 'ー');
    expect(bar?.kind === 'intro' && plain(bar.item.examples[0]?.text ?? '')).toContain('ー');
  });

  it('are reviewed, re-taught and re-asked by reading only', () => {
    const tsu = silent.find((c) => c.char === 'っ')!;
    for (let r = 0; r < 4; r++) {
      const rev = buildReview([{ item: kanaItem(tsu), kana: tsu, card: { r } as never }], ctx, { lang: 'ja', title: '가나 복습', allKana: kana.chars });
      expect(choiceSteps(rev.steps).map((s) => s.mode)).toEqual(['kana-read']);
    }
    const re = buildReteach([{ item: kanaItem(tsu), kana: tsu }], { ...ctx, pool: [] }, { allKana: kana.chars });
    expect(re.steps.map((s) => (s.kind === 'choice' ? s.mode : s.kind))).toEqual(['intro', 'kana-read']);
    const m = buildMistakes(
      [{ key: 'gen:kana-listen:kana-っ', itemId: 'kana-っ', lang: 'ja', prompt: '', given: '', expected: '', at: 1 }],
      () => ({ item: kanaItem(tsu), kana: { char: tsu, all: kana.chars } }),
      ctx,
    );
    expect(choiceSteps(m.steps).map((s) => s.mode)).toEqual(['kana-read']);
  });
});

describe('kana lesson notes and parts', () => {
  it('shows the lesson notes first as a tip card', () => {
    for (const l of kana.lessons.filter((x) => x.notes))
      for (const s of allParts(l.id)) {
        const tip = s.steps[0];
        expect(tip.kind, s.title).toBe('tip');
        if (tip.kind !== 'tip') continue;
        expect(tip.grammar.explanation).toBe(l.notes);
        expect(tip.label).toBe('알아 두기');
        expect(s.steps.filter((x) => x.kind === 'tip')).toHaveLength(1);
      }
    const noNotes: KanaContent = { ...kana, lessons: kana.lessons.map((l) => ({ ...l, notes: undefined })) };
    expect(buildKanaLesson(noNotes, 'kana-h01').steps.some((s) => s.kind === 'tip')).toBe(false);
  });

  it('plays a long lesson in short parts that together teach every character once', () => {
    for (const l of kana.lessons) {
      const { chars } = kanaLessonChars(kana, l);
      const parts = allParts(l.id);
      expect(parts.flatMap((s) => s.newItemIds), l.id).toEqual(chars.map((c) => kanaItem(c).id));
      for (const [i, s] of parts.entries()) {
        expect(s.kanaLessonId).toBe(l.id);
        expect(s.type).toBe('kana');
        for (let r = 0; r < 3; r++) expect(buildKanaLesson(kana, l.id, i + 1).steps.filter(isGraded).length, s.title).toBeLessThanOrEqual(30);
        if (parts.length > 1) {
          expect(s.kanaPart).toEqual({ index: i + 1, count: parts.length });
          expect(s.id).toBe(`kana:${l.id}#${i + 1}`);
          expect(s.title).toBe(`${l.title} (${i + 1}/${parts.length})`);
        } else {
          expect(s.kanaPart).toBeUndefined();
          expect(s.id).toBe(`kana:${l.id}`);
          expect(s.title).toBe(l.title);
        }
      }
    }
    // the lessons the QA found far too long
    expect(lessonParts('kana-h13')).toBe(4);
    expect(lessonParts('kana-k04')).toBe(5);
    expect(lessonParts('kana-k05')).toBe(6);
  });

  it('uses only kana taught so far in the practice words of an early part', () => {
    for (const l of kana.lessons) {
      const at = kana.lessons.indexOf(l);
      const before = kana.lessons.slice(0, at).flatMap((x) => x.chars);
      const parts = kanaLessonParts(kana, l.id);
      for (let p = 1; p < parts.length; p++) {
        const known = new Set([...before, ...parts.slice(0, p).flat().map((c) => c.char)]);
        const s = buildKanaLesson(kana, l.id, p);
        for (const st of s.steps) {
          const word = st.kind === 'build' ? st.answers[0].join('') : st.kind === 'choice' && st.key.startsWith('gen:kana-word:') ? st.prompt : null;
          if (!word) continue;
          for (const m of morae(plain(word))) expect(known.has(m), `${s.title}: ${word} (${m})`).toBe(true);
        }
      }
    }
  });

  it('clamps an out-of-range part', () => {
    expect(buildKanaLesson(kana, 'kana-h13', 99).kanaPart).toEqual({ index: 4, count: 4 });
    expect(buildKanaLesson(kana, 'kana-h13', 0).kanaPart).toEqual({ index: 1, count: 4 });
    expect(buildKanaLesson(kana, 'kana-h01', 3).kanaPart).toBeUndefined();
  });
});

describe('distractors that would be a second right answer', () => {
  const enAll = [...decks.flatMap((d) => d.items), ...enUnits.flatMap((u) => u.items)];
  const byText = (t: string) => {
    const it = enAll.find((i) => i.text === t);
    if (!it) throw new Error(`no item ${t}`);
    return it;
  };

  it('splits Korean meanings into senses', () => {
    expect(meaningSenses('(규정을) 준수하다, (요청에) 응하다')).toEqual(['준수하다', '응하다']);
    expect(meaningSenses('(규칙·기념일을) 준수하다, 지키다; 관찰하다')).toEqual(['준수하다', '지키다', '관찰하다']);
    expect(meaningSenses('~의 대상인; ~을 조건으로')).toEqual(['의대상인', '을조건으로']);
    expect(meaningSenses('전근 가다(시키다), 옮기다')).toEqual(['전근가다(시키다)', '옮기다']);
    expect(meaningSenses('1,000엔')).toEqual(['1000엔']);
    expect(meaningSenses('안녕하세요(아침 인사)')).toEqual(['안녕하세요(아침인사)']);
    expect(meaningSenses('네')).toEqual([]);
  });

  it('flags confusables and near-synonyms the QA found', () => {
    const pairs: [string, string][] = [
      ['comply with', 'abide by'],
      ['comply with', 'observe'],
      ['abide by', 'observe'],
      ['allocate', 'allot'],
      ['move up', 'expedite'],
      ['eligible', 'subject to'],
      ['transfer', 'shift'],
      ['supervise', 'direct'],
      ['address', 'cover'],
      ['raise', 'file'],
      ['get across', 'forward'],
      ['sort out', 'address'],
    ];
    for (const [a, b] of pairs) {
      expect(conflicting(byText(a), byText(b)), `${a}/${b}`).toBe(true);
      expect(conflicting(byText(b), byText(a)), `${b}/${a}`).toBe(true);
    }
    expect(conflicting(byText('allocate'), byText('comply with'))).toBe(false);
  });

  it('never offers them as each other’s choices', () => {
    const pool = ['comply with', 'abide by', 'observe', 'allocate', 'allot', 'move up', 'expedite', 'supervise', 'direct'].map(byText);
    for (let r = 0; r < 30; r++)
      for (const it of pool)
        for (const s of [meaningStep(it, pool), reverseStep(it, pool), fillStep(it, pool), listenMeaningStep(it, pool)]) {
          if (!s) continue;
          for (const c of s.choices) if (c.itemId && c.itemId !== it.id) expect(conflicting(it, pool.find((p) => p.id === c.itemId)!), `${it.text} / ${c.text}`).toBe(false);
        }
    expect(distractorItems(byText('comply with'), pool, 8, (i) => i.text).map((o) => o.value)).not.toEqual(expect.arrayContaining(['abide by']));
    expect(distractorItems(byText('comply with'), pool, 8, (i) => i.text).map((o) => o.value)).not.toContain('observe');
  });

  it('keeps every bundled deck set and English unit free of them', () => {
    for (const src of [...decks, ...enUnits]) {
      const pool = src.items;
      for (const it of pool)
        for (let r = 0; r < 3; r++)
          for (const s of [meaningStep(it, pool), reverseStep(it, pool), fillStep(it, pool), listenMeaningStep(it, pool)]) {
            if (!s) continue;
            const answer = s.choices[s.answer].text;
            for (const c of s.choices) {
              if (c.text === answer) continue;
              const other = c.itemId ? pool.find((p) => p.id === c.itemId) : undefined;
              if (other) expect(conflicting(it, other), `${src.id} ${it.text} / ${other.text}`).toBe(false);
            }
          }
    }
  });

  it('never pairs near-synonyms in one match', () => {
    const items = ['comply with', 'abide by', 'observe', 'allocate', 'allot', 'supervise'].map(byText);
    const m = matchStep(items, 'gen:match:t')!;
    const left = m.pairs.map((p) => p.left);
    expect(left).toContain('comply with');
    expect(left).not.toContain('abide by');
    expect(left).not.toContain('observe');
    expect(left).toContain('allocate');
    expect(left).not.toContain('allot');
  });

  it('still finds distractors in the Japanese units', () => {
    for (const u of jaUnits)
      for (const it of u.items) {
        const s = meaningStep(it, u.items);
        expect(s, `${u.id} ${it.text}`).not.toBeNull();
      }
  });
});

describe('authored exercises', () => {
  const mcq: Exercise = { id: 'x-1', type: 'mcq', prompt: "'**물**'은 일본어로?", choices: ['{水|みず}', 'お{茶|ちゃ}'], answer: 0 };

  it('shows the exercise’s own Korean instruction, else the section’s, else the default', () => {
    const own = fromExercise({ ...mcq, instruction: '알맞은 **단어**를 고르세요' }, 'ja', { instruction: '섹션 안내' });
    expect(own.kind === 'choice' && own.instruction).toBe('알맞은 **단어**를 고르세요');
    const section = fromExercise(mcq, 'ja', { instruction: '섹션 안내' });
    expect(section.kind === 'choice' && section.instruction).toBe('섹션 안내');
    const fill = fromExercise({ id: 'x-2', type: 'fill', sentence: 'I ___ it.', choices: ['like', 'liked'], answer: 0, instruction: ' 시제에 맞는 말을 고르세요 ' }, 'en');
    expect(fill.kind === 'choice' && fill.instruction).toBe('시제에 맞는 말을 고르세요');
    const blank = fromExercise({ id: 'x-3', type: 'fill', sentence: 'I ___ it.', choices: ['like', 'liked'], answer: 0, instruction: '  ' }, 'en');
    expect(blank.kind === 'choice' && blank.instruction).toBe('빈칸에 알맞은 말을 고르세요');
    const build = fromExercise({ id: 'x-4', type: 'build', prompt: '물 주세요', answer: ['{水|みず}を', 'ください'], distractors: [], instruction: '순서대로 놓으세요' }, 'ja');
    expect(build.kind === 'build' && build.instruction).toBe('순서대로 놓으세요');
  });
});

describe('deck sessions', () => {
  const set = decks[0];
  const withIds = (set.exercises ?? []).filter((e) => e.itemIds?.length);

  it('asks the Part 5 questions about the session’s own words first', () => {
    const ex = (id: string, itemIds?: string[]): Exercise => ({ id, type: 'fill', sentence: '___', choices: ['a', 'b'], answer: 0, itemIds });
    const pool = [ex('e1', ['w9']), ex('e2', ['w1']), ex('e3'), ex('e4', ['w2', 'w7']), ex('e5', ['w8'])];
    for (let r = 0; r < 20; r++) {
      const got = deckExercises(pool, ['w1', 'w2'], 3).map((e) => e.id);
      expect(got.slice(0, 2).sort()).toEqual(['e2', 'e4']);
      expect(got).toHaveLength(3);
    }
    expect(deckExercises(pool, [], 2)).toHaveLength(2);
    expect(deckExercises(pool, ['w1'], 0)).toEqual([]);
  });

  it('builds deck sessions around the exercises of their items', () => {
    expect(withIds.length).toBeGreaterThan(3);
    const target = withIds[withIds.length - 1];
    const fresh = set.items.filter((i) => target.itemIds!.includes(i.id));
    for (let r = 0; r < 10; r++) {
      const s = buildDeck(set, fresh, [], ctx, { exercises: 1 });
      const authored = s.steps.filter((x) => x.key.startsWith('auth:'));
      expect(authored.map((x) => x.key)).toHaveLength(1);
      const id = authored[0].key.slice('auth:'.length);
      expect((set.exercises ?? []).find((e) => e.id === id)!.itemIds?.some((i) => target.itemIds!.includes(i))).toBe(true);
    }
  });
});
