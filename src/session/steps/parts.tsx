// Small building blocks shared by the step views.
import { useState, type ReactNode } from 'react';
import type { Dialogue, Lang } from '../../types/content';
import type { TextLang } from '../../engine/types';
import { plain } from '../../lib/ruby';
import { dialogueLines, type Line } from '../../lib/spoken';
import { TargetText } from '../../components/ui';
import { GlossText, useGlossEntries } from '../../components/GlossText';
import { Icon } from '../../components/Icon';
import { AudioPair, SpeakButton } from '../audio';
import { RichText } from '../RichText';

/** Korean text as is; target-language text through TargetText (lang attribute + furigana). */
export function TextIn({ text, lang, className }: { text: string; lang: TextLang; className?: string }) {
  if (lang === 'ko') return <span className={className}>{text}</span>;
  return <TargetText text={text} lang={lang} className={className} />;
}

/** Size class of a target-language prompt: single kana, word, or sentence. */
export function promptSize(text: string, lang: TextLang): 'ss-t-kana' | 'ss-t-word' | 'ss-t-sentence' {
  const n = [...plain(text)].length;
  if (lang === 'ja' && n <= 2) return 'ss-t-kana';
  if (n <= (lang === 'ja' ? 10 : 22)) return 'ss-t-word';
  return 'ss-t-sentence';
}

/** Korean instruction line above the prompt (**bold**; Japanese runs get lang="ja" and ruby when `lang` is ja). */
export function Instruction({ text, lang = 'en' }: { text?: string; lang?: Lang }) {
  return text ? (
    <p className="ss-instruction">
      <RichText text={text} lang={lang} />
    </p>
  ) : null;
}

/** Korean prompt (meaning, sentence to translate, question): **bold** and Japanese with ruby render as such. */
export function KoPrompt({ text, lang, className = 'ss-ko-prompt' }: { text: string; lang: Lang; className?: string }) {
  return (
    <p className={className}>
      <RichText text={text} lang={lang} />
    </p>
  );
}

/** Big target-language prompt with ▶ / 🐢. `gloss`: tap-to-gloss (TargetText). */
export function TargetPrompt({
  text,
  lang,
  audio,
  onPlay,
  gloss,
}: {
  text: string;
  lang: Lang;
  audio?: readonly Line[];
  onPlay?: () => void;
  gloss?: boolean | string;
}) {
  return (
    <div className="ss-target-prompt">
      <TargetText text={text} lang={lang} className={promptSize(text, lang)} gloss={gloss} />
      {audio && audio.length > 0 && <AudioPair lines={audio} lang={lang} onPlay={onPlay} />}
    </div>
  );
}

/** Audio-only prompt: a big speaker (the text appears after answering). */
export function ListenPrompt({ lines, lang, caption, onPlay }: { lines: readonly Line[]; lang: Lang; caption?: string; onPlay?: () => void }) {
  return (
    <div className="ss-listen">
      <AudioPair lines={lines} lang={lang} size="lg" onPlay={onPlay} />
      {caption && <p className="small muted">{caption}</p>}
    </div>
  );
}

/**
 * Sentence with a "___" blank; `children` fills the blank (choice preview, typed input …).
 * `gloss` (EN, after answering): the words around the blank become tappable — `true` looks the sentence up
 * by its own text, a string by that key (the example a generated fill-in was cut from).
 */
export function Cloze({
  sentence,
  lang,
  children,
  className,
  gloss,
}: {
  sentence: string;
  lang: Lang;
  children?: ReactNode;
  className?: string;
  gloss?: boolean | string;
}) {
  const key = gloss && lang === 'en' ? (gloss === true ? sentence : gloss) : null;
  const entries = useGlossEntries(key);
  const at = sentence.indexOf('___');
  const before = at < 0 ? sentence : sentence.slice(0, at);
  const after = at < 0 ? '' : sentence.slice(at + 3);
  const blank = <span className="ss-blank">{children ?? <span className="ss-blank-empty" aria-label="빈칸" />}</span>;
  if (key && entries?.length)
    return (
      <p className={`ss-cloze ${lang} ${className ?? ''}`}>
        <GlossText text={sentence} entries={entries} glossKey={key} blank={blank} />
      </p>
    );
  return (
    <p className={`ss-cloze ${lang} ${className ?? ''}`}>
      {before && <TargetText text={before} lang={lang} />}
      {blank}
      {after && <TargetText text={after} lang={lang} />}
    </p>
  );
}

/** Listening transcript revealed after answering (`gloss`: tap-to-gloss on its lines). */
export function Transcript({ lines, lang, gloss }: { lines: readonly string[]; lang: Lang; gloss?: boolean }) {
  return (
    <div className="ss-transcript">
      <span className="ss-label">
        <Icon name="headphones" size={16} /> 들은 내용
      </span>
      {lines.map((l, i) => (
        <p key={i}>
          <TargetText text={l} lang={lang} gloss={gloss} />
        </p>
      ))}
    </div>
  );
}

/** Speaker keys in order of first appearance (left / right bubbles). */
function speakerOrder(d: Dialogue): string[] {
  const out: string[] = [];
  for (const l of d.lines) if (!out.includes(l.speaker)) out.push(l.speaker);
  return out;
}

/** Dialogue lines as chat bubbles, each with ▶ in its speaker's voice (`gloss`: tap-to-gloss on the lines). */
export function DialogueLines({
  dialogue,
  lang,
  count,
  showTranslation,
  showKoPron,
  gloss,
}: {
  dialogue: Dialogue;
  lang: Lang;
  count?: number;
  showTranslation: boolean;
  showKoPron: boolean;
  gloss?: boolean;
}) {
  const order = speakerOrder(dialogue);
  const said = dialogueLines(dialogue, lang);
  return (
    <div className="ss-dialogue">
      {dialogue.lines.slice(0, count ?? dialogue.lines.length).map((line, i) => {
        const side = order.indexOf(line.speaker) % 2 === 0 ? 'left' : 'right';
        return (
          <div key={i} className={`ss-line ${side}`}>
            <span className="ss-line-name">{dialogue.speakers[line.speaker]?.name ?? line.speaker}</span>
            <div className="ss-line-bubble">
              <div className="ss-line-main">
                <TargetText text={line.text} lang={lang} className="ss-line-text" gloss={gloss} />
                <SpeakButton lines={[said[i]]} lang={lang} label="이 대사 듣기" />
              </div>
              {showKoPron && line.koPron && <div className="ss-kopron">{line.koPron}</div>}
              {showTranslation && <div className="ss-line-tr">{line.translation}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Story questions: the dialogue can be read again (`gloss`: after answering only). */
export function DialogueRecall({ dialogue, lang, gloss }: { dialogue: Dialogue; lang: Lang; gloss?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="ss-recall">
      <button type="button" className="chip" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="chat" size={16} /> {open ? '대화 접기' : '대화 다시 보기'}
      </button>
      {open && <DialogueLines dialogue={dialogue} lang={lang} showTranslation={false} showKoPron={false} gloss={gloss} />}
    </div>
  );
}
