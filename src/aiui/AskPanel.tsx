// "Claude에게 질문" (SPEC §3.13 item 1): a free question about Japanese or English, framed with the
// learner's current unit (progress.lastUnit) so Claude answers at the right level.
import { useMemo, useState } from 'react';
import type { Lang, UnitContent } from '../types/content';
import { useStore } from '../state/store';
import { findUnitMeta, loadUnit, useAsync } from '../lib/content';
import { plain } from '../lib/ruby';
import { enQuestion, jaQuestion, LANG_NAME } from '../ai/templates';
import { TargetText } from '../components/ui';
import { Chips } from '../components/common';
import { AskClaudeLink } from '../components/AskClaude';
import { Icon } from '../components/Icon';
import { findItemByText, koPronOn } from './helpers';

/** Filled into the template when the learner asks without quoting any target-language text. */
const NO_TEXT = '(따로 없음 — 아래 질문을 봐 줘)';

const COPY: Record<Lang, { target: string; targetHint: string; question: string }> = {
  ja: { target: '일본어 단어나 문장 (선택)', targetHint: '예: すみません', question: '예: です와 ます는 어떻게 달라요?' },
  en: { target: '영어 표현이나 문장 (선택)', targetHint: '예: touch base', question: '예: 회의에서 써도 자연스러운 표현인가요?' },
};

export function AskPanel({ initialLang }: { initialLang?: Lang }) {
  const langOrder = useStore((s) => s.settings.langOrder);
  const lastUnit = useStore((s) => s.progress.lastUnit);
  const koPronMode = useStore((s) => s.settings.koPronMode);
  const maxUrlLen = useStore((s) => s.settings.claude.maxUrlLen);
  const [lang, setLang] = useState<Lang>(initialLang ?? langOrder[0]);
  const [target, setTarget] = useState('');
  const [question, setQuestion] = useState('');

  const unitId = lastUnit[lang];
  // the unit only refines the prompt (title, 한글 발음, item lookup); a load failure falls back to the manifest
  const unit = useAsync<UnitContent | null>(() => (unitId ? loadUnit(unitId) : Promise.resolve(null)), [unitId]);
  const unitTitle = unit.data?.title ?? (unitId ? findUnitMeta(unitId)?.title : undefined) ?? '';
  const match = useMemo(() => (unit.data && target.trim() ? findItemByText(unit.data.items, target) : undefined), [unit.data, target]);

  const fitted = useMemo(() => {
    const text = target.trim();
    if (!text && !question.trim()) return null;
    if (lang === 'ja') {
      return jaQuestion(
        {
          unitTitle: unitTitle || '아직 단원 시작 전(가나 학습 중)',
          jaText: text || NO_TEXT,
          meaningKo: match?.meaning ?? (text ? '(앱에 없는 표현이에요)' : '(없음)'),
          myQuestion: question,
          // no unit yet = the very first steps, where 한글 발음 is shown
          showKoPron: koPronOn(koPronMode, unit.data ? unit.data.showKoPron : !unitId),
        },
        maxUrlLen,
      );
    }
    const example = match?.examples[0]?.text;
    return enQuestion({ expression: text || NO_TEXT, exampleSentence: example ? plain(example) : '(없음)', myQuestion: question }, maxUrlLen);
  }, [lang, target, question, unitTitle, match, koPronMode, unit.data, unitId, maxUrlLen]);

  const copy = COPY[lang];
  const options = langOrder.map((l) => ({ value: l, label: LANG_NAME[l] }));

  return (
    <section className="card stack ai-ask" aria-label="Claude에게 질문">
      <div className="row">
        <span className="ai-icon" aria-hidden="true">
          <Icon name="chat" />
        </span>
        <div className="grow">
          <div className="h3">Claude에게 질문</div>
          <div className="tiny muted">
            {lang === 'en'
              ? '뉘앙스·격식·예문을 한국어로 설명받아요'
              : unitTitle
                ? `지금 단원 「${unitTitle}」 수준에 맞춰 물어봐요`
                : '초보 눈높이로 설명받아요'}
          </div>
        </div>
      </div>
      <Chips value={lang} options={options} onChange={setLang} />
      <label className="field">
        <span className="small muted">{copy.target}</span>
        <input
          className="input"
          lang={lang}
          value={target}
          placeholder={copy.targetHint}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="next"
          onChange={(e) => setTarget(e.target.value)}
        />
      </label>
      {match && (
        <p className="small ai-match">
          <Icon name="book" /> <TargetText text={match.text} lang={match.lang} /> · {match.meaning}
        </p>
      )}
      <label className="field">
        <span className="small muted">궁금한 점</span>
        <textarea className="textarea" rows={3} value={question} placeholder={copy.question} onChange={(e) => setQuestion(e.target.value)} />
      </label>
      {fitted ? (
        <AskClaudeLink fitted={fitted} label="Claude에게 물어보기" className="btn purple block" context={[unitId, target.trim()].filter(Boolean).join(' · ') || LANG_NAME[lang]} />
      ) : (
        <button type="button" className="btn purple block" disabled>
          <Icon name="sparkles" /> Claude에게 물어보기
        </button>
      )}
      <p className="tiny muted center">질문은 복사되고 Claude 입력창에 채워져요. 보내기 전에는 아무것도 전송되지 않아요.</p>
    </section>
  );
}
