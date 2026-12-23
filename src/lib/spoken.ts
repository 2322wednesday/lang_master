// What the app says out loud: the spoken form of a text, the key of its recorded clip, and whose voice says it.
// One implementation for the app and the voice scripts (scripts/audio): Node imports this file directly (type
// stripping), so keep it free of app imports and of TypeScript syntax that is not erasable; value imports carry
// their .ts extension.
import type { Dialogue, GlossEntry, Item, Lang } from '../types/content';
import { plain } from './ruby.ts';

/** Recorded voices of a language: the main woman and man, and a second one of each for three-person dialogues. */
export const VOICE_IDS = ['f1', 'm1', 'f2', 'm2'] as const;
export type VoiceId = (typeof VOICE_IDS)[number];

/** Something to say: a text, or a text in a certain voice (a dialogue line in its speaker's voice). */
export type Line = string | { text: string; voice?: VoiceId };

export const textOf = (line: Line): string => (typeof line === 'string' ? line : line.text);
export const voiceOf = (line: Line): VoiceId | undefined => (typeof line === 'string' ? undefined : line.voice);

// ---------------------------------------------------------------- spoken text

/**
 * Text to speak: ruby readings dropped, pattern placeholders (〜, ~, (notes)) dropped, sb/sth expanded.
 * Idempotent: speak() applies it to texts that already went through it.
 */
export function spokenText(text: string, lang: Lang): string {
  let t = plain(text.normalize('NFC')).replace(/[（(][^）)]*[）)]/g, ' ').replace(/[〜～~]/g, '');
  if (lang === 'en') t = t.replace(/\bsb\b/g, 'someone').replace(/\bsth\b/g, 'something').replace(/\//g, ' or ');
  return t.replace(/\s+/g, ' ').trim();
}

/** What an item sounds like: its `ttsText` when the written form alone could be read another way (人: じん / ひと). */
export function itemSpeech(item: Pick<Item, 'text' | 'ttsText' | 'lang'>): string {
  return spokenText(item.ttsText ?? item.text, item.lang);
}

/** Characters that make no sound on their own (small っ/ッ, the long-vowel mark ー): never asked by ear or spoken alone. */
export function silentKana(text: string): boolean {
  return /^[っッー]$/.test(text.trim());
}

