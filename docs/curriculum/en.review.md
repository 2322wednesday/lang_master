# English curriculum review: en.draft.json → en.json

Review date: 2026-12-22. Reviewer role: a native English speaker with an engineering PhD and industry background who coaches Korean researchers and professionals.

- Input: `docs/curriculum/en.draft.json` (left untouched)
- Output: `docs/curriculum/en.json`
- Validator: `node scripts/validate-curriculum.mjs en docs/curriculum/en.json`
  ```
  EN summary: 6 sections, 36 units ({"conversation":12,"academic":12,"business":12}), 432 expressions, 322 unit vocab, deck 20 sets / 400 words
  0 error(s), 0 warning(s)
  ```
- Size is unchanged: 36 units (12/12/12), 12 expressions per unit, 8–10 vocabulary items per unit, 2–4 pitfalls per unit, 20 deck sets × 20 words. Every edit swapped an item in place, so nothing was dropped.
- 84 items changed in total:
  - expressions: 14 replaced, 22 more with notes, Korean glosses or registers corrected
  - unit vocabulary: 8 replaced, 3 meanings corrected
  - pitfalls: 4 replaced, 10 revised
  - pronunciation notes: 4
  - deck: 17 words
  - root text: 2 passages

Overall verdict: the draft was strong. It was natural and current, its notes were accurate, and its academic strand was unusually realistic. The fixes below are mostly about level (items a B2 learner already knows), a few dated or slightly off phrasings, a few inaccurate notes, one inaccurate pitfall, near-duplicates the validator cannot see, and a deck set that did not deliver its stated theme.

Notation: `c04 E0` means unit en-c04, expressions[0]. V = vocabulary, P = pitfalls, PRON = pronunciation_focus_ko.

---

## 1. Naturalness and currency (expressions replaced)

| Where | Draft | Now | Why |
|---|---|---|---|
| c08 E10 | I kid you not. | I'm not even kidding. | "I kid you not" is jokey and a bit dated. The new phrase is what people say in 2026. The note keeps the old one for recognition. PRON was updated to match. |
| c11 E5 | I wouldn't say that... | I wouldn't go that far. | The fixed chunk that means "~라고까지는 못 하겠어" is *go that far*. The *I wouldn't say...* pattern stays in the note as an extension. |
| a10 E2 | What brings you to this poster? | How familiar are you with...? | "What brings you to" fits places and events, not posters. The real job at a poster is to gauge the visitor's background before choosing how deep to go. a10 P1 was updated to match. |
| b09 E3 | Let me check my capacity and get back to you. | Let me look at my workload and get back to you. | "Check my capacity" sounds like project-management jargon. The note still explains *I don't have capacity this week*, which is common in corporate speech. b09 P1 was updated to match. |
| a09 E7 | That's exactly what we're looking into next. | That's actually next on our list. | More natural in live Q&A. It also removes the third *looking into* frame; a02 and b08 keep theirs. |

## 2. Level: B2 → C1 (items a CEFR B2 learner already knows)

Expressions:
- c04 E0: *Could you do me a favor?* → **Any chance you could...?** This is the current low-pressure way to ask a favour. The old phrase moved into the note. c04 P1 and PRON were updated.
- c04 E10: *Don't mention it.* → **Anytime!** The old reply sounds dated. The note says so.
- b04 E0: *Let's get started.* → **Let's kick things off.** The old phrase moved into the note, and PRON was updated.
- b05 E5: *Sorry, could you say that again?* → **Sorry, I didn't quite catch that.** This frames the miss as the listener's problem. The old phrase is kept in the note as the follow-up.
- a10 E9: *Let's keep in touch.* → **It'd be great to compare notes sometime.** This teaches the C1 idiom *compare notes* and leads to an actual follow-up.
- b10 E10: *I'll keep that in mind.* → **Is there anything you'd like me to do differently?** This also fills a gap: the unit had no phrase for asking for feedback, and Korean professionals tend to wait for it. The warning about a bare "I'll keep that in mind" moved into the E9 note.

