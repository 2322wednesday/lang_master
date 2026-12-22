# TOEIC 850 deck review: toeic.draft.json → toeic.json

Review date: 2026-12-22. Reviewer role: a native English speaker and senior TOEIC content reviewer with years of item-writing experience, who works with Korean learners.

- Input: `docs/curriculum/toeic.draft.json` (left untouched)
- Output: `docs/curriculum/toeic.json`
- Validator: `node scripts/validate-curriculum.mjs toeic docs/curriculum/toeic.json`
  ```
  overlap with en curriculum: 2
  TOEIC summary: 30 sets, 619 words
  WARN: overlap: "accommodate" (en-t04) also in en curriculum en-b01
  WARN: overlap: "exhibit" (en-t11) also in en curriculum en-d01
  0 error(s), 2 warning(s)
  ```
  The two warnings are intentional. See section 5.
- Size: 613 → 619 entries, with 30 sets of 20–22 entries each. Nothing was dropped without a replacement.
  - 49 headwords swapped in place
  - 1 headword form fixed (`credential` → `credentials`)
  - 6 entries added: extensive, seasoned, forward, as a token of, inaugural, on-site
  - 68 entries corrected in place (Korean gloss, collocation, derivative, part of speech or paraphrase)
- Sets were reordered by exam yield and renumbered en-t01 to en-t30 (section 8). Almost every `part5_focus_ko` was updated to match its new words.
- `confusables` went from 32 to 40 entries. `overview_ko`, `level_notes_ko` and `placement_ko` were rewritten.
- No web research was used. All glosses, collocations and selections are my own wording; nothing was copied from a commercial word book.
- The procedure scripts (headword-keyed replacement that aborts if a target is missing, then reordering) are in the session scratchpad. They are not part of the repo.

Overall verdict: the draft was solid. Its format was clean, it already validated, its themes made sense, and most glosses put the TOEIC sense first. Its main weaknesses were these:
1. Too many B1 words that a CEFR B2 learner already knows (complaint, sold out, jet lag, inflation, install…).
2. Sixteen hidden overlaps with the main course that the validator cannot see, because the spellings differ (lay off ↔ layoff, rigorous ↔ rigor…).
3. A few paraphrases that are not true Part 7 paraphrases (qualified = eligible, fare = fee, entitled = qualified).
4. Set order that put two very high-yield themes (office work, events) in the middle and shopping/dining last.
5. Missing classic confusables (lie/lay, responsive/responsible, comprehensive/comprehensible, imply/infer, resume/résumé…).

Notation: set ids are the final ids in toeic.json. "draft t14" means the draft's set id.

---

## 1. Korean meanings (TOEIC sense first, accuracy)