/** What 🔊 in a gloss bubble says: the base, or the text without " … "; placeholders ("~", "~ing", "(…)") are skipped, sb/sth read out. */
export function glossSpeech(e: GlossEntry): string {
  return (e.base?.trim() || e.text)
    .replace(/\s*(?:…|\.\.\.)\s*/g, ' ')
    .replace(/[（(][^）)]*[）)]/g, ' ')
    .replace(/[~〜～]\p{L}*/gu, ' ')
    .replace(/\bsb\b/g, 'someone')
    .replace(/\bsth\b/g, 'something')
    .replace(/\//g, ' or ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Fixed sample lines: 온보딩 "소리 확인". */
export const SOUND_SAMPLES: Record<Lang, string> = {
  en: 'Hello! Nice to meet you.',
  ja: 'こんにちは。はじめまして。',
};

/** Fixed sample lines: 설정 › 소리 and 진단. */
export const VOICE_SAMPLES: Record<Lang, string> = {
  en: "Let's circle back on this after the meeting.",
  ja: '{今日|きょう}はいい{天気|てんき}ですね。',
};

// ---------------------------------------------------------------- clip keys

/** One kana, or a kana with a small one (しゃ, ファ): a character of the kana chart. */
const KANA_UNIT = /^[ぁ-ゖァ-ヶ][ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ]?$/;
/** The long vowels of the kana lessons. */
const LONG_VOWEL = /^(?:ああ|いい|うう|えい|ええ|おう|おお)$/;

function toHiragana(s: string): string {
  return Array.from(s, (ch) => {
    const c = ch.codePointAt(0) ?? 0;
    return c >= 0x30a1 && c <= 0x30f6 ? String.fromCodePoint(c - 0x60) : ch;
  }).join('');
}

/**
 * What two texts must have in common to share a clip: the spoken text without its last full stop ("Fair enough" =
 * "Fair enough."; "?" and "!" change how a line sounds). A kana alone sounds the same in both scripts (ア = あ).
 */
export function clipText(lang: Lang, text: string): string {
  const t = spokenText(text, lang).replace(/[.。]$/, '');
  return lang === 'ja' && KANA_UNIT.test(t) ? toHiragana(t) : t;
}

/** cyrb53: a 53-bit string hash (public domain, bryc). */
function cyrb53(s: string): number {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    a = Math.imul(a ^ ch, 2654435761);
    b = Math.imul(b ^ ch, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

/** A short name for a text, for things that are found again by their content. */
export const hashOf = (s: string): string => cyrb53(s).toString(36);

/** Key of a line: with a voice it names one recording (the clip id), without one it means "this text, in its usual voice". */
export function lineKey(lang: Lang, text: string, voice?: VoiceId): string {
  return hashOf(`${lang}|${voice ?? ''}|${clipText(lang, text)}`);
}

/**
 * The usual voice of a text nobody in particular says, always the same one for a text. The kana chart is read by one
 * voice, so that only the sound differs from one character to the next; the rest is half the woman's, half the man's.
 */
export function usualVoice(lang: Lang, text: string): VoiceId {
  const t = clipText(lang, text);
  if (lang === 'ja' && (KANA_UNIT.test(t) || LONG_VOWEL.test(t))) return 'f1';
  return cyrb53(`voice|${lang}|${t}`) % 2 ? 'f1' : 'm1';
}

// ---------------------------------------------------------------- dialogue voices

/**
 * The voice of every speaker of a dialogue. Speakers with a gender come first, in the order they speak: the main
 * voice of their gender, then the second one. A speaker without one (the learner: 나, キム) sounds different from
 * the person they talk to: the opposite of the first of those, or whatever second voice is still free. Nobody has
 * a gender: f1, m1, f2, m2.
 */
export function dialogueVoices(dialogue: Pick<Dialogue, 'speakers' | 'lines'>): Record<string, VoiceId> {
  const order = [...new Set(dialogue.lines.map((l) => l.speaker))];
  const gender = (speaker: string) => dialogue.speakers[speaker]?.gender;
  const out: Record<string, VoiceId> = {};
  const taken = new Set<VoiceId>();
  const give = (speaker: string, wanted: readonly VoiceId[]) => {
    const v = wanted.find((x) => !taken.has(x)) ?? wanted[0]; // more speakers than voices: share the main one
    out[speaker] = v;
    taken.add(v);
  };
  const gendered = order.filter(gender);
  for (const s of gendered) give(s, gender(s) === 'f' ? ['f1', 'f2'] : ['m1', 'm2']);
  const partner = gendered.length ? gender(gendered[0]) : undefined;
  const rest: readonly VoiceId[] = partner === 'f' ? ['m1', 'm2', 'f2', 'f1'] : partner === 'm' ? ['f1', 'f2', 'm2', 'm1'] : VOICE_IDS;
  for (const s of order) if (!gender(s)) give(s, rest);
  return out;
}

/** The voice of a listening exercise's line: the main woman or man (undefined = the text's usual voice). */
export function listenVoice(gender: 'f' | 'm' | undefined): VoiceId | undefined {
  return gender && `${gender}1`;
}

/** A dialogue's lines as they are heard: each in its speaker's voice. */
export function dialogueLines(dialogue: Pick<Dialogue, 'speakers' | 'lines'>, lang: Lang): { text: string; voice: VoiceId }[] {
  const voices = dialogueVoices(dialogue);
  return dialogue.lines.map((l) => ({ text: spokenText(l.text, lang), voice: voices[l.speaker] }));
}
