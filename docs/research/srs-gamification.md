# Lang Master: spaced repetition and motivation system (SRS + gamification)

Research date: 2026-12-22. This report covers the scheduling algorithm, how the SRS connects to the lesson path, how exercise results become ratings, review-session design, gamification, and studying two languages at once.

Labels used throughout:
- **[V]** verified. Either I read the primary source, or I reproduced the behaviour by running `ts-fsrs@6.0.1` locally (Node 24.22.1).
- **[S]** my own simulation. The method is described in the Appendix.
- **[I]** my inference or design judgement.

## Summary

1. **Algorithm.** Use **FSRS-7 through `ts-fsrs@6.0.1`** (MIT, about 14 KB gzip) as a static `defineScheduler` preset: retention 0.90, maximum interval 365 d, (re)learning steps `['10m']`, fuzz on, `allowModelOverride: true`, leech threshold 5. Add one Lang Master rule: a lesson-taught item's first review is the next study day.
2. **Why not the alternatives.** SM-2, Leitner and Duolingo's HLR predict recall measurably worse. FSRS-7 has been the library default only since 2026-10-28, so store a compact review log and a model version per card; that keeps a switch to FSRS-6 or personal weights possible by replay.
3. **SRS entry.** An item enters the SRS when its introducing lesson is finished, and the lesson's performance is its first rating. At most one FSRS-logged review per item per study day (relearning cards excepted).
4. **Ratings.** Wrong → Again. Correct with an answer-revealing hint, a typo or a slow answer → Hard. Correct → Good. Easy only from the "이미 알아요" tap. Multiple-choice success counts only while it is the stage-appropriate format; otherwise only failures are logged.
5. **Daily queue.** Japanese block, then English. Each block: relearning → recent mistakes → due items from lowest retrievability, capped by the goal-tier budget; new lessons pause during a backlog. Default 꾸준히 = 9 new items/day (JA 5 + EN 4), about 64 reviews/day (~10 min) by months 4–6 in simulation.
6. **Gamification.** XP per exercise (1–3) + lesson/round bonuses + a +15 "두 언어" bonus; goal tiers 가볍게/꾸준히/열심히/몰입; streak = any qualifying activity per Asia/Seoul day (04:00 rollover), earned protection (hold 2), free effort-based repair, 24 achievements, a Monday report. No paid mechanics, leaderboards or loss-framed messages.
7. **Two languages.** Separate block per language, mixed item types within a block, similar or confusable items kept apart. Use Korean→Japanese and English→katakana transfer, and flag false friends.

## Findings

### 1A. Algorithm choice: FSRS vs SM-2 vs Leitner (vs Duolingo HLR)

**Finding:**

*Benchmark results [V].* The open srs-benchmark uses about 10,000 Anki collections: 349,923,850 evaluated reviews without same-day reviews and 519,296,315 with them.

| Algorithm (no same-day reviews) | Params | Log loss ↓ | RMSE(bins) ↓ | AUC ↑ |
|---|---|---|---|---|
| FSRS-7 (optimized per user) | 34 | 0.3401 | 0.0634 | 0.7167 |
| FSRS-6 (optimized) | 21 | 0.3460 | 0.0653 | 0.7034 |
| FSRS-7 **default parameters** | 0 | 0.3620 | 0.0910 | 0.7029 |
| HLR (Duolingo) | 3 | 0.4694 | 0.1275 | 0.6369 |
| AVG (constant baseline) | 0 | 0.3945 | 0.1034 | 0.4997 |

- **With same-day reviews** the gap widens: FSRS-7 0.3206, FSRS-7 default 0.3399, FSRS-6 0.3842, HLR 0.705.
- The benchmark README says FSRS-7 is "designed to work with fractional interval lengths". It also says FSRS-7 is "the only version that can give realistic predictions of probability of recall for same-day reviews".
- SM-2 and Leitner are not in the current table. Expertium's benchmark page reports that FSRS-6 (recency) has lower log loss than Anki's SM-2 for **99.6% of users**. That page adds the caveat that SM-2 was not designed to predict probabilities.

*Duolingo's HLR paper [V] (Settles & Meeder 2016).*
- Duolingo **originally used Leitner**. HLR cut mean absolute error (MAE) nearly in half (at least 45%).
- Live tests:
  - HLR vs Leitner (6 weeks, about 1 million students): +0.3% any activity, +0.3% lessons, −7.3% practice.
  - HLR without lexeme features vs HLR (3.3 million students): +12.0% any activity, +1.7% lessons, +9.5% practice.
- Per-word difficulty features overfit. Some words "would decay rapidly, regardless of how often they practiced", and students got frustrated.
- HLR's training target was the proportion of correct recalls of a word within one practice session, across several exercises.

*Anki manual [V].*
- Default desired retention is 90%. Above 90% the workload grows quickly, and above 97% it can be overwhelming.
- "Hard" is a passing grade. Pressing Hard when you actually forgot inflates every interval.
- (Re)learning steps of one day or longer are not recommended with FSRS.
- Repeating a card several times in one day does not significantly help long-term memory.

*FSRS-7 maturity [V].*
- `ts-fsrs` 6.0.0 (2026-10-28) introduced FSRS-7 and made it the default.
- An Anki forum thread on 2026-06-05 said FSRS-7 was "in-process": not merged, not released, and with no Anki pull request. I could not confirm whether Anki has shipped it since.

*Fit for this app [I].* Leitner and SM-2 are easy to write, but they give no calibrated recall probability and handle overdue or early reviews crudely. They also cannot be personalised. FSRS supplies retrievability R, which the app needs for queue ordering, backlog triage, workload forecasts and a "memory strength" display.

**Confidence:** high for the benchmark, HLR and Anki-manual facts. Medium for FSRS-7 maturity, which has two months of library history and unconfirmed Anki adoption.

**Sources:**
- https://github.com/open-spaced-repetition/srs-benchmark
- https://expertium.github.io/Benchmark.html
- https://aclanthology.org/P16-1174.pdf
- https://github.com/duolingo/halflife-regression
- https://docs.ankiweb.net/deck-options.html
- https://forums.ankiweb.net/t/when-will-anki-integrate-fsrs-7/69997
- https://github.com/open-spaced-repetition/ts-fsrs/releases

**Recommendation for Lang Master:**
- Use **FSRS-7 (via ts-fsrs 6.0.1)**. Do not hand-roll SM-2 or Leitner.
- Lessen the newness risk in two ways:
  - Persist a compact review log and a model version (`m`) on each card. You can then rebuild every card's memory with `Reschedule.replay()` under a scheduler built on `FSRS6Model` with `FSRS6_DEFAULT_WEIGHTS` (both exported from `ts-fsrs/models/fsrs-6`), or under personal weights.
  - Keep all ts-fsrs calls behind one adapter module, `src/srs/`, so a library change touches only that module.

### 1B. ts-fsrs 6.0.1: package facts, API, defaults, observed behaviour

**Finding:** These come from the npm registry and a local run.

*Package [V]*
- `ts-fsrs` **6.0.1** is the npm `latest` (published 2026-11-22). 6.0.0 came out on 2026-10-28; the v5 line's latest is 5.4.2 (2026-09-01).
- Licence: **MIT**. One dependency: `@open-spaced-repetition/srs-kit@1.0.1` (BSD-3-Clause).
- `engines.node >= 24`, which affects development tooling only. It ships ESM and CJS and declares `sideEffects: false`. Unpacked size is 847,585 B.

*Bundle size [V]*, measured with esbuild 0.25.12 (minified ESM, targets es2020 and safari16):

| Entry | Minified | Gzip |
|---|---|---|
| FSRS-7-only `defineScheduler` with 8 middlewares | 43.7 KB | **13.8 KB** |
| `DefaultScheduler` | 62.2 KB | 16.9 KB |