| Entry | Draft | Now | Why |
|---|---|---|---|
| embark (t13) | 탑승하다; (사업 등에) 착수하다 | (새로운 일에) 착수하다, 나서다; (배·비행기에) 탑승하다 | TOEIC uses *embark on a project/venture/tour* far more than the boarding sense. The collocation *embark on a business trip* was also replaced. |
| deposit (t19) | 예금(하다); 보증금, 계약금 | 보증금, 계약금; 예금(하다), 입금하다 | Part 7 mostly uses *security deposit* or *a deposit is required*. |
| secure (t26) | 안전한, 보안이 된; 확보하다 | (자금·계약을) 확보하다; 안전한, 보안이 된 | *secure funding / a contract* (= obtain) is a staple Part 7 synonym question. |
| grant (t30) | (연구) 보조금; (허가를) 주다 | (허가·권리를) 주다, 승인하다; 보조금 | Leads with the TOEIC verb sense (*grant permission/access*). The research-grant sense is covered by the main course (en-d19 *grant proposal*). |
| accommodate (t04) | (인원을) 수용하다; (요구를) 들어주다 | (인원을) 수용하다 (= hold); 숙박을 제공하다 | The request sense is exactly the main-course sense (en-b01). It was removed so the TOEIC card trains only the capacity/lodging senses. |
| honor (t04) | (계약·쿠폰 등을) 이행하다, 받아 주다 | (약속·계약을) 이행하다; (쿠폰·가격을) 인정해 주다; 기리다 | Separates the two TOEIC senses. Paraphrases are now fulfill / accept. |
| credit (t04) | 공로, 인정; 신용; 입금하다 | adds 적립금(store credit) | *Receive store credit* is a frequent return-policy phrase. |
| payable (t19) | 지불해야 할, 지불 가능한 | (~에게) 지불해야 하는, 지급될 | "지불 가능한" is wrong. *Make checks payable to* = name the payee. *accounts receivable* was added as the contrast. |
| physician (t27) | (내과) 의사 | 의사 (doctor의 격식 표현) | In US English, which TOEIC uses, *physician* means any medical doctor, not only an internist. |
| occupancy (t21) | 입주(율), 점유 | (객실·건물) 사용률, 점유(율); 입주 | *Occupancy rate* in hotel and real-estate passages means a usage rate. |
| reference (t03) | 추천서, 신원 보증인 | 추천인(신원 조회처), 추천서; 참고 | *Provide three references* means people. *For future reference* was added. |
| eligible (t03) | (자격이 되어) ~할 수 있는 | (자격 요건을 갖춰) ~할 수 있는, ~의 대상인 | Clearer contrast with *entitled* (a right), which is also a confusable entry. |
| credential → credentials (t03) | singular headword | plural headword, 자격 (요건), 자격 증명서; 경력 | The word is almost always plural in job ads. |
| fare (t14) | (교통) 요금 | (교통) 요금, 운임 | Minor; see the synonym fix in section 3. |
| pick up (t07) | ~ (판매가) 늘다 | (매출·경기가) 회복되다 | *Sales picked up* means recovered or improved. It does not mean simply "increased". |
| in the event of / subsequently / now that / regardless of (t01) | — | small wording fixes | Each gloss now matches the word's grammatical slot: noun after *in the event of*, a clause after *now that*. |
| attire (t02), backorder (t08), exhibit (t11) | — | wording | Natural Korean. The draft's meta-label "(TOEIC 뜻)" was removed from the exhibit gloss. |

## 2. Collocations

- Antonyms that had been listed as collocations were moved to the synonym field as `반의:`. This affected *ahead of schedule* (behind schedule), *in stock* (out of stock) and *meet the deadline* (miss the deadline).
- Awkward or redundant collocations were fixed:
  - *outperform expectations* → *outperform competitors / the overall market*.
  - *effective as of July 1* → *effective July 1*. The *as of* doubling is redundant, and *as of* has its own entry.
  - *unless otherwise noted, unless otherwise stated* (one pattern twice) → *unless otherwise noted* plus the Part 6 sentence-initial *Otherwise …*.
  - *act accordingly* → *please plan accordingly*, the notice formula.
  - *embark on a business trip* → *embark on a new project*.
  - *a circulation of 50,000* → *a daily circulation of over a million*. This removes a number with a comma that a ", " collocation splitter would break.
- The format allows 1–2 collocations, and 13 draft entries had 3. Twelve were trimmed to the two most TOEIC-typical: issue, settle, run, cover, term, post, raise, subject to, pick up, leave, dispute, consent. The thirteenth, *registration*, was replaced (section 4). *Subject to change/approval/availability* stays in full in the t06 `part5_focus_ko`.
- Duplicate drills between entries were removed. *paycheck* carried *direct deposit of paychecks*, which is now its own headword, so it became *receive your first paycheck*. *commute* now carries *public transit*, which replaces the removed headword *transit*.

## 3. Derivatives, parts of speech, paraphrases

Parts of speech:
- *comply with* and *conform to* were changed from `phr.` to `phr. v.`. This matches *abide by*, *attend to* and *dispose of*.
- *duplicate* is now `n./v./adj.`.

