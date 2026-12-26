# Lang Master — implementation spec (UI + integration)

Personal daily study PWA for ONE Korean learner on an iPhone (Home Screen web app, offline-first):
- **English**: ~B2 (upper-intermediate) → C1 in three strands (원어민 회화, 학술·연구, 회사 업무), plus a **TOEIC 850 vocabulary deck** (the learner will take TOEIC L&R).
- **Japanese**: absolute beginner → kana → travel/daily conversation, with **JLPT N5/N4 checkpoints** along the path.
- Modeled on Duolingo (path, lessons, streak) and 말해보카 (sentence cloze vocabulary, listening-first quizzes, 오답 노트).
- No API key, no server (one opt-in exception: the iPhone widget's small file in the learner's own GitHub account, §3.22). AI = hand-off to the Claude app (prefilled prompt) and "Claude Code에 보내기" (text the learner pastes into Claude Code, which edits this repo and redeploys).
- UI language: Korean (해요체). Target-language text is always marked with `lang="en"`/`lang="ja"`.

Research behind every rule below (read the section named when you implement that part):
- `docs/research/srs-gamification.md` — FSRS, ratings, daily plan, XP, streak, achievements, copy rules (§5 "anti-manipulation").
- `docs/research/duolingo-malhaeboca.md` — exercise types C01–C10/E01–E05/J01–J09, R2.2 UX + grading notes, feedback sheet (A4), lesson composer (A2), practice tab (A9).
- `docs/research/ios-pwa.md` — iOS standalone constraints: TTS, mic, storage, SW updates, layout, diagnostics.
- `docs/research/claude-handoff.md` — hand-off mechanics, calibration test, failure sheet copy, templates.

## 1. Stack, commands, rules

- Vite 8 + React 19 + TypeScript 7, zustand store, idb-keyval persistence, ts-fsrs 6 (FSRS-7), vite-plugin-pwa (`registerType: 'prompt'`), hash router.
- `npm run dev` · `npx tsc --noEmit -p .` · `npx vitest run` · `npm run build` · `node scripts/validate-content.mjs` · `node scripts/build-manifest.mjs` · `node scripts/audio/lines.mjs` · `node scripts/audio/build-packs.mjs` (voice clips, §3.21; also run by `npm run dev` and `npm run build`).
- Tests must pass in any TZ (CI runs UTC): build timestamps with `Date.parse('…+09:00')`.
- Do not add dependencies without a strong reason. No CSS framework: use `src/styles/global.css` tokens/classes (extend that file; component-scoped CSS goes in the same file under a clear comment header).
- Mobile first: max width 560px centered, tap targets ≥ 44px, inputs ≥ 16px font, `100dvh`, safe-area padding. Works in light and dark (tokens already switch).
- Never block the UI thread with heavy work; content files are lazy JSON chunks.

## 2. Module map (what exists — use it, don't rewrite it)

