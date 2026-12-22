# Duolingo and 말해보카 (Malhaeboca): Feature Analysis for Lang Master

_Research date: 2026-12-22. Scope: which features of Duolingo and 말해보카 (EpopSoft) Lang Master should copy, adapt or avoid. Lang Master is a single-user, offline iPhone PWA for English (B2 to C1) and Japanese (A0). Evidence tags: **[V]** = checked in an official or primary source fetched during this research; **[S]** = secondary source (user review, news, fan wiki, competitor blog, or search-engine summary of a page that could not be fetched); **[I]** = my inference or general product knowledge, not checked here._

## Summary

1. Duolingo ideas worth copying: a linear path (section → unit → level → lesson) of few-minute lessons that move from recognizing to producing, mistakes asked again before the lesson ends, a green/red feedback sheet with an "explain" button, and a streak kept by one lesson a day (daily goal tracked separately).
2. 말해보카 ideas worth copying: production-first sentence cloze (Korean sentence + English sentence with a blank, typed or spoken), missed items return until answered correctly (hints and reveals do not count), forgetting-curve reviews, and a vocabulary-size number. It has no Japanese course.
3. Adopt for Lang Master: the path, short mixed lessons, an FSRS review queue with automatic ratings, the 말해보카 cloze engine (EN), a Duolingo-style kana module (JA), a gentle streak with automatic freezes, and a local 연습 tab (오답 노트, 단어장). Drop leagues, hearts/energy, gems, paywalls, XP boosts and live typing hints.
4. MVP has 15 in-app exercise types plus the Claude handoff (R2): typing for English only; Japanese via tiles, multiple choice and kana tiles; speaking stays self-graded flashcards until iOS speech recognition works in the installed PWA.
5. English (B2→C1): practise whole expressions with register labels via typed cloze with tolerant grading, error correction from `pitfalls`, situation → expression, dialogue completion, speaking flashcards, and Claude roleplay and writing feedback.
6. Japanese (A0): kana chart, sound↔kana, kana-tile spelling, word-bank sentences, particle choice, furigana and fading 한글 발음, and minimal pairs that trip up Korean speakers (が/か, っ, long vowels); JLPT N5/N4-style checkpoints later.
7. Fix both apps' documented complaints: rotate 2-3 example sentences per item on review, cap daily reviews and new items, write grammar notes in Korean, offer a furigana toggle, and give no feedback until "확인" is tapped.
8. Evidence: Duolingo's measured gains cover beginners (A1-A2) only, mostly from Duolingo-affiliated authors, and critics say game elements crowd out learning. Keep XP private and proportional to effort.
9. Biggest iPhone risks (test before building on them): audio and text-to-speech need a tap and the silent switch mutes Web Audio; a Japanese voice may be missing; speech recognition may not work in the installed app; stored progress may not persist; Claude links may not prefill the prompt.

## Findings

### F0. Method, sources and limitations
**Finding:**
- What I read:
  - official Duolingo blog posts (2020-2026)
  - the Korean App Store pages for Duolingo (v7.152.1) and 말해보카 (v1.2.444), including user reviews and release notes
  - epop.ai product pages and its newsroom
  - three long-form Korean user reviews of 말해보카 (2024, 2026, 2026) and one competitor blog
  - research papers, at abstract level
  - WebKit, MDN and Claude Help Center pages on iPhone platform limits
- Blocked sources:
  - namu.wiki returned 403, so only search-engine snippets of several revisions were used.
  - The Duolingo fandom wiki returned 402.
  - jlpt.jp was under maintenance.

  Items that rely on these sources have lower confidence.
- Duolingo runs A/B tests all the time, so XP and gem amounts differ between accounts. Most 말해보카 UI detail comes from user reviews, so screens may differ by version.

**Confidence:** n/a.

**Sources:** listed per topic below.

**Recommendation for Lang Master:** Treat [S] and [I] items as design hypotheses. Check them against the user's own experience in the first two weeks of use.

---

### A1. Duolingo: path structure (sections, units, levels, review nodes)
**Finding:**
- [V] On 1 Nov 2022 the home screen became one linear path for every learner:
  - Each circle ("level") equals one crown level of an old skill.
  - Levels from different skills are interleaved and ordered using spaced repetition.
  - Units have can-do headers such as "get directions" instead of "City 3".
  - Each unit has a guidebook of tips at its top right.
  - Stories sit on the path.
  - Finished (gold) levels can be replayed.
  - Legendary status applies to a whole unit.
  - A floating button jumps back to your current spot.
- [V] Units "focus on communication goals" and cover a few vocabulary and grammar topics. Exercises start easy (recognize a word) and move to typing it yourself. Every unit has personalized practice lessons built from content due for review and from your mistakes (Duolingo 101, Dec 2024).
- [V] Section list (tap the unit banner): shows section number, unit number and unit name. Each section shows a Duolingo Score, its CEFR level, and the vocabulary and grammar it covers (Oct 2026). The Score runs 0-160 and maps to CEFR as follows (Oct 2024):

  | Score | CEFR |
  |---|---|
  | 0-9 | very early A1 |
  | 10-19 | early A1 |
  | 20-29 | high A1 |
  | 30-59 | A2 |
  | 60-79 | early B1 |
  | 80-99 | high B1 |
  | 100-114 | early B2 |
  | 115-129 | high B2 |
  | 130-160 | C1/C2 |
- [V] 2025: for learners with a Score above 60, units were split into smaller "chunks". July 2026: B2 content and "mini units" arrived in 9 courses, including English and Japanese.
- [V] What you can do on a node (Dec 2025):
  - Tap a finished node to review it (screenshot caption: 5 XP).
  - "Legendary" gives harder exercises with no hints and turns the node gold (caption: 40 XP).
  - Side Quests are timed lessons, shown as three stars under the characters on the path.
- [S] End-of-unit review and trophy nodes vary between A/B tests. One 2026 report says a learner's unit review was replaced by strict flashcards.

**Confidence:**
- High for the path, guidebook and review options.
- Medium for which nodes appear today, because of A/B tests.

Duolingo iOS version checked: 7.152.1 (Dec 2026, requires iOS 18).

**Sources:** https://blog.duolingo.com/new-duolingo-home-screen-design ; https://blog.duolingo.com/duolingo-101-how-to-learn-a-language-on-duolingo ; https://blog.duolingo.com/how-to-review-lessons-on-duolingo ; https://blog.duolingo.com/duolingo-score/ ; https://blog.duolingo.com/product-highlights/ ; https://blog.duolingo.com/new-advanced-content/ ; https://blog.duolingo.com/ways-to-practice-in-duolingo ; https://androidauthority.com/duolingo-course-upgrade-complaints-3685447 ; https://apps.apple.com/kr/app/id570060128

