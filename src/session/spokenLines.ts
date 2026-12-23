// What the steps of a session can say, in the order it comes up: fetched ahead when a session opens
// (lib/clips.ts), and checked against the recorded lines (lib/audioLines.test.ts). Gloss bubbles are left out:
// there are many, and one is fetched quickly when it is tapped.
import type { Lang } from '../types/content';
import type { GradedStep, Step, TextLang } from '../engine/types';
import { audioText } from '../engine/build';
import { dialogueLines, itemSpeech, silentKana, textOf, voiceOf, type Line, type VoiceId } from '../lib/spoken';
import { answerSpeech, promptLines } from './describe';

export interface SpokenLine {
  lang: Lang;
  text: string;
  voice?: VoiceId;
}

export function stepLines(step: Step): SpokenLine[] {
  const out: SpokenLine[] = [];
  const say = (line: Line | undefined, lang: TextLang) => {
    if (line === undefined || lang === 'ko') return;
    const text = audioText(textOf(line), lang);
    if (text && !(lang === 'ja' && silentKana(text))) out.push({ lang, text, voice: voiceOf(line) });
  };
  const answer = (s: GradedStep) => {
    const a = answerSpeech(s);
    for (const l of a?.lines ?? []) say(l, a!.lang);
  };
  switch (step.kind) {
    case 'intro':
      say(itemSpeech(step.item), step.item.lang);
      say(step.item.examples[0]?.text, step.item.lang);
      break;
    case 'tip':
      for (const ex of step.grammar.examples) say(ex.text, step.lang);
      break;
    case 'story':
      for (const l of dialogueLines(step.dialogue, step.lang)) say(l, step.lang);
      break;
    case 'choice':
      for (const l of promptLines(step)) say(l, step.lang);
      answer(step);
      break;
    case 'build':
      for (const l of step.audio ?? []) say(l, step.lang);
      answer(step);
      break;
    case 'match':
      for (const p of step.pairs) {
        say(p.say ?? p.left, p.leftLang);
        say(p.right, p.rightLang);
      }
      break;
    case 'type':
    case 'speak':
      answer(step);
  }
  return out;
}

export function sessionLines(steps: readonly Step[]): SpokenLine[] {
  return steps.flatMap(stepLines);
}
