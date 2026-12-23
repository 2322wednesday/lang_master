// Every string the app can say must be in linesOf(): what is not is spoken by the phone's mechanical voice.
// Here the engine builds real sessions from the real content (every lesson, story, review, deck round, listening,
// speaking, mistakes and weak-card session, several random seeds) and everything they say is looked up. What the
// screens themselves say is checked in screens/voices.test.tsx and session/bundled.play.test.tsx.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CheckpointTest, Dialogue, Exercise, Item, Lang, UnitContent } from '../types/content';
import type { CardState, MistakeEntry, PracticePack } from '../types/state';
import {
  buildCheckpoint,
  buildDeck,
  buildKanaLesson,
  buildLesson,
  buildListening,
  buildMistakes,
  buildReteach,
  buildReview,
  buildSpeaking,
  buildUnitReview,
  kanaLessonParts,
  practiceSteps,
  retryOf,
  type BuildCtx,
  type MistakeSource,
} from '../engine/build';
import { DECK_NEW_PER_SESSION } from '../engine/prepare';
import type { Session, Step } from '../engine/types';
import { sessionLines } from '../session/spokenLines';
import { linesOf, type AudioFile, type AudioLine } from './audioLines';
import { checkpoints, contentFiles, coverage, decks, kana, practice, recordedKeys, units } from './audioLines.fixture';
import type { BundledPractice } from './content';
import { kanaItem } from './items';
import { clipText, dialogueLines, lineKey, silentKana, spokenText } from './spoken';

afterEach(() => vi.restoreAllMocks());

/** Repeatable randomness (mulberry32): the engine shuffles with Math.random. */
function seed(n: number) {
  let a = n;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
}

const chunk = <T,>(list: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));

/** A card in each stage of the ladder: recognition, guided recall, free recall. */
const card = (item: Item, s: number, r = 0): CardState =>
  ({ lang: item.lang, k: item.kind, m: 7, s, sf: s, d: 5, st: 2, ss: 2, due: 0, lr: 0, sd: s, ls: 0, r, l: 0, intro: 0 }) as unknown as CardState;
const STAGES = [1, 10, 60];

const itemsOf = (lang: Lang) => [...units.filter((u) => u.lang === lang).flatMap((u) => u.items), ...(lang === 'en' ? decks.flatMap((d) => d.items) : [])];
const mistake = (key: string, lang: Lang, itemId?: string) => ({ key, lang, itemId, at: 1 }) as unknown as MistakeEntry;