| Module | Role |
|---|---|
| `src/types/content.ts` | Content model (Item, Example with chunks, GrammarPoint, Exercise union, Dialogue, LessonPlan, Roleplay, UnitContent, Kana*, DeckSet, Checkpoint*, manifest). |
| `src/types/state.ts` | Persisted state (Settings, Progress, CardState, DayStats, Streak, Stats, MistakeEntry, ContentRequest, PracticePack…). |
| `src/state/store.ts` | zustand store `useStore` + actions (hydrate, setSettings, recordSession, recordAiDone, completeLesson…, addMistakes, clearMistakes, addRequest/updateRequest/removeRequest, toggleBookmark, addPracticePack/removePracticePack, setItemNote, markBackup, markWeeklySeen, importState, resetAll, snapshot). `persistNow()`. |
| `src/lib/content.ts` | `manifest`, `loadUnit`, `loadDeck`, `loadCheckpoint`, `loadKana`, `loadItem(s)`, `loadBundledPractice`, `allUnits`, `findUnitMeta`, `findLesson`, `useAsync(fn, deps)`. |
| `src/lib/srs.ts` | Only ts-fsrs importer: `learn`, `logReview`, `relearn`, `isDue`, `retrievability`, `stageFormat`, `toRating`, `lessonGrade`, `strength(card)` → new/learning/young/mature/leech. |
| `src/lib/revlog.ts` | Append-only review log (IndexedDB, monthly keys): `readRevlog`, `exportRevlog`, `importRevlog`, `trueRetention`. |
| `src/lib/gamify.ts` | `TIERS` (가볍게/꾸준히/열심히/몰입: xp goal, minutes, new JA/EN/deck per day, review budget), `XP`, streak (`liveStreak(streak, today, days)` = as shown today, freezes, repair), `levelFor(totalXp)` → {level, into, need, title}, `consistency`, `totalStudyDays`. |
| `src/lib/achievements.ts` | `ACHIEVEMENTS` (26, Korean title/description/icon), `newlyUnlocked`. |
| `src/lib/dates.ts` | Study day = Asia/Seoul with 04:00 rollover: `dayKey`, `addDays`, `diffDays`, `weekStart` (Monday), `lastDays`, `formatKoDate`, `weekdayKo`, `kstHour`, `nextRollover`. |
| `src/lib/tts.ts` | What the app says: `speak(text, lang, {slow, rate, voice})`, `speakLines(lines, lang, {slow, rate, gapMs})` (a line = text or `{text, voice}`), `stopSpeaking`, `isSpeaking`, `unlockTts()`. Recorded clip first, device voice as the fallback (§3.21). `voicesFor(lang)`, `ttsSupported()` are about the device voice only. |
| `src/lib/spoken.ts` | Pure, shared with the scripts: `spokenText`, `itemSpeech` (uses `ttsText`), `glossSpeech`, `lineKey` (clip ids), `dialogueVoices`, `dialogueLines`, `listenVoice`, `silentKana`, the fixed samples. |
| `src/lib/audioLines.ts` | Pure, shared with the scripts: `linesOf(files)` → every line the app can say (what gets recorded). |
| `src/lib/clips.ts` | Recorded clips on the phone: `ready`, `findClip`, `getClip`, `clipFor`, `preload`, `prefetch(lines)`, `downloadAll`, `cancelDownload`, `status`, `clear`, `currentDownload`/`subscribeDownload`, `hasClips(lang)`, `voices()` (names and credits), `lastSource()`, `startClips` (app start). |
| `src/lib/recordings.ts` | The same as the screens show it: `useRecordings` (status, busy, error), `loadRecordings`, `saveRecordings`/`stopSaving`/`removeRecordings` (저장하기, 취소, 지우기), `useRecordingNews` (live region), `formatMb`, `voiceCredits`. |
| `src/lib/player.ts` | The one `<audio>` element of the recorded clips: `unlock`, `play(blob, rate)` → `ended`/`paused`/`failed`, `stop`, `playing`. |
| `src/lib/sfx.ts` | `sfx.correct/wrong/complete/tap`, `unlockAudio()`. |
| `src/lib/widgetFeed.ts` | Pure: `buildFeed(state, now)` → `WidgetFeed`, all that the iPhone widget is told (§3.22); `EMPTY_FEED`, `FEED_DAYS`. |
| `src/lib/widgetLink.ts` | Sends the feed to the learner's gist: `useWidgetLink` (status, sentAt, problem; never the token), `startWidgetLink(feed)`, `feedChanged`, `connectWidget(token, code?)`, `sendNow`, `disconnectWidget`, `needsLearner`, `newTokenUrl(today)`. |
| `src/lib/speech.ts` | Optional: `recognitionSupported`, `recognizeOnce`, `similarity`, `recordingSupported`, `startRecording(maxMs)`. |
| `src/lib/ruby.ts` | `{漢字|かんじ}` markup: `segments`, `plain`, `kanaReading`. |
| `src/lib/text.ts` | Pure text helpers shared with the scripts: `detectLang`, `normKey`, `joinChunks`, `orderTokens`. |
| `src/lib/gloss.ts`, `src/lib/glossMatch.ts` | Tap-to-gloss (§3.20): sentence → `GlossEntry[]` index (`registerGlosses`, `glossesFor`, `subscribeGlosses`, `clozeEntries`); `placeGlosses`/`tokenize` (also used by `validate-content.mjs`). |
| `src/lib/router.ts` | `useRoute()`, `navigate(to)`, `goBack(fallback)`, `link(...)`, `hashQuery()`. |
| `src/lib/storage.ts` | `loadState/saveState/clearState`, `requestPersistence()`. One IndexedDB record; what IndexedDB refuses (iOS can lose it while the app is in the background) goes to localStorage. Saves are numbered (`rev`): the next start takes the newer record, and what is saved after a start that could not read the record never wins over it. |
| `src/engine/types.ts` | Step union (intro, tip, story, choice, build, match, type, speak), `Outcome`, `Session`, `isGraded`, `formatOf`, `slowOf`. |
| `src/engine/build.ts` | Pure session builders (lesson, story, unit review, kana, review, deck, listening, speaking, mistakes, checkpoint, reteach, practice packs), `retryOf(step)`, `buildAnswerText`. |
| `src/engine/grade.ts` | `gradeChoice`, `gradeBuild`, `gradeType` (→ `{correct, typo}`; typo ⇒ `Outcome.nearMiss`), `gradeSpeak`, `normalizeAnswer`. |
| `src/engine/prepare.ts` | Loads content → Session: `prepareLesson`, `prepareUnitReview`, `prepareKana`, `prepareCheckpoint`, `prepareReview(mode, lang?)` (mode: all/en/ja/mistakes/kana/listening/speaking/leeches), `prepareMistakes`, `prepareDeck(setId, newCount?)`, `deckQuotaLeft()`, `applyTriage(setId, known[])`, `preparePractice(unitId)`, `ctxFor`. |
| `src/session/spokenLines.ts` | `stepLines(step)`, `sessionLines(steps)`: what a session can say, for `prefetch`. |
| `src/engine/finish.ts` | `finishSession(session, outcomes, seconds)` → `FinishReport` (applies FSRS, revlog, mistakes, progress, XP/streak/bonus, achievements; persists). |
| `src/engine/plan.ts` | Path: `unitStatuses`, `lessonDone`, `unitDone`, `unitProgress`, `nextLesson`, `kanaLessons`, `nextKanaLesson`, `availableCheckpoints`, `deckRemaining`, `nextDeckSet`; reviews: `dueQueue`, `dueCounts`, `leechIds`, `forecastTomorrow`; `todayPlan(manifest, state)` → blocks per language with tasks, `backlog`, `catchUp`, `catchUpDays`, `newOk`, streak, repair. |
| `src/ai/handoff.ts` | `claudeNewChatUrl`, `safariUrl`, `cleanField`, `fitPrompt` → `Fitted {full, urlPrompt, shortened}`, `copyNow`, `watchHandoff`, `shareText`, `TEST_PROMPT`, `longTestPrompt`, `iosVersion`. |
| `src/ai/templates.ts` | Prompt builders returning `Fitted`: `jaQuestion`, `enQuestion`, `mistakeQuestion`, `mistakesQuestion` (≤5), `jaRoleplay`/`enRoleplay` (text/voice), `practiceRequest`, `mnemonicRequest`, `writingReview`, `claudeCodePracticeNote`. |
| `src/ai/practice.ts` | `parsePractice(text, expectUnit)` for pasted `langmaster.practice.v1` JSON. |
| `src/ai/requests.ts` | `claudeCodeMessage(manifest, state, requests, {names})` and `progressSummary`. |
| `src/components/ui.tsx` | `TopBar`, `TabBar`, `Sheet`, `toast()`, `ToastHost`, `ProgressBar`, `TargetText` (ruby + lang attr + furigana setting; `gloss` = EN tap-to-gloss), `EmptyState`, `LangPill`. |
| `src/components/GlossText.tsx` | Tap-to-gloss sentence (`GlossText`, `GlossedText`, `useGlossEntries`) and its bubble (one app-wide, `useGlossPopover`). |
| `src/components/Icon.tsx` | Inline SVG icons (`IconName`). Add icons there when needed. |
| `src/screens/registry.tsx` | Route → lazy screen map; `FULLSCREEN` routes hide the tab bar. |

## 3. Screens and routes

Tab bar: 오늘 (`#/`) · 영어 (`#/learn/en`) · 일본어 (`#/learn/ja`) · 연습 (`#/practice`) · 나 (`#/me`).
Every screen: `export default function X({ route }: { route: Route })`, registered in `SCREENS` of `registry.tsx`.
Content loading: `useAsync(() => loadUnit(id), [id])` → loading skeleton (`.empty` "불러오는 중…") → error state with "다시 시도".

### 3.1 Onboarding `#/onboarding` (fullscreen)
Shown when `!settings.onboarded` (App redirects any route except `onboarding`/`diagnostics`).
Steps (one card per screen, progress dots, 다음/이전):
1. 환영: "Lang Master — 영어와 일본어를 매일 함께". 2–3 bullet promises (짧은 레슨, 잊을 때쯤 복습, Claude와 연습).
2. 설치 확인: if iOS Safari and not standalone (`matchMedia('(display-mode: standalone)').matches || navigator.standalone`), show 공유 버튼 → "홈 화면에 추가" steps with an illustration made of icons; note "기록은 이 휴대폰에만 저장돼요. 홈 화면 앱으로 쓰면 더 안전해요." Button "홈 화면에 추가했어요 / 그냥 둘러볼게요".
3. 하루 목표: 4 tier cards from `TIERS` (label, minutes, "새 일본어 n · 영어 n · 단어 n"). Default 꾸준히.
4. 학습 순서: 일본어 먼저 (default) / 영어 먼저 → `langOrder`.
5. 소리 확인: buttons "영어 들어보기" / "일본어 들어보기" (calls `unlockAudio()`, `unlockTts()`, `speak`). Without a voice on the phone the recording is enough; if there is no recording either (or it cannot be fetched) show "이 기기에 음성이 없어요 — 글자로 학습할게요".
6. 마무리: explains 한글 발음 is shown only in the first Japanese units (settings later), backups ("설정 › 백업"), 07:30 캘린더 알림 already set. Calls `requestPersistence()`. Button "시작하기" → `setSettings({onboarded: true})` → `#/kana/<first hiragana lesson>` if no kana done, else `#/`.