Derivatives:
- *fill*: the derivative was *filling (n.)*. That is a different word (충전재, 속), so it was removed.
- *enterprise*: the derivative was *entrepreneur (n.)*. That is not a derivative, so it became *enterprising (adj. 진취적인)*.
- *adjacent*: *adjacency* is too rare, so it was removed.
- *bulk*: *bulky* now carries its own gloss (부피가 큰) so it is not mistaken for "대량의".
- *market research*: *market researcher* → *market (v.), marketing (n.)*.
- *authorize* now lists *unauthorized (adj.)* because the separate headword was removed (section 7).

Paraphrases that were not true Part 7 paraphrases:

| Entry | Draft synonym | Now | Problem |
|---|---|---|---|
| qualified | eligible, competent | competent, suitable, well-suited | qualified = has the skills; eligible = meets the conditions |
| entitled | eligible, qualified | eligible, have the right to | entitled = has a right; it does not mean "qualified" |
| fare | fee, price | ticket price (cf. fee 수수료, fair 박람회) | *fare vs fee* is itself a confusable entry, so listing fee as a synonym contradicted it |
| enforce | impose, apply | apply, implement, carry out | impose = 부과하다 |
| authorize | approve, permit, entitle | approve, permit, empower | |
| approximately | roughly, about, nearly | roughly, about, around | nearly = slightly under; it is not "approximately" |
| subsidiary | affiliate, branch | affiliate, daughter company (반의: parent company) | a branch is part of the same company |
| competitive | affordable, aggressive | reasonable, attractive (가격), fierce (경쟁) | "aggressive prices" is not what competitive means |
| extension | postponement, addition | ext. (내선), more time, annex | an extension is not a postponement |
| fully booked | no vacancy, sold out | no vacancies, booked solid | |
| on a first-come, first-served basis | in the order received, limited availability | in order of arrival, in the order received | "limited availability" is a consequence, not a paraphrase |
| payroll | salary system, staff list | salary records, wage bill | |
| seasonal | periodic | limited-time, in season | |
| figure | number, data, person | number, statistic, (prominent) person | |
| wake-up call | morning call (콩글리시) | morning call은 콩글리시 | it was presented as if it were a synonym |

## 4. Level: words a ~B2 learner already knows → higher-yield TOEIC words (30 swaps)

| Set | Removed | Replacement | Note |
|---|---|---|---|
| t01 | so that | in an effort to | the Part 5 purpose phrase that learners miss; *so that* / *in order to* stay in the synonym field |
| t01 | once | following (prep.) | *Following the meeting* = after. A classic Part 5 preposition trap. |
| t06 | in person | due | *the report is due Friday* / *be due to arrive* |
| t07 | be supposed to | put together | very frequent in LC (put together a presentation / team) |
| t07 | out of order | be tied up | the LC Part 2 indirect answer "I'm tied up all afternoon" |
| t09 | return policy | proof of purchase | the return-notice phrase |
| t09 | complaint | responsive | also adds the responsive/responsible confusable |
| t10 | inexpensive | at a reduced rate | = at a discount |
| t10 | sold out | be slated for | = be scheduled for (a Part 7 synonym classic) |
| t10 | out of town | rave reviews | = highly praised |
| t11 | registration | proceeds | *all proceeds will go to charity* |
| t12 | tracking number | stack | LC Part 1 *Boxes are stacked…* |
| t13 | jet lag | incidentals | expense-policy word (meals and incidentals) |
| t13 | tourism | delegation | *a trade delegation*; the 대표단 sense, which differs from main-course *delegate* (위임하다) |
| t14 | boarding pass | housekeeping | hotel LC/RC |
| t15 | ingredient | assortment | *a wide assortment of* |
| t15 | appetizer | appliance | *kitchen/household appliances* |
| t15 | checkout | take advantage of | ad and coupon phrase |
| t15 | dine | specialty | *the chef's specialty, a specialty store* |
| t20 | orientation | informative | Part 5 adjective (*an informative session*) |
| t21 | real estate | proximity | *in close proximity to*. *real estate* stays as a synonym of *property*. |
| t22 | install | undergo | *undergo renovations* is one of the most frequent TOEIC collocations |
| t22 | electrician | break ground | 착공하다 / *groundbreaking ceremony* |
| t22 | under construction | demolish | demolish / demolition word forms |
| t25 | overtime | direct deposit | HR and payroll memos |
| t26 | technical support | restore | *restore power / data* |
| t27 | first aid | practice | 병원·사무소: a TOEIC polysemy item |
| t29 | inflation | go public | |
| t29 | unemployment rate | affluent | |
| t29 | profitable | turn a profit | |