/** Every session the content can give, once per call (random parts differ by seed). */
function* sessions(): Generator<[string, Session]> {
  for (const l of kana.lessons)
    for (let part = 1; part <= kanaLessonParts(kana, l.id).length; part++) yield [`${l.id} part ${part}`, buildKanaLesson(kana, l.id, part)];
  const kanaEntries = kana.chars.map((c, i) => ({ item: kanaItem(c), kana: c, card: card(kanaItem(c), 1, i) }));
  for (const [i, e] of chunk(kanaEntries, 12).entries()) {
    yield [`kana review ${i}`, buildReview(e, { koPron: true, speaking: true }, { lang: 'ja', title: '', allKana: kana.chars })];
    yield [`kana reteach ${i}`, buildReteach(e, { koPron: true, speaking: true }, { allKana: kana.chars })];
  }

  for (const [i, u] of units.entries()) {
    const ctx: BuildCtx = { koPron: true, speaking: true, pool: units[i - 1]?.lang === u.lang ? units[i - 1].items : [] };
    for (const l of u.lessons) yield [l.id, buildLesson(u, l.id, ctx)];
    yield [`${u.id} review`, buildUnitReview(u, ctx)];
  }
  for (const d of decks)
    for (const [i, fresh] of chunk(d.items, DECK_NEW_PER_SESSION).entries()) {
      const reviews = d.items.slice(0, i * DECK_NEW_PER_SESSION).map((item, j) => ({ item, card: card(item, STAGES[j % 3]) }));
      yield [`${d.id} round ${i}`, buildDeck(d, fresh, reviews, { koPron: false, speaking: true }, { exercises: 99 })];
    }

  for (const lang of ['ja', 'en'] as const) {
    const all = itemsOf(lang);
    const ctx: BuildCtx = { koPron: true, speaking: true, pool: all.slice(0, 40) };
    for (const [i, items] of chunk(all, 8).entries()) {
      for (const s of STAGES) yield [`${lang} review ${i} S=${s}`, buildReview(items.map((item) => ({ item, card: card(item, s) })), ctx, { lang, title: '' })];
      yield [`${lang} listening ${i}`, buildListening(items, lang, ctx)];
      yield [`${lang} speaking ${i}`, buildSpeaking(items, lang, ctx)];
      yield [`${lang} reteach ${i}`, buildReteach(items.map((item) => ({ item })), ctx)];
      // a missed exercise of every generated type
      for (const type of ['meaning', 'reverse', 'listen', 'listen-meaning', 'listen-sentence', 'fill', 'type', 'build', 'dictation', 'kanji-read', 'pitfall']) {
        const byKey = new Map(items.map((item) => [`gen:${type}:${item.id}`, item]));
        yield [`${lang} mistakes ${type} ${i}`, buildMistakes([...byKey].map(([k, it]) => mistake(k, lang, it.id)), (m): MistakeSource => ({ item: byKey.get(m.key) }), ctx)];
      }
    }
  }
  for (const u of [...units, ...decks]) {
    const lang: Lang = u.id.startsWith('ja') ? 'ja' : 'en';
    const authored: Exercise[] = [...(u.exercises ?? []), ...('dialogues' in u ? u.dialogues.flatMap((d) => d.questions) : [])];
    for (const [i, list] of chunk(authored, 12).entries())
      yield [
        `${u.id} exercises ${i}`,
        buildMistakes(list.map((ex) => mistake(`auth:${ex.id}`, lang)), (m) => ({ exercise: { ex: list.find((ex) => m.key === `auth:${ex.id}`)!, lang } }), { koPron: true, speaking: false }),
      ];
  }
  for (const t of checkpoints) yield [t.id, buildCheckpoint(t)];
  for (const p of practice) yield [`${p.unit_id} practice`, practiceSession(p)];
}

function practiceSession(p: BundledPractice): Session {
  const pack: PracticePack = { unitId: p.unit_id, lang: p.lang, addedAt: 0, items: p.items };
  return { steps: practiceSteps(pack) } as unknown as Session;
}

const missingOf = (c: ReturnType<typeof coverage>) => [...c.missing].map(([line, where]) => `${line}   (${where})`);