- `DefaultScheduler` is an **async** factory because it `import()`s the selected model.
- The code uses `Object.hasOwn`, which needs Safari 15.4 or later. That is fine for iOS 16.4+.

*v6 API [V]:*
- `defineScheduler({ model, chrono }).use(...middleware).create({ config })`
- `newCard({ cardId, now })`
- `review({ card, grade, now }) → { card, revlog }`. This does not mutate the input card.
- `preview`, `rollback({ card, revlog })`, `forget({ card, now })`
- `scheduler.model.forgettingCurve(card, elapsedDays)`
- `new Reschedule(scheduler).replay({ history: [{ rating, reviewTime }] }) → { memoryState }`

The v5 API (`fsrs()`, `createEmptyCard`, `repeat`/`next`) is deprecated and pinned to FSRS-6.

*FSRS-7 card fields [V]:* `cardId`, `stability` (slow), `stabilityFast`, `difficulty` (1–10), `state` (0 New, 1 Learning, 2 Review, 3 Relearning), `scheduleStatus` (`new` | `learning` | `review` | `suspended`), `dueAt`, `lastReviewAt`, `reps`, `lapses`, `scheduledDays` (fractional), `learningStep`.

*`DefaultScheduler` defaults [V]*, printed from the live config:
- 34 FSRS-7 weights, `fractionalDays: true`, `desiredRetention: 0.9`, `enableFuzz: false`, `maximumInterval: 36500`.
- `enableShortTerm: true`, `learningSteps: ['1m','10m']`, `relearningSteps: ['10m']`, `graduatingInterval: 1`.
- `allowModelOverride: true` (FSRS-7 only; **a custom `defineScheduler` defaults it to `false`**), `clearStatsOnForget: true`.

*Middleware details [V]:*
- The leech middleware is opt-in. `DEFAULT_LEECH_THRESHOLD = 0` means disabled. When enabled, it sets `scheduleStatus: 'suspended'` at every multiple of the threshold. With threshold 4, the 4th lapse suspended the card.
- Fuzz ranges (`FUZZ_RANGES`) are 2.5–7 days with factor 0.15, 7–20 days with 0.10, and over 20 days with 0.05. Fuzz is reproducible from `cardId` plus the review count.
- If the device clock moves backwards, `review()` with `now < lastReviewAt` **throws** `SRSSchemaError: elapsedDays must be finite and non-negative`.

*FSRS-7 default weights, fuzz off [V]:*
- First rating of a new card: Again → 1 min (Learning), Hard → 14.3 h (Learning), Good → **4.78 d**, Easy → **53.9 d**.
- Good each time on schedule: 4.8 → 26.2 → 92.4 → 293 d.
- Good, Good, Again, then Good each time: 1.2 h → 1.0 → 2.4 → 5.3 → 10.8 → 21 → 40 d. Difficulty jumps from 3.5 to 8.7 after the single lapse.
- Other retention settings:
  - At desired retention 0.85, the first Good is 15.0 d.
  - At 0.95, the first Good is 7 h, and intervals after a lapse sit at about 2 d for several reviews.
- FSRS-6 defaults for comparison: 10 min step → 2 → 11 → 46 → 163 d.

*Early and late reviews are handled natively [V].* Take a card that is due at day 4.8:

| Reviewed at | Retrievability R | Next interval after Good |
|---|---|---|
| Day 1 (early) | 0.937 | 18 d |
| Day 4.8 (on time) | 0.90 | 26.2 d |
| Day 30 (late) | 0.813 | 48 d |

*Weights differ between sources [V].* ts-fsrs 6.0.1's `FSRS7_DEFAULT_WEIGHTS` are not the same as the list in the srs-benchmark README (for example w0 = 0.1104 vs 0.041). Record which weights produced each memory state.