**Recommendation for Lang Master:**
- Two parallel paths, 영어 and 일본어, each going section → unit → lesson.
- Unit header: show `title_ko` plus `can_do_ko`, and a "가이드북" button with Korean notes (grammar and expressions).
- A unit holds 4-6 lessons, then a "맞춤 복습" node (built from the unit's weakest items), then a "유닛 챌린지" (Legendary-like: no hints, production only; added later).
- Show the target on each section card: "JLPT N5 (1/3)" or "Academic English, B2 to C1".
- Do not hard-lock the path. Any unit up to the current one can be opened. Skipping ahead requires passing that unit's challenge (later).

### A2. Duolingo: lesson length and composition
**Finding:**
- [V] Lessons take "just a few minutes". An AI model picks the order and difficulty, mixing familiar and new material "right at the edge of what you know" (Duolingo Method, Feb 2023).
- [V] Birdbrain estimates both how able the learner is and how hard each exercise is, updates both after every answer, and picks exercises of the right difficulty. It personalized more than 20% of lessons by mid-2020.
- [V] After character courses produced long runs of "Tap the pairs", Duolingo capped how many exercises of one type a lesson may contain. Word-bank exercises can be switched to keyboard input from level 2 (Feb 2020).
- [V] "Review Exercises" from earlier skills are slipped into lessons to measure memory, about 300,000 a day (Dec 2021).
- [V] Mistakes are reviewed at the end of the lesson ("Reviewing your mistakes at the end of a lesson doesn't use energy", Jul 2025).
- [V] Flashcards, which ask you to recall the answer, appear inside lessons since Nov 2025. Image Flashcards may end a lesson since Oct 2026.
- [S] A lesson has about a dozen exercises and takes about 2 minutes on average. Each wrong answer adds exercises.
- [I] A lesson opens new words with intro items that highlight the new word. It ends with a results screen showing XP, accuracy and time.

**Confidence:**
- High for these principles.
- Medium for the counts.

**Sources:** https://blog.duolingo.com/duolingo-teaching-method ; https://blog.duolingo.com/learning-how-to-help-you-learn-introducing-birdbrain ; https://spectrum.ieee.org/duolingo ; https://blog.duolingo.com/improving-how-duolingo-teaches-chinese-and-other-languages ; https://blog.duolingo.com/review-exercises-help-measure-learner-recall ; https://blog.duolingo.com/duolingo-energy/ ; https://blog.duolingo.com/duolingo-flashcards ; https://blog.duolingo.com/october-2026-update/ ; https://www.lemon8-app.com/@rolling.blakely/7448320031492031019?region=us

**Recommendation for Lang Master:**
- Size: 10-14 items, 3-5 minutes per lesson.
- Order: intro cards for new items first (at most 6 new English items, 8 Japanese words, or 5 kana). Then practice that goes from recognition to production. Then 1-2 review items from earlier units. End with 3 speaking flashcards.
- Variety: at most 3 items of the same exercise type per lesson.
- Mistakes: put a missed item back 3 positions later and again at the end, until it is answered correctly.
- Results screen: minutes, accuracy and a list of mistakes.

### A3. Duolingo: exercise types and how they look
**Finding:** Catalogue (instruction text is in English):

| # | Exercise | What the learner sees and does | Evidence |
|---|---|---|---|
| 1 | Translate with word bank ("Write this in ...") | Prompt sentence, often spoken by a character with a speaker button. Tiles below; tap a tile to place it on the answer line, tap again to remove it. Can switch to keyboard. | [V] duolingo-memo ("Translate Tap"); Feb 2020 keyboard switch; [I] layout |
| 2 | Translate by typing | Text box. On mobile, a mic icon in the box lets you dictate, then edit before you submit. | [V] Jun 2023 speaking post |
| 3 | Tap complete | Sentence with gaps; word-bank tiles fill the gaps. | [V] duolingo-memo |
| 4 | Multiple choice ("Assist"), picture choice, "Mark the correct meaning" | Pick one of 3-4 options or pictures. | [V] duolingo-memo; [S] wiki snippet |
| 5 | Tap the pairs (matching) | Two columns, usually 5 pairs [I]; one column can be speaker buttons for listening. The timed version ("Match Madness", 20 XP for stage 1) sits on the Leaderboards screen. | [V] May 2026 listening post; Dec 2025 post |
| 6 | Tap what you hear | Speaker and turtle (slow) buttons with unlimited replays; build the sentence from tiles. "Character Bingo" variant: a grid of characters. | [V] May 2026 |
| 7 | Type what you hear / Type the missing word | Dictation, or a typed gap in a spoken sentence; turtle button. | [V] May 2026 |
| 8 | Listen for the missing word | Choose between two audio options to complete a sentence. | [V] May 2026 |
| 9 | Listen and respond | The prompt bubble shows only a waveform; choose the correct reply. | [V] Feb 2026 Practice post |
| 10 | Speaking: "Repeat after Lily", "Speak the correct response" | Mic button. A "Can't speak now" skip exists; an undo for it was reported in 2026. | [V] Feb 2026, Oct 2026; [S] Android Authority Aug 2026 |
| 11 | Flashcards | Stack of 5 cards in your own language. Say the translation (or type it). Right: the card turns green and leaves. Wrong: it flips, shows and plays the answer, and goes to the back. 3 right answers to pass. Typos and near-correct pronunciation count. A summary of boxes follows. | [V] Nov 2025 |
| 12 | Image Flashcards | At lesson end: see an image and say the word, with no options. Skip or "Can't speak now" available. A missed card is shown and heard, then comes back; a summary follows. | [V] Oct 2026 |
| 13 | Character exercises | Chart tiles with the sound written under each character. "Select the correct character for 'ka'" grid. "What sound does this make?". Tracing with a dotted guide and a start arrow. Spelling and matching. For kanji: freehand writing and component puzzles. | [V] Jul 2021, Sep 2023; [S] snippet |
| 14 | Stories questions | Comprehension multiple choice; rebuild a heard sentence; point to a phrase; pick which of 3 similar-sounding phrases was said; choose a continuation from context; a final match of 5 words. | [S] duostories docs, 9to5mac |
| 15 | DuoRadio | Audio-only episodes with questions like "Select 2 words you hear" (+25 XP). | [V] May 2026 |
| 16 | Chat-style "pick the reply" | Choose the right reply in a chat. | [I] not confirmed in sources |

[V] Listening exercises start with text visible and later become audio-only ("As you level up, you'll get more audio exercises without any text at all").

**Confidence:**
- High for types confirmed in official posts.
- Medium for layout details.
- Low for type 16.

**Sources:** https://github.com/MatiasDuhalde/duolingo-memo ; https://blog.duolingo.com/improving-how-duolingo-teaches-chinese-and-other-languages ; https://blog.duolingo.com/sneaky-pronunciation-practice/ ; https://blog.duolingo.com/covering-all-the-bases-duolingos-approach-to-listening-skills/ ; https://blog.duolingo.com/ko/guide-to-duolingo-practice-hub ; https://blog.duolingo.com/duolingo-flashcards ; https://blog.duolingo.com/october-2026-update/ ; https://blog.duolingo.com/ko/learning-other-writing-systems ; https://blog.duolingo.com/learning-to-read-japanese-characters ; https://duostories.org/docs/story-editing/exercises ; https://9to5mac.com/2019/10/29/duolingo-stories/ ; https://www.androidauthority.com/duolingo-undo-skip-speaking-button-3696590/

**Recommendation for Lang Master:** Use types 1, 3, 4, 5, 6, 11 and 13 for Japanese, adapted to the phone (R2). For English (B2+), skip open free-text translation. Instead use typed cloze, error correction and flashcard recall, and send open-ended production to Claude.

### A4. Duolingo: feedback sheet, hints and grading
**Finding:**
- [V] After checking, a pop-up shows green "Correct!" or red "Incorrect". Both have an "Explain My Answer" button, free for everyone since 1 Jan 2026. The explanation shows the learner's answer, the correct form, a short rule and sometimes contrasting examples, tailored to the learner's first language.
- [S] Wrong answers play their own sound. Green always means correct and red always means wrong.
- [I] What the sheet holds:
  - the correct solution (for correct answers, sometimes another accepted answer or the meaning)
  - a full-width CONTINUE button
  - report and discuss icons

  The answer area is frozen until Continue is tapped.
- [V, via search snippet] Answers are compared with lists of acceptable translations curated by translators, sometimes thousands per sentence.
- [S] Typos:
  - One letter off is accepted unless it makes another real word.
  - Course contributors cannot change whether something counts as a typo or as wrong.
  - Learners call the tolerance rigid.
- [V] 2025: "Tap exercises are now more forgiving: You can correct small mistakes without penalty."
- [V] Flashcards accept typos and near-correct pronunciation.
- [S, low reliability] New words are highlighted and can be tapped for a translation.

**Confidence:**
- High for the colours and Explain My Answer.
- Medium for the sheet layout.
- Low for the exact typo rules.

**Sources:** https://blog.duolingo.com/explain-my-answer-now-free ; https://uxplanet.org/analyzing-duolingo-from-product-design-perspective-after-400-days-of-non-stop-practice-c4d4809bdb37 ; https://blog.duolingo.com/is-google-translate-wrong/ ; https://blog.duolingo.com/how-machine-learning-helps-duolingo-prioritize-course-improvements ; https://www.tvtropes.org/pmwiki/pmwiki.php/VideoGame/Duolingo ; https://blog.duolingo.com/product-highlights/ ; https://blog.duolingo.com/duolingo-flashcards

**Recommendation for Lang Master:** Use one bottom-sheet component for every exercise type:
- Header: "정답이에요!" (green) or "아쉬워요" (red), or "거의 맞았어요" (amber, for a near-miss).
- Body:
  - the correct answer, with your answer shown as a diff
  - the Korean translation
  - a "▶ 다시 듣기" button
  - a "왜 틀렸지? Claude에게 묻기" button (prefilled prompt, see A13)
- Footer: a full-width "계속" button in thumb reach.
- Tile and choice answers can be changed until "확인" is tapped.
- Never advance automatically after a wrong answer.
- Play short success and failure sounds through Web Audio, with a sound on/off setting.

### A5. Duolingo: XP rules
**Finding:**
- [V] XP comes from lessons, Stories, practice and timed challenges, plus bonuses at certain times and milestones (Dec 2024).
- [V] In 2024 Duolingo raised XP for lessons on the path so that rewards are "proportionate to effort and learning outcomes". Rebalancing leaderboard XP added about 1.8M learning minutes a day. The Monthly Challenge moved from XP to quests because learners were earning XP in bulk at month end.
- [V] Screenshot captions in official posts:
  - reviewing a finished node: 5 XP
  - Legendary: 40 XP
  - Match Madness stage 1: 20 XP
  - Words practice: 10 XP
  - DuoRadio: +25 XP
- [S] Since about Aug 2024 a regular lesson gives 20 XP, plus up to 5 for a combo of correct answers. A 15-minute double-XP boost exists. Values are A/B tested.

**Confidence:**
- High for the intent ("proportional to effort").
- Medium for the numbers.

**Sources:** https://blog.duolingo.com/duolingo-101-how-to-learn-a-language-on-duolingo ; https://blog.duolingo.com/time-spent-learning-well ; https://blog.duolingo.com/ways-to-practice-in-duolingo ; https://blog.duolingo.com/ko/guide-to-duolingo-practice-hub ; https://blog.duolingo.com/covering-all-the-bases-duolingos-approach-to-listening-skills/ ; https://duolingo.fandom.com/wiki/XP

**Recommendation for Lang Master:** XP is a private record of effort, never a currency.
- Points:
  - +1 per correct recognition item
  - +2 per correct production item (typed, tiles, spoken)
  - +5 for finishing a lesson
  - +5 for a lesson with no mistakes
- Review items earn the same as new items, so reviewing is never the worse deal.
- No boosts, no combo multipliers, and no XP for replaying a mastered lesson beyond the per-item points.
- Show a weekly XP and minutes chart for each language.

### A6. Duolingo: streak, Streak Freeze and repair
**Finding:**
- [V] A streak day needs one lesson. Duolingo separated the streak from the daily goal around 2019 because "Establishing a goal appeared to be a barrier to forming a daily habit". Learners on a 7+ day streak rose by more than 40%.
- [V] Freezes and milestones (Jan 2022):
  - A Streak Freeze pauses the streak for one day; up to 2 can be equipped (the in-app screen shows "0 of 2 equipped", refill for 400 gems). Allowing 2 lifted daily active learners by 0.38%.
  - The milestone animation raised new-learner day-7 retention by 1.7%.
  - Learners who reach a 7-day streak are 3.6x more likely to finish the course.
  - Long streaks keep learners through loss aversion.
- [V] Super Duolingo lets you repair a broken streak once a month (App Store KR listing).
- [V] Reminder settings: practice reminders, smart scheduling, Streak Saver, and Early Bird / Night Owl rewards.
- [S] Freezes are used automatically, are bought in advance (about 200 gems each), and you can hold more after 100 days. A limited-time "streak revival" event let lapsed learners restore a 30+ day streak by doing 3 lessons in one sitting.
- [S] Critics call paid streak repair a pressure pattern and describe streak anxiety.

**Confidence:**
- High for the official numbers.
- Medium for prices and events.

**Sources:** https://blog.duolingo.com/improving-the-streak ; https://blog.duolingo.com/how-duolingo-streak-builds-habit ; https://apps.apple.com/kr/app/id570060128 ; https://blog.duolingo.com/duolingo-101-how-to-learn-a-language-on-duolingo ; https://stealthoptional.com/apps/how-to-use-streak-freeze-duolingo/ ; https://www.digit.in/news/apps/duolingo-users-can-recover-lost-streaks-for-free-here-is-how-it-works.html ; https://www.deceptive.design/articles/when-a-user-uses-duolingo-on-a-series-of-consecutive-days-this-is-called-a-streak-if-users-miss-a-day-they-can-pay-to-repair-it

**Recommendation for Lang Master:**
- A streak day needs one finished lesson or review session (at least 10 items) in either language.
- Show both languages separately on a calendar (EN dot and JA dot), and add a small "병행 연속" counter for days with both languages.
- The day starts at 04:00 local time, so late-night study counts for the previous day.
- Freezes:
  - Earned automatically: one per 7 streak days, holding at most 2.
  - Used automatically on a missed day and shown as an ice mark on the calendar.
  - No buying and no repair.
- Milestone toasts at 3, 7, 14, 30, 50, 100 and 365 days.
- Reminders stay in Google Calendar at 07:30, as already decided.

### A7. Duolingo: daily goal tiers
**Finding:**
- [V] The daily goal is separate from the streak (A6).
- [V] Duolingo's internal target is at least 15 minutes a day of "time spent learning well". Time on the path counts fully; time in other lessons counts half.
- [S] Tiers: Basic / Casual / Regular / Serious / Intense at 1 / 10 / 20 / 30 / 50 XP. Mobile onboarding sometimes asks for minutes instead (5 / 10 / 15 / 20). Sources disagree.

**Confidence:**
- High for the separation.
- Low for the exact tier values.

**Sources:** https://blog.duolingo.com/improving-the-streak ; https://blog.duolingo.com/time-spent-learning-well ; https://lingoly.io/change-duolingo-daily-goals/ ; https://duolingoguides.com/how-to-change-daily-goals-on-duolingo/

**Recommendation for Lang Master:**
- Set the goal in minutes: 가볍게 10 / 보통 20 / 집중 30 / 직접 설정. Default 20 minutes, which fits a 07:30 morning slot.
- Add a separate setting for how many new items per day in each language (see B11).
- The home screen shows one ring per language plus an overall total.
- Missing the goal never breaks the streak.

### A8. Duolingo: quests, achievements, leagues
**Finding:**
- Quests:
  - [S] 3 Daily Quests unlock bronze, silver and gold chests.
  - [V] 2025 increased the rewards for finishing all three. Friends Quests are weekly and now pair you with a stranger if you have no friends on Duolingo. The Monthly Challenge now uses quests instead of XP.
- [V] Achievements were redesigned in Dec 2023 into two kinds:
  - Award badges, some in tiers (for example a year-long streak, 100 Legendary levels, "night owl").
  - Personal records: most XP in a day, longest streak, perfect lessons, highest league.
- Leagues:
  - [S] Weekly groups of 30, 10 tiers from Bronze to Diamond, with promotion and demotion zones.
  - [V] You can opt out of leaderboards in settings.
  - [S] Critics report learners chasing XP to stay in a league's top 3 instead of learning.

**Confidence:**
- High for the achievement types.
- Medium for quest rewards and league details.

**Sources:** https://blog.duolingo.com/product-highlights/ ; https://blog.duolingo.com/time-spent-learning-well ; https://blog.duolingo.com/achievement-badges ; https://duolingoguides.com/what-is-a-quest-in-duolingo/ ; https://wegotthiscovered.com/fyi/all-duolingo-leagues-explained/ ; https://www.pcworld.com/article/2924235/why-i-fell-out-of-love-with-duolingo.html

**Recommendation for Lang Master:**
- Never: leagues or anything social.
- Later, optional: 3 daily micro-quests generated from learning behaviour. Examples: "오답 노트 5개 복습", "일본어 듣기 10문제", "새 영어 표현 6개". Completing them changes no reward economy.
- Later: personal records such as longest streak, most items in a day, all 46 hiragana mastered, first N5 checkpoint passed, 500 EN expressions mastered. Never give badges for raw XP.

### A9. Duolingo: Practice tab (Practice Hub)
**Finding:**
- [V] Sections of the Practice tab:
  - Mistakes ("You'll review 10 mistakes in this practice set").
  - Words: recommended vocabulary practice (for example 58 French words, 10 XP, as matching).
  - Speak: "Repeat after Lily".
  - Listen: "Listen and respond" and "Focused Listening" (10 listens per session).
  - Stories, Radio and Adventures.
  - Video Call and Roleplay for Max subscribers.
- [V] As of Feb 2026, skill practice sessions are free for all learners; until late 2025 they were for Super subscribers.

**Confidence:** high.

**Sources:** https://blog.duolingo.com/ko/guide-to-duolingo-practice-hub ; https://blog.duolingo.com/ways-to-practice-in-duolingo ; https://blog.duolingo.com/duolingo-101-how-to-learn-a-language-on-duolingo

**Recommendation for Lang Master:** A "연습" tab with:
- MVP, 오답 노트: mistakes from the last 14 days, in sets of 10.
- MVP, 단어장: everything learned, with search, language/unit/strength filters, a star, and "약한 항목 10개 연습".
- Later: 듣기 집중 (10 audio-first items) and 말하기 집중 (flashcards only).

### A10. Duolingo: Stories and DuoRadio
**Finding:**
- [V] Stories are on the path (2022).
- [S] Story questions ask about plot and feelings ("What is so-and-so feeling?") rather than translation, and end with a word match.
- [V] 2025 added Stories to 100+ courses at Score 30-59, with new exercise types and expressive voices. DuoRadio is audio episodes with "select the words you hear" questions.
- [S] Story question types: see A3 #14.

**Confidence:** medium-high.

**Sources:** https://blog.duolingo.com/new-duolingo-home-screen-design ; https://9to5mac.com/2019/10/29/duolingo-stories/ ; https://blog.duolingo.com/product-highlights/ ; https://blog.duolingo.com/covering-all-the-bases-duolingos-approach-to-listening-skills/ ; https://duostories.org/docs/story-editing/exercises

**Recommendation for Lang Master (later):** A "대화 읽기" node per unit, built from `dialogue_scenarios`:
- Lines appear one at a time, with audio.
- 3-5 questions are mixed in: multiple choice, "which phrase did you hear", a continuation, and word-tile ordering.
- It ends with a 5-pair match.
- English topics for academic and business: "학회 Q&A", "리뷰어 답변 회의", "교수님 메일".

### A11. Duolingo: Japanese course
**Finding:**
- [V] Characters feature (Sep 2023):
  - Hiragana, katakana and kanji tabs, each with an interactive chart. "Learn the Characters" starts a lesson series, and characters light up as you progress.
  - Exercises:
    - tracing (to learn the shape)
    - multiple choice, matching and spelling (to link shape and sound)
    - kanji only: tracing, freehand writing and component puzzles
  - Hiragana comes first, katakana early in Section 1, and kanji later in Section 1, always inside whole words. Tapping a kanji shows the words you learned that use it.
  - The main path is about meaning; the characters tab is about reading and pronunciation.
  - Romaji is optional ("Show pronunciation").
- [V] Chart tiles show romanization under each character. Selection grids look like "Select the correct character for 'ka'". Tracing shows a dotted guide and a start arrow (2021).
- [S] LingoDeer review (a competitor; updated Aug 2026):
  - The first lessons teach hiragana by matching characters to sounds, with audio when a card is tapped.
  - After the intro, words stay in their script, and there is no furigana option.
  - Speaking prompts are not graded, and some audio is text-to-speech.
  - Translation grading is rigid.
  - Grammar roughly covers N5-N4 but explains little.
- [V] Japanese for Korean speakers launched 30 Apr 2025, among 148 courses built with generative AI, mostly at A1-A2. The launch drew an "AI-first" backlash.
- [V] Video Call supports Japanese (2025).

**Confidence:**
- High for the official character design.
- Medium for course quality.

**Sources:** https://blog.duolingo.com/learning-to-read-japanese-characters ; https://blog.duolingo.com/ko/learning-other-writing-systems ; https://blog.lingodeer.com/duolingo-japanese-review/ ; https://investors.duolingo.com/news-releases/news-release-details/duolingo-launches-148-new-language-courses ; https://techcrunch.com/2025/04/30/duolingo-launches-148-courses-created-with-ai-after-sharing-plans-to-replace-contractors-with-ai ; https://blog.duolingo.com/product-highlights/

**Recommendation for Lang Master:**
- A "가나" screen:
  - A 46-cell chart (dakuten, handakuten and yōon as sub-charts).
  - A cell darkens as its kana's review strength grows.
  - Tapping a cell plays its sound and lists the words learned that use it.
- Kana lessons cover 5 characters each, using J01-J04 (R2). Katakana unlocks at `unlock_after_unit`.
- From unit 1 the main path uses kana only.
- Kanji:
  - Furigana (`<ruby>`) is on by default. It is hidden for a word once that word's production card reaches 21+ days stability.
  - Tapping a word always shows its reading, 한자음 and meaning.
- Hints: no romaji by default. Show 한글 발음 only while `show_ko_pron` is true; after that, tap to reveal.

### A12. Duolingo: placement test
**Finding:**
- [V] Onboarding offers "Start from scratch" or "Find my level". A placement cannot be undone, but placed-out lessons can still be reviewed (Dec 2024).
- [V] The test is adaptive: after every question the learner's level is re-estimated and the next question chosen. Partial credit depends on the kind of mistake (for example missing an article vs. missing the noun). At the end, the test unlocks what you most likely know (2018).
- [S] It takes 5-10 minutes. "Jump here" lets you test into a later unit: pass and you move there; fail and you start that unit from the beginning.

**Confidence:**
- High for the mechanism.
- Medium for duration.

**Sources:** https://blog.duolingo.com/duolingo-101-how-to-learn-a-language-on-duolingo ; https://blog.duolingo.com/partial-credit-improvements-to-duolingos-placement-test/ ; https://lumetest.com/blog/duolingo-english-test/the-duolingo-placement-test-what-to-know-about-it ; https://lingoly.io/duolingo-jump-here/

**Recommendation for Lang Master:**
- Japanese: no placement test (the user is A0).
- English: no global test, because the curriculum already targets B2+. Instead, use a per-item "이미 아는 항목" fast path: if a new item is produced correctly on its first typed cloze with no hint, schedule it as Easy and skip its intro next time.
- Later: an optional 20-item check per strand, in 말해보카 style, to estimate coverage (B2).

### A13. Duolingo Max: Explain My Answer, Roleplay, Video Call
**Finding:**
- [V] Explain My Answer: tap it after a correct or a wrong answer. The explanation covers the specific error and the rule, tailored to your first language. It became free on 1 Jan 2026 in most Spanish, French, German, Japanese, Portuguese, Italian and Korean courses.
- [S] Video Call with Lily:
  - A spoken AI conversation, usually about what you just studied.
  - Lily remembers earlier calls, and a transcript is available.
  - [V] 2025 added push-to-talk, captions, feedback after the call, and an XP goal for calls.
- [S] Roleplay: guided, scripted scenarios with AI feedback on the accuracy and complexity of your answers.
- [S] Max works only in the mobile apps.

**Confidence:**
- High for Explain My Answer.
- Medium for Roleplay and Video Call details.

**Sources:** https://blog.duolingo.com/explain-my-answer-now-free ; https://blog.duolingo.com/duolingo-max ; https://blog.duolingo.com/product-highlights/ ; https://duolingoguides.com/duolingo-roleplay-explained/ ; https://storylearning.com/duolingo-max-review

**Recommendation for Lang Master:** Replace all three with handoffs to Claude:
- "Claude에게 묻기" on the feedback sheet. The prompt contains the exercise, your answer, the correct answer and the unit's note, and asks in Korean for (a) why your answer is wrong or acceptable, (b) the rule, (c) 3 new examples.
- "롤플레이" at the end of each unit. Built from `roleplay_prompt_idea` and `dialogue_scenarios`, with instructions: one turn at a time, stay in the user's level, correct after each turn, summarize mistakes at the end.
- "첨삭 받기" for English writing tasks (emails, rebuttal paragraphs).

The app cannot grade these sessions. After returning, offer "Claude 연습 했어요 (n분)" so the minutes count toward the daily goal.

### A14. Duolingo: hearts replaced by Energy
**Finding:**
- [V] Energy started with a small group of users on 3 Jul 2025:
  - "Each lesson uses a little bit of energy". Reviewing mistakes at the end does not.
  - It refills in about a day.
  - Streaks of correct answers, perfect lessons and chests earn more energy; ads or gems refill it.
  - Hearts discouraged beginners: they were 2x more likely to run out in the middle of a lesson.
- [S] Free users get a 25-unit bar. Many learners preferred hearts, and petitions were started.

**Confidence:** high for the official post; medium for the rollout details.

**Sources:** https://blog.duolingo.com/duolingo-energy/ ; https://www.androidauthority.com/quitting-duolingo-energy-system-3599842/ ; https://www.change.org/p/duolingo-hearts-not-energy

**Recommendation for Lang Master:** Never add hearts or energy, or any limit on mistakes or study time. Show accuracy on the results screen so the user sees the quality of each session.

### A15. Duolingo: evidence of effectiveness and criticism
**Finding:**
- [V] Speaking study (2021): 258 learners finishing the A2 sections of Spanish or French. 66% of the Spanish learners and 53% of the French learners scored A2 or higher on the Versant test. Pronunciation was the weakest area in French. The authors are Duolingo staff.
- [S, abstract] Jiang, Peters, Plonsky and Pajak (CALICO 2024): 245 learners of English. After the A2 content they reached Intermediate High in reading and listening (STAMP 4S). Two authors are Duolingo employees.
- [V] Kim, Payant, Skalicky and Namkung (Studies in Second Language Acquisition, 2026), beginner French over about one semester:
  - Groups: Duolingo only (n=65), classroom only (58), classroom plus Duolingo (60).
  - Results: all three improved by similar amounts in general proficiency, vocabulary, grammar and spoken tasks. In the Duolingo-only group, more use went with more vocabulary.
  - Limits: groups were not randomly assigned, and outliers were trimmed.
- [V] Settles and Meeder (ACL 2016), half-life regression: predicted recall with 45%+ lower error than baselines, and raised daily engagement by 12% in an online experiment.
- [S] Criticism:
  - Game elements shift attention to XP and leagues (PCWorld 2025).
  - It is "a game" that hides the hard mental work of learning (Spectator 2025).
  - Some Japanese sentences are unlikely in real conversation.
  - Grammar explanation is thin, and translation grading is rigid (LingoDeer).
  - Learners pushed back on Energy (2025) and on the "AI-first" contractor cuts (Apr 2025).

**Confidence:**
- High that these studies exist.
- Medium for applying them to Lang Master. No study covers B2-to-C1 learners.

**Sources:** https://blog.duolingo.com/how-well-does-duolingo-teach-speaking-skills ; https://experts.nau.edu/en/publications/the-effectiveness-of-duolingo-english-courses-in-developing-readi/ ; https://www.cambridge.org/core/product/68C0E7E296669798089C84CDC7F3BB9E/core-reader ; https://preview.aclanthology.org/landing_page/P16-1174 ; https://www.pcworld.com/article/2924235/why-i-fell-out-of-love-with-duolingo.html ; https://www.spectator.com.au/2025/05/why-duolingo-isnt-helping-you-learn-a-foreign-language/ ; https://blog.lingodeer.com/duolingo-japanese-review/ ; https://techcrunch.com/2025/04/30/duolingo-launches-148-courses-created-with-ai-after-sharing-plans-to-replace-contractors-with-ai

**Recommendation for Lang Master:**
- Japanese A0 to A2: Duolingo's methods have evidence at this level, so use them there.
- English B2 to C1: make production the main activity (typed cloze, error correction, speaking flashcards, Claude roleplay and writing feedback).
- Keep game elements minimal and private.
- Measure learning as well as activity: a monthly self-test (20 English production items sampled from mastered items; a mini N5 checkpoint for Japanese), shown as a trend.

---

### B1. 말해보카: product snapshot and positioning
**Finding:**
- [V] App Store KR listing:
  - Version 1.2.444, updated about 17 Dec 2026; requires iOS 16+; rated 4.7 from about 54k ratings.
  - Membership: KRW 19,500 per month or KRW 119,000 per year.
  - Tagline: "영어, 문제는 단어야".
  - Modules: 어휘, 문법, 리스닝, 표현, 실전 회화, plus leagues and characters decorated with diamonds, and widgets.
- [V] epop.ai:
  - Vocabulary "실시간으로 난이도가 조절돼" and "필요한 순간에 자동 복습".
  - Grammar is "카드를 나열하며 패턴".
  - Listening: listen and repeat, with linking, silent letters and accents, and "문장 발음 진단".
  - Real conversation: "원하는 스토리와 난이도를 선택", with "AI가 실시간으로 의견".
  - 7-day free trial. The web price for 12 months works out to about KRW 8,250 a month.
- [V] Newsroom, 2 Jan 2026:
  - Passed 10M downloads in Dec 2025.
  - About 46,000 sentences reworked from dramas, movies, talk shows and books by native speakers and Korean translators.
  - Built on fill-in-the-blank sentence quizzes.
  - Markets: Korea, Japan, Taiwan, Spanish-speaking countries.

**Confidence:** high.

**Sources:** https://apps.apple.com/kr/app/1460766549 ; https://epop.ai/ko ; https://epop.ai/ko/premium ; https://epop.ai/newsroom/46

**Recommendation for Lang Master:** Use 말해보카 as the model for the English vocabulary and expression engine. For Japanese, keep its mechanics (sentence-based items, relearning until correct, replay-aware listening) but swap in input methods that a beginner can use.

### B2. 말해보카: onboarding, level test, vocabulary-size metric
**Finding:**
- [V] "20문제만 풀면 말해보카 AI가 내 레벨을 파악" and then gives quizzes at your level (App Store).
- [V] Format of the population vocabulary test: pick the word or expression that fits a blank in a sentence (newsroom).
- [S] Results and the "나의 어휘력" screen:
  - After 20+ learned words: the number of words you know, your Korea percentile, and a graph of levels 1-30 with the chance you know each level's words. One wiki revision says levels 1-50.
  - Each sense of a word counts as a separate item.
  - The wiki recommends at least 93.3% "어휘 이해도" (about 1 unknown word in a 15-word sentence).
  - One user's results: 10,696 words, 93.5%, top 1.13%.
- [V] v1.2.444 added a vocabulary grade on the CEFR scale and finer vocabulary levels.
- [S, low] Users can change their level manually.

**Confidence:**
- High for the 20-item adaptive test and the cloze format.
- Medium for the screen details.

**Sources:** https://apps.apple.com/kr/app/1460766549 ; https://epop.ai/newsroom/46 ; https://hasummer.com/entry/%EC%98%81%EC%96%B4%EA%B3%B5%EB%B6%80-%EC%95%B1-%EB%A7%90%ED%95%B4%EB%B3%B4%EC%B9%B4-1%EB%85%84-%EC%82%AC%EC%9A%A9-%ED%9B%84%EA%B8%B0-1-%EB%8B%A8%EC%96%B4-%EC%BD%98%ED%85%90%EC%B8%A0 ; https://triedlog.com/english/malhaebokka-review/ ; https://namu.wiki/w/%EB%A7%90%ED%95%B4%EB%B3%B4%EC%B9%B4 (search snippets only) ; https://naw.stoen13.com/ (2026-01-23 post)

**Recommendation for Lang Master (later):**
- A "나의 진척도" screen:
  - English: mastered expressions and words per strand (conversation, academic, business), each tagged with a CEFR band in the content.
  - Japanese: N5 and N4 coverage (vocabulary, kanji, grammar points).
  - "Mastered" means the production card has stability of 21+ days.
- No population percentile; there is no data for it.

### B3. 말해보카: how a word is learned (the sentence cloze loop)
**Finding:**
- [S, namu via search] The vocabulary tab gives quizzes up to the daily goal. You get the Korean meaning and fill the blank in an English sentence. The part of the Korean sentence that matches the blank is highlighted in green.
- [S] More detail from user reviews:
  - A Korean sentence is shown, and you fill the English blank by typing or speaking.
  - Hint steps: first the letter count, then the first letter (2026 blog). In an old version, the hint button showed the first 1-2 letters, and the blank's length only roughly matched the word.
  - Typing must be spelled exactly. A 1-2 letter misspelling brings up a hint message instead of a pass.
  - Using a hint or "정답보기" counts as not learned; the item stays pending until you answer it correctly (2024).
  - "틀리면 맞출 때까지 다시 문제로 나와요" (2026).
  - After a correct answer you can browse more example sentences with the same word. Some are written by 말해보카; others are "빅데이터 예문" from dramas and YouTube with no Korean translation (2024).
  - Each question shows its source drama, for example Modern Family, Friends or Seinfeld (2026).
- [V, review 2024] While typing, the app gives live feedback: "실시간으로 맞다, 틀리다, 두 글자만 빼고 맞다, 다른 표현도 있다 제시하는 안내". The reviewer asked for a way to turn it off.
- [S] After a wrong answer you can ask the AI "이게 왜 답이 아니에요?" (2026).
- [S, competitor blog] The blank makes you recall the word instead of recognizing it. Diagnose the error: wrong form (ran vs run) means drill the form; could not recall it means review the whole phrase (run out of milk / time).

**Confidence:** medium-high. Three independent reviews agree with the official description; exact screens may differ by version.

**Sources:** https://namu.wiki/w/%EB%A7%90%ED%95%B4%EB%B3%B4%EC%B9%B4 (via search) ; https://hasummer.com/entry/%EC%98%81%EC%96%B4%EA%B3%B5%EB%B6%80-%EC%95%B1-%EB%A7%90%ED%95%B4%EB%B3%B4%EC%B9%B4-1%EB%85%84-%EC%82%AC%EC%9A%A9-%ED%9B%84%EA%B8%B0-1-%EB%8B%A8%EC%96%B4-%EC%BD%98%ED%85%90%EC%B8%A0 ; https://triedlog.com/english/malhaebokka-review/ ; https://www.hellotalk.com/ko/blog/epop-review ; https://apps.apple.com/kr/app/1460766549 (reviews)

**Recommendation for Lang Master:** Make this the core English mechanic, E01 (R2):
- Show the Korean sentence with the target span highlighted.
- Grade the answer only when "확인" is tapped.
- Hint ladder: letter count, then first letter, then reveal. A reveal is rated Again.
- One retry without penalty for a near-miss or for a valid synonym that is not the target.
- Diagnose wrong forms ("형태가 달라요").
- After a correct answer, play the full sentence and show the next example as a "다른 예문" chip.
- Instead of the drama source, show a context label such as "학회 Q&A", "리뷰 답변", "회의" or "스몰토크".

### B4. 말해보카: input modes, custom mode and settings
**Finding:**
- [S] Input modes:
  - Keyboard (typing) mode and voice mode. In voice mode, speaking fills the blank and grades it; a near-miss shows "발음에 주의".
  - A custom mode for "hardcore" users chooses how the quiz and the blank are shown. One reviewer uses "길이 숨김 모드" so the blank length does not give the answer away.
- [V] v1.2.398 added hands-free study in vocabulary voice mode, with no screen taps.
- [S, namu] Settings: recognition strictness, listening speed, daily goal, and "복습을 더 많이 하기".
- [V, review] A user asked for live typing feedback to be optional.

**Confidence:** medium.

**Sources:** https://hasummer.com/entry/%EC%98%81%EC%96%B4%EA%B3%B5%EB%B6%80-%EC%95%B1-%EB%A7%90%ED%95%B4%EB%B3%B4%EC%B9%B4-1%EB%85%84-%EC%82%AC%EC%9A%A9-%ED%9B%84%EA%B8%B0-1-%EB%8B%A8%EC%96%B4-%EC%BD%98%ED%85%90%EC%B8%A0 ; https://apps.apple.com/kr/app/1460766549 ; https://namu.wiki/w/%EB%A7%90%ED%95%B4%EB%B3%B4%EC%B9%B4 (via search)

**Recommendation for Lang Master:** Settings ("학습 설정"):

| Setting | Options |
|---|---|
| 영어 답 입력 | 타이핑 / 선택형 |
| 글자 수 힌트 | 끔 / 켬 (default 끔) |
| 오디오 자동 재생 | 켬 / 끔 |
| 재생 속도 | 1.0 / 0.8 / 0.6 |
| 한글 발음 | 단원 설정대로 / 항상 / 숨김 |
| 후리가나 | 자동 / 항상 / 숨김 |
| 새 항목 수 / 일 | per language |
| 최대 복습 수 / 일 | number |

No live feedback while typing.

### B5. 말해보카: review (SRS) behavior and user complaints
**Finding:**
- [V] Reviews follow "'망각 곡선 이론'에 따른 복습 주기 설정으로 최적의 타이밍에 문제를 다시 내주니까". News1 (2024): difficulty adapts to the user, review intervals are set automatically, and you can record yourself to compare 1:1 with a native speaker.
- [S] From a 2024 reviewer:
  - Interval and difficulty are set from your answer pattern (the reviewer guesses answer speed counts too).
  - Wrong words come back "몇 분 후". Words missed several times come back the next day.
  - You can set the review interval and the share of new words.
- [V] App Store review complaints:
  - "복습량 비율 조절이 되지 않는데 복습량이 너무 많다" (2023).
  - "단어 복습할 때 다른 예문이 나오게 해주세요" (2024).
  - "복습 3회차부턴 다른 예문으로 복습할 수 있는 옵션" (2024).
- [S] Press headline: "끝없이 영단어 복습", "단기간 프리토킹은 글쎄".
- [S, low] Example intervals 1 day / 3 days / 1 week / 1 month (unverified).

**Confidence:**
- High for the complaints.
- Medium for the algorithm behaviour.

**Sources:** https://apps.apple.com/kr/app/1460766549 ; https://www.news1.kr/it-science/general-it/5525873 ; https://hasummer.com/entry/%EC%98%81%EC%96%B4%EA%B3%B5%EB%B6%80-%EC%95%B1-%EB%A7%90%ED%95%B4%EB%B3%B4%EC%B9%B4-1%EB%85%84-%EC%82%AC%EC%9A%A9-%ED%9B%84%EA%B8%B0-1-%EB%8B%A8%EC%96%B4-%EC%BD%98%ED%85%90%EC%B8%A0 ; https://naw.stoen13.com/

**Recommendation for Lang Master:** See C1.
- Relearn wrong items inside the session.
- Rotate example sentences: each review uses the item's next example.
- Cap reviews and new items per day.
- Throttle new items when there is a backlog.
- Rate automatically from performance, without asking the user.

### B6. 말해보카: dictionary, study list, wrong-answer notes
**Finding:**
- [S] Dictionary and study list:
  - Tapping a word in a sentence plays it and shows its meaning; the magnifier opens a full entry.
  - You can search only after answering correctly.
  - A searched word can be added to your study list (one reviewer has 1,000+).
  - The same dictionary works in grammar and listening.
- [V] Release notes: Oxford English definitions (2025-26) and a revamped etymology tab.
- [S, low] A "오답 노트" collects frequently missed words. An academy testimonial on a promotional page says the wrong-answer notes also tell you whether an expression is formal.

**Confidence:** medium.

**Sources:** https://hasummer.com/entry/%EC%98%81%EC%96%B4%EA%B3%B5%EB%B6%80-%EC%95%B1-%EB%A7%90%ED%95%B4%EB%B3%B4%EC%B9%B4-1%EB%85%84-%EC%82%AC%EC%9A%A9-%ED%9B%84%EA%B8%B0-1-%EB%8B%A8%EC%96%B4-%EC%BD%98%ED%85%90%EC%B8%A0 ; https://apps.apple.com/kr/app/1460766549 ; https://naw.stoen13.com/ ; https://epop.ai/b2b/academy

**Recommendation for Lang Master:**
- Japanese, MVP: tap any word for a popup with reading, 한자음, Korean gloss and a play button. This needs token-level glosses in the content (R2.7).
- English, later: tap any word for a short Korean gloss and register.
- Show the register tag (casual / neutral / formal) on every English feedback sheet.

### B7. 말해보카: listening module
**Finding:**
- [V] Listen at a chosen speed and repeat; covers linking, silent letters and accents; sentence pronunciation diagnosis (epop.ai).
- [S, 2026 review]:
  - Your listening level rises when you answer correctly and falls when you needed many replays.
  - You answer by speaking or by tapping words in order.
  - There are 0.5x and replay buttons, and a choice between "듣기 평가 속도" and "실전 속도".
  - After a correct answer the app tells you how many times you listened.
  - The reviewer found it hard and its effect unclear.
- [S, low] US, UK and Australian accents; dictation of linked speech.

**Confidence:** medium.

**Sources:** https://epop.ai/ko ; https://triedlog.com/english/malhaebokka-review/ ; https://naw.stoen13.com/

**Recommendation for Lang Master:**
- Every listening item records how many times it was played and at what speed. Three or more replays, or any slowed playback, caps the rating at Hard.
- Japanese early units play at 0.85x by default.
- English (later): a dictation set on connected speech (gonna, wanna, d'you, "what do you" spoken as "whaddaya") for conversation, and conference-talk speed for academic.

### B8. 말해보카: 표현 (expression patterns) module
**Finding:**
- [V] "자주 쓰이는 영어 패턴을 다양한 문장으로 입에 익을 때까지 연습" (App Store).
- [S, 2026 review]:
  - Four courses: 일상 영어 필수, 일상 영어 레벨 업, 여행 영어 필수, 여행 영어 레벨 업.
  - You read a situation described in English and fill in the beginning of the right expression.
  - Wrong answers repeat. The module is marked beta and has no AI mode.

**Confidence:** medium.

**Sources:** https://apps.apple.com/kr/app/1460766549 ; https://triedlog.com/english/malhaebokka-review/ ; https://epop.ai/ko

**Recommendation for Lang Master:** E02 "상황 표현 완성":
- Show the situation (Korean `situation_ko`, or English for academic and business units).
- The user types the expression's first chunk, or builds it from tiles.
- Pattern drills: one pattern in 3-5 sentences with different slots, for example "I was wondering if you could ___", "Would it be possible to ___", "We appreciate the reviewer's ___".

### B9. 말해보카: grammar module
**Finding:**
- [V] "직접 카드를 배열하여 문장을 완성하고, 틀린 문법은 디테일한 오답 설명을 확인해보세요". There is also an A-Z grammar dictionary.
- [S, 2026 review] You write a Korean sentence in English by arranging cards. A wrong answer repeats until correct and comes back the next day.

**Confidence:** medium-high.

**Sources:** https://apps.apple.com/kr/app/1460766549 ; https://triedlog.com/english/malhaebokka-review/

**Recommendation for Lang Master:**
- Japanese: C05 word-bank sentence building from a Korean prompt is the main grammar exercise. Each grammar point has a one-screen Korean explanation card linked from the feedback sheet.
- English: error correction from `pitfalls` (E03), plus tile ordering for hard structures (indirect questions, "Not only ... but also" inversion, hedging chains).
- Write the explanation of each error with the item, in Korean.

### B10. 말해보카: 실전 회화 (AI conversation)
**Finding:**
- [V] Episode-style conversations with scripts and real-time AI feedback. You pick the story and difficulty. Updates add new stories and hints for unknown words.
- [S, 2026 review]:
  - Microphone or keyboard input, a hint button, difficulty shown as B1.
  - The reviewer found explanations sometimes inaccurate and some imprecise speech accepted as correct.

**Confidence:** medium.

**Sources:** https://apps.apple.com/kr/app/1460766549 ; https://epop.ai/ko ; https://triedlog.com/english/malhaebokka-review/

**Recommendation for Lang Master:**
- Offline, in the app: scripted dialogue practice with C08 "대화 완성".
- Open conversation: hand off to Claude with a rubric. The prompt tells Claude to correct only important errors, rate naturalness and register, and list 3 expressions to reuse, all in Korean.

### B11. 말해보카: daily goal, streak, trophies
**Finding:**
- [S, namu via search; values differ between revisions]:
  - Vocabulary daily goal presets: 여유롭게 20 / 적당하게 30 / 열심히 50 / 열정적으로 100, or custom.
  - Another tab, described as having a smaller goal than vocabulary: 5 / 10 / 20 / 50.
  - Meeting the vocabulary goal earns a vocabulary trophy.
- [S, 2026 review] A calendar puts a star on each study day and shows the streak with its next milestone (599 days, target 600). One missed day on a business trip reset it; no freeze is mentioned.

**Confidence:** low-medium.

**Sources:** https://namu.wiki/w/%EB%A7%90%ED%95%B4%EB%B3%B4%EC%B9%B4 (via search) ; https://triedlog.com/english/malhaebokka-review/

**Recommendation for Lang Master:**
- New-item presets per language, in 말해보카 style:
  - English new expressions per day: 5 / 10 / 15.
  - Japanese new words per day: 5 / 8 / 12.
  - Kana: 5 per lesson.
- A calendar with a star per language.
- Unlike 말해보카, add automatic freezes (A6) so one travel day does not erase months of streak.

### B12. 말해보카: league, characters and other game elements
**Finding:**
- [S, namu via search; older revision]:
  - A weekly league that settles every Sunday at 21:00 KST, with 12 tiers (the top 5 were added in Sep 2021).
  - Points: 20 per vocabulary question; in the conversation tab, 50 per new expression and 30 per review.
- [V] "다이아로 캐릭터도 꾸미고, 리그전에서 함께 경쟁해요". Updates add new characters, item collections, shareable achievement images and nudges to friends.

**Confidence:** medium.

**Sources:** https://namu.wiki/w/%EB%A7%90%ED%95%B4%EB%B3%B4%EC%B9%B4 (via search) ; https://apps.apple.com/kr/app/1460766549 ; https://epop.ai/ko

**Recommendation for Lang Master:** Never add these (single user). One idea is worth keeping: in-app currencies that reward reviews more than new items (30 vs 50 points) show that review needs a reward. Lang Master gives the same XP per item for reviews and new items (A5).

### B13. 말해보카: Japanese course
**Finding:**
- [V] epop.ai lists only English modules.
- [V] The newsroom's markets (Korea, Japan, Taiwan, Spanish-speaking countries) are English-learning markets.
- [S] In Japan the app is sold as "Epop", for Japanese speakers learning English.
- There is no course teaching Japanese to Korean speakers.

**Confidence:** high.

**Sources:** https://epop.ai/ko ; https://epop.ai/newsroom/46 ; https://www.hellotalk.com/ko/blog/epop-review

**Recommendation for Lang Master:** For Japanese mechanics, look to Duolingo's characters feature (A11) and JLPT item types (C3). Apply the 말해보카 loop (sentence-based items, relearn until correct, a varied example on each review) to Japanese vocabulary through tiles and multiple choice, not typing.

### B14. Why 말해보카 works for Korean learners (synthesis)
**Finding:**
- [I] The Korean translation of the whole sentence with a highlighted span shows exactly what to produce. This avoids the "many correct translations" problem that makes Duolingo's typed translation feel rigid (A4, A15).
- [S] It asks you to recall the word from a Korean cue instead of recognizing it among options. The HelloTalk review highlights this.
- [V/S] Sentences come from real media, are checked by native speakers, and show their source, which builds trust and makes items easier to remember.
- [S] "맞출 때까지", and hints not counting as learned, give the scheduler honest data.
- [I] A visible vocabulary size and percentile suit learners used to test scores. 10M downloads suggests the approach resonates.
- [I] One sentence per screen and little else on the screen make sessions fast. Voice mode turns vocabulary review into speaking practice.

**Confidence:** medium (synthesis).

**Sources:** as in B2-B5 ; https://www.hellotalk.com/ko/blog/epop-review ; https://epop.ai/newsroom/46

**Recommendation for Lang Master:** Copy the cue-in-Korean, produce-the-target design for both languages. English answers are typed; Japanese answers use tiles or multiple choice. Keep a minimal screen: one item, one action, then the sheet.

---

### C1. Cross-cutting: the review (spaced-repetition) engine
**Finding:**
- [V] Duolingo's half-life regression models how long a word stays in memory. Duolingo's first version used the Leitner system.
- [V] Birdbrain handles difficulty.
- [V/S] 말해보카 schedules reviews on a forgetting curve and sets them from answer patterns.
- [S] ts-fsrs is an MIT-licensed TypeScript implementation of FSRS v6 with ESM builds, suitable for running entirely on the device.

**Confidence:** high for the references; medium for the library details.

**Sources:** https://preview.aclanthology.org/landing_page/P16-1174 ; https://blog.duolingo.com/learning-how-to-help-you-learn-introducing-birdbrain ; https://open-spaced-repetition.github.io/ts-fsrs ; https://www.npmjs.com/package/ts-fsrs

**Recommendation for Lang Master:**
- Use ts-fsrs in the browser, stored in IndexedDB.
- One item has two cards:
  - recognition: target language → Korean
  - production: Korean → target language

  The production card unlocks after the first correct recognition.
- Target retention 0.90.
- Ratings come from answers automatically (R2.5).
- Inside a lesson, a missed item is asked again before the lesson ends (relearning); FSRS records only the item's first attempt in that session.
- Defaults:
  - at most 80 reviews a day (setting)
  - if more than 80 are due, show the most overdue first and pause new items until the backlog is under 40
- Each review of an item uses its next example sentence, in rotation.

### C2. Cross-cutting: Japanese pronunciation traps for Korean speakers
**Finding:**
- [S] Korean has no voiced sounds at the start of a word, so Korean speakers struggle with word-initial voiced consonants in Japanese: でんき (electricity) can sound like てんき (weather).
- [S] Learners also struggle with:
  - mora timing: long vowels (ビル / ビール), small っ (きて / きって), and ん as its own beat
  - the vowel う
  - か and た inside a word sounding like Korean tense consonants

**Confidence:** medium. Abstracts and learning blogs; I did not read the papers in full.

**Sources:** https://koreascience.or.kr/article/JAKO200215637252346.page ; https://wikidocs.net/181132 ; https://www.youngju.dev/blog/japanese/2026-06-30-japanese-pitch-accent-pronunciation

**Recommendation for Lang Master:** Content should include minimal-pair sets for J03 and C01:

| Contrast | Examples |
|---|---|
| Word-initial voicing | か/が, た/だ, ぱ/ば (where relevant), てんき/でんき, かっこう/がっこう |
| Long vowels | おばさん/おばあさん, ビル/ビール |
| Small っ | きて/きって, さか/さっか |
| ん | かんい/かい |
| Similar syllables | つ/ちゅ, ず/じゅ |

Later, the kana screen can show a mora-count marker (one dot per beat) above each word.

### C3. Cross-cutting: JLPT N5 item types (for checkpoints)
**Finding:**
- [S] N5 sections (Coto Academy, Jun 2025):

  | Section | Time | Item types |
  |---|---|---|
  | Language Knowledge (Vocabulary) | 20 min | kanji reading (漢字読み), orthography (表記), contextually defined expressions (文脈規定), paraphrases (言い換え類義) |
  | Grammar and Reading | 40 min | grammar form (文法形式の判断), sentence composition (文の組み立て, the "★" item), text grammar (文章の文法), short and mid-length passages |
  | Listening | 30 min | task-based (課題理解), key points (ポイント理解), verbal expressions (発話表現), quick response (即時応答) |
- The official jlpt.jp pages were down for maintenance during this research.

**Confidence:** medium.

**Sources:** https://cotoacademy.com/ultimate-guide-to-passing-the-jlpt-n5-exam/ ; https://www.jlpt.jp/e/guideline/testsections.html (maintenance notice during research)

**Recommendation for Lang Master (later):** Build each checkpoint's `question_mix` from these Lang Master types:

| JLPT item | Lang Master type |
|---|---|
| 漢字読み | J05 |
| 表記 | J06 |
| 文脈規定 / 文法形式 | C04 |
| 言い換え類義 | C02 variant (authored) |
| 文の組み立て | J07 |
| Short reading | C08 variant on a short passage (authored) |
| 即時応答 | J08 |
| 発話表現 | C08, audio + situation text |

- Size: 15-25 questions; an optional timer; scores reported by section.
- Do not show 한글 발음 or furigana in checkpoints.

### C4. Cross-cutting: iOS PWA limits that shape these features
**Finding:**
- [V/S] Speech recognition in installed (home-screen) web apps: sources conflict. One page says both "works in Safari on iOS but not (yet) for installed web apps" and that it is supported. A WebKit bug about installed web apps has been open since 2021, with failures reported again in 2026.
- [V] `speechSynthesis.getVoices()` has not listed Kyoko (ja-JP) since iOS 16.0.2, and iOS 18 lists only low-quality voices for some users. The WebKit bug is still open (last changed May 2025).
- [V/S] iOS requires a user tap for speech synthesis. Web Audio is "ambient" and is muted by the ring/silent switch unless `navigator.audioSession.type = 'playback'` (Safari only). Calling getUserMedia changes the audio category.
- [V] Storage (Safari 17+): a home-screen web app gets the same storage quota as the site in Safari. `navigator.storage.persist()` is granted by heuristics that include "whether the website is opened as a Home Screen Web App". The 7-day deletion rule applies to Safari, not to home-screen apps.
- [V] Claude deep links:
  - The Help Center documents `claude://` and universal-link prefill (`q`) for Claude Code sessions on mobile (May 2026); this needs Claude Code access.
  - On desktop, `claude://claude.ai/new?q=` prefill is documented.
  - Prefilling a regular chat on iOS is not documented.

**Confidence:** medium. This is a moving target; the phone tests below are required.

**Sources:** https://whatpwacando.today/speech-recognition ; https://bugs.webkit.org/show_bug.cgi?id=225298 ; https://bugs.webkit.org/show_bug.cgi?id=250665 ; https://bugs.webkit.org/show_bug.cgi?id=237322 ; https://developer.mozilla.org/docs/Web/API/AudioSession/type ; https://webkit.org/?p=14403 ; https://support.claude.com/en/articles/14898120-open-the-claude-mobile-app-with-a-link ; https://support.claude.com/en/articles/14729294-open-claude-desktop-with-a-link

**Recommendation for Lang Master:**
- Speaking: self-graded until speech recognition is proven to work.
- Audio service: unlock audio on the first tap, set the audio session to "playback", provide a fallback "▶ 듣기" button, and check that a voice exists for each language.
- Data safety: request `persist()`, and offer JSON export/import through the share sheet.
- Claude handoff: copy the prompt to the clipboard as a fallback, and save the lesson state before leaving the app.

## Recommendations

### R0. Prioritized recommendations
1. **Build one exercise engine.** Each exercise type has three parts:
   - a generator (content → item)
   - a renderer (React component)
   - a grader (answer → result `{status: correct | near_miss | synonym_retry | wrong_form | wrong, diff, rating}`)

   All types share the feedback sheet (A4). Build the MVP types in this order: C01, C02, C03, C04, J01-J04, C05, E01, E03, E02, C07, C06, C08 and C10 (R2.1).
2. **Lesson composer** (A2): 10-14 items, recognition before production, at most 3 items per type, 1-2 review items from earlier units, end with 3 speaking flashcards. A missed item comes back 3 positions later and again at the end until correct. A revealed answer is rated Again.
3. **Review engine** (C1): ts-fsrs with recognition and production cards per item and automatic ratings (R2.5). Defaults: 10 new English items, 8 new Japanese items and at most 80 reviews per day; new items pause when there is a backlog. Each review uses the item's next example sentence.
4. **English core: 말해보카-style typed cloze (E01)**, with the R2.3 grader (normalization, typo tolerance, confusable words, wrong-form check, synonym retry, hint ladder). Add E02 and E03 so every English unit has production with typing, building from situations and from errors.
5. **Japanese core: kana first, then sentences.** Kana chart, J01-J04, confusable and minimal-pair sets (C2), kana tiles instead of typing. Main path: C05 word-bank sentences from Korean prompts, C04 particle choice, furigana that fades per item, 한글 발음 while `show_ko_pron` is true, no romaji.
6. **Feedback sheet** with diff, translation, replay, register tag, a link to the grammar note, and "Claude에게 묻기". Never auto-advance after a wrong answer.
7. **Home: "오늘의 학습".** Order: 복습 (due cards), then 영어 (next lesson), then 일본어 (next lesson). Show the minutes goal with one ring per language, and the streak (A6: either language counts; EN/JA calendar marks; automatic freezes; day starts 04:00).
8. **연습 tab:** MVP is 오답 노트 and 단어장 (A9); 듣기 집중 and 말하기 집중 come later.
9. **가이드북 per unit, in Korean:**
   - Japanese grammar with Korean analogies (은/는↔は, 이/가↔が, 을/를↔を, 에↔に/へ).
   - English register and usage notes taken from each expression's memo field.

   Open it from the unit header and from the feedback sheet.
10. **Audio service:** unlock on the "학습 시작" tap; `navigator.audioSession.type = 'playback'`; rates 1.0 / 0.8 / 0.6; replay counter; auto-play only for listening types; check that an `en` and a `ja` voice exist, and show a text-only notice if not.
11. **Speaking:** C07 flashcards, said aloud and self-graded, work offline without speech recognition. Add recognition-based grading only after phone risk 4 passes.
12. **Claude handoff:** three entry points, 묻기 (A4), 롤플레이 (end of unit) and 첨삭 (English writing tasks). Prompts are built from `roleplay_prompt_idea`, `dialogue_scenarios` and the current item. Copy-to-clipboard fallback, save state before leaving, and a "Claude 연습 했어요 (n분)" check-in afterwards.
13. **Content schema additions** (R2.7), so generators can build items automatically:
    - example sentences with target spans and Korean translations
    - accepted answers, near-synonyms, lemma and forms
    - authored distractors where needed
    - Japanese tokens with readings, glosses and particle flags
    - minimal-pair sets
14. **XP as a private effort record** (A5): no leagues, hearts/energy, gems, boosts or paywall.
15. **Data safety:** call `navigator.storage.persist()` at install, weekly JSON export reminder and import, schema versioning, and save after every answer (crash and reload resilience).
16. **Later, in order:**
    1. unit challenge (A1)
    2. JLPT N5/N4 checkpoints (C3)
    3. 대화 읽기 stories (A10)
    4. progress and mastery screen (B2)
    5. 듣기/말하기 집중 sets
    6. kana tracing (J09)
    7. register exercise (E04) and dictation (E05)
    8. optional daily micro-quests and personal records (A8)
17. **Measure learning:** a monthly self-test (English: 20 production items sampled from mastered items; Japanese: a mini N5 checkpoint) shown as a trend line next to XP and minutes.
18. **Review this plan after 2 weeks of real use.** Check the user's accuracy per type, whether reviews feel like too many, and whether audio, keyboard and handoffs work. Adjust caps and the type mix.

### R1. Adoption matrix (feature → MVP / Later / Never)

| # | Feature (seen in) | Decision | Why | English B2→C1 adaptation | Japanese A0 adaptation |
|---|---|---|---|---|---|
| 1 | Linear path with can-do unit headers (Duo) | MVP | Clear "what next"; low decision cost | 3 strands × 12 units; header from `can_do_ko` | Kana module, then 30+ units with an N5/N4 tag |
| 2 | Unit guidebook (Duo; its thin grammar was criticized) | MVP | Explanations missing in Duo | Register and usage notes | Grammar notes with Korean analogies |
| 3 | Few-minute mixed lessons, recognition → production (Duo) | MVP | Fits a 07:30 slot; proven at beginner level | 10-12 items, production-heavy | 12-14 items, recognition first |
| 4 | Re-ask mistakes until correct (both) | MVP | Honest data; mastery | Same | Same |
| 5 | Feedback sheet + explain button (Duo EMA, 말해보카 AI question) | MVP | Core learning moment | Claude prompt with diff and register | Claude prompt with particle/grammar focus |
| 6 | Forgetting-curve review queue (both) | MVP | Long-term retention | FSRS, production cards | FSRS, recognition first |
| 7 | Sentence cloze, typed (말해보카) | MVP | Recall, not recognition | E01 | Tiles/MC variant (C04, C05) |
| 8 | Different example sentence each review (말해보카 complaint) | MVP | Avoids memorizing one sentence | 2-3 examples per item | 2 examples per word |
| 9 | Review and new-item caps (말해보카 complaint) | MVP | Prevents review floods | Default 10 new / 80 reviews | Default 8 new |
| 10 | Characters chart + character exercises (Duo) | MVP | Kana are the gate to everything | n/a | J01-J04, chart that fills in |
| 11 | Furigana; fading 한글 발음; no romaji (Duo criticism, user decision) | MVP | Avoids dependence on crutches | n/a | `<ruby>`, `show_ko_pron` |
| 12 | Streak from 1 lesson, separate from goal (Duo data) | MVP | Habit formation | Either language counts | Same |
| 13 | Streak freeze (Duo) | MVP, earned not bought | Forgiveness without paying | Auto 1 per 7 days, max 2 | Same |
| 14 | Calendar with stars (말해보카) | MVP | Visible consistency | EN mark | JA mark |
| 15 | Daily goal tiers (both) | MVP | Pacing | Minutes + new-item preset | Same |
| 16 | XP (Duo) | MVP, simple | Effort record | +1/+2 per item | Same |
| 17 | Practice tab: mistakes, words (Duo, 말해보카 오답 노트) | MVP | Targeted review | 오답 노트, 단어장 | Same |
| 18 | Tap-to-gloss dictionary (말해보카, Duo hints) | MVP (JA), Later (EN) | Beginners need it | Short gloss + register | Reading, 한자음, gloss |
| 19 | Speaking flashcards (Duo Flashcards) | MVP, self-graded | Speaking recall without speech recognition | Expressions | Words/expressions |
| 20 | Slow audio + replay counter (Duo turtle, 말해보카) | MVP | Listening scaffold | 0.8x / 0.6x | 0.85x default early |
| 21 | AI roleplay / explanations (Duo Max, 말해보카 실전 회화) | MVP as handoff | No API keys | Academic/business scenarios | Travel/daily scenarios |
| 22 | Unit challenge / Legendary (Duo) | Later | Mastery check | Production only, no hints | No 한글 발음 |
| 23 | Checkpoints / tests (JLPT) | Later | User asked for N5/N4 targets | n/a | JLPT item types (C3) |
| 24 | Stories / dialogue reading (Duo) | Later | Comprehension in context | 학회 Q&A, 회의 | Travel dialogues |
| 25 | Kana tracing (Duo) | Later | Shape memory; needs stroke data | n/a | Canvas + stroke data |
| 26 | Vocabulary-size / mastery metric (말해보카, Duo Score) | Later | Motivation, measurable | Per strand + CEFR band | N5/N4 coverage |
| 27 | Per-item "already known" fast path (Duo placement idea) | Later | Saves time at B2 | First-try-correct → Easy | n/a |
| 28 | Daily quests, personal records (Duo) | Later, optional | Light variety | Behaviour-based quests | Same |
| 29 | Speech-recognition grading (Duo, 말해보카 voice mode) | Later, if iOS allows | Unreliable in installed web apps | Lenient matching | Same |
| 30 | Shadowing with recording (말해보카, News1) | Later | Pronunciation | Conference-talk shadowing | Minimal pairs |
| 31 | Timed games: Match Madness, Side Quests (Duo) | Later, optional | Fun, low learning value | Matching only | Kana speed match |
| 32 | Leagues, friends, feed (both) | Never | Single user | - | - |
| 33 | Hearts / energy (Duo) | Never | Punishes mistakes | - | - |
| 34 | Gems, shop, paid streak repair, XP boosts (Duo) | Never | Encourages XP farming | - | - |
| 35 | Paywall, ads, trials (both) | Never | Personal app | - | - |
| 36 | Character / avatar decoration (both) | Never | No learning value | - | - |
| 37 | Live correctness hints while typing (말해보카) | Never | Users asked to turn it off; spoils recall | Grade on 확인 | - |
| 38 | Free-text full translation with a single answer key (Duo) | Never for EN | Rigid; many valid answers at B2 | Cloze, error fix, Claude | Tiles only |
| 39 | Push-notification nagging, widgets (both) | Never (not possible in a PWA) | Platform | Calendar reminder | Same |

### R2. Exercise types to implement

#### R2.1 Overview

| ID | 한국어 UI 이름 / 지시문 | Language & content | Phone input | Auto-generated? | Priority |
|---|---|---|---|---|---|
| C01 | 듣고 뜻 고르기 / "잘 듣고 알맞은 뜻을 고르세요" | EN words/expressions; JA words/expressions | Multiple choice, 4 Korean options | Yes (distractor rules) | MVP |
| C02 | 뜻 보고 고르기 / "'{뜻}'에 알맞은 말을 고르세요" | EN; JA | Multiple choice, 4 target-language options | Yes | MVP |
| C03 | 짝 맞추기 / "짝을 맞춰 보세요" | JA kana↔소리, 단어↔뜻; EN 표현↔뜻, collocation halves | Matching, 5 pairs | Yes | MVP |
| C04 | 빈칸 고르기 / "빈칸에 알맞은 것을 고르세요" | JA particles, conjugations, words; EN prepositions/collocations | Multiple choice, 3-4 options | JA particles yes (closed set); EN needs authored distractors | MVP |
| C05 | 문장 만들기 / "뜻에 맞게 단어를 배열하세요" | JA sentences (main); EN tricky structures | Word-bank tiles | Yes (tokens + distractor tiles); other valid orders authored | MVP (JA), Later (EN) |
| C06 | 듣고 배열하기 / "들리는 대로 배열하세요" | JA; EN fast speech | Tiles + audio | Yes | MVP (JA), Later (EN) |
| C07 | 말하기 카드 / "소리 내어 말한 뒤 카드를 뒤집어 확인하세요" | EN expressions; JA words/expressions | Speak aloud (not recorded), then self-grade with 4 buttons | Yes | MVP |
| C08 | 대화 완성 / "대화에 가장 알맞은 대답을 고르세요" | EN all strands; JA dialogues | Chat-style multiple choice | Needs authored distractors | MVP (EN), Later (JA) |
| C09 | 따라 말하기 / "듣고 따라 말해 보세요" | Both | Record + side-by-side playback, self-check | Yes | Later |
| C10 | Claude와 연습하기 (묻기 / 롤플레이 / 첨삭) | Both | Handoff link + clipboard | Prompt template | MVP |
| E01 | 빈칸 입력 / "빈칸에 들어갈 말을 입력하세요" | EN word deck, expressions | Typing | Yes (example + target span) | MVP |
| E02 | 상황 표현 완성 / "이 상황에서 쓸 표현을 완성하세요" | EN expressions | Typing the first chunk, or tiles | Yes (needs `situation_ko`) | MVP |
| E03 | 어색한 곳 고치기 / "어색한 부분을 눌러 고쳐 보세요" | EN `pitfalls` (✗→✓) | Tap the wrong chunk, then MC or typing | Yes (diff of ✗ and ✓) | MVP |
| E04 | 격식 고르기 / "더 격식 있는 표현을 고르세요" | EN register | Multiple choice, 2-3 options | Needs authored paraphrase groups | Later |
| E05 | 받아쓰기 / "들리는 문장을 그대로 입력하세요" | EN connected speech | Typing | Yes | Later |
| J01 | 새 글자 / "새 글자: あ" | Kana | Tap through | Yes | MVP |
| J02 | 글자 소리 고르기 / "이 글자는 어떤 소리일까요?" | Kana | Multiple choice (한글/romaji text early, audio buttons later) | Yes + confusable sets | MVP |
| J03 | 소리 듣고 글자 고르기 / "들리는 글자를 고르세요" | Kana, minimal pairs | Grid of 4-6 | Yes + minimal-pair sets | MVP |
| J04 | 가나 조각 맞추기 / "가나 조각으로 단어를 만드세요" | Kana words (`practice_words`, vocabulary) | Kana tiles (replaces typing) | Yes | MVP |
| J05 | 읽는 법 고르기 / "밑줄 친 말의 읽는 법을 고르세요" | Kanji words (漢字読み) | Multiple choice, 4 options | Yes (rule-based variations of the reading) | Later |
| J06 | 표기 고르기 / "알맞은 표기를 고르세요" | Kanji/katakana spelling (表記) | Multiple choice, 4 options | Partly (lookalike-kanji list) | Later |
| J07 | ★ 문장 조립 / "★에 들어갈 것을 고르세요" | Grammar (文の組み立て) | Tiles, then multiple choice | Yes | Later |
| J08 | 즉시 응답 / "듣고 알맞은 대답을 고르세요" | Listening (即時応答) | Audio-only multiple choice, 3 options | Authored | Later |
| J09 | 글자 따라 쓰기 / "획순대로 따라 써 보세요" | Kana | Tracing canvas | Yes, with stroke data (licence to check) | Later |

#### R2.2 Grading and UX notes per type
- **C01 듣고 뜻 고르기**
  - UX: audio plays when the item appears, if a tap has already unlocked audio (otherwise a large ▶). The target-language text stays hidden until answered; afterwards show the text, furigana and the full sentence. Turtle button; replays counted.
  - Grading: exact option.
  - Distractors: 3 from the same language and part of speech, drawn from the current and previous 2 units. Exclude items whose Korean gloss overlaps the answer's by more than 50% (likely synonyms) and anything listed in the item's `confusable_with`. Prefer similar length.
- **C02 뜻 보고 고르기**
  - UX: no audio before answering (it would give the answer away); play after answering.
  - Grading and generator: as C01. For Japanese, show options in the item's script with furigana; no 한글 발음 on options after unit 3.
- **C03 짝 맞추기**
  - UX: two columns of 5. A tapped tile highlights; a correct pair greys out with a soft sound; a wrong pair flashes red for 300 ms.
  - Scoring: a mismatch caps both items' rating at Hard; never Again.
  - Kana version: left column audio buttons, right column kana.
- **C04 빈칸 고르기**
  - Japanese particles:
    - The choices are the particles taught so far (は, が, を, に, で, へ, と, も, の, から, まで).
    - The authored `also_ok` list removes particles that are also grammatical in that sentence.
  - English: use authored distractors only. Automatically picked prepositions are often also correct.
  - After answering, show the grammar note link.
- **C05 문장 만들기**
  - UX: a Korean prompt at the top; an answer line in the middle; 6-10 tiles at the bottom (answer tokens plus 2-3 distractors). Tap a tile to move it up, tap again to send it back. Tiles are at least 44 pt tall.
  - Grading: join tokens without spaces (JA) or with spaces (EN). Compare with `answer` and `alt_orders`.
  - Distractors (JA): particle swaps (は↔が, に↔で), a wrong conjugation, a token from another unit sentence. A distractor must never be able to form a valid alternative; check against `alt_orders`.
- **C06 듣고 배열하기**
  - UX: as C05, but the prompt is audio only. Auto-play, turtle button. Text and translation appear after answering.
  - Rating: 3+ replays caps the rating at Hard.
- **C07 말하기 카드**
  - UX: the front shows the Korean meaning (and a context label). The user speaks aloud, then taps "뒤집기". The back shows the answer, plays the audio, and offers 4 buttons: "다시" (Again), "어려움" (Hard), "좋음" (Good), "쉬움" (Easy).
  - Optional later: record before flipping and compare with the audio.
  - Lessons end with 3-5 of these.
- **C08 대화 완성**
  - UX: chat bubbles. The partner's line plays automatically (English listening practice). 3 reply options as bubbles.
  - Distractors: authored, each wrong for a reason (too casual for an email to a professor, rude, off-topic, literal translation). The feedback sheet shows that reason.
- **C09 따라 말하기**
  - Use MediaRecorder for recording; play the model audio then your recording.
  - Self-check: "비슷해요 / 다시 할래요". No automatic score.
- **C10 Claude handoff**
  - Prompt template, with fields filled from the current item:

    ```
    [Lang Master] {언어} 질문
    문제: {prompt}
    내 답: {user_answer}
    정답: {answer}
    단원: {unit.title_ko} / 메모: {note}
    요청: 내 답이 왜 틀렸는지(또는 맞는지), 규칙, 새 예문 3개를 한국어로 설명해줘.
    ```
  - Roleplay prompt: built from `roleplay_prompt_idea`, plus the rule "한 번에 한 턴, 내 수준(B2/A1) 유지, 매 턴 후 짧은 교정, 끝나면 실수 요약".
- **E01 빈칸 입력**
  - UX:
    - The Korean sentence sits on top, with the target span highlighted in green.
    - The English sentence below has an inline input in place of the blank.
    - No blank-length hint by default.
    - A "힌트" button cycles: letter count, then first letter, then "정답 보기".
    - Keyboard attributes: `autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off" enterkeyhint="done"`; Return submits.
  - After answering: play the full sentence and offer a "다른 예문" chip.
  - Grading: R2.3.
- **E02 상황 표현 완성**
  - UX: a situation card (for example "리뷰어가 실험 규모를 지적했을 때, 감사로 답변 시작"). The user types the first 2-5 words of the target expression, which is shown with its tail visible ("___ the reviewer's insightful comment").
  - Grading: R2.3 on the typed chunk; `accept` lists alternatives such as "We thank" and "We are grateful for".
- **E03 어색한 곳 고치기**
  - Step 1: tap the wrong chunk in the ✗ sentence (tiles made from tokens).
  - Step 2: choose the correction (3 options: the ✓ fix plus 2 near-misses), or type it at the higher setting.
  - The feedback shows the pitfall memo in Korean.
  - Generator: token diff between ✗ and ✓.
- **E04 격식 고르기**: the prompt says the situation (예: "지도교수에게 메일"); 2-3 paraphrases with different register tags; exactly one fits.
- **E05 받아쓰기**: sentence-level R2.3 with tolerance per word. Contractions count as equal ("going to" = "gonna" only if `accept` lists it).
- **J01 새 글자**: a large character (at least 120 px), audio when shown, the hint (한글/romaji per setting), a memory aid, and words seen so far that use it. It is never graded.
- **J02 글자 소리 고르기**
  - Options are sounds: text in early lessons, audio buttons from the 3rd kana lesson.
  - Distractors from confusable sets: さ/ち/き, ぬ/め, ね/れ/わ, る/ろ, は/ほ, シ/ツ, ソ/ン, ク/ケ/タ, ウ/ワ/フ.
- **J03 소리 듣고 글자 고르기**: auto-play; a grid of 4-6 options drawn from minimal-pair sets (C2). After answering, play both members of the pair.
- **J04 가나 조각 맞추기**: audio plus the Korean meaning. Tiles are the word's kana plus 2-3 confusable kana. Exact match.
- **J05 읽는 법 고르기**: distractors made by changing the reading (voicing, long vowel, small っ, on vs kun reading); for example がっこう → かっこう, がこう, がっこ.
- **J06 표기 고르기**: options are similar-looking kanji or katakana (シ/ツ, 体/休). Needs a small authored list of lookalikes.
- **J07 ★ 문장 조립**: four chunk tiles; the user orders them, then is asked which chunk falls on ★. Grade the ★ choice (JLPT format); show the full order afterwards.
- **J08 즉시 응답**: one audio prompt and 3 audio answer options, with text hidden. Authored only.
- **J09 글자 따라 쓰기**: canvas with guide strokes and a start arrow. Check stroke count and rough direction; accept generously; rating at most Good.

#### R2.3 English typed-answer grader (spec)
```
normalize(s):
  NFKC; lower-case
  map ’‘`´ -> '   and “” -> "   and –— -> -
  collapse whitespace; trim; strip leading/trailing . , ! ? ; : "
  remove space before punctuation
  if the input contains Hangul -> return KOREAN_INPUT ("영어 키보드로 바꿔 주세요"; not counted as an attempt)

equivalences (applied to both sides before comparing):
  contractions: don't=do not, can't=cannot=can not, won't=will not, I'm=I am, it's=it is|it has,
                they're=they are, we've=we have, I'd=I would|I had, let's=let us
  US/UK spelling: -ize/-ise, -yze/-yse, -or/-our, -er/-re (center/centre), -ling/-ing (modeling/modelling)
  hyphen vs space for compounds (state-of-the-art = state of the art)
  numbers 0-20 as digits or words

grade(user, item):
  if norm(user) in norm(item.accept + item.answer)        -> CORRECT
  if norm(user) in norm(item.near_synonyms)                -> SYNONYM_RETRY
      ("그것도 맞는 표현이지만, 여기서는 다른 단어를 연습 중이에요") no penalty, keep input
  if lemma(user) == item.lemma and user != answer          -> WRONG_FORM
      ("형태가 달라요: 시제/수/품사를 확인하세요")
  token-align user vs answer (Levenshtein over tokens), then for each differing token pair:
      d = DamerauLevenshtein(u, a)
      allowed = 0 if len(a) <= 3, 1 if len(a) <= 7, else 2
      if u is a real word on the confusables list (than/then, form/from, quite/quiet, lose/loose,
         affect/effect, advice/advise, principal/principle, its/it's, accept/except, lead/led,
         weather/whether)                                -> WRONG
      if a missing or extra token is an article (a/an/the) -> WRONG, tag "관사"
      if a missing or extra token is a preposition         -> WRONG, tag "전치사"
  if every difference is within the allowed typo distance:
      first attempt -> NEAR_MISS ("거의 맞았어요"), one free retry
      after retry, still near -> CORRECT_WITH_TYPO (show diff; rating Hard)
  else -> WRONG
```
- Case is ignored. Final punctuation is ignored. Spacing inside words counts as a typo.
- Free sentence translation is not graded. That is what the Claude handoff is for.

#### R2.4 Japanese answer rules
- MVP has no free typing. Every Japanese answer is an option ID, a tile sequence or a kana-tile sequence, so grading is exact.
- Tile sequences:
  - Compare after removing spaces.
  - Accept `alt_orders`.
  - Accept kanji or kana spelling only when listed in `alts` (例: 私/わたし).
- Later, if the iOS Japanese keyboard is allowed:
  - NFKC, then hiragana↔katakana folding for reading fields only.
  - Keep ー, っ and voicing strict.
  - `alts` lists the accepted kanji/kana spellings.

#### R2.5 Turning answers into review ratings
| Outcome | Rating |
|---|---|
| Wrong, revealed answer, or the last hint step used | Again (and asked again in the session) |
| Correct after a near-miss retry, after a first-letter hint, with 3+ audio replays or slowed audio, or a mismatch in matching | Hard |
| Correct on the first try | Good |
| Correct on the first try, fast (< 4 s for multiple choice, < 8 s for typing), and the item has been seen at least twice | Easy (optional setting; default off) |
| Self-graded flashcard (C07) | The button the user taps |

#### R2.6 Lesson templates
- **Kana lesson (5 characters, about 14 items):** J01×5 → J02×3 → J03×3 → C03 (kana↔소리)×1 → J04×2. Mistakes are asked again.
- **Japanese unit lesson (6-8 new words, 12-14 items):** intro cards (word, audio, furigana, 한글 발음 if `show_ko_pron`) → C01×2 → C02×2 → C03×1 → C04 (particles)×2 → C05×3 → C06×1 → C07×3.
- **English unit lesson (5-6 new expressions, 10-12 items):** intro cards (expression, 뜻, register, memo, example + audio) → C02×1 → E02×2 → E01×3 → E03×1 → C08×1 → C07×3. At the unit end, the "Claude 롤플레이" button.
- **English vocabulary deck session (말해보카 style):** each new word gets an intro with its example, then E01. Each review is E01 with the next example sentence; every 3rd review is C01 for listening.
- **Review session (복습):** due cards in a mixed order across both languages. Production cards are E01 (EN) or C07/C05 (JA); recognition cards are C01 or C02. 10-20 items per session.

#### R2.7 Content fields needed for automatic generation
The current validator formats are pipe-delimited strings: "表記|よみ|뜻", "expression | 뜻 | register | 메모", "word | 품사 | 뜻". Those strings cannot drive cloze, tiles or distractors. Add (or generate alongside) item objects like:
```json
{
  "id": "en-a03-x05",
  "text": "We appreciate the reviewer's insightful comment.",
  "ko": "리뷰어의 통찰력 있는 지적에 감사드립니다.",
  "register": "formal",
  "cefr": "B2",
  "lemma": "appreciate",
  "forms": ["appreciates", "appreciated", "appreciating"],
  "examples": [
    {"en": "We appreciate the reviewer's insightful comment.", "ko": "...", "target": "appreciate", "ctx": "리뷰 답변"},
    {"en": "I really appreciate you taking the time to meet.", "ko": "...", "target": "appreciate", "ctx": "메일"},
    {"en": "We'd appreciate any feedback on the draft.", "ko": "...", "target": "appreciate", "ctx": "회의"}
  ],
  "accept": ["appreciate"],
  "near_synonyms": ["value", "are grateful for"],
  "confusable_with": ["apprehend"],
  "situation_ko": "리뷰어의 지적에 감사하며 답변을 시작할 때",
  "distractors": {"c04": ["apologize", "approve"]}
}
```
```json
{
  "id": "ja-u05-s03",
  "ja": "駅はどこですか。",
  "kana": "えきはどこですか。",
  "ko": "역은 어디예요?",
  "ko_pron": "에키와 도코데스카",
  "tokens": [
    {"t": "駅", "r": "えき", "ko": "역"},
    {"t": "は", "ko": "은/는", "particle": true},
    {"t": "どこ", "ko": "어디"},
    {"t": "ですか", "ko": "입니까"}
  ],
  "alt_orders": [],
  "also_ok": {"1": []},
  "min_pairs": []
}
```
- Every English vocabulary item and expression needs at least 2 example sentences (3 for deck words) with Korean translations and a target span.
- Every Japanese word needs 1-2 example sentences built only from kana and kanji already taught. The validator can enforce this the same way it already checks practice words.
- `distractors` are required only for C04 (English), C08, E04 and J08.

## Open risks to test on the real iPhone

Each risk lists the check to run on the user's phone and the plan if it fails.

1. **Audio auto-play and the tap requirement**
   - Check: in the installed app, start a lesson with a tap. Does C01 audio play by itself on each new item after tapping "계속"? Does it still play after the app goes to the background and returns?
   - If not: unlock audio on the "학습 시작" tap (play a silent clip or speak an empty utterance). Show a large ▶ and require one tap per item when auto-play fails.
2. **Silent switch mutes Web Audio**
   - Check: with the ring/silent switch set to silent, do sound effects and audio clips play? Then repeat after setting `navigator.audioSession.type = 'playback'`.
   - If not: use HTMLAudioElement for clips (media elements ignore the switch) and show "무음 모드에서는 소리가 작을 수 있어요".
3. **Text-to-speech voices**
   - Check: run `speechSynthesis.getVoices()` in standalone mode. Is there a ja-JP voice (Kyoko/O-ren) and an en-US or en-GB voice? Do they work in airplane mode? Is 0.8x and 0.6x speech understandable? Does Japanese text speak correctly when no ja voice is listed (WebKit bug 250665)?
   - If not: ask the user to download enhanced voices in iOS Settings; otherwise ship pre-generated audio for key items (size budget) or switch to text-only.
4. **Speech recognition in the installed app**
   - Check: does `webkitSpeechRecognition` exist and return results in standalone mode? Does it need the network? What happens with mixed Korean and English?
   - If not: keep self-graded speaking (C07, C09) and skip automatic speaking grades.
5. **Microphone recording (shadowing)**
   - Check: permission prompts in standalone mode (do they repeat every launch?). After getUserMedia, does playback switch to the earpiece or drop in volume?
   - If not: disable recording and keep shadowing without recording.
6. **Storage persistence and Safari vs installed-app separation**
   - Check: the result of `navigator.storage.persist()` in the installed app. Is progress still there after a phone restart, an iOS update and 10+ days of non-use? Progress made in a Safari tab will not appear in the installed app, which is expected.
   - The 07:30 calendar link opens Safari, not the installed app.
   - Mitigation:
     - Onboarding says "홈 화면 아이콘으로만 여세요".
     - The calendar event text says to open the icon.
     - Weekly JSON export reminder.
     - Import restores everything.
7. **English keyboard behaviour**
   - Check that `autocorrect="off" autocapitalize="none" spellcheck="false"` stops predictive text from fixing or suggesting answers in E01.
   - Check that Smart Punctuation's ’ is normalized.
   - Check that the Korean keyboard is detected ("영어 키보드로 바꿔 주세요").
   - Check that the keyboard does not cover "확인": use visualViewport to keep it visible.
   - Check that Return submits.
8. **Touch ergonomics**
   - Check:
     - no double-tap zoom on tiles (`touch-action: manipulation`)
     - no text selection when long-pressing tiles
     - no rubber-band scrolling in lessons
     - safe areas around the Dynamic Island and home indicator (`viewport-fit=cover`)
     - tiles at least 44 pt
     - quick-scroll gestures do not trigger tiles
9. **No haptics**
   - `navigator.vibrate` is not available in iOS Safari; confirm. Use sound and animation for feedback.
10. **Claude handoff**
    - Check, from the installed app:
      - Does `https://claude.ai/new?q=...` open the Claude app or an in-app browser?
      - Is the prompt prefilled?
      - Does `claude://` work?
      - After coming back, is the lesson state intact, or did the PWA reload?
    - If not: copy the prompt with `navigator.clipboard.writeText` inside the tap handler, open Claude, and show "붙여넣기 하세요". Save the session to IndexedDB after every answer.
11. **Offline start and content updates**
    - Check: in airplane mode, does a cold start from the home-screen icon work? After deploying new content, does the app detect the new service worker and show "새 콘텐츠가 있어요 → 새로고침" without losing progress?
12. **Japanese typography**
    - Check legibility of `<ruby>` furigana at the chosen size (Hiragino) and of confusable kana (シ/ツ, ソ/ン, ぬ/め) at 18-24 pt, in light and dark mode.
13. **Day boundary and timers**
    - Check: studying after midnight counts toward the previous day (04:00 boundary). Lesson timers survive the app being suspended (compute from timestamps, not intervals). Streak and freeze logic is correct across time zones when travelling.
14. **Daily load feels right**
    - After 1-2 weeks, check whether 80 reviews plus 10 + 8 new items fit in 20-30 minutes at 07:30. Adjust the defaults before the review backlog grows; this is 말해보카's main complaint.