Two more swaps improve set coherence:
- t04: *reflect* → *reserve*. *Reflect* has no TOEIC-specific second sense. *Reserve the right to* is the notice formula and is polysemous (보유/예약/따로 두다).
- t02: *unauthorized* → *commence*. *Unauthorized* was a derivative of *authorize* in the same set. *Commence on + date* is notice language.

## 5. Overlap with the main English course (en.json)

The validator only compares exact headwords. On a sense-by-sense check, 16 TOEIC headwords were the same lexical item as a main-course item under a different spelling. All 16 were replaced:

| TOEIC (draft) | Main course | Replacement |
|---|---|---|
| follow up on (t07) | follow-up (en-b01) | carry out |
| conflict (t06) | scheduling conflict (en-b02) | no later than |
| time zone (t13) | time zone difference (en-b02) | inclusive |
| lay off (t25) | layoff (en-d19) | flextime (*lay off* is kept as a synonym of *dismiss*) |
| negotiable (t16) | non-negotiable (en-b11) | in writing |
| liable (t16) | liability (en-d02) | penalty |
| interest rate (t29) | interest rate hike (en-d20) | stake |
| stimulate (t29) | stimulus (en-d20) | spur |
| stagnant (t29) | stagnate (en-d09) | sluggish |
| flaw (t23) | flawed (en-d14) | downtime |
| feasibility (t30) | feasible (en-b09) | refine |
| rigorous (t30) | rigor (en-a11) | in-house |
| conclusive (t30) | inconclusive (en-a07) | demonstrate (the 시연하다 sense) |
| collaborate (t30) | collaborator (en-a10) | modify |
| substantial (t30) | substantially (en-d09) | promising |
| contribute (t28) | contribution (en-a03) | landscaping |

Kept on purpose, because the TOEIC focus is clearly different:
- **accommodate** (WARN): main en-b01 teaches 요청을 들어주다. Here the gloss now covers only 수용하다 (= hold) and 숙박 제공.
- **exhibit** (WARN): main en-d01 teaches (특성을) 보이다. Here it means 전시하다 / 전시회.
- **comply with**: the noun *compliance* is in en-d02. The TOEIC point here is the Part 5 structure (자동사 + with vs. transitive *observe*).
- Related but different in sense or test point: compensation (보수 패키지) vs. compensate; assure (+ person + that) vs. reassure; affiliate (계열사) vs. affiliation (소속); assess vs. self-assessment; acquire (skills) vs. acquisition (M&A); prospect vs. prospective; courteous vs. courtesy; nevertheless vs. nonetheless; mutually vs. mutual interest; grant (permission) vs. grant proposal.

Every `part5_focus_ko` "(… 메인 과정에서 학습)" note was updated to name the main-course items each set now avoids.

## 6. Thematic gaps filled (6 additions)

- **extensive** and **seasoned** (t03 Hiring). These are the two most common experience adjectives in job ads (*extensive experience in*, *seasoned* = experienced, which is a Part 7 synonym item).
- **forward** (t05 Office): *forward the e-mail / your résumé to*.
- **as a token of** (t09 Customer service): *as a token of our appreciation*.
- **inaugural** (t11 Events): *the inaugural conference*.
- **on-site** (t21 Facilities): *on-site parking*. It pairs with *on the premises* from t10.