### 3.2 Today `#/`
Data: `todayPlan(manifest, snapshot)` recomputed on store change and on `visibilitychange` (date can roll over at 04:00).
Layout top → bottom:
1. Header: `formatKoDate(today)`; streak chip (🔥 icon + `streak.current`, 🛡 × freezes; `atRisk` → "오늘 학습하면 n일째"); daily goal ring (`xp/goal`, label "오늘 n/goal XP").
2. Repair mission card when `plan.repair`: "연속 학습 {value}일 되살리기: 복습 {rounds}/2 · 레슨 {lesson ? 1 : 0}/1 (이틀 안)".
3. Monday weekly-report card if `progress.weeklySeen !== weekStart(today)` and there was study last week → `#/report`.
4. Once, the card about the recorded voices (§3.21) until it is closed or everything is on the phone.
5. One block per language in `langOrder` (colored by `--en`/`--ja`): header `LangPill` + "복습 {due}" (+ catch-up line "따라잡기 모드 · 약 n일"). Task rows from `block.tasks`: icon by kind, title, subtitle, done ✓, `suggested` rows are prominent; others are dimmed with "복습 먼저 하면 좋아요" but still tappable.
   - Tapping a lesson/kana/deck task when the day's new-item quota is used (`newLeft === 0` / deck quota 0) opens a confirm sheet: "오늘 새 항목 목표를 채웠어요. 더 배우면 3주쯤 뒤 복습이 늘어요. 계속할까요?" [계속] [그만].
6. Both-languages hint until earned: "두 언어 모두 학습하면 +15 XP".
7. Shortcuts row: 오답 노트 (n) → `#/notes`, 약점 카드 (n) → `#/weak` (only when > 0), Claude와 연습 → `#/ai`.
8. "위젯이 멈춰 있어요" → `#/settings?section=widget`, only when the linked widget needs the learner (§3.22).
9. Backup reminder card when there is data and `lastBackupAt` is older than `backupRemindDays` → `#/settings#backup`.
- The update banner (`UpdatePrompt`) is shown on this tab only.
- Empty first day: big CTA "첫 레슨 시작하기" (first kana lesson) + "영어 첫 단원 보기".

### 3.3 Path `#/learn/:lang`
- JA: top card "가나" (hiragana n/46 · katakana n/46 learned → `#/kana`), then sections with unit nodes in order; checkpoints (`manifest.ja.checkpoints`) appear right after their `afterUnit` unit as a test node ("JLPT N5 점검 1", status: locked/available/passed with best score).
- EN: strand chips (전체/회화/학술/업무) filter units; top card "단어장" (TOEIC 850 n/600 · C1 어휘) → `#/deck`.
- Unit node: title, `canDo` (1 line), JLPT/strand tag, progress "n/m 레슨", status from `unitStatuses` (`locked` grey + lock icon, `pending` "준비 중", `active` highlighted with "이어서" button → next lesson, `done` ✓). Tap → `#/unit/:id`.
- On mount scroll the active unit into view.