*TypeScript [V].* I compiled the snippet below with TypeScript 5.9.3 in `strict` mode:
- It passes with `skipLibCheck: true` (Vite's default).
- With `skipLibCheck: false` it fails, because ts-fsrs 6.0.1's `.d.mts` refers to the `Temporal` namespace, which TypeScript 5.9 does not ship.
- The step arrays need `as const`; a plain `string[]` does not type-check.

**Confidence:** high (reproduced locally).

**Sources:**
- https://registry.npmjs.org/ts-fsrs
- https://github.com/open-spaced-repetition/ts-fsrs/releases
- https://open-spaced-repetition.github.io/ts-fsrs/guide/scheduler/default-scheduler
- https://open-spaced-repetition.github.io/ts-fsrs/guide/state-transitions
- https://open-spaced-repetition.github.io/ts-fsrs/guide/middleware/built-in
- https://open-spaced-repetition.github.io/ts-fsrs/guide/model/fsrs-7
- https://open-spaced-repetition.github.io/ts-fsrs/guide/migration
- https://open-spaced-repetition.github.io/ts-fsrs/llms-full.txt

**Recommendation for Lang Master:**
- Pin the exact version in `package.json`: `"ts-fsrs": "6.0.1"`. Develop on Node 24.
- Use a **static** custom definition rather than the async `DefaultScheduler`. That keeps things synchronous, leaves no lazily loaded chunk to precache, and adds the leech policy. I ran this exact configuration and it validates:

```ts
// src/srs/scheduler.ts — the only file that imports ts-fsrs scheduling code
import { dateChrono, defineScheduler } from 'ts-fsrs'
import {
  schedulerDesiredRetentionMiddleware, schedulerFuzzingMiddleware, schedulerStatsMiddleware,
  schedulerScheduledDaysMiddleware, schedulerLeechMiddleware, schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware, schedulerMonotonicIntervalMiddleware,
} from 'ts-fsrs/middlewares'
import { FSRS7Model, FSRS7_DEFAULT_WEIGHTS } from 'ts-fsrs/models/fsrs-7'

export const SRS_MODEL = 7
export const WEIGHTS_ID = 'ts-fsrs@6.0.1/fsrs7-default' // store with settings; bump when weights change

const definition = defineScheduler({ model: FSRS7Model, chrono: dateChrono }).use(
  schedulerDesiredRetentionMiddleware,
  schedulerFuzzingMiddleware,
  schedulerStatsMiddleware,
  schedulerScheduledDaysMiddleware,
  schedulerLeechMiddleware,            // register BEFORE learning steps so 'suspended' is applied last
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerMonotonicIntervalMiddleware,
)

const base = {
  weights: FSRS7_DEFAULT_WEIGHTS,
  fractionalDays: true,
  desiredRetention: 0.9,
  enableFuzz: true,
  maximumInterval: 365,
  enableShortTerm: true,
  learningSteps: ['10m'] as const,    // `as const` required: the type is readonly `${number}${'m'|'h'|'d'}`[]
  relearningSteps: ['10m'] as const,
  graduatingInterval: 1,
  allowModelOverride: true,   // FSRS-7 behaviour; custom definitions default to false
  leechThreshold: 5,
  clearStatsOnForget: false,
}

export const scheduler = definition.create({ config: base })
/** Used ONLY for the lesson-end rating of a newly taught item: first review = next study day. */
export const firstReviewScheduler = definition.create({ config: { ...base, maximumInterval: 1 } })
```

| Parameter | Value | Rationale |
|---|---|---|
| desiredRetention | **0.90** for every item kind | FSRS and Anki default [V]. FSRS-7's default weights behave badly at 0.85 (15-day first interval) and 0.95 (post-lapse plateau) [V]. Change it only after personal optimization. |
| maximumInterval | **365 d** | [I] A personal course of 1–2 years: every item comes back at least once a year. In simulation, 365 vs 36,500 made no measurable difference to the load over 180 days [S]. |
| learningSteps / relearningSteps | **`['10m']` / `['10m']`** | The lesson already supplies practice within the session. A short step only matters if the user comes back the same day. Keep steps under one day, per the Anki manual [V]. |
| allowModelOverride | **true** | Matches FSRS-7 `DefaultScheduler`. Must be set explicitly in a custom definition [V]. |
| enableFuzz | **true** | A lesson adds about 5 items at once; fuzz spreads their due dates (2.5–7 d ±15%, and so on) [V]. |
| leechThreshold | **5** | [I] FSRS-7 difficulty saturates after 2–3 lapses (D ≈ 9.6–9.8 [V]), so step in earlier than Anki's 8. |
| clearStatsOnForget | **false** | Keeps lapse history when a leech is reset after re-teaching. |
| First-review cap | **1 day**, lesson-taught items only | [I] The user is a Japanese beginner and the weights are not personalised. FSRS-7 would otherwise wait 4.8–6 days. Cost is about one extra review per item; the path becomes 1 d → 20 d → 67 d → 217 d [V]. Make it a per-language setting. Turn it off for a language if the next-day pass rate stays at 95% or higher for 4 weeks. |

### 1C. Compact card-state storage format (IndexedDB)

**Finding:** [V]
- A packed FSRS-7 card serialises to about **160 bytes of JSON**.
- A card rebuilt from the packed row is accepted by `review()`.
- Replaying stored `(reviewTime, rating)` pairs through `Reschedule.replay` reproduces the live memory state (stability 2.98069 vs 2.98069).
- A review-log tuple is about **50 bytes**. At 100 reviews/day that is about 1.8 MB/year. 3,000 cards take about 0.5 MB.

**Confidence:** high.

**Sources:**
- https://open-spaced-repetition.github.io/ts-fsrs/guide/migration (replay and preserving the schedule)
- Local probe runs; see the Appendix.

**Recommendation for Lang Master:** Use two object stores: `cards`, with one row per item, and an append-only `revlog`. Convert to and from ts-fsrs objects only inside `src/srs/adapter.ts`.

```ts
// store "cards": keyPath "id"; indexes: "due", ["lang","due"], "kind"
export interface CardRow {
  id: string              // = ts-fsrs cardId; stable content id, e.g. "ja.w.u03.007", "en.x.c05.03", "ja.kana.h.ka", "en.c1.s02.11"
  lang: 'en' | 'ja'
  kind: 'kana' | 'kanji' | 'word' | 'expr' | 'c1'   // c1 = English vocab_deck word
  m: 7                    // memory model of s/sf/d (replay if this changes)
  s: number; sf: number; d: number    // stability (slow), stabilityFast, difficulty — 4 decimals
  st: 0 | 1 | 2 | 3       // State: New, Learning, Review, Relearning
  ss: 0 | 1 | 2 | 3       // scheduleStatus: new, learning, review, suspended
  due: number             // dueAt, epoch ms UTC
  lr: number              // lastReviewAt, epoch ms (0 = never)
  sd: number              // scheduledDays (fractional)
  ls: number; r: number; lp: number   // learningStep, reps, lapses
  // Lang Master fields (ts-fsrs never sees these)
  intro: number           // when the introducing lesson was completed
  lastDay?: number        // study-day number of the last FSRS-logged review (once-per-day rule)
  wrongAt?: number        // time of last Again (recent-mistake priority, 오답 노트)
  conf?: string[]         // up to 3 item ids this item was confused with
  hidden?: boolean        // user said "이미 알아요 – 복습 불필요" (EN triage only)
}

// store "revlog": autoIncrement, append-only; enough for replay, optimizer CSV export and analytics
// optimizer CSV columns map directly: review_time=t, card_id=id, review_rating=g, review_duration=rtMs, review_state=st
export type RevRow = [
  id: string, t: number /* epoch ms */, g: 1 | 2 | 3 | 4,
  st: 0 | 1 | 2 | 3,      // card State BEFORE this review (required by the optimizer's review_state column)
  fmt: 'mc' | 'listen' | 'tiles' | 'type' | 'speak' | 'lesson' | 'triage',
  rtMs: number | null,
  flags: number,          // bit0 penalized hint, bit1 near-miss, bit2 incidental, bit3 lesson-end, bit4 self-graded
  ctx: 'L' | 'R' | 'P' | 'C'  // lesson, review, practice, checkpoint
]
```

Adapter rules:
- **pack** turns Dates into epoch ms and rounds floats to 4 decimals. **unpack** reverses it.
- Validate before calling ts-fsrs: it throws on bad memory state.
- Clamp `now = max(Date.now(), lr)`, because a clock that has moved backwards makes `review()` throw [V].
- Keep the ts-fsrs `revlog` object (its pre-review snapshot) in memory only for one-step **Undo** via `rollback()` [V]. Persist only `RevRow`.

### 2. Integration with the lesson path

**Finding:**

*Research on practice within a session [V]:*
- Five or seven retrievals in one session beat one or three in absolute scores. Per unit of time, a single retrieval was most efficient (Nakata 2017).
- Set size matters little once spacing is matched; spacing matters more (Nakata & Webb 2016).
- Long spacing within a session helps both initial learning and relearning, and is more efficient overall despite taking longer (Nakata, Suzuki & He 2023).
- Expanding spacing has a small but significant advantage over equal spacing. The amount of spacing has a much larger effect (Nakata 2015).
- Repeated **testing** after an item is learned has a large effect on delayed recall; repeated restudy has none. Dropping items from testing once first recalled hurts retention (Karpicke & Roediger 2008).
- For long retention, the optimal gap is about 20–40% of the retention interval for a 1-week test, and 5–10% for a 1-year test (Cepeda et al. 2008).

*Anki manual on workload and backlogs [V]:*
- 20 new cards a day leads to "roughly about 200 cards/day" of reviews. That figure comes from the SM-2 era.
- "If you have a backlog… stop introducing new cards until you catch up."
- For a large backlog, use the FSRS sort order "Ascending retrievability".
- A fixed order by deck "makes it easier to guess the answer based on context".

*My simulation [S]* (FSRS-7 defaults, settings from 1B, study every day, model assumed calibrated, 8 s per review):

| New items/day (JA+EN) | Reviews/day, days 1–30 | Days 31–90 | Days 91–180 | Peak |
|---|---|---|---|---|
| 5 | 11 | 22 | 35 | 49 |
| **9 (default 5+4)** | **19** | **41** | **64** | **88** |
| 12 (7+5) | 23 | 52 | 86 | 107 |
| 18 (10+8) | 35 | 79 | 128 | 155 |
| 18 at retention 0.85 | 25 | 54 | 86 | 118 |

- Rule of thumb: about 7 reviews/day for each daily new item by months 4–6.
- Without the next-day cap, the first month dropped only from 35 to 29 reviews/day (18 new/day).

*Leeches in Anki [V].* Anki suspends after 8 lapses and re-warns every 4 after that. Its manual recommends rewording, mnemonics, deleting, or "waiting": suspend one of two confusable items (its example is disappoint vs disappear) until the other is learned.

**Confidence:** high for the cited research and manuals. Medium for the simulation numbers, which assume a calibrated model and unlimited content; real beginner Japanese may lapse more.

**Sources:**
- https://eric.ed.gov/?id=EJ1164199
- https://eric.ed.gov/?id=EJ1113915
- https://eric.ed.gov/?id=EJ1387520
- https://eric.ed.gov/?id=EJ1084789
- https://doi.org/10.1126/science.1152408
- https://doi.org/10.1111/j.1467-9280.2008.02209.x
- https://docs.ankiweb.net/deck-options.html
- https://docs.ankiweb.net/manual/leeches

**Recommendation for Lang Master:**

**(a) When an item enters the SRS**

| Content | Becomes an SRS card when… | First FSRS rating |
|---|---|---|
| JA kana (one card per character; dakuten and yōon are their own cards) | its kana lesson is completed | lesson-end rating via `firstReviewScheduler` |
| JA unit vocab and expressions | the lesson that introduces them is completed. Abandoned lessons create no cards. | same |
| JA kanji (0–5 per unit) | the lesson **after** its carrier word was taught. Kanji are taught inside known words. [I] | same |
| EN unit expressions and vocab | the introducing lesson is completed | same |
| EN `vocab_deck` (C1) words | a 말해보카-style triage of 20 words per set: "알아요 / 애매해요 / 몰라요". "알아요" is checked by one MC question. Verified-known words → `Easy` (about 54–58 days) or `hidden`. The rest enter through a mini-lesson. | Easy, or the lesson-end rating |
| Grammar points, dialogue scenarios, pitfalls | **not cards.** They are practised through lessons, interleaved exercises and AI hand-offs. Pitfalls (✗→✓) appear as "find the unnatural phrase" exercises attached to the expression card. | n/a |

**(b) Lesson-end rating** for each newly taught item. Each new item is retrieved 3–5 times in the lesson, with at least 2 other items in between each time.
- **Again** if its last attempt in the lesson was wrong, or it had 2 or more first-try errors.
- **Hard** if it had exactly 1 first-try error, or a penalised hint was used.
- **Good** otherwise. Never Easy.

**(c) One FSRS review per item per study day.** The first graded encounter of the day counts, whether in a lesson, a review or practice. Later repeats that day are practice only: they earn XP and feed analytics but are not logged to FSRS. Learning and Relearning cards are the exception: they may be logged again once their step is due (for example, the user comes back more than 10 minutes later).

**(d) Daily plan, built at app open and again after each block**

```ts
const today = studyDay(now), dayEnd = nextRollover(now)            // Asia/Seoul, 04:00 rollover (section 5)
for (const lang of settings.langOrder /* default ['ja','en'] */) {
  const due = cards.filter(c => c.lang === lang && !c.hidden && c.ss !== 3 /* suspended */ && c.st !== 0
                    && c.due < dayEnd && (c.lastDay !== today || c.st === 1 || c.st === 3))
  const R = (c: CardRow) => scheduler.model.forgettingCurve(unpack(c), Math.max(0, (now - c.lr) / 864e5))
  const learning = due.filter(c => c.st === 1 || c.st === 3)
  const recent   = due.filter(c => c.st === 2 && c.wrongAt && now - c.wrongAt < 7 * 864e5)
  const rest     = due.filter(c => !learning.includes(c) && !recent.includes(c))
  const byAscR = (xs: CardRow[]) =>                                        // most-forgotten first; R computed once per card
    xs.map(c => [R(c), c] as const).sort((a, b) => a[0] - b[0]).map(([, c]) => c)
  queue[lang] = [...byAscR(learning), ...byAscR(recent), ...byAscR(rest)]  // priority = selection order
}
// Budget: tier review budget (section 5). Each language with due items gets at least 30% of it; the rest
// is split in proportion to due counts. Hard cap 250/day. Items over the budget stay due (FSRS handles lateness).
// Presentation order inside a round is a constrained shuffle (section 4), not the priority order.
```

**(e) Caps per goal tier** (the tier also sets the review budget; numbers come from the simulation peaks):

| Tier | New items/day, JA + EN | Review budget/day |
|---|---|---|
| 가볍게 | 3 + 2 | 50 |
| **꾸준히 (default)** | **5 + 4** | **90** |
| 열심히 | 7 + 5 | 110 |
| 몰입 | 10 + 8 | 160 |

- New items arrive as lessons: a JA lesson introduces about 5 items (or 5 kana) and an EN lesson about 4.
- Beyond the daily cap, a lesson is still allowed after a confirmation ("오늘 새 항목을 더 배우면 3주 뒤 복습이 늘어요"), never blocked silently.
- **New lessons are suggested only** when that language has no backlog (all due items done) and tomorrow's forecast is under 80% of its share of the budget. Otherwise the plan reads "복습 우선".

**(f) Overdue and backlog**
- FSRS-7 already accounts for lateness. A late success earns a bigger stability gain (48 d vs 26 d) [V], so no special penalty logic is needed.
- If due items exceed the budget, switch to "따라잡기 모드":
  - pause new-lesson suggestions;
  - take the most-forgotten items first (ascending R);
  - show an estimate, e.g. "3일이면 따라잡아요", with no shaming copy.
- Offer "미리 복습" before a planned break (section 5): review items that will fall due during the break, early. FSRS accounts for early reviews.

**(g) Recent mistakes**
- `wrongAt` items come first among the day's reviews.
- Every error is re-drilled 3–5 items later and again at the end of the round. These re-drills are practice, not logged.
- An "오답 노트" practice mode lists the last 7 days of errors.

**(h) Leeches**
- At 5, 10, 15… lapses the middleware sets `suspended`. The app then lists the card under "약점 카드".
- The next session offers a short re-teach screen: audio, two example sentences, the Korean hanja reading for kanji words, a contrast with the confused item, an editable mnemonic field, and a "Claude에게 기억법 물어보기" hand-off.
- After re-teaching: `forget()` (stats kept) → lesson-end rating with `firstReviewScheduler`.
- **Confusion pairs:** when a wrong MC choice is another learned item, record the pair. After 2 occurrences, add it to `conf` on both items. Never put the pair in the same round. If either becomes a leech, apply Anki's "waiting" strategy: hide the newer item until the other reaches S ≥ 21 days.

**(i) Checkpoints (JLPT-style N5/N4)** create no cards. A wrong answer whose item maps to a learned card logs **Again** for that card (if not already logged today); correct answers log nothing.

### 3. Mapping exercise outcomes to ratings

**Finding:**
- FSRS ratings assume self-graded recall quality. Hard means "recalled with effort", **not** "forgot". Using Hard for failures inflates intervals (Anki manual) [V].
- In paired-associate L2 learning, **recall formats beat recognition** for productive knowledge of word form. Recognition is preferable when spelling is not required (Nakata 2016, IRAL) [V].
- Harder but successful retrievals produce better retention (retrieval effort hypothesis; Pyc & Rawson 2009) [V].
- Duolingo's HLR scored the proportion correct across all exercise types in a session [V].
- Response latency is a usable memory-strength signal. The adaptive fact-learning model of van Rijn et al. (2009) adjusts each item's decay when observed latency differs from expected latency by more than 0.5 s [V].
- In the Anki-data benchmark, a network that also receives answer time does not beat one without it: LSTM with answer time 0.3332 vs GRU without 0.3328 log loss [V]. [I] Anki users' self-grades already contain effort information. Lang Master's auto-graded answers are almost binary, so response time is one of the few graded signals available.

**Confidence:** high for the principles. Medium for the specific thresholds below, which are [I] and should be tuned with real data after 2–4 weeks.

**Sources:**
- https://docs.ankiweb.net/deck-options.html
- https://doi.org/10.1515/iral-2015-0022
- https://doi.org/10.1016/j.jml.2009.01.004
- https://aclanthology.org/P16-1174.pdf
- https://www.ai.rug.nl/~leendert/pubs/VanRijn-ICCM2009.pdf
- https://github.com/open-spaced-repetition/srs-benchmark

**Recommendation for Lang Master:**

**Stage ladder.** The exercise format is chosen from the card's slow stability S:

| Stage | Condition | Format |
|---|---|---|
| 1 | Learning/Relearning, or S < 4 d | recognition (`recog`) |
| 2 | 4 ≤ S < 21 d | guided recall (`guided`) |
| 3 | S ≥ 21 d | free recall or production (`recall`, `speak`) |

Kana and kanji are recognition targets, so their formats stay recognition-type at every stage, with harder distractors as S grows.

**Rating rules.** Apply them to the day's first logged encounter:

| Outcome | Rating |
|---|---|
| First answer wrong, "모르겠어요", "정답 보기", or no answer within 60 s | **Again**, even if corrected on retry |
| Correct, but a **penalised hint** was used: first letter or kana revealed, 50:50, or 한글 발음 revealed in a unit where `show_ko_pron` is false | **Hard** |
| Correct with a tolerated **near-miss**: English typo (Levenshtein distance 1, word of 5+ letters) or an inflection slip | **Hard** |
| Japanese long vowel, っ, dakuten or particle errors | **Again**. These change meaning and are never treated as typos. |
| Correct but **slow** (see thresholds) | **Hard** |
| Correct | **Good** |
| Explicit "이미 알아요 / 너무 쉬워요" tap (only for New items in triage, or items with S ≥ 21 d) | **Easy**. Never inferred automatically: FSRS-7 Easy on a new card means about 54 days [V]. |
| Success in a format *easier* than the card's stage (for example, MC on a stage-3 expression inside a lesson) | **not logged** (practice only). A *failure* in that format still logs **Again**. |
| Speaking, self-check after hearing the model audio: "정확히 말함 / 머뭇거림·일부 틀림 / 못 말함" | Good / Hard / Again |

These hints are free: replaying or slowing the audio, furigana on a non-target kanji, and the Korean translation of a context sentence.

```ts
const RANK = { recog: 0, guided: 1, recall: 2, speak: 2 } as const
const stageFormat = (c: CardRow) => (c.st === 1 || c.st === 3 || c.s < 4) ? 'recog' : c.s < 21 ? 'guided' : 'recall'

export function toRating(o: Outcome, c: CardRow, slowMs: number): Rating | null {
  if (o.selfGrade) return [Rating.Again, Rating.Hard, Rating.Good][o.selfGrade - 1]
  if (o.gaveUp || !o.correctFirstTry) return Rating.Again
  if (RANK[o.format] < RANK[stageFormat(c)] && c.kind !== 'kana' && c.kind !== 'kanji') return null
  if (o.penalizedHint || o.nearMiss) return Rating.Hard
  if (o.rtMs != null && o.rtMs > slowMs) return Rating.Hard
  return Rating.Good
}
```

**Response-time rules:**
- The timer starts when the prompt is fully shown **and** its audio has finished. It stops at the first submit.
- The timer pauses on `visibilitychange`. If the page was hidden, or RT is over 60 s, set RT to `null` (ignored).
- `slowMs = max(floor, 2 × median RT of the last 100 correct first-try answers of that format × kind)`.
- Starting floors:

| Exercise | Floor |
|---|---|
| Kana recognition | 3 s (automaticity is the goal) |
| MC or listening MC | 6 s |
| Tiles or word bank | 15 s |
| Typing a word | 12 s |
| Typing an expression | 25 s |

- A fast answer never produces Easy.

**Should a multiple-choice success count as a full review?** Only in two cases:
1. While MC is the stage-appropriate format: stage 1 (roughly the first 1–2 reviews), and kana or kanji recognition cards with confusable distractors.
2. Otherwise it is not logged, while an MC *failure* is always logged as Again.

The reasoning: success on a 4-option recognition item is weak evidence of recall (25% or more by chance, and recognition is easier than recall), while failing a recognition item is strong evidence of forgetting [I]. This also keeps FSRS's "Good = recalled" meaning intact.

### 4. Review session design per content type

**Finding:**
- Semantically related items studied together caused **more interference errors**. Spacing helped unrelated items more than related ones (Nakata & Suzuki 2019, SSLA) [V].
- **Interleaving** L2 grammar structures beat blocking on a 1-week delayed test, even though it produced the most errors during training. Learners with lower prior knowledge gained more (Nakata & Suzuki 2019, MLJ) [V].
- Interleaving helps learners tell categories apart, even though massed practice *feels* more effective (Kornell & Bjork 2008) [V].
- Practice testing and distributed practice are rated "high utility"; interleaving "moderate" (Dunlosky et al. 2013) [V].
- Japanese learners recalled the forms of English–Japanese cognates (loanwords) more easily than non-cognates, but found them *harder to use* shortly after learning (Rogers, Webb & Nakata 2015) [V].
- 말해보카 states that it places the learner after a 20-question level test and re-asks items "at the optimal time" following forgetting-curve theory. It also lists 46,000 example sentences and a speaking mode [V].
- WaniKani spaces kanji items at 4 h → 8 h → 1 d → 2 d → 1 w → 2 w → 1 mo → 4 mo → burned [V]. [I] That fixed ladder is coarser than FSRS, but it confirms that recognition-only kanji practice is a viable product design.

**Confidence:** high for the research. Medium for the per-type designs [I].

**Sources:**
- https://eric.ed.gov/?id=EJ1221509
- https://eric.ed.gov/?id=EJ1225042
- https://doi.org/10.1111/j.1467-9280.2008.02127.x
- https://doi.org/10.1177/1529100612453266
- https://eric.ed.gov/?id=EJ1048502
- https://apps.apple.com/kr/app/id1460766549
- https://knowledge.wanikani.com/wanikani/srs-stages/

**Recommendation for Lang Master:**

| Content | Target skill | Stage 1 (recognition) | Stage 2 (guided recall) | Stage 3 (free recall/production) | Notes |
|---|---|---|---|---|---|
| **Kana** | Fast reading; sound → kana | kana → sound (MC of 4 audio/romaji options; 한글 options only in early units) | audio → pick the kana from a *confusable* set (ぬ/め, ね/れ/わ, シ/ツ, ソ/ン); build a 2–3-mora word from kana tiles | timed reading of practice words that contain the kana (read → meaning MC, or say it) | Slow floor 3 s. Kana also gets implicit practice in every JA exercise. |
| **Kanji** (N5/N4) | Recognition only: reading and meaning inside known words | kanji word → reading MC | reading MC with near-miss distractors (on/kun mix-ups, long vowels) plus a meaning check | type the reading in kana (romaji→kana via WanaKana 5.3.1, MIT) | Show the curriculum's 한자음 (훈 음) as a mnemonic. No handwriting. |
| **JA words and expressions** | Listening and reading → meaning; meaning → speaking | audio + kana → Korean meaning MC; Korean → choose the Japanese | listen → build from tiles; dialogue cloze with tiles | Korean prompt → say it (self-check) or type it (romaji→kana); dictation | 한글 발음 shown only where `show_ko_pron` is true; elsewhere it is tap-to-reveal, a penalised hint. |
| **EN C1 words** (vocab_deck) | Precise meaning and collocation | word in an academic sentence → Korean meaning or definition MC (near-synonym distractors) | cloze with collocation options; first-letter cloze | type the word into a sentence (accept inflections) | Optional "내 문장 만들기 → Claude 첨삭" hand-off, not graded. |
| **EN expressions** (conversation / academic / business) | Production with the right register | situation → most natural expression (distractors: too formal, too casual, Konglish calque from `pitfalls`) | build the line in a dialogue from a word bank | type the key words (cloze) or say it (self-check) | Add "register check" items and "find the unnatural phrase" items from pitfalls. |

**Session structure [I]:**
- **Round** = 12 items, about 2 minutes, with a progress bar. The round ends with a re-drill of its errors and a summary showing XP, items, memory-strength changes and tomorrow's forecast.
- **Daily default (꾸준히)**, about 15 minutes in total:
  - JA block: 1–3 review rounds plus 1 lesson.
  - EN block: 1–3 review rounds plus 1 lesson.
- **Minimum day ("5분 모드")**: one 12-item review round in each language.
- **Mixing within a language block:**
  - interleave item kinds (word, expression, kanji, kana) and units;
  - never place two items with the same semantic tag or a confusion pair next to each other;
  - never show the same item twice in a row;
  - re-drill errors after 3–5 other items.
- **Never mix languages within a round** (section 6).

### 5. Gamification for one user learning two languages

**Finding:**

*Duolingo's streak changes (2020) [V].*
- The streak used to require meeting the daily XP goal. Letting **any single lesson** extend it raised day-14 retention by 3.3%, daily active learners by 1%, and the share of learners on a streak by 10.5% (19% among new learners).
- Learners on the "Intense" goal were the *least* likely to keep a streak.
- A year later, learners on 7+ day streaks had risen by more than 40%.

*Duolingo's streak freeze (2022) [V].*
- Allowing **2** equipped freezes raised daily active learners by 0.38% "without encouraging learners to take more days off".
- A milestone animation raised day-7 retention of new learners by 1.7%.
- Learners with 7+ day streaks were 3.6 times more likely to finish a course. That figure is correlational.

*Broken streaks (Silverman & Barasch 2023, 7 studies) [V].* Highlighting an intact streak raises later engagement compared with highlighting a broken one. The effect is **stronger when people blame themselves** for the break, and **weaker when the streak can be repaired**.

*Emergency reserves (Sharif & Shu 2017, 2021) [V].* Goals with explicit "emergency reserves" (slack that costs something to use) are preferred and lead to **more persistence after a failure**, partly because people try to avoid using the reserve.

*Habit formation (Lally et al. 2010) [V].*
- Reaching 95% of maximum automaticity took 18–254 days.
- **"Missing one opportunity… did not materially affect the habit formation process."**
- "With repetition of a behaviour in a consistent context, automaticity increases following an asymptotic curve."

*Rewards (Deci, Koestner & Ryan 1999, meta-analysis of 128 studies) [V].* Expected tangible rewards undermine free-choice intrinsic motivation (d = −0.40 to −0.28). **Positive feedback enhances** it (d = 0.33 for behaviour, 0.31 for interest).

*Fresh starts (Dai, Milkman & Riis 2014) [V].* Goal-directed behaviour rises after temporal landmarks such as a new week.

*Gamification misuse (Hadi Mogavi et al. 2022) [V].* A content analysis of nine years of Duolingo forum data, plus interviews with 15 users, describes users who "become too fixated on gamification and get distracted from learning". The most common reasons were competitiveness, overindulgence in playfulness, and herding.

*Paid streak repair [V].* Duolingo's paid streak repair is listed in deceptive.design's "Hall of Shame".

**Confidence:** high for the cited findings. Medium for the specific numbers in the design below [I], which should be calibrated after one week of real use.

**Sources:**
- https://blog.duolingo.com/improving-the-streak
- https://blog.duolingo.com/how-duolingo-streak-builds-habit
- https://doi.org/10.1093/jcr/ucac029
- https://doi.org/10.1509/jmr.15.0231
- https://doi.org/10.1016/j.obhdp.2019.01.004
- https://doi.org/10.1002/ejsp.674
- https://doi.org/10.1037/0033-2909.125.6.627
- https://doi.org/10.1287/mnsc.2014.1901
- https://arxiv.org/abs/2203.16175
- https://www.deceptive.design/articles/when-a-user-uses-duolingo-on-a-series-of-consecutive-days-this-is-called-a-streak-if-users-miss-a-day-they-can-pay-to-repair-it

**Recommendation for Lang Master:**

**XP formula.** XP is never deducted; there are no hearts or energy.

| Event | XP |
|---|---|
| Exercise correct on the first try: recognition / guided / production or speaking | 1 / 2 / 3 |
| Re-drill correct after an error | 1 |
| Wrong | 0 |
| Lesson completed | +10 |
| Perfect lesson (all first tries correct) | +5 |
| Review round completed (12 items, or all due items if fewer) | +5. There is deliberately **no "perfect review" bonus**: FSRS aims for about 10% failures, and the UI should say so. |
| **두 언어 보너스** (at least one qualifying activity in each language today) | +15, once a day |
| Checkpoint (JLPT-style) completed / passed (80% or more) | +20 / +30 |
| AI practice hand-off marked done (roleplay, correction) | +10, at most 2 a day (honour system) |

[I] This works out to roughly 8–15 XP per minute. A typical 꾸준히 day is about 125 XP in month 1 and about 240 XP by months 4–6, as the review load grows.

**Daily goal tiers.** These are separate from the streak (Duolingo 2020):

| Tier | Daily XP goal | Approx. minutes | New items/day | Review budget |
|---|---|---|---|---|
| 가볍게 | 60 | 5–7 | 5 | 50 |
| **꾸준히 (default)** | **120** | **12–15** | **9** | **90** |
| 열심히 | 180 | 18–22 | 12 | 110 |
| 몰입 | 280 | 28–35 | 18 | 160 |

When the goal is met, show a stopping cue: "오늘 목표 달성! 여기서 마무리해도 좋아요". Further study is optional and never starts automatically.

**Study day and streak rules:**
- **Study day** = the Asia/Seoul calendar date, rolling over at **04:00**.
  - Asia/Seoul is UTC+9 with no daylight saving time. Asia/Tokyo is the same offset, so trips to Japan change nothing.
  - `studyDay(t) = floor((t + 9h − 4h) / 1d)`; `nextRollover(t) = (studyDay(t) + 1)·1d − 5h`. Times are epoch ms UTC.
  - A setting can switch to the device time zone for long trips. Streak logic compares only consecutive day numbers.
- **What counts as a day:** completing at least one lesson, **or** one review round (12 items, or all due if fewer), **or** a checkpoint, in **either** language. The daily goal is *not* required.
- **Streak** +1 on the first qualifying activity of the day. Always show best streak, **total study days**, and the "최근 30일 중 N일" consistency ratio, so a break never erases visible progress.
- **연속 보호권 (streak freeze):**
  - Start with 1.
  - Earn 1 for each Monday–Sunday week with at least 5 study days. Hold at most 2.
  - It is used automatically for a missed day; the streak is kept but does not grow.
  - It is *earned by effort*, never bought.
- **복구 미션 (repair):**
  - If the streak broke within the last 2 days, completing 2 review rounds and 1 lesson in one day restores it.
  - Allowed at most once every 30 days. Free.
  - The research found that repairability reduces the drop-off after a break.
- **쉬어가기 기간 (vacation):** set in advance, 1–7 days, at most twice per quarter. The streak is frozen. The app offers "미리 복습" before the break and a catch-up plan after it.

**Both languages:** one main streak only, to avoid doubling loss aversion. Show two daily check marks (🇺🇸/🇯🇵 style icons) and a weekly counter, "이번 주 두 언어 학습일 5/7". Reward with the +15 bonus and achievements, never with penalties.

**Levels.** Reaching level *n* takes a total of 50·n·(n−1) XP: L10 = 4,500, L20 = 19,000, L30 = 43,500, L50 = 122,500. At about 150 XP/day, L10 takes about a month and L30 about 10 months.

| Levels | Title |
|---|---|
| 1–4 | 새싹 학습자 |
| 5–9 | 꾸준한 학습자 |
| 10–14 | 여행 회화러 |
| 15–19 | 현지 생활자 |
| 20–24 | 토론 참가자 |
| 25–29 | 학회 발표자 |
| 30–34 | 국제 협업자 |
| 35–39 | 이중언어 연구자 |
| 40–44 | 언어 탐험가 |
| 45–50 | 랭 마스터 |

Alongside the level, show *competence* indicators: "장기 기억 항목" (S ≥ 21 d), "JLPT N5 커버리지 %", and expression mastery per EN strand. These are informational feedback, in line with Deci et al.

**Achievements (24).** All are permanent once earned and none can be lost.

| # | Name | Unlock condition |
|---|---|---|
| 1 | 첫걸음 | Complete the first lesson (any language) |
| 2 | 두 언어의 아침 | First study day with both languages |
| 3 | 히라가나 정복 | All 46 basic hiragana cards in Review with S ≥ 7 d |
| 4 | 가타카나 정복 | All 46 basic katakana cards in Review with S ≥ 7 d |
| 5 | 첫 한자 10 | 10 kanji cards with S ≥ 7 d |
| 6 | 일주일의 약속 | 7-day streak |
| 7 | 한 달의 습관 | 30-day streak |
| 8 | 누적 100일 | 100 total study days (need not be consecutive) |
| 9 | 완벽한 듀얼 주간 | Both languages on all 7 days of one Monday–Sunday week |
| 10 | 장기 기억 100 | 100 items with S ≥ 21 d |
| 11 | 장기 기억 500 | 500 items with S ≥ 21 d |
| 12 | 복습 1,000 | 1,000 FSRS-logged reviews |
| 13 | 실수 환영 | Get 50 previously missed items right in 오답 노트 |
| 14 | 약점 극복 | A former leech reaches S ≥ 21 d after re-teaching |
| 15 | N5 첫 관문 | First JLPT N5 checkpoint passed (80% or more) |
| 16 | N5 완주 | All N5 checkpoints passed |
| 17 | N4 도전자 | First N4 checkpoint passed |
| 18 | 스몰토크 장인 | All 12 EN conversation units completed |
| 19 | 리뷰어의 언어 | All 12 EN academic units completed |
| 20 | 회의실의 프로 | All 12 EN business units completed |
| 21 | 말문 트임 | 50 speaking exercises completed (EN + JA) |
| 22 | Claude와 첫 대화 | First AI roleplay or correction hand-off marked done |
| 23 | 다시 돌아온 학습자 | Come back after 3+ days away and finish a session (shame-free return) |
| 24 | 균형 잡힌 페이스 | 4 consecutive weeks ending with zero review backlog (rewards a sustainable pace, not volume) |

**주간 리포트 (weekly report).** Shown at the first app open after Monday 04:00, to use the fresh-start effect. Contents:
- study days per language and both-language days;
- XP and minutes;
- new items per language and reviews done;
- **true retention** (passes on scheduled Review-state cards) per language against the 90% target;
- change in long-term-memory items, plus new leeches and rescued leeches;
- the 7-day due forecast;
- one suggestion, for example:
  - retention below 85% for 2 weeks → "새 항목 줄이기";
  - load above budget → "다음 주 꾸준히 단계 추천";
- an optional "Claude에게 주간 피드백 받기" hand-off, prefilled with these stats and the 10 weakest items.

**Anti-manipulation checklist.** Each is a hard rule:
- no purchases, gems or currency;
- no leaderboards, leagues or bots;
- no random or loot rewards and no timed XP multipliers ("double XP for 15 min");
- no streak wagers;
- no hearts, energy or other limits on practice;
- no loss-framed or guilt copy. The 07:30 calendar reminder text stays neutral: "Lang Master · 오늘의 학습 15분";
- no confirmshaming opt-outs;
- no auto-continue after the goal is met;
- never hide true retention or backlog;
- freezes and repair are free and earned by effort.

### 6. Studying English and Japanese in the same daily session

**Finding:**

*Cross-linguistic influence in third-language (L3) learning [V].*
- "L2 status factor": learners starting an L3 tend to draw on a previously learned foreign language rather than the L1.
- The Typological Primacy Model says the transfer source is whichever language is overall structurally closest to the L3 (Rothman 2015).
- A systematic review finds more L2 than L1 influence, and more often facilitative than harmful.
- A 2024 review (Otwinowska) notes that L3 *vocabulary* evidence is thin and mixed. Higher L2 proficiency strengthens cognate effects.

*Other relevant findings [V].*
- Bilinguals learned novel, phonologically unfamiliar words better than monolinguals (Kaushanskaya & Marian 2009). This favours a strong English user starting Japanese.
- Switching between languages has a cost, which is larger when switching *into* the dominant language (Meuter & Allport 1999).
- Semantic relatedness increases interference errors (Nakata & Suzuki 2019).
- Korean learners of Japanese recognise spoken kanji words faster when the Sino-Korean and Japanese pronunciations are similar, and slower when they differ (Yanamoto & Matsumi 2016).
- Loanword cognates are easier to recall but harder to use at first (Rogers, Webb & Nakata 2015).

*Application to this learner [I].*
- Korean is typologically close to Japanese (SOV word order, particles, Sino-vocabulary). It is likely the main transfer source for Japanese grammar and kanji words, mostly helpful.
- Negative transfer shows up in particle choice: 友達**に**会う vs 친구**를** 만나다, 電車**に**乗る vs 전철**을** 타다.
- It also shows up in false friends: 勉強 means "study", while Korean 면강 means "to force".
- English mainly affects katakana loanwords. Meaning transfers; pronunciation does not (コーヒー vs "coffee").
- The two curricula barely overlap: English is C1, academic and business; Japanese is N5 basics. So competition between translation equivalents (Korean cue → English vs Japanese answer) is limited, but it should not be provoked back-to-back.

**Confidence:** medium. The research is about L3 learners and lab switching tasks, not this exact two-language daily routine. The recommendations are inferences from it.

**Sources:**
- https://journals.sagepub.com/doi/10.1177/02676583231176371
- https://cambridge.org/core/journals/bilingualism-language-and-cognition/article/linguistic-and-cognitive-motivations-for-the-typological-primacy-model-tpm-of-third-language-l3-transfer-timing-of-acquisition-and-proficiency-considered/56606CE09ED7FEA6DA3F2437C6D31B94
- https://ora.ox.ac.uk/objects/uuid:4c8f9356-2a99-409e-a349-5dcc7fc6ffde/files/dd217qp93c
- https://doi.org/10.3758/PBR.16.4.705
- https://doi.org/10.1006/jmla.1998.2602
- https://eric.ed.gov/?id=EJ1221509
- https://www.jstage.jst.go.jp/article/sis/15/0/15_21/_article/-char/en
- https://eric.ed.gov/?id=EJ1048502

**Recommendation for Lang Master:**
1. **Separate the languages, mix within each.**
   - Each language gets its own block, with one switch per session; never alternate languages item by item.
   - Within a block, interleave item kinds and topics.
   - Cross-language interleaving gives no discrimination benefit (the scripts already tell the languages apart) and adds switching cost.
2. **Order: Japanese first by default.** It is new and effortful, so do it while fresh in the 07:30 session. English (production) comes second. A setting can swap the order or alternate it daily.
3. **Block lengths at 꾸준히:**

   | Block | Time | Contents |
   |---|---|---|
   | JA | 7–9 min | reviews, then lesson |
   | EN | 5–7 min | reviews, then lesson |

   Total about 15 minutes. Insert a 2-second "language switch" interstitial between blocks.
4. **Use consistent language cues** [I], so each switch is clearly signalled: a theme colour per language (for example EN blue, JA red), a header flag, a voice gender or speed, and the target-language UI phrase on the block title.
5. **Avoid creating interference.**
   - Never present Korean→English and Korean→Japanese production prompts for the same concept in one session.
   - Content tags (semantic field, confusable form) drive the spacing rules in section 4.
6. **Use transfer deliberately.**
   - Show hanja readings for kanji words.
   - Show the English source for gairaigo, with a pronunciation warning.
   - Add a "한국어와 달라요" note for particle and false-friend items. These are good leech-prevention content.
7. **Anchor the habit** to the fixed 07:30 context. Treat a missed day as harmless (Lally): show the freeze message, never a reset alarm.

## Recommendations (prioritized)

1. **Install and wrap ts-fsrs:** `"ts-fsrs": "6.0.1"` (exact pin). Keep `skipLibCheck: true` in `tsconfig`. Implement `src/srs/scheduler.ts` from 1B and `src/srs/adapter.ts` (pack, unpack, validation, clock clamp). The rest of the app never imports ts-fsrs directly. Add unit tests that assert the intervals in 1B (for example New + Good via `firstReviewScheduler` = 1 day), so a future library bump cannot change scheduling silently.
2. **Persist `CardRow` and `RevRow` (1C) in IndexedDB** with model and weights versions. Add JSON **export/import backup** from day one: it protects against iOS eviction and enables replay and optimisation later.
3. **Lesson → SRS entry** (2a) and the **lesson-end rating** (2b), using `firstReviewScheduler` for the next-day first review. Keep it as a per-language setting.
4. **`toRating()` and the once-per-day logging rule** (2c and 3): RT capture with visibility pause, per-format median thresholds, near-miss rules (strict for Japanese phonemic errors), no automatic Easy, and recognition-success suppression above stage 1.
5. **Stage ladder and per-type exercise generators** (sections 3 and 4), with confusable distractor sets for kana and kanji and Konglish or register distractors from EN `pitfalls`.
6. **Daily plan builder** (2d–2g): language blocks (JA→EN), priority order (learning → recent mistakes → ascending R), tier budgets, new-lesson suggestion rules, catch-up mode, 오답 노트, Undo via `rollback()`.
7. **Leech pipeline** (2h): threshold 5 → 약점 카드 re-teach → `forget()` → lesson-end rating; record confusion pairs and space them apart.
8. **Study-day module** (Asia/Seoul, 04:00 rollover), **streak / freeze / repair / vacation** rules, and the both-language indicator (section 5).
9. **XP, tiers, levels and the 24 achievements** exactly as tabled. Put the numbers in one config file so they can be retuned.
10. **주간 리포트** with true retention per language against 90%, and a 7-day forecast and suggestion.
11. **Calibrate after 2–4 weeks of real use:**
    - minutes per XP, and the actual seconds per review;
    - next-day pass rate (turn the cap off at 95% or above);
    - true retention (if below 85%, cut new items first).
12. **Optional personalisation after at least 1,000 logged reviews per language:**
    - Export the review log as CSV with the columns `review_time,card_id,review_rating,review_duration,review_state`. These map 1:1 to `RevRow` (1C). Export only FSRS-logged rows.
    - In a Claude Code session, run `@open-spaced-repetition/binding` (beta API) on Node:
      - `convertCsvToFsrsItems(new TextEncoder().encode(csv), 4, 'Asia/Seoul', 'FSRS-7')`;
      - then `computeParameters(items, { enableShortTerm: true, modelVersion: 'FSRS-7' })`;
      - then `evaluateWithTimeSeriesSplits`.
    - Ship new weights per language **only if** held-out log loss improves. Apply each card's rebuilt `memoryState` from `Reschedule.replay` and keep its existing `dueAt`, the docs' "replay memory and preserve the schedule" pattern.
    - A browser-Worker build exists (`@open-spaced-repetition/binding-wasm32-wasip1`), but it adds weight and the API is beta.
13. **Fallback plan:** if FSRS-7 misbehaves (for example, intervals feel far too long, or a library bug), switch to `FSRS6Model` with `FSRS6_DEFAULT_WEIGHTS` and replay all cards from `revlog`. The adapter and log make this a one-file change.

## Open risks to test on the real iPhone

1. **Storage isolation and eviction.**
   - Home Screen web apps have historically **not shared storage with Safari** (https://bugs.webkit.org/show_bug.cgi?id=181849; current status unverified). Progress made in a Safari tab will not appear in the installed app. Install first, then start studying.
   - Request `navigator.storage.persist()` from the standalone app and show `persisted()`. On iOS 17 and later, WebKit grants it based on heuristics, including whether the site runs as a Home Screen web app (https://webkit.org/blog/14403/updates-to-storage-policy/).
   - WebKit says Home Screen apps keep their own 7-day ITP counter, reset by actual use (https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/). Still verify this on the device.
   - Leave the app unused for 7+ days, and fill the device storage, to confirm nothing is evicted.
   - Test that export and import of the JSON backup works through the share sheet or a download.
2. **Clock and time zone.**
   - Test the 03:59 → 04:00 rollover, airplane mode, and a manual clock moved backwards. ts-fsrs **throws** if `now < lastReviewAt` [V], so the clamp must work.
   - Test switching the device to a US time zone during a conference trip. Streak and plan must neither skip nor double-count a day.
3. **Fractional due times.** Confirm that items due later today (for example 07:45 or 15:00) appear in the 07:30 session (`due < nextRollover`), and that the forecast and due counts match.
4. **Offline and service-worker updates.** If `DefaultScheduler` is ever used, its lazily loaded model chunk must be precached. With the static definition, check a cold start in airplane mode right after an app update.
5. **Performance.** Building the plan computes FSRS-7 retrievability for about 3,000 cards. Measure on the device; target under 50 ms. Also check that IndexedDB writes stay under about 20 ms per answer, so answers never feel laggy.
6. **Response-time accuracy.** Check that the timer starts after TTS audio ends (`onend`) and that `visibilitychange` pauses it. Watch for first-utterance TTS latency inflating RT.
7. **Speech.**
   - Web Speech recognition has been unreliable or unavailable in **standalone** Home Screen apps (https://bugs.webkit.org/show_bug.cgi?id=225298, https://bugs.webkit.org/show_bug.cgi?id=321436). Default to recording plus self-check, and treat recognition as a progressive enhancement.
   - Test microphone permission prompts in standalone mode, `MediaRecorder` playback, and the ring/silent switch muting Web Audio vs `<audio>`.
8. **Japanese TTS voices** (ja-JP) offline: their availability and quality, and that English and Japanese voices switch correctly between blocks.
9. **Text input.**
   - Turn off iOS autocorrect, autocapitalize and smart punctuation (`’` vs `'`) in answer fields, and also normalise answers.
   - Romaji→kana typing with WanaKana, and the Japanese keyboard (kana mode) if the user installs it.
10. **Badging.** `navigator.setAppBadge` works only for Home Screen apps and only after **notification permission** is granted (iOS 16.4+; https://webkit.org/blog/14112/badging-for-home-screen-web-apps/). Without push it can update only while the app runs, so a "due count" badge may be stale. Decide whether it is worth asking for the permission.
11. **Habit loop.** Check that the 07:30 Google Calendar alert leads quickly to the Home Screen icon. Calendar links open Safari, not the standalone app, so the alert text should just say to open the app.
12. **Haptics.** `navigator.vibrate` is not available on iOS. Design feedback around animation and sound only.

## Appendix: how facts were verified, and the simulation method

**Verification.**
- `npm install --ignore-scripts ts-fsrs@6.0.1` went into an isolated scratch directory, with nothing added to the project. Probe scripts printed the default config, the preview intervals for every rating, early and late reviews, leech suspension, `rollback`, `forget`, the backward-clock error, a compact pack/unpack roundtrip and a `Reschedule.replay` comparison.
- Bundle sizes were measured with esbuild 0.25.12 (minified ESM, es2020/safari16, gzip -9).
- The scheduler snippet was type-checked with TypeScript 5.9.3 (`strict`, `moduleResolution: Bundler`).

**Simulation.**
- 180 days, one session per day at 07:30 KST. Every item due before the next 04:00 rollover is reviewed, at about 8 s per item.
- New items arrive through lessons. Lesson-end rating: 90% Good, 10% Hard. The first review is capped at 1 day.
- Recall is drawn with probability equal to the model's own R, so the model is assumed perfectly calibrated. A recalled item is rated Good 85% of the time and Hard 15%; a forgotten item is rated Again.
- Settings: FSRS-7 default weights, retention 0.90, maximum interval 365, fuzz on, steps `['10m']`.
- Limits: no finite content pool, no skipped days, and the user is assumed to match the default weights. Real beginner-Japanese retention may be lower, which would raise the review load.
