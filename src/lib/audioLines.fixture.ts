// Test helper: the real content as linesOf() gets it from the voice scripts, and what the app may then look up.
import fs from 'node:fs';
import path from 'node:path';
import type { CheckpointTest, DeckSet, KanaContent, Lang, UnitContent } from '../types/content';
import type { BundledPractice } from './content';
import { linesOf, type AudioFile, type AudioLine } from './audioLines';
import { lineKey, type VoiceId } from './spoken';

const CONTENT = path.resolve(process.cwd(), 'src/content');
const load = <T>(dir: string): T[] => {
  const d = path.join(CONTENT, dir);
  if (!fs.existsSync(d)) return [];
  const names = fs.readdirSync(d).filter((f) => f.endsWith('.json'));
  return names.sort().map((f) => JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')) as T);
};

export const kana = JSON.parse(fs.readFileSync(path.join(CONTENT, 'ja/kana.json'), 'utf8')) as KanaContent;
export const units = [...load<UnitContent>('ja/units'), ...load<UnitContent>('en/units')];
export const decks = load<DeckSet>('en/deck');
export const checkpoints = load<CheckpointTest>('ja/checkpoints');
export const practice = [...load<BundledPractice>('ja/practice'), ...load<BundledPractice>('en/practice')];

export const contentFiles = (): AudioFile[] => [
  { kind: 'kana', data: kana },
  ...units.map((data): AudioFile => ({ kind: 'unit', data })),
  ...checkpoints.map((data): AudioFile => ({ kind: 'checkpoint', data })),
  ...decks.map((data): AudioFile => ({ kind: 'deck', data })),
  ...practice.map((data): AudioFile => ({ kind: 'practice', data })),
];

/** The keys the app finds once every line is recorded, as build-packs.mjs writes them: key → its clip. */
export function recordedKeys(lines: readonly AudioLine[]): Map<string, AudioLine> {
  const keys = new Map<string, AudioLine>();
  for (const l of lines) for (const k of [...(l.voiced ? [l.key] : []), ...(l.aliases ?? [])]) keys.set(k, l);
  return keys;
}

/** Everything the app says goes in here; what has no recording comes out (with where it is said). */
export function coverage(lines: readonly AudioLine[] = linesOf(contentFiles())) {
  const keys = recordedKeys(lines);
  const missing = new Map<string, string>();
  let said = 0;
  return {
    missing,
    count: () => said,
    /** a line asked for in a voice must have it in that voice: the fallback would be somebody else */
    say(lang: Lang, text: string, voice: VoiceId | undefined, where: string) {
      said++;
      const clip = keys.get(lineKey(lang, text, voice));
      if (!clip || clip.lang !== lang || (voice && clip.voice !== voice)) missing.set(`${lang} ${voice ?? '-'} ${text}`, where);
    },
  };
}