describe('linesOf covers what the app says', () => {
  const lines = linesOf(contentFiles());

  // SEEDS=40 npx vitest run src/lib/audioLines.test.ts for a longer look
  it.each(Array.from({ length: Number(process.env.SEEDS ?? 3) }, (_, i) => i + 1))('in every session the content can give (seed %i)', (n) => {
    seed(n);
    const heard = coverage(lines);
    const kinds = new Set<string>();
    for (const [what, s] of sessions())
      for (const step of [...s.steps, ...s.steps.map(retryOf)]) {
        kinds.add(step.kind === 'choice' ? `choice:${step.mode}` : step.kind);
        for (const l of sessionLines([step])) heard.say(l.lang, l.text, l.voice, `${what} ${step.kind}`);
      }
    expect(missingOf(heard)).toEqual([]);
    // the sessions really had all kinds of steps in them
    expect([...kinds].sort()).toEqual(
      [
        ...['fill', 'fix', 'kana-listen', 'kana-read', 'kanji-read', 'listen', 'meaning', 'respond', 'reverse', 'story', 'test'].map((m) => `choice:${m}`),
        ...['build', 'intro', 'match', 'speak', 'story', 'tip', 'type'],
      ].sort(),
    );
    expect(heard.count()).toBeGreaterThan(20_000);
  }, 60_000);

  it('in checkpoint tests and practice packs added later', () => {
    const x = (id: string, rest: object) => ({ id: `ja-cp01-${id}`, level: 'N5', ...rest }) as unknown as Exercise;
    const test = {
      id: 'ja-cp01',
      title: '모의시험',
      passScore: 60,
      sections: [
        {
          id: 's1',
          title: '듣기',
          questions: [
            x('q1', { type: 'mcq', prompt: '「水」はどう{読|よ}みますか。', choices: ['みず', 'みぞ'], answer: 0 }),
            x('q2', { type: 'mcq', prompt: '{何|なに}を{買|か}いますか。', choices: ['물', '차'], answer: 0 }),
            x('q3', { type: 'mcq', prompt: '무엇을 샀나요?', promptAudio: '{魚|さかな}を{買|か}いました。', choices: ['생선', '고기'], answer: 0 }),
            x('q4', { type: 'listen', audio: ['すみません、{駅|えき}はどこですか。', 'あそこですよ。'], voices: ['m', 'f'], prompt: '어디를 찾나요?', choices: ['역', '학교'], answer: 0 }),
            x('q5', { type: 'listen', audio: ['{駅|えき}まで{歩|ある}きます。'], prompt: '다음에 올 말은?', choices: ['そうですか。', 'おはよう。'], answer: 0 }),
          ],
        },
      ],
    } as unknown as CheckpointTest;
    const packs: BundledPractice[] = [
      {
        schema: 'langmaster.practice.v1',
        lang: 'ja',
        unit_id: 'ja-u09',
        items: [
          { id: 'a', type: 'mcq', question: '「{月|つき}」の{読|よ}み{方|かた}は？', choices: ['つき', 'つぎ'], answer: 0, explain_ko: '' },
          { id: 'b', type: 'mcq', prompt_ko: '알맞은 뜻은?', question: '{山|やま}に{登|のぼ}る', choices: ['산에 오르다', '산을 보다'], answer: 0, explain_ko: '' },
          { id: 'c', type: 'cloze', sentence: '{海|うみ}___{行|い}きます。', answer: 'に', explain_ko: '' },
          { id: 'd', type: 'cloze', sentence: '{本|ほん}___{読|よ}みます。', answer: 'を', explain_ko: '' },
          { id: 'e', type: 'order', tokens: ['{海|うみ}で', '{泳|およ}ぎます'], answer: '{海|うみ}で{泳|およ}ぎます。', prompt_ko: '바다에서 헤엄쳐요.', explain_ko: '' },
          { id: 'f', type: 'translate', source_ko: '산이 높아요.', answer: '{山|やま}が{高|たか}いです。', explain_ko: '' },
        ],
      },
      {
        schema: 'langmaster.practice.v1',
        lang: 'en',
        unit_id: 'en-c09',
        items: [
          { id: 'a', type: 'mcq', question: 'Which one is natural?', choices: ['I agree with you.', 'I am agree.'], answer: 0, explain_ko: '' },
          { id: 'b', type: 'cloze', sentence: 'She is good ___ chess.', answer: 'at', explain_ko: '' },
          { id: 'c', type: 'order', tokens: ['Where', 'did', 'you', 'go'], answer: 'Where did you go?', prompt_ko: '어디 갔었어?', explain_ko: '' },
          { id: 'd', type: 'translate', source_ko: '좋은 생각이에요.', answer: "That's a good idea.", explain_ko: '' },
        ],
      },
    ];
    const files: AudioFile[] = [{ kind: 'checkpoint', data: test }, ...packs.map((data): AudioFile => ({ kind: 'practice', data }))];
    const own = linesOf(files);
    for (const n of [1, 2, 3]) {
      seed(n);
      const heard = coverage(own);
      const steps: Step[] = [...buildCheckpoint(test).steps, ...packs.flatMap((p) => practiceSession(p).steps)];
      expect(steps).toHaveLength(5 + 6 + 4);
      for (const l of sessionLines(steps)) heard.say(l.lang, l.text, l.voice, 'added');
      expect(missingOf(heard)).toEqual([]);
    }
    expect(own.filter((l) => l.pack === 'ja-cp01').map((l) => [l.text, l.voiced])).toContainEqual(['あそこですよ。', true]);
    expect(own.some((l) => l.pack === 'en-c09-practice' && l.text === 'Where did you go?')).toBe(true);
  });
});