### 3.4 Unit `#/unit/:unitId`
- Header: title, canDo, tags, intro (Korean culture/usage note).
- Lessons list: title (story lessons tagged "대화"), state ✓/next/locked (lessons in order). Tap → `#/lesson/:id`.
- "단원 복습" (after all lessons) → `#/unit-review/:id`.
- 가이드북 (collapsible sections): 문법 (GrammarPoint title, explanation with **bold**/line breaks, examples with ▶ audio), 단어·표현 (items: text via TargetText, meaning, ▶; tap → `#/item/:id`), 대화 (dialogue lines with speaker names, ▶ per line and "전체 듣기" in the speakers' voices, translation toggle).
- Cards: "Claude와 롤플레이" → `#/roleplay/:unitId` (if `roleplay`), "Claude 연습문제" → `#/practice/:unitId`, EN "쓰기 과제" (if `writing`): task + tips + textarea (draft kept in localStorage `lm:writing:<unitId>`) + "Claude에게 첨삭받기" (`writingReview`).

### 3.5 Session player (fullscreen)
Routes: `#/lesson/:lessonId`, `#/unit-review/:unitId`, `#/kana/:lessonId`, `#/test/:testId`, `#/review/:mode` (query `?lang=en|ja`), `#/deck/:setId/learn` (query `more=1` → `prepareDeck(id, 5)`), `#/practice/:unitId/run`.
One shared `SessionRunner` component: `prepare: () => Promise<Session>` → runs steps → `finishSession` → result view.

Flow and rules:
- Queue = `session.steps`. Progress bar = answered graded steps / graded steps (re-drills extend the total).
- Close (✕): confirm sheet. Lessons/kana/unit review/checkpoint: "그만하면 이번 레슨 기록은 저장되지 않아요." Review-type sessions (review, mistakes, practice, deck reviews): "지금까지 푼 것만 저장할까요?" → finish with the outcomes so far.
- Response time: measured from the moment the step's answer controls are shown, excluding time while `document.hidden`; recorded as `rtMs` with `slowMs: slowOf(step)`.
- Footer button "확인" (disabled until an answer exists) → grade → feedback sheet:
  - Correct: green sheet "정답이에요" + (answerAudio auto-plays if sound/autoplay on) + translation/explanation if any + "계속".
  - Near miss (typo): green-amber "거의 맞았어요" showing the diff, counts as correct with `nearMiss: true`.
  - Wrong: red sheet "정답: …" (for type steps show a diff of the user's answer vs the closest accepted answer), explanation, buttons "Claude에게 물어보기" (`mistakeQuestion` via AskClaude) and "계속". Never auto-advance after a wrong answer.
  - `sfx.correct()` / `sfx.wrong()`; chime first, then voice.
  - The sheet is sticky at the bottom and at most `max(55dvh, 300px)` tall: a long answer and explanation scroll inside it (`.ss-fb-body`); the heading and the buttons stay. Once it has slid up, the page scrolls the right choice and the picked one (with their meanings, §3.20) into view between the top bar and the sheet; when both do not fit, the right one (a right choice taller than that room shows its meaning line). Not when the learner has touched, scrolled or typed since answering.
- Every step starts at the top of the page (scroll reset on step change).
- Re-drill: if `session.retryWrong`, a wrong step is re-inserted 3 positions later as `retryOf(step)` and again at the end until answered correctly; re-drill outcomes carry `redrill: true` (practice only, not logged to FSRS).
- "모르겠어요" link on production steps (type/build/speak recall): reveals the answer → outcome `{correct:false, gaveUp:true}`.
- Type step hint ladder: "힌트" button shows `step.hint` (first letters) → `hint: true`.
- Audio: steps with `audio` auto-play on show when `settings.autoplayAudio` and audio was unlocked by an earlier tap; ▶ replay and 🐢 slow (0.75×; device voice 0.7×) buttons; ≥ 3 replays → `hardCap: true`. `hidePromptUntilAnswered` hides the text until graded. Stop TTS on step change and on `visibilitychange` hidden.
- Choice wrong pick with `choices[i].itemId` → `confusedWith`.
- Step views:
  - `intro`: new item card (big TargetText, reading/furigana, `koPron` when provided, meaning, pos/register chips, note, first example + translation, ▶ auto-play) → "알겠어요".
  - `tip`: grammar card (title, explanation, examples ▶) → "확인".
  - `story`: dialogue lines appear one by one (tap "다음"), each ▶ in its speaker's voice (`dialogueLines`); translation under each line (toggle).
  - `choice`: modes meaning/reverse/listen/fill/respond/fix/kana-read/kana-listen/kanji-read/story/test (see `ChoiceStep` fields: `situation`, `passage`, `quote`, `sentence` with `___`, `translation`). Options as large buttons (target-language options use TargetText with lang).
  - `build`: Korean prompt (or audio-only when `listenOnly`), answer line with selected tiles, bank tiles (≥ 44px; tap moves up/down); JA tiles join without spaces, EN with spaces; grade with `gradeBuild`.
  - `match`: two columns (≤ 5 pairs); correct pair greys out; wrong pair flashes red 300 ms and marks both items `hardCap` (never Again).
  - `type`: sentence with an inline input for the blank (or a free input when no sentence); `autocapitalize="off" autocorrect="off" spellCheck={false} enterKeyHint="done"`; Enter = 확인; grade with `gradeType`.
  - `speak` (self-graded card, C07): front = `translation` (recall mode) or `text` + ▶ (shadow mode) → "말해 봤어요" flips → back shows `text` (TargetText), `koPron` if present, ▶ auto-plays → three buttons "못 말했어요" (selfGrade 1, correct false) / "머뭇거렸어요" (2) / "잘 말했어요" (3). Optional "녹음해서 비교" when `recordingSupported()`: record (max 15 s) → stop → play model then own recording; never run TTS while recording. Speech recognition only when `settings.speechAutoScore` (beta): shows heard text + similarity, the learner still taps a grade.
- Checkpoint (`#/test/:id`): exam mode — no per-question feedback, no re-drill (`retryWrong:false`); section headers with Korean instructions; at the end show score per section, pass/fail vs `passScore`, and a review list of wrong answers with explanations.
- Result view (after `finishSession`): XP (+bonus line "두 언어 보너스 +15"), accuracy %, 새로 배운 n · 복습 n, time; streak events ("연속 n일째!", "보호권을 사용했어요", "연속 기록을 되살렸어요", "보호권 +1"); goal reached celebration (`goalReachedNow`, `sfx.complete()`); unlocked achievements; wrong answers list with "오답 해설 받기 (Claude)" (`mistakesQuestion`, ≤ 5) ; buttons "다음 학습" (first unfinished suggested task from `todayPlan`) and "홈으로".
- In-flight safety: store `{route, startedAt, outcomes}` in `sessionStorage` after every answer; if the same route is reopened within 1 hour after a reload, offer "이어서 하기" (rebuild the session and skip answered keys) or "처음부터".

### 3.6 Kana `#/kana`
Tabs 히라가나 / 가타카나. Gojūon grid (basic rows, then dakuten/handakuten, then youon) with each cell = char + `koPron` (small), tinted by `strength(card)` (new = outline, learning = light, young = medium, mature = full color). Tap a cell → sheet with big char, ▶, romaji, koPron, mnemonic, confusables. Below: lessons list (`kanaLessons` with unlock state) → `#/kana/:id`; "가나 복습" → `#/review/kana`; 헷갈리기 쉬운 점 (`KanaContent.pitfalls`).

### 3.7 Practice tab `#/practice`
Cards (with counts): 오답 노트 → `#/notes`; 약점 카드 → `#/weak`; 듣기 집중 (영어/일본어) → `#/review/listening?lang=`; 말하기 집중 → `#/review/speaking?lang=`; 가나 복습; 단어장 (TOEIC 850 · C1 어휘) → `#/deck`; 내 단어 → `#/words`; Claude와 연습 → `#/ai`.

### 3.8 오답 노트 `#/notes`
Open mistakes (not cleared), newest first, grouped by day, filter 전체/영어/일본어. Row: prompt, "내 답" (red), "정답" (green); per row "Claude에게 묻기" (`mistakeQuestion`). Buttons: "오답 다시 풀기" → `#/review/mistakes?lang=`, "최근 오답 한꺼번에 해설" (`mistakesQuestion`, latest 5 of the language).

### 3.9 약점 카드 `#/weak`
Suspended cards (`leechIds`): text, meaning, lapses ("n번 잊음"), confused-with list. "다시 배우기" → `#/review/leeches?lang=`. Per item: 기억법 note (textarea → `setItemNote`), "Claude에게 기억법 물어보기" (`mnemonicRequest`).

### 3.10 Deck `#/deck`, set `#/deck/:setId`, triage `#/deck/:setId/triage`
- Deck: header "오늘 새 단어 n개 남음" (`deckQuotaLeft()`); group "TOEIC 850 단어장" (`en-t…` sets in order) and "C1 어휘" (`en-d…`). Set row: title, theme, progress bar (introduced/count), due count.
- Set page: words list (word, pos, meaning, collocation from `examples[0]`/note; strength chip), "학습 시작 (새 단어 n · 복습 m)" → `#/deck/:id/learn`; when quota is used: "더 배우기" (confirm) → `?more=1`; "아는 단어 고르기" (only when not triaged and unseen words exist) → triage.
- Triage (말해보카-style quick check, fullscreen): one unseen word at a time (text + pos): [알아요] [몰라요]. "알아요" → immediate 4-choice meaning check; correct → known, wrong → stays new. End: summary + toggle "아는 단어는 복습에서 빼기" (default off) → `applyTriage(setId, known)`.

### 3.11 Claude practice `#/practice/:unitId`
Counts of bundled + local items. "풀기" → `#/practice/:unitId/run`. "Claude에게 새 문제 만들어 달라기" (`practiceRequest` from the unit's items/grammar/examples). Paste box: [클립보드에서 붙여넣기] (reads `navigator.clipboard.readText()` in the tap) + textarea + [추가] → `parsePractice(text, unitId)` → show errors/warnings → `addPracticePack`. Local packs list (date, n items, delete). "Claude Code로 영구 추가" copies JSON + `claudeCodePracticeNote(unitId)`.

### 3.12 Role-play `#/roleplay/:unitId`
Pre-flight card: scenario, roles, goals, target expressions; 텍스트/음성 toggle; EN difficulty (쉬움/보통/어려움). Checklist (research Rec 6 copy). Button "Claude에서 시작" (AskClaude with `jaRoleplay`/`enRoleplay`). After returning: "Claude와 연습했어요" → `recordAiDone(lang)` (toast "+10 XP" when granted).

### 3.13 AI hub `#/ai`
1. "Claude에게 질문": language toggle, question textarea, optional target text field; builds `jaQuestion`/`enQuestion` with the current unit (`progress.lastUnit`).
2. 롤플레이: unlocked units with a role-play (most recent first) → `#/roleplay/:id`.
3. 오답 해설: shortcut to `#/notes`.
4. "Claude Code에 요청하기": list of `requests` (request/question, date, context, done toggle, delete); add form (kind, text, optional context = current unit); "보낼 내용 복사" → `claudeCodeMessage(manifest, snapshot, openRequests, {names})` copied with toast "복사했어요 — Claude Code에 붙여넣어 주세요".
5. 질문함: questions saved while offline (requests with `context` starting "offline:") with "Claude에서 열기".
6. "Claude 연결 테스트" status (route, last tested) → `#/claude-test`.

### 3.14 Words `#/words`, item `#/item/:itemId`
- Words: all items with cards; search (text/meaning/reading), filters (언어, 종류, 상태: 학습 중/익숙함/약점, 북마크). Row: text, meaning, strength dot. Tap → item.
- Item: TargetText big, reading, koPron (only when the unit shows it or settings say always), meaning, pos/register, note, hanja/on/kun, all examples with ▶ and translation, avoid (✗ → ✓ + why), memory: strength label, next review date (`due`), recall chance (`retrievability`) %, lapses; bookmark; "Claude에게 묻기"; my mnemonic note.

### 3.15 Me `#/me`, achievements `#/achievements`, report `#/report`
- Me: level + title + bar (`levelFor`), total XP; streak current/longest/freezes; 12-week calendar heatmap (cells by day: EN dot blue, JA dot orange, frozen day shield); per-language stats (cards, mature (S ≥ 21d), true retention last 30 days from revlog, minutes this week); achievements preview → `#/achievements`; 주간 리포트 → `#/report`; 설정 → `#/settings`.
- Achievements: grid of all 26; unlocked = color + date; locked = grey + how to get it.
- Weekly report (previous Mon–Sun): days studied, XP & minutes per language, reviews, true retention, new items, mistakes fixed, longest streak; one encouraging line (no loss framing). `markWeeklySeen(weekStart(today))` on open.

### 3.16 Settings `#/settings`
Groups: 학습 (goal tier, language order, first review next day per language), 일본어 표시 (한글 발음 auto/always/never with explanation "처음 단원에서만 보여요", furigana on/off), 소리 (sound effects, autoplay, the voices: §3.21; with 기기 음성, or without recordings, a per-language voice picker from `voicesFor` with preview and a rate slider 0.6–1.2), 말하기 (speaking cards on/off, 자동 채점 베타 with warning), 화면 (theme system/light/dark), 홈 화면 위젯 (`?section=widget`: §3.22), 백업 (`?section=backup`), Claude (연결 테스트 status/rerun), 진단 → `#/diagnostics`, 정보 (version `import.meta.env.VITE_APP_VERSION`/build date, credits, "음성: …" with the credit of every recorded voice), 초기화 (double confirm → `resetAll`).
Backup:
- Export: `{app:'lang-master', version, exportedAt, state: snapshot(), revlog: await exportRevlog()}` → `new File([json], 'lang-master-backup-YYYYMMDD.json', {type:'application/json'})` → `navigator.share({files:[file]})` when `navigator.canShare?.({files})`; else copy JSON to clipboard with instructions. Never `<a download>`. Then `markBackup()`.
- Import: file input (`accept="application/json,.json"`) or paste → confirm "지금 기록을 덮어써요" → `importState(parsed)` + `importRevlog(parsed.revlog)` → toast.

### 3.17 Diagnostics `#/diagnostics`
Rows: UA, `iosVersion()`, display-mode standalone, `navigator.onLine`, recorded voices (clips, packs and MB, how many of them are on this phone, voice names, where the last sound came from, the settings), device voices per language (count, names, time to load), `navigator.storage.persisted()` + `estimate()`, `MediaRecorder.isTypeSupported('audio/mp4')`, speech recognition present, SW registration state + app version, state size (JSON length), revlog rows, the widget link (linked or not, last sent, problem; never the token or the file's address), Claude settings. Button "진단 결과 복사".

### 3.18 Claude connection test `#/claude-test` (fullscreen)
Wizard from claude-handoff.md Recommendation 2: step 1 universal link with `TEST_PROMPT` (twice: Claude open, then force-quit), step 2 `claude://` scheme, step 3 `longTestPrompt()` via the passing route, optional share sheet. After each return (`visibilitychange` visible) ask the three-answer question. Save `settings.claude = {route, maxUrlLen (12000 if step 3 passed else 8000; 4000 if even short prompts were cut), testedAt, ios: iosVersion(), safariOk}`.

### 3.19 Pet 치즈냥이 and skins
A pixel-art cat (one species, 치즈냥이 = orange tabby) grows with the learner. It is never punished, never dies, never complains (§5).
- Growth is derived from `stats.totalXp` (no XP of its own; every graded answer's XP comes from the same rules as `finish.ts`): 알 (0 XP) → 아기 (10 XP = one lesson's completion bonus, so the egg hatches at the end of the first lesson) → 어린이 (Lv 5, 1,000 XP) → 청소년 (Lv 10, 4,500 XP; final stage, levels go on). The egg shows a crack per 5 XP, also live during the first lesson.
- Mood: sleepy when nothing was studied yet today, happy once today's goal is reached, normal otherwise; "보고 싶었어요" lines after 3+ days away. In a session (not checkpoints) it hops with "+N XP" on a right answer and shakes softly on a wrong one, and otherwise sits still (no breathing, blinking or egg rocking while the learner answers).
- Where: onboarding egg step (name field, default 치즈, 1–8 characters); 오늘 card above the goal (name, stage · Lv, speech bubble, bar to the next stage; tap for a hop and another line); the session top bar (48 px); the result screen (hatch → evolution → level line, then the naming sheet after a hatch); 나 card (rename, 함께한 지 n일, the four stages with silhouettes for those not reached); 설정 › 치즈냥이 (rename). The name is always shown whole (it wraps, never "…"). A celebration missed on the result screen replays once on 오늘 (`pet.seenStage`); until it has played, every screen shows the last celebrated stage (`petui/model.ts shownStage`) and that stage's bar reads "…로 자랄 준비가 됐어요" (the egg's: "알이 깨어날 준비가 됐어요") instead of naming the next stage early.
- State: `state.pet = {name, createdAt, hatchedAt?, seenStage?}` (absent = egg not named yet; saved, snapshotted and backed up; 설정 › 모든 기록 지우기 removes it, so a fresh start gets a new egg); actions `namePet`, `markPetSeen`, `setPet`.
- Skins (`settings.skin`, absent = automatic): 기본 and 크리스마스 에디션 (`html[data-skin='christmas']`, `src/styles/skin-christmas.css`). Automatic = Christmas during Dec 1 – Jan 6 by study day (KST, 04:00 rollover); the first open in season stores `skin: 'christmas'`. After the season 오늘 asks once (never during a lesson) whether to go back to 기본; the answer (or dismissing it = keep) is stored as `settings.skinAsked` = season key ("2026-27"). 설정 › 화면 › 스킨 switches at any time.
- Christmas look: Santa hat on the cat (ribbon on the egg), snow caps on cards, a garland, falling snow and a D-day ribbon on 오늘 only; lessons stay calm (no moving decoration). Right answers and completions ring bells; rapid-fire callers (deck triage) pass `sfx.correct({ plain: true })`. Reduced motion: no hops, shakes or snow; the hatch shows at once; "+N XP" fades in place.
- Modules: `src/pet/pet.ts` (growth, mood, lines, names), `src/pet/PixelPet.tsx` (+ `sprites`, `pet.css`), `src/petui/*` (per-screen pet UI), `src/lib/season.ts`, `src/components/Seasonal.tsx`, `src/lib/sound-christmas.ts`.

### 3.20 Choice meanings and tap-to-gloss (EN)
- **Choice meanings.** Once a choice question is answered (never before; never in checkpoint exam mode), every choice shows a second, smaller, muted line (`Choice.note`, `noteLang` default `ko`): authored exercises take it from `choicesKo[i]` (`""` = no line), practice packs from `choices_ko`; generated steps show the other side of the item each choice stands for (a word → its Korean meaning, a meaning → the word (JA with ruby), a sound ↔ its kana, a kanji reading → the kanji · meaning). Generated ✗/✓ pitfall questions ("더 자연스러운 문장을 고르세요", from an item's `avoid` pair) take the lines from the pair's `rightKo` (what the natural sentence says) and `wrongKo` (what the wrong one says or how it comes across, with a short tag such as (어색한 직역), (문법 오류: …), (무례하게 들림) or (뜻이 달라짐: …) that agrees with the pair's `why`); every EN pair carries both. Notes stay with their choice through shuffling and re-drills. Kana choices never get `itemId` (no confusion pairs). With notes shown, the wrong choices stay readable (muted, not faded). Deck triage shows each meaning's word only after the pick; the word being checked is never explained before the answer.
- **Tap-to-gloss.** `UnitContent.glosses` / `DeckSet.glosses`: exact English sentence → `GlossEntry[]` `{text, ko, base?}` in sentence order (`text` = the words as they appear, " … " between the parts of an interrupted phrase; `ko` = the meaning in that sentence; `base` = dictionary form). `lib/content.ts` registers them on load (`lib/gloss.ts`); `lib/glossMatch.ts` places them (whole words, no overlaps, never across a `___` blank; entries that do not fit are skipped). `TargetText gloss` (`true` = its own text, a string = that key) renders through `components/GlossText.tsx`: glossed runs have a dotted underline (≥ 3:1 against the card in every skin) and button semantics (the words stay the accessible name; a shared hidden "뜻 보기" is the description); a tap opens one bubble with the base or text + 🔊 (EN TTS of the base, gaps and "~" placeholders dropped) and the Korean meaning, highlights every part of the phrase, and puts "words: meaning" in a polite live region for screen readers. The bubble is portalled to `<body>` in page coordinates: above the whole phrase (all its parts, so an interrupted phrase is never covered) or below it when there is more room there, never over the sticky top bar (`.ss-top`, `.topbar`) or outside the safe area, the arrow on the tapped part. It follows its words while the page scrolls or resizes and is placed again when a step's slide-in ends; it closes once its words are off screen or covered, on a tap outside, a second tap on the word, Escape, navigation or step change. A tap does not move the focus; Enter (no auto-repeat) or Space (on key-up) opens it from the keyboard and focuses 🔊. Closing returns the focus to the word only when the bubble was opened from the keyboard or holds the focus.
- Always on: intro and tip examples, story dialogue lines, the item page's examples, the unit page's examples and dialogue, shadowing sentences, recall sentences once flipped. Question steps only after answering (not in exam mode): the fill sentence (the blank and the filled-in answer stay; a generated fill-in borrows its example's glosses via `glossKey` minus the blanked words), fix quotes, respond lines, passages and English prompts (mcq and fix `prompt`, listen `question`), listening transcripts, the typed-answer sentence, a dictation's revealed sentence.

### 3.21 Natural voices (recorded clips)
iOS gives web apps only its "compact" voices, which sound mechanical. So every built-in line is recorded once with a neural voice on a development machine (`scripts/audio/README.md`: how to render) and the app plays the recording; it never synthesizes anything itself. The device voice (speechSynthesis) says what has no recording: pasted practice packs, content that has not been rendered yet, a phone that is offline without the clip, or everything when the learner chose 기기 음성 (`settings.voiceMode = 'device'`).
- **Lines and keys.** A line is a language + spoken text (+ voice). `lineKey(lang, text, voice?)` names it: a hash of the spoken text without its last full stop (one kana sounds the same in both scripts: ア = あ). With a voice it is the id of one clip; without one it means "this text in its usual voice", and every text has that key. **The keys are the names of committed files: never change `spokenText`, `clipText` or `lineKey` without re-recording** (`spoken.test.ts` pins them).
- **Voices.** Four names per language: `f1`, `m1` (main), `f2`, `m2` (a second woman or man in a dialogue; Japanese has none of these two yet, so the device voice would say such a line). Dialogue lines have the voice of their speaker (`dialogueVoices`: by `gender`; the learner gets the opposite of the person they talk to); a `listen` exercise with several lines says who speaks each one (`voices: ['m','f']`; the same letter when one person says them all). Every other text has a usual voice: f1 for the kana chart (one voice, so that only the sound changes from character to character), and of the rest half f1, half m1; a text that is also a dialogue line uses that recording.
- **What gets recorded.** `linesOf(content)` (`src/lib/audioLines.ts`) walks all content and lists everything the app can say. A string that is missing there is spoken by the mechanical voice, so `src/lib/audioLines.test.ts` (sessions built from the real content) and `src/screens/voices.test.tsx` (every ▶ of the screens) look up everything that is said; `PLAY_ALL=all npx vitest run src/session/bundled.play.test.tsx` does it in the played sessions. A new place that speaks needs its strings in `linesOf()`; a new step kind also in `src/session/spokenLines.ts`.
- **Files.** Committed: `audio/clips.json` (voices with name, model and credit; per clip id language, voice, text, ms, bytes) and `audio/<lang>/<clipId>.mp3`. Derived, not committed: `public/audio/<pack>.<hash8>.bin` (the clips first said by one content file, one after another) and `public/audio/index.json` (`{v, voices, packs, keys: {<line key>: [pack, first byte, bytes, ms]}}`), written by `scripts/audio/build-packs.mjs`. The same clips give the same files; lines without a clip are only counted (a text whose usual voice has changed keeps its recording in the other voice until the new one is there); a clip whose file is missing, has another size or belongs to another text stops the build. Without `audio/` the index is empty and the app uses the device voice.
- **Getting a clip** (`src/lib/clips.ts`): memory → downloaded pack → clip fetched before (both Cache Storage, names start with `lm-audio-`) → the server, only the clip's bytes (HTTP Range; a server that answers 200 instead of 206 sends the whole pack, which is kept). Lengths are checked. A line waits at most 2.5 s (0.8 s while the connection is slow), then the device voice says it; what arrives late is there the next time. A session fetches its lines while the start card is on screen. The service worker precaches the index, not the packs.
- **After a deploy** the server has only the new packs, while an app that has not been updated yet knows the old ones: at start (and after a 404) it takes over the server's index. A line that index does not know, or whose pack is gone, is looked up in the app's own index as well (the answer can be an old copy), and a line without a recording there in the indexes stored next to the packs (an app that has not been updated yet, opened offline). While the new pack of a line is not on the phone, its recording from before is played if that is there, without asking the server. For a learner who keeps everything on the phone, a pack from before the deploy stays while one of its lines has no new recording here yet; the index of its version, stored next to the packs before the first of them arrives, knows what is in it. Only when the phone has no room for the old and the new packs together do the old ones (and single clips) go first. If even that is not enough, app starts do not fetch them again (`lm-audio-no-room` in localStorage names the version) until the next deploy; the button does. Other packs that neither index names are deleted at start, never without the server's answer; an index that does not arrive within 10 s counts as no answer.
- **Safari's Cache Storage** (measured in WebKit): `keys()` reads every byte in the cache (a third of a second for all packs), so the list of stored packs is read once and then kept up to date (`putPack`, `dropPack`), and read again after the app comes back to the front, because another page (a second tab) may have changed it. On a full disk `put()` fails with a TypeError about the file system, not with QuotaExceededError, and after that the file counts as stored until it is deleted.
- **Playing** (`src/lib/player.ts`): one `<audio>` element, unlocked in the first tap (`unlockTts()`; not with 기기 음성 or without recordings, because it stops the learner's music on iOS). A clip that cannot be played is said by the device voice; a call or the lock screen ends the line (and the rest of a dialogue). `speak()` resolves when the line is over or a newer call took its place, also when iOS never reports the end.
- **Settings** (`Settings`): `voiceMode` ('natural' | 'device'), `clipRate` per language (recorded voices; the device voice keeps `ttsRate` and `voiceURI`), `audioOffline` (keep everything on the phone: packs that are new are downloaded at app start), `audioCardSeen`. `downloadAll({onProgress, signal})` goes on where it stopped, tries a pack whose request broke off once more (a locked phone cuts it off), and returns `{ok, cancelled?, message?}` with a Korean message to show.
- **설정 › 소리** (`src/me/VoiceSettings.tsx`): first the choice 자연스러운 음성 / 기기 음성. 자연스러운 음성: per language the sample sentence in both main voices (buttons with the voice names from the index) and the speed (`clipRate`, 0.7–1.3), then the download (`SaveRecordings.tsx`). A language without recordings keeps its device picker (`DeviceVoices.tsx`), and without any the group is only that: nothing mentions other voices.
- **The download** has one button that keeps its place and the focus: 저장하기 (sets `audioOffline`) → 취소 (unsets it) → 지우기 (asks first), or 이어서 저장하기 / 다시 시도. Sizes come from the index. Its live region says the start, each quarter and the end. It goes on while the learner is on other screens, and the rows also show a download that the app started by itself. 취소 stands where 저장하기 was, so a tap within 0.5 s (a double tap) does not count.
- **The card on 오늘** (`src/home/VoiceCard.tsx`) offers the same download once: only when online, with 자연스러운 음성, after the first lesson, while something is missing, and never after it was closed (`audioCardSeen`) or everything was saved. It is outlined because the day's lesson comes first, and it does not turn up later than 0.7 s after the screen opened: that would push the plan away under the finger.

### 3.22 iPhone widget (the streak on the Home Screen)
iOS gives a Home Screen web app no widget of its own, and nothing else on the phone can read its storage. So the widget is one of the Claude app (a private artifact of the type "Widgets" in the learner's Claude account), and the app leaves one small file for it: `lang-master-streak.json` in a **secret gist of the learner's own GitHub account**. The widget reads that file's raw address with a changing query (the bare address is cached for 5 minutes). The widget's code is not in this repository, because it names the learner's file: Claude Code reads it from the artifact, changes it with the skill for iPhone widgets and updates the artifact.
- **Opt-in.** Nothing is sent before the learner links it in 설정 › 홈 화면 위젯 (`src/me/WidgetSettings.tsx`), which first says what is sent and what is not. Two steps: GitHub's page for a new fine-grained token with everything filled in (`newTokenUrl`: only the right to write gists, no end date), then one paste. `connectWidget` finds the secret gist by its file name; a token that may not list secret gists gets a second field for the gist's id ("위젯 코드"), which the same paste button takes too, also before the token. The account has one such gist: a new one means that the old one is deleted, and that the widget gets the new address.
- **The feed** (`buildFeed`): `{v: 1, day, n, best, last, fr, log, pet, skin}` = the study day it was made on; the streak as of `last`; the best streak; the last study day (`''` = none yet); protections in hand; 42 study days ending at `day` (`1` studied, `2` bridged by a protection or a repair, `0` neither); the cat's stage as the app shows it (`shownStage`); `d`/`x` = the skin. Nothing else: no name, XP, profile or content. An unlinked phone leaves `{v: 0}` and the widget says "앱과 연결 전". **Installed widgets read these fields: never rename the file or change what a field means; a new field is fine.**
- **The widget works out the rest from the clock** (Asia/Seoul, 04:00 rollover), so it is right without news: 오늘 완료 / 오늘 하면 n일 / 오늘부터 1일. The streak holds while `today - last - 1 ≤ min(2, fr + the protection that a past week with 5 study days still brings)`, the same as `liveStreak`. A missed day that is held this way already wears the shield, so 보호권 shows what is left after it, in the app (`liveStreak().freezes`) as in the widget. A change of the streak rules in `gamify.ts` needs the same change in the widget.
- **Sending** (`src/lib/widgetLink.ts`): `App.tsx` calls `feedChanged()` on every change of stats, pet or settings; 30 ms later the feed goes out if its text is new (about twice a day: the new study day and the first lesson). iOS may freeze an app that is left right after a lesson, so there is no longer wait and the request has `keepalive`. All writes go one after another. No connection or a busy GitHub: tried again after a minute, when the phone is back online and at the next open, but not with every change in the app. A refused token (`auth`) or a missing file (`gone`) needs the learner: a card on 오늘, the reason and the two steps in 설정; it is still tried once with each new feed, never twice with the same one. A missing file is looked up again by its name first, in case it was made anew. A start that could not read the app's record (`stateKnown()` in `src/lib/storage.ts`) sends nothing: it would tell the widget 0 days.
- **The token** has a record of its own in IndexedDB (`lang-master:widget:v1`). It never gets into the app state, backups, texts for Claude, diagnostics or this repository, and no screen shows it again. One that waits for its code is kept in memory only (`waitingToken`): it outlives leaving 설정, not closing the app. 연결 끊기 and 모든 기록 지우기 delete it first and then empty the file; a phone that refuses to delete it stays connected, and the app says so. The token itself and the older versions of the file stay at GitHub until the learner deletes them there; the questions before 연결 끊기 and 모든 기록 지우기 say so. A new phone needs a new token. (Every GitHub Pages site of one account shares its storage: do not publish foreign code there.)
- **Limits to tell the learner:** iOS reloads a widget about every 15 to 60 minutes; its refresh button (the cat in the small size) does it at once. A tap on the widget opens the Claude app: a link would open Lang Master in Safari, which has its own, empty storage.

## 4. Shared components to build

- `AskClaude` (`src/components/AskClaude.tsx`): `<AskClaudeLink fitted label lang? context?>` renders a real `<a href={claudeNewChatUrl(urlPrompt, settings.claude.route)}>` (no target, no preventDefault). onClick: `copyNow(fitted.full)` synchronously → toast (copy ok / shortened / copy-only / failed copy per research Rec 1), `watchHandoff(openFallbackSheet, showReturnSnackbar)`. Offline (`!navigator.onLine`): a button that copies + saves the question to 질문함 (`addRequest('question', full, 'offline:'+context)`) + toast "오프라인이에요 · 질문함에 저장하고 복사해 뒀어요". First use (`!settings.claude.explained`): explainer sheet (research Rec 4 copy) once, then continue on the next tap; also suggest the connection test. Fallback sheet "Claude가 열리지 않았나요?" with [Claude 앱으로 열기] (`claude://…`), [공유 시트로 보내기] (`shareText(full)`), [Safari에서 열기] (`safariUrl`, hidden if `safariOk === false`), [다시 복사하기]; footer help copy. Return snackbar (8 s): "Claude에 질문이 안 들어갔나요?" [다른 방법으로 열기]. Increment `settings.claude.fails` when the fallback sheet opens twice in a row → suggest re-running the test.
- `AudioButton` (▶ / 🐢), `ConfirmSheet`, `GoalRing`, `CalendarHeatmap`, `StrengthDot`, `SessionRunner` + step views + `FeedbackSheet` + `ResultView`, `KanaGrid`, `ChipGroup`, `Section`/`Card` primitives as needed (style in global.css).

## 5. Copy and tone rules (from research §5)
- 해요체, short sentences, encouraging but calm. No loss-framed or guilt copy ("잃게 돼요", "실망", "포기하지 마세요"), no countdown pressure, no hearts/lives, no leagues, no purchase-like UI.
- Numbers honest: show true retention and backlog plainly ("밀린 복습 n개 · 약 n일이면 따라잡아요").
- Japanese: never romaji in the main UI (romaji only inside kana cards); 한글 발음 only where `koPron` is provided by the step/settings.

## 6. Accessibility & platform
- Buttons are `<button>`; icons have `aria-label`; focus visible; color is never the only signal (✓/✗ icons).
- `touch-action: manipulation`; no hover-only UI; long lists virtualize only if > 300 rows (words list) — simple windowing or pagination is enough.
- Audio: call `unlockAudio()` + `unlockTts()` on the first tap of a session ("시작"/first answer); `unlockTts()` unlocks the recorded voices and the device voice.
- Service worker update banner only on Today (already in App via `UpdatePrompt`; move it into Today if needed).

## 7. Content files (generated by Claude Code, validated by scripts)
- `src/content/<lang>/units/<unitId>.json` (`UnitContent`), `src/content/en/deck/<setId>.json` (`DeckSet`), `src/content/ja/kana.json`, `src/content/ja/checkpoints/<id>.json`, `src/content/<lang>/practice/<unitId>.json` (`langmaster.practice.v1`), `src/content/sections.json` → `node scripts/build-manifest.mjs` writes `src/content/manifest.json` (units without a file are `pending`).
- Ids: units `ja-u01…`, `en-c01…` (conversation) / `en-a01…` (academic) / `en-b01…` (business); items `<unit>-w01` (word) / `-e01` (expression) / `-k01` (kanji); exercises `<unit>-x01`; lessons `<unit>-l1`; deck sets `en-t01…` (TOEIC), `en-d01…` (C1); deck items `<set>-w01`; checkpoints `ja-cp01…`; kana items `kana-<char>`.
- Exercises: optional Korean `instruction` (one line above the prompt; overrides the type's default line and a checkpoint section's `instructions`; **bold** and ruby allowed); Korean prompts may use **bold** and ruby. `itemIds` also ranks a deck set's Part 5 exercises (those testing the session's own items come first).
- Items: `confusables` (and items sharing a Korean sense in `meaning`, e.g. 준수하다) are never generated as each other's distractors or put in the same match.
- EN files carry `glosses` for every English sentence (item and grammar examples, dialogue lines, fill sentences, respond lines, fix `wrong`, listen audio and an English `question`, mcq `promptAudio`, English mcq and fix `prompt`s) and `choicesKo` on exercises with English choices, and every item `avoid` pair carries Korean `rightKo` / `wrongKo` (one short line each, §3.20); `validate-content.mjs` reports a missing sentence key, an entry that does not fit, missing `choicesKo` and a missing or non-Korean `rightKo` / `wrongKo` as errors, and content words without a gloss, a needless " … " (parts that touch with no blank between them), alternatives separated by "!," or "?," instead of " / " and a `choicesKo` or `rightKo` / `wrongKo` line past 60 characters as warnings. Practice packs may add `choices_ko` to mcq items (`validate-practice.mjs`).
- Kana lessons: `notes` (Korean, **bold**/ruby) are shown as a "알아 두기" card at the start; a lesson with more than 7 new `chars` is played in parts of ≈ 6, cut between rows (`progress.kana["<lesson>#<n>"]` per finished part; the lesson id itself after the last part).
- `listen` exercises with two or more `audio` lines say who speaks: `voices`, "f" or "m" per line (`['m','f']` = two people, `['m','m']` = one person says both). The validator warns when it is missing.
- Voice clips (§3.21): after adding or changing content, `node scripts/audio/lines.mjs --missing` shows what has no recording yet. When the machine has the audio tools, render those (`scripts/audio/README.md`) and commit `audio/`; without them deploying is still fine, because the device voice says the new lines until they are recorded. A Japanese word whose spelling can be read in two ways needs `ttsText` (人 → ひと): `lines.mjs` warns about it.
- `node scripts/validate-content.mjs` must report 0 errors before a build.