Unit vocabulary:
- c01 *sympathetic* → **pick up on** (동사구). This also avoids overlap with the empathy words in c09.
- a01 *reproduce* → **cold email**. A researcher already knows *reproduce*, and a02 teaches *reproducibility*. *Cold email* is the unit's real genre.
- b02 *latency* → **dial in**. *Latency* is core vocabulary for a hardware researcher.
- b04 *agenda* (B1) → **steer the discussion**.
- c06 *open-minded* (B2) → **sweeping generalization**.
- b06 *on schedule* (B1) → **pad the schedule**.
- a09 *follow-up question* (a transparent compound that echoes b01's *follow-up*) → **loaded question**.
- a10 *handout* (B1) → **serendipitous**.

Pitfalls that were too basic for this learner: c05 *I'm boring* (folded into P0) and c09 *Congratulation!* (moved into the E8 note). See section 6.

## 3. Korean glosses, nuance notes and register labels

- c01 E6 *Makes sense.*: its gloss "그럴 만하네" was identical to E7 *Fair enough*. It is now "아, 이해돼 / 말 되네".
- c01 E5 *Good for you!*: added that it can sound patronising to a superior, with *That's great news!* as the safe alternative.
- c01 V0 *backchannel*: added the business sense "비공식 소통 경로".
- a01 E0 *I hope this email finds you well.*: added that many readers find it a cliché, and that opening with the purpose is not rude.
- b01 E3 *Just a gentle reminder*: added that *gentle/friendly reminder* reads as passive-aggressive to some people.
- c02 E7 *Same old, same old.*: added the shorter *Same old.* and *Oh, you know, the usual.*
- c04 E1 *Would you mind ...ing?*: the note said to accept with "No, go ahead." That reply answers *Would you mind if I...?* (a permission request), not a request for action. The note now says *Not at all / No problem / Sure!*
- c05 E5 *stoked*: marked as young, casual, US.
- b05 E7 *So what you're saying is...*: warned that it can sound confrontational, with *So if I understand correctly, ...* as a softer opener.
- b07 E1 *push back on*: contrasted with c03 *push it back* ("postpone"). The same phrasal verb has opposite-feeling meanings.
- c09 E8: now carries the "Congratulations is always plural" point.
- c11 E7 *-ish*: replaced the odd example *tallish* with *good-ish*, and added the standalone reply *"Ish."*
- c11 E11 *If that makes sense.*: explained that it is a tag at the end of your own explanation, unlike c01 *Makes sense.*, which reacts to someone else.
- c12 V0 *ramification*: noted that it is usually plural.
- Register changes:
  - c06 E7 *To be fair*: casual → neutral
  - b03 E7 *Welcome aboard!*: casual → neutral
  - b06 E7 *Just a heads-up*: casual → neutral
  - b08 E2 *I dropped the ball*: casual → neutral, with "avoid in formal client mail"
  - b08 E5 *Good catch!*: casual → neutral
  - b09 E1 *My plate is pretty full*: casual → neutral

  All six are everyday phrases a learner can use with a manager.

## 4. Academic strand (AI / hardware researcher)

- a12 E9: *Please see the updated Table 3.* → **We will include these results in the final version.** Many venues do not allow a revised PDF during rebuttal, and the unit had no phrase for that case. The old phrase moved into the note for venues that do allow one.
- a12 P3 had a wrong rule. It said "always write *we have added*". It now says it depends on the venue and year:
  - NeurIPS 2025: no paper revisions during rebuttal or discussion. Revisions wait for camera-ready.
  - ISCA 2026 main track: a "Rebuttal/Revision Period".
  - ICLR: allows revisions.

  When revisions are not allowed, promise exactly what goes where.
- a06 E10 *is statistically significant*: added reviewer etiquette. Without a test, use *substantial* or *notable*, because reviewers read *significant* as a statistical claim. Also added the ML convention of reporting seeds or runs with the standard deviation.
- a06 P0: the draft implied *2 times faster* is wrong. It is not. The real errors are the missing article (*the baseline*) and inconsistent notation (2x/2× vs "2 times").
- a03 E4 *remains largely unexplored*: added the safer *remains underexplored*, because reviewers will cite a counterexample.
- a03 E10 *reduce ... by up to 3x*: added that this is hardware/systems convention, that it should not be mixed with "by 67%", and that the average should be given alongside "up to".
- a04 V0 *prior art*: added the circuits/hardware paper usage *compared with prior art*.
- a04 P0: extended from *researches* to *prior works* (uncountable *work*). This was also a repeat of a03 P3; the extension adds new value.
- a11 E2: *My main concern is...* → **The main weakness of the paper is...** This removes the near-duplicate of b07 *My concern is that...* and matches the "Weaknesses" heading of review forms. The old phrase stays in the note.
- a09 PRON: replaced the *caveat* tip, which repeated a07, with the verb/adjective contrast in *elaborate*.

## 5. Business strand

- b06 E9: *We've wrapped up...* → **We've closed out...** *Wrap up* was taught in three units (b04, b06, a08). *Close out* is the natural status-report verb for tasks, tickets and quarters.
- Coverage check: requests and follow-ups (b01), scheduling and video calls (b02), introductions and networking (b03), chairing meetings (b04), participating in meetings (b05), status reporting (b06), disagreeing (b07), apologising and recovery (b08), declining and prioritising (b09), feedback (b10), negotiation (b11) and executive presentations (b12). Business small talk is spread over c02, b02 and b03. No major gap. The b10 change in section 2 added proactively asking for feedback.

## 6. Pitfalls (real Korean-learner errors)

Replaced:
- c05 P1: *I'm boring* → ✗ *I'm so depressed* (said lightly) → ✓ *I'm feeling a bit down / kind of bummed*. Said seriously, *depressed* can sound like clinical depression. The boring/bored rule is kept inside P0.
- c09 P3: *Congratulation!* → ✗ *I understand your feeling.* → ✓ *I can only imagine how hard this is.* It is a direct translation, the singular *feeling* is unnatural, and it can sound presumptuous.
- a10 P3: the at/of error was already taught in a01 P2 and b03 P0. Replaced with ✗ *a question for your poster* → ✓ *about*.
- b11 P2: the old explanation, that a declarative question sounds accusatory, was weak, and *Is this your best offer?* is itself confrontational. Replaced with the very common ✗ *Your price is too expensive* → ✓ *The price is a bit higher than we budgeted for*. A price is *high*; things are *expensive*.

Revised:
- c04 P0: accept with *Not at all / Sure, no problem*. *No, go ahead* was wrong for this question.
- c06 P2: now ✗ *I'm agree with your opinion*, which adds the stiff *your opinion* that Korean speakers often add.
- c12 P0: the ✗ sentence also has a word-order error, which is now named.
- c04 P1, a10 P1 and b09 P1: fixes updated to the new expressions.
- Also revised: a04 P0, a06 P0 and a12 P3 (section 4) and c05 P0 (merged the boring/bored rule).

## 7. Duplicates and word families

The validator only catches exact string duplicates. Manual checks covered near-duplicate frames, shared headwords and word families across units and the deck.

- Resolved:
  - *My main concern* / *My concern is that* (a11 vs b07)
  - *wrap up* in three units
  - *looking into* in three units
  - at/of taught three times
  - *research/researches* taught twice, now extended
  - *caveat* pronunciation tip repeated
- Word families split across allocations, resolved:
  - c04 *courtesy* vs deck *courteous*: deck word → **stipulate**
  - d16 *humble* vs d17 *humbled*: d16 → **level-headed**
  - b05 *assertive* vs my first choice *assertion* for d04: d04 uses **corollary** instead
- Kept on purpose, as derivatives or spiral reuse:
  - *infer* (d01) / *inference* (d04, which carries the ML sense)
  - *concede* (c06) / *concession* (b11)
  - *quantify* (b12) / *quantitative* (d13)
  - later expressions that reuse earlier vocabulary: a09 uses a07's *caveat*; a12 uses b07's *constructive*

## 8. Vocabulary deck (17 words replaced; still 20 sets × 20 words; no overlap with unit vocabulary)

- d20 was themed "incl. semiconductors" but had no semiconductor words. Added **foundry**, **export controls**, **capex** and **hyperscaler**, replacing *merger*, *venture capital*, *IPO* and *dividend*, which are known loanwords or personal finance. Re-sorted easy → hard.
- d18: *automation* (B2) → **hallucinate** (the AI sense). *early adopter* (a Korean loanword) → **guardrail**.
- d08: *show up* (B1) → **zone out**. *chill out* → **veg out**. *burn the midnight oil* (dated) → **pull an all-nighter**.
- d04: *framework* and *dimension* (B2, and the learner knows *dimension* technically) → **corollary** and **facet**. *corollary* was placed near the end of the set, because the placement test samples by position: front = easy, back = hard.
- d10: *ratify* (treaty register, rare at work) → **greenlight**.
- d13: *prototype* (loanword) → **provenance** (data provenance).
- d15: *a modicum of* (too obscure) → **on the order of**, which is constant in engineering talk.
- d19: *raise* (B1) → **grant proposal**.
- d12 and d16: see section 7.
- Checked: parts of speech and meanings of all 400 words. No other errors found.

## 9. Strand balance, interleaving and workload (root text)

- Balance is 12/12/12. Every section interleaves c → a → b twice. Difficulty climbs across sections: S1–2 B2, S3–4 B2+, S5–6 C1. No change.
- The overview said 3–4 lessons with "4–5 new expressions per lesson". That cannot cover 12 expressions plus 8–10 words. It now says **4 lessons × 5–6 new items (3 expressions + 2–3 words)**.
- The path design's schedule was too optimistic. It now says **4–5 days per unit (4 lessons + story/review), about 5–6 months at 1 lesson/day**, or 4–5 months with an extra lesson on free days. It also notes that English stays around 15 minutes a day alongside the Japanese course.
- The path design mentioned a "콘텐츠 제작팀". This is a one-person app, so it now says later Claude Code sessions generate lesson content unit by unit. It also states that deck words never repeat unit vocabulary.

## 10. Checked and left unchanged

All 432 expressions were checked for naturalness, register and gloss. Most were already good, for example *That's wild*, *Circling back on this*, *I have a hard stop at 4*, *orthogonal to ours*, *There's a lot to unpack there* and *I'd be willing to raise my score if...*.

Also checked:
- the remaining pitfalls, for real errors with correct fixes
- pronunciation notes, for stress and linking
- dialogue, role-play and writing ideas, for consistency with the changed items

No `|` appears inside any field. Every pitfall matches `✗ … → ✓ … — …`.

## 11. Remaining concerns

1. **Currency drift.** *Hard disagree*, *That's a hot take*, *stoked*, *Not gonna lie*, *quiet quitting* and *Living the dream* are current in 2026 but may date. Re-check the casual items about once a year.
2. **Domain jargon vs C1 vocabulary.** Some unit vocabulary is field terminology the learner may already know (*ablation*, *baseline*, *throughput*, *area chair*, *meta-review*), and some is transparent (*networking reception*, *time zone difference*, *audience engagement*). About 15–20% of unit vocabulary is B2+ rather than strict C1, for example *attentive*, *vague*, *subtle*. This is acceptable as a bridge, but lessons should use these items for speaking practice, not recognition drills.
3. **Business small talk** has no dedicated unit; it is spread over c02, b02 and b03. Consider an extra unit later on small talk with clients and partners, on phone or video, plus job-interview English in case of an industry move.
4. **Rebuttal rules change every year.** Re-check a12 E9 and P3 when the app is updated. The venue examples are dated to NeurIPS 2025 and ISCA 2026.
5. **Fragment expressions.** *...-ish*, *...or something*, *builds upon* and *is orthogonal to ours* are not full sentences. Exercise generators must embed them in a carrier sentence, for example from the note.
6. **Korean-script pronunciation hints**, such as [암나리븐키딩], are approximations. Audio (TTS) should be the reference.
7. **Register is a judgment call** at the neutral/casual border. This review applied one rule: if you can say it to your own manager, it is neutral.
8. **Deck order.** In-set order roughly runs easy → hard, but it was not calibrated. The placement test that samples "front vs back" positions is only as good as this order.

Sources checked for section 4:
- [NeurIPS 2025 FAQ for Authors](https://neurips.cc/Conferences/2025/PaperInformation/NeurIPS-FAQ): no paper revisions during rebuttal or discussion.
- [ISCA 2026 call for papers](https://iscaconf.org/isca2026/submit/callforpapers.php): main track "Rebuttal/Revision Period"; the industry track allows no revisions.