describe('the list itself', () => {
  const warnings: string[] = [];
  const lines = linesOf(contentFiles(), (w) => warnings.push(w));
  const keys = recordedKeys(lines);

  it('has one recording per text and voice, under its line key, and never two clips for one key', () => {
    const all = lines.flatMap((l) => [l.key, ...(l.aliases ?? [])]);
    expect(new Set(all).size).toBe(all.length);
    for (const l of lines) {
      expect(l.key).toBe(lineKey(l.lang, l.text, l.voice));
      expect(spokenText(l.text, l.lang), l.text).toBe(l.text);
      expect(l.text, l.text).toMatch(/[\p{L}\p{N}]/u);
      expect(l.text, l.text).not.toMatch(/[\uac00-\ud7a3{}|_]/);
    }
    // the plain key plays the same words
    for (const l of lines) for (const k of l.aliases ?? []) if (k === lineKey(l.lang, l.text)) expect(clipText(keys.get(k)!.lang, keys.get(k)!.text)).toBe(clipText(l.lang, l.text));
  });

  it('gives every text a clip for the plain key as well, so a line without a voice is never silent', () => {
    for (const l of lines) expect(keys.has(lineKey(l.lang, l.text)), l.text).toBe(true);
  });

  it('is the same list every time', () => {
    expect(JSON.stringify(linesOf(contentFiles()))).toBe(JSON.stringify(lines));
  });

  it('tells the renderer how every Japanese line is read, without contradictions', () => {
    expect(warnings).toEqual([]);
    for (const l of lines.filter((x) => x.lang === 'ja')) {
      expect(l.reading, l.text).toBeTruthy();
      expect(l.reading, l.text).not.toMatch(/[\u3400-\u9fff々]/);
    }
    for (const l of lines.filter((x) => x.lang === 'en')) expect(l.reading).toBeUndefined();
  });

  it('says the kana once per sound and never っ or ー alone', () => {
    const chars = lines.filter((l) => l.kind === 'kana').map((l) => l.text);
    expect(chars.length).toBeGreaterThan(100);
    expect(chars).toContain('あ');
    expect(chars).not.toContain('ア');
    for (const c of kana.chars) expect(keys.has(lineKey('ja', c.char)), c.char).toBe(!silentKana(c.char));
  });

  it('gives each dialogue line the voice of its speaker and the scene around it', () => {
    for (const u of units)
      for (const d of u.dialogues)
        for (const [i, said] of dialogueLines(d, u.lang).entries()) {
          const clip = keys.get(lineKey(u.lang, said.text, said.voice))!;
          expect([clip.voice, clip.kind], `${d.id} line ${i + 1}`).toEqual([said.voice, 'dialogue']);
          expect(clip.scene).toBeDefined();
        }
  });

  it('spreads the other lines evenly over the two main voices, except the kana chart', () => {
    expect(new Set(lines.filter((l) => l.kind === 'kana').map((l) => l.voice))).toEqual(new Set(['f1']));
    for (const lang of ['ja', 'en'] as const) {
      const own = lines.filter((l) => l.lang === lang && !l.voiced && l.kind !== 'kana');
      const women = own.filter((l) => l.voice === 'f1').length / own.length;
      expect(own.every((l) => l.voice === 'f1' || l.voice === 'm1')).toBe(true);
      expect(women).toBeGreaterThan(0.45);
      expect(women).toBeLessThan(0.55);
    }
  });

  it('puts each clip in the pack of the first file that says it, in course order', () => {
    const order = [...new Set(lines.map((l) => l.pack))];
    expect(order.slice(0, 4)).toEqual(['ja-app', 'en-app', 'ja-kana', 'ja-u01']);
    const packs = new Set(['ja-app', 'en-app', 'ja-kana', ...[...units, ...decks, ...checkpoints].map((x) => x.id), ...practice.map((p) => `${p.unit_id}-practice`)]);
    for (const p of order) expect(packs.has(p), p).toBe(true);
  });
});

