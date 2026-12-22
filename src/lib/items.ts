// Pure item helpers shared by the content loader and the session engine.
import type { Item, KanaChar } from '../types/content';

/** Item id prefix of kana characters: "kana-あ". */
export const KANA_PREFIX = 'kana-';

/** Turns a kana character into an Item so it can live in SRS like any other item. */
export function kanaItem(c: KanaChar): Item {
  return {
    id: `${KANA_PREFIX}${c.char}`,
    lang: 'ja',
    kind: 'kana',
    text: c.char,
    reading: c.char,
    koPron: c.koPron,
    romaji: c.romaji,
    meaning: `${c.koPron} (${c.romaji})`,
    note: c.mnemonic,
    examples: [],
    tags: [c.script, c.group],
  };
}