Other high-yield gaps closed through the swaps in sections 4 and 5:
- Part 5 prepositions and phrases: no later than, following, in an effort to, in writing.
- Part 7 synonym staples: secure = obtain, be slated for, rave reviews, practice.
- Construction notices: undergo, break ground, demolish.
- Finance and economy news: stake, go public, turn a profit, spur, sluggish.

## 7. Duplicates and word families

- There are no exact duplicates; the validator found 0. I also searched for near-duplicates by stem:
  - *transit* (t14 대중교통) next to *in transit* (t12 운송 중): *transit* was replaced by *bound for*.
  - *unauthorized* next to *authorize* in the same set: replaced (section 4).
- Families kept on purpose, because Part 5 tests the word form: vacancy/vacant, access/accessible, cover/coverage, due/overdue, supplier/supplies, renew/renewable, resident/residential, promote/promotional, extension/extensive (different meanings, which is worth contrasting).
- Stem-sharing phrases that are different items stay: fill / fill in for / fill out; carry / carry out / carry-on; deposit / direct deposit.

## 8. Set order = exam yield (renumbered)

The draft's order was mostly kept, with four deliberate moves:
- Office & general work moves from draft t14 to **t05**. Memos, filing, deadlines and enclosures appear in Part 5–7 of every form.
- Events & conferences moves from draft t19 to **t11**. Conferences, banquets, trade shows and fundraisers dominate Part 3/4 talks and Part 7 notices.
- Shopping & dining moves from draft t30 to **t15**. Store and restaurant scenes are a large share of LC.
- Investment & economy (draft t25) and R&D (draft t27) move to **t29–t30**. These are less frequent in TOEIC. An engineering researcher already knows much of this vocabulary, and the main course's academic track covers it.

Final order: t01 부사·접속어 → t02 공지·규정 → t03 채용 → t04 다의어 → t05 사무 → t06 회의·일정 → t07 LC 구동사 → t08 구매 → t09 고객 서비스 → t10 Part 7 패러프레이즈 → t11 행사 → t12 배송 → t13 출장 → t14 숙박·교통 → t15 쇼핑·식당 → t16 계약 → t17 영업 → t18 마케팅 → t19 재무 → t20 교육 → t21 시설·부동산 → t22 건설·보수 → t23 생산·제조 → t24 경영·조직 → t25 급여·복리후생 → t26 IT → t27 건강·보험 → t28 환경·지역사회 → t29 투자·경제 → t30 연구·개발.

## 9. Confusables (32 → 40)

- **Added**, as requested or as classic gaps:
  - responsive vs responsible
  - comprehensive vs comprehensible
  - lie vs lay
  - imply vs infer (tied to the Part 7 "implied / inferred" question stems)
  - resume vs résumé
  - sensitive vs sensible
  - confident vs confidential
  - industrial vs industrious
  - valuable vs invaluable
  - subsequently vs consequently
- **Extended**:
  - *rise vs raise* now covers *arise* and the noun uses (a rise in sales / get a raise).
  - *reliable vs reliant* now covers *dependable vs dependent*.
  - *precede vs proceed* now covers *proceeds* (수익금), which is a t11 headword.
  - *attend vs attend to* now states the general Part 5 rule (comply with = observe, respond to = answer; discuss about ✗, contact with ✗).
  - *hard vs hardly* now includes *short/shortly*.
  - *by vs until* now covers *no later than*.
  - Several entries gained an example (e.g. a respectable profit, recommend that he submit…).
- **Merged**: *during vs while* went into the *despite vs although* entry (one preposition-vs-conjunction rule).
- **Dropped**: *morale vs moral*. *Morale* is main-course vocabulary (en-c05), and the pair is rarely tested in TOEIC.
- **Accuracy check**: every pair was re-verified. The only real error was in the deck rather than in the list (*fare* listed *fee* as a synonym; fixed in section 3).
- **Order**: entries are grouped as adjectives → nouns → verbs → grammar/function words.