describe('the rules of a line', () => {
  const dialogue: Dialogue = {
    id: 'en-c90-d1',
    title: 'Lunch',
    setting: '점심시간',
    speakers: { me: { name: '나' }, amy: { name: 'Amy', gender: 'f' } },
    lines: [
      { speaker: 'amy', text: 'Sounds good.', translation: '좋아.' },
      { speaker: 'me', text: 'See you at noon.', translation: '정오에 봐.' },
      { speaker: 'amy', text: 'See you at noon!', translation: '정오에 봐!' },
    ],
    questions: [],
  } as unknown as Dialogue;
  const item = (id: string, text: string, rest: Partial<Item> = {}): Item => ({ id, lang: 'en', kind: 'expression', text, meaning: `${text} 뜻`, examples: [], ...rest }) as unknown as Item;
  const unit = (rest: Partial<UnitContent>): AudioFile => ({
    kind: 'unit',
    data: { id: 'en-c90', lang: 'en', items: [], grammar: [], exercises: [], dialogues: [], lessons: [], ...rest } as unknown as UnitContent,
  });
  const own = (files: AudioFile[]): AudioLine[] => linesOf(files).filter((l) => l.kind !== 'sample');

  it('reuses the recording of a dialogue for the same words elsewhere, whichever comes first', () => {
    const [first, ...rest] = own([unit({ items: [item('en-c90-e01', 'Sounds good')], dialogues: [dialogue] })]);
    expect(first).toMatchObject({ text: 'Sounds good.', voice: 'f1', kind: 'dialogue', voiced: true, scene: { dialogue: 'en-c90-d1', speaker: 'Amy' } });
    expect(first.aliases).toEqual([lineKey('en', 'Sounds good')]);
    // the learner's line is a man's (the other speaker is a woman); "!" is a recording of its own
    expect(rest.map((l) => [l.text, l.voice, l.scene?.prev])).toEqual([
      ['See you at noon.', 'm1', 'Sounds good.'],
      ['See you at noon!', 'f1', 'See you at noon.'],
    ]);
  });

  it('knows how the word bank spells a sentence', () => {
    const ex = { text: 'Did you sleep well?', translation: '잘 잤어?', chunks: ['Did', 'you', 'sleep', 'well'] };
    const [w, s] = own([unit({ items: [item('en-c90-e02', 'sleep well', { examples: [ex] as unknown as Item['examples'] })] })]);
    expect(w).toMatchObject({ text: 'sleep well', kind: 'word', ko: 'sleep well 뜻' });
    expect(s).toMatchObject({ text: 'Did you sleep well?', kind: 'sentence', ko: '잘 잤어?' });
    expect(s.aliases).toEqual([lineKey('en', 'Did you sleep well?'), lineKey('en', 'Did you sleep well')]);
  });

  it('speaks the ttsText of an item, and warns when one spelling is read in two ways', () => {
    const ja = (id: string, text: string, reading: string, ttsText?: string) => item(id, text, { lang: 'ja', kind: 'kanji', reading, ttsText } as Partial<Item>);
    const file = (items: Item[]): AudioFile => ({ kind: 'unit', data: { id: 'ja-u90', lang: 'ja', items, grammar: [], exercises: [], dialogues: [], lessons: [] } as unknown as UnitContent });
    const warned: string[] = [];
    const [a, b] = linesOf([file([ja('ja-u90-k01', '人', 'ひと', 'ひと'), ja('ja-u90-k02', '人', 'じん')])], (w) => warned.push(w)).filter((l) => l.kind !== 'sample');
    expect([a.text, b.text, b.reading]).toEqual(['ひと', '人', 'じん']);
    expect(warned).toEqual([]);
    linesOf([file([ja('ja-u90-k01', '人', 'ひと'), ja('ja-u90-k02', '人', 'じん')])], (w) => warned.push(w));
    expect(warned).toHaveLength(1);
    expect(warned[0]).toMatch(/人.*ひと.*じん.*ttsText/);
  });

  it('stops when two different texts would get the same key', async () => {
    vi.resetModules();
    vi.doMock('./spoken.ts', async (original) => ({ ...(await original<object>()), lineKey: () => 'same' }));
    const collided = await import('./audioLines');
    vi.doUnmock('./spoken.ts');
    expect(() => collided.linesOf([])).toThrow(/two lines share the key same: ".*" and ".*"/);
  });

  it('skips Korean, silent and empty lines', () => {
    const ex = (id: string, rest: object) => ({ id: `en-c90-${id}`, ...rest }) as unknown as Exercise;
    const lines = own([
      unit({
        items: [item('en-c90-e03', '~')],
        exercises: [
          ex('x01', { type: 'mcq', prompt: '가장 자연스러운 뜻은?', choices: ['좋아요', '싫어요'], answer: 0 }),
          ex('x02', { type: 'mcq', prompt: 'What does "no way" mean?', choices: ['말도 안 돼', '길이 없다'], answer: 0 }),
        ],
      }),
    ]);
    expect(lines.map((l) => l.text)).toEqual(['What does "no way" mean?']);
  });
});