## 10. Root text

- `overview_ko`: the count is now 619. Examples were updated, and the new order is described with its reason. Part 1 photo words were added to the selection criteria.
- `level_notes_ko`: lists the B2-basic words removed in this review and the 16 hidden main-course overlaps. It explains why *comply with* is kept and why word families like vacancy/vacant are kept.
- `placement_ko`: made realistic for 3–5 minutes.
  - The draft had the learner swipe through every remaining word of every passed set, which could be 400+ cards.
  - Step 2 now samples 4–5 words per passed set, capped at 40 cards. Sets that are ≥80% confirmed known go into a "빠른 확인" mode instead of being skipped blindly.
  - Step 1 now prefers polysemous representative words (carry, practice, due) so it detects "knows the word but not the TOEIC sense".
  - The "always first" list now names the new t01–t06.

## 11. Checked and left unchanged

- All Part 7 paraphrase items not mentioned above (free of charge, short-staffed, a nominal fee, state-of-the-art, well-attended, inclement weather, under new management, word of mouth, in the vicinity of, at capacity, go into effect, on the premises…). They are accurate and high-yield.
- The polysemy set apart from *reflect*: address, issue, settle, assume, term, fill, field, observe, figure, party, carry, run, cover, honor, credit, post, statement, direct, raise, draw.
- Contracts, finance, sales, marketing, manufacturing and management sets: glosses, collocations and word forms are accurate. Only the fixes listed above were made.
- `title_ko` and `theme` for all 30 sets.

## 12. Remaining concerns

1. **Frequency is expert judgment, not corpus counts.** ETS publishes no frequency list. Set order for the middle sets (t12–t25) is a judgment call; the top 11 and the last two are the confident moves.
2. **The two WARNs are by design.** If the app ever merges SRS cards by headword across the TOEIC deck, the C1 deck and units, *accommodate* and *exhibit* would collide. Card identity should be (deck item id), not the bare headword. The existing `en-tNN-wNN` item ids already work this way.
3. **Some kept headwords are still B1–B2.** Examples: supplies, warehouse, currency, guided tour, exchange rate, wireless, privacy, beverage, resident, donation, annual report, regional, participant, organizer, inconvenience, agenda, productivity, paperwork. They are kept as very frequent TOEIC anchors that Part 5 tests in word-form questions, and the placement check should clear them quickly. If the deck feels easy in use, these are the next swap candidates.
4. **The IT (t26) and R&D (t30) sets are partly known to an engineering researcher.** Examples: configure, integrate, compatible, prototype, findings, thorough, initial. They are last or near-last, and placement will mark them known. The researcher-obvious words that overlapped the main course were already replaced.
5. **Commas inside one collocation.** The headword *on a first-come, first-served basis* and numbers like *3,000 square feet* contain commas. A content generator that splits collocations on ", " must special-case the first; "3,000" has no space and is safe.
6. **Dev fixture mismatch.** `src/content/en/deck/en-t01.json` is a development fixture titled 채용·인사. In this blueprint en-t01 is Part 5 부사·접속어 and Hiring is en-t03. The real deck content must be generated from `toeic.json` for all 30 sets; do not keep the fixture.
7. **Confusables total 40 against the ~30 in the spec.** This is the result of adding the requested classic pairs. If the UI needs ~30, the lowest-yield ones to drop first are almost/most, device/devise, industrial/industrious and by/until.
8. **American usage throughout** (paycheck, résumé, check, round-trip, flextime, airfare), matching TOEIC's default. British variants (pay slip, CV, return ticket) appear only in synonym fields. TOEIC LC uses British and Australian voices but the same vocabulary, so this is a recognition issue, not a content gap.
9. **Collocation examples with named entities** (Ms. Lee, Busan, Tokyo) and dates are illustrative. Generated example sentences should vary them.
