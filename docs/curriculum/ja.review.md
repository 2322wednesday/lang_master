# Japanese curriculum review: ja.draft.json → ja.json

Review date: 2026-12-22. Reviewer role: a Japanese-language curriculum reviewer (native-level Japanese, experienced with Korean learners, JLPT N5/N4 formats).

- Input: `docs/curriculum/ja.draft.json` (not modified)
- Output: `docs/curriculum/ja.json`. The draft was copied, then changed with 14 small node patch scripts that fail when their target text is missing. No hand-merge was involved.
- Validator: `node scripts/validate-curriculum.mjs ja docs/curriculum/ja.json`
  ```
  JA summary: 8 sections, 40 units, 24 kana lessons, 637 vocab + 224 expressions = 861, 169 kanji, 8 checkpoints
  0 error(s), 0 warning(s)
  ```
- Draft baseline: 7 sections, 34 units, 540 vocab + 193 expressions = 733, 144 kanji, 7 checkpoints (also 0 errors and 0 warnings).
- Size changes:
  - Units: +6 new N5 units.
  - Vocabulary: +108 added, 11 removed (+97 net).
  - Expressions: +32 added, 1 removed (+31 net).
  - Kanji: +25.
  - Sections and checkpoints: +1 each.
  - Kana lessons: unchanged at 24 (4 practice words added).
- Nothing was lost:
  - Each of the 11 vocabulary cards removed from a unit is still taught somewhere, as a kana practice word, inside an expression, or under a corrected spelling (see section 3.3).
  - The one removed expression is the same phrase in its correct word order.

Overall verdict: the draft was solid.
- Kana track: well paced.
- Kanji: every N5 kanji is placed after a word that uses it.
- Culture notes: good.
- Grammar order: mostly sound.

The main problems were these:
1. Allocation gaps:
   - Several core N5 words were missing, including the verb する itself, 買い物, 銀行, 帽子 and 先月.
   - The draft had no hotel-equipment, restaurant-ingredient, neighbourhood-services, clothing or duration/frequency material.
   - Words were taught after they were already used: いい, 元気, 学校, 〜回, とまる, 昨日.
2. Section 6 was oversized: 7 units and 152 items with no test before the N5 mock.
3. Several wrong devoicing claims in the pronunciation notes.
4. Two kun-reading errors.
5. An outdated tax-free description: Japan switched to a refund system for purchases from 2026-11-01.

---

## 0. Unit id map (draft → final)

| Draft | Final | Unit |
|---|---|---|
| u01–u09 | u01–u09 | unchanged ids |
| — | **u10** | NEW 숙소 설비: 에어컨이 안 켜져요 |
| u10–u13 | u11–u14 | 식당 1, 동사문, 맛, 카페·편의점 |
| — | **u15** | NEW 식당 2: 어떤 요리예요? |
| u14–u17 | u16–u19 | 길 묻기(て형), 전철, 택시·버스, 관광지 매너 |
| — | **u20** | NEW 동네 생활: 은행은 우체국 옆이에요 |
| u18 | u21 | 옷 가게 |
| — | **u22** | NEW 옷차림과 색: 모자를 쓰고 있어요 |
| u19–u21 | u23–u25 | 비교, 계산·면세, 관광 감상 |
| u22 | u26 | 가족 소개 (now "my family", humble terms) |
| u23 | u27 | 취미 (dictionary form) |
| — | **u28** | NEW 어떤 분이세요?: 남의 가족과 사람 묘사 |
| u24 | u29 | 날씨와 계절 |
| u25, u26 | u30, u31 | 약속(날짜), 하루 일과 |
| — | **u32** | NEW 주·달·해와 기간: 일주일에 두 번 |
| u27, u28 | u33, u34 | 주고받기, 몸이 아플 때 |
| u29–u34 | u35–u40 | N4 맛보기 (unchanged content order) |

Sections:
- s1–s5 keep their ids. s2–s5 each gained a fifth unit.
- Draft s6 "일상 대화" (u22–u28) was split into two sections:
  - **s6 일상 대화 1: 가족·사람·취미·날씨** (u26–u29)
  - **s7 일상 대화 2: 약속·일과·건강** (u30–u34)
- Draft s7 (N4) became s8.
- The `src/content/*` fixtures are temporary (see `src/content/FIXTURES.md`), so renumbering is safe. They still use the draft numbering and must be regenerated (see Remaining concerns).

---

## 1. Accuracy

### 1.1 Spellings, readings and Korean meanings

| Where (final) | Draft | Now | Why |
|---|---|---|---|
| u14 V | きっさてん, こうちゃ | 喫茶店, 紅茶 | Signs and menus always use kanji. The app adds furigana until the kanji are taught. |
| u19 E | どうぞ、ご自由に | ご自由にどうぞ (자유롭게 이용하세요) | ご自由にどうぞ is the fixed form used on notices and when offering things. The draft's word order is unnatural. |
| u37 V | やさしい (쉽다/상냥하다) | 易しい (쉽다) | These are two different words with different kanji. 優しい (다정하다) is now its own card in u28. |
| u40 V | 間に合う (시간에 늦지 않다) | (시간에) 대다/늦지 않다 | '대다' is the natural Korean for the most common use, 電車に間に合う ('전철 시간에 대다'). |
| u29 V | 雪 (눈(雪)) | 눈(내리는 눈) | Glossing with the kanji itself helps no one. |
| u34 V | 目 (눈(目)) | 눈(신체) | Same reason. |
| u09 V | 新しい (새롭다) | 새롭다/새것이다 | 新しい is mostly "brand-new", not 새롭다. |
| u09 V | (いい, was in u19) | いい (부정은 よくない) | Moved to the unit that teaches its irregular negative. The past form よかった is taught in u13. |

### 1.2 Kanji (checked against the 2010 常用漢字表)

| Kanji | Draft | Now | Why |
|---|---|---|---|
| 館 (u36) | kun "-" | やかた | やかた has been a 常用 kun reading since 2010. |
| 家 (u26) | いえ/うち | いえ/や | うち is not a 常用 reading of 家. や is the reading in 家賃 and 大家. |
| 来 (u07) | く-る/き-ます/こ-ない | く-る(き-ます·こ-ない) | き-ます and こ-ない are conjugated forms, not separate kun readings. They are kept as a hint in parentheses. |
| 好 (u13) | す-き/この-む | す-く(す-き)/この-む | The 常用 reading is す-く. The form learners see, す-き, is kept in parentheses. |

All 169 kanji entries were checked for 한자음 (훈 음), 音読み and 訓読み. The remaining entries are correct.

### 1.3 Grammar explanations made accurate or complete

- u04 G1: added that 0 is read ゼロ (or れい).
- u05 G1: 8分 is はっぷん; the draft's list of sound changes left it out.
- u06 G3: 8階 is read both はちかい and はっかい.
- u07 G1: explains that cards show the dictionary form paired with the ます form, and that verb groups and conjugation are covered in u16.
- u12 G1: する → します is stated. The verb する was missing from the entire draft.
- u16 G1 (て형): added how to tell the verb groups apart:
  - 2그룹 is the -iru/-eru verbs.
  - 帰る, 入る and 知る look like 2그룹 but are 1그룹.
  - 3그룹 is する and 来る.
- u23 G2: a question-word subject takes が, never は (どれは ✗), and so does the answer.
- u25 G2: そして and でも are folded into the が (역접) point. The freed slot G3 now teaches adverbial adjectives (～く / ～に + verb), which are N5 grammar and were missing.
- u34 G1: the negative of ある is ない.
- u32 G1: 今年 is the irregular reading (こんねん ✗). 去年 is a regular reading.

### 1.4 Pronunciation notes (vowel devoicing claims fixed)

Devoicing only affects high vowels (i, u) between voiceless consonants, or at the end of an utterance.

| Where | Draft claim | Problem | Now |
|---|---|---|---|
| u09 | ～くない: the く is devoiced | く is followed by voiced な, so it is not devoiced | Pronounce く clearly (ひろくない: 히·로·쿠·나·이). Added notes on きたない, ベッド and other words. |
| u31 | しごと: the し is devoiced | し is followed by voiced ご | Voice the ご (しこと ✗). |
| u34 | くすり: the す is devoiced | The devoiced vowel is く (between k and s) | くすり의 く는 모음이 약하게 |
| u18 | もしもし: the し is devoiced | Only the final し weakens | Added おして (し devoiced) and よんで (ん is [n] before で). The draft wording also implied ん has a vowel. |
| u38 | とき: the き is devoiced | き is accented and usually followed by a voiced particle | The real risk is that the と in ～とき, which follows a vowel, gets voiced to '도' (たべるとき). |
| u12 | ごちそうさまでした: the す is devoiced | There is no す in that phrase | The devoiced vowel is the し in でした. |
| pitfalls | '데-스', '마-스' | Implied a long vowel | '데스', '마스'의 '스'를 또렷하게 읽으면 부자연스럽다 |

Additions:
- u19: 撮る and 取る are homophones.
- u29: 風 and 風邪 are homophones.
- u26: おとうと and いもうと are 4 morae. This replaces a confusing comparison with おとうさん.
- u22: 厚い (낮-높-높) vs 暑い/熱い (낮-높-낮).
- u15 and u20: 箸 (높-낮) vs 橋 (낮-높).

### 1.5 Culture facts updated

- **u24 tax-free:** rewritten for the **refund method (リファンド方式), which applies to purchases from 2026-11-01**:
  - The traveler pays the tax-inclusive price at the shop.
  - Within 90 days of purchase, at departure, they show the passport at a customs kiosk at the airport or port.
  - All the goods must be carried, and the procedure cannot be done after bags are checked in.
  - Goods consumed in Japan are not refunded.
  - The threshold is ¥5,000 or more (excluding tax) per store per day.
  - The draft described the old system.
- **u04:**
  - Japan's tax-inclusive price display (総額表示) is mandatory, but some tags print the pre-tax price larger. The draft implied both prices are always shown side by side.
  - Plastic bags have been paid since 2020.
- **u38:** added あの vs その for memories both people share (Korean "그 가게" → あの店).
- **u22 (new):** shoe sizes are given in cm (24.5) in Japan, not mm (245) as in Korea.

---

## 2. Sequencing (nothing used before it is taught)

| Problem in draft | Fix |
|---|---|
| u05 dialogue used 昨日 (taught u07) | '월요일은 휴일이었어요' |
| いい used in the u09 grammar but taught in u19 | いい moved to u09 |
| 元気 needed by お元気ですか (draft u22) but taught in draft u32 | 元気 and the お元気ですか / おかげさまで / よろしくお伝えください set moved together to u28 |
| 学校 used early but taught in draft u27 | moved to u02 (self-introduction) |
| 〜回 needed by 一日三回飲んでください (draft u28) but taught in draft u30 | 〜回 moved to u32 (before u34) |
| とまる used in the draft u32 example but taught in draft u34 | example changed to じしんが あったので、がっこうが やすみに なりました |
| テレビ (draft u29) and 開ける/閉める (draft u16) needed by the hotel-equipment unit | moved to u10 |
| Week/year words (先週…来年) in daily routine before frequency/duration was taught | moved into u32 with 来月 (draft u33) |
| `～ている + 명사` (めがねを かけて いる ひと) before the plain/dictionary form | hobby unit (dictionary form) placed before it: u27 취미 → u28 남의 가족·사람 묘사 |

Kanji order after the moves:
- 年 moved u31 → u32, where 今年, 去年 and 来年 now live.
- 朝 moved u35 → u31, where 朝 and 今朝 are taught.
- 私もです was kept in kanji in u27, so the kanji 私 (u35) has an earlier word.
- A script confirmed that every kanji is placed at or after the first unit that has a word containing it.

Katakana:
- No katakana vocabulary appears before the katakana unlock. The validator, which checks this, gives 0 warnings.
- The new kana practice words use only kana taught by then: ハンカチ in k03; ペン and ドア in k04.

New-unit grammar examples were checked by hand, word by word, against earlier vocabulary and grammar. The only items used ahead of their formal grammar are **fixed expressions**. The coverage notes tell the app not to make conjugation drills for these.
- お湯が出ません (u10). 出る is a card in u18.
- 〜は入っていますか (u15). ～ている is taught in u18.

---

## 3. Allocation and N5 gaps

### 3.1 Six new N5 units (show_ko_pron false, jlpt N5, 16 vocab, 4–6 expressions, 3 grammar points, 4–5 kanji each)

| Unit | Fills the gap | Grammar | Kanji |
|---|---|---|---|
| u10 숙소 설비 | hotel equipment and problems: お風呂, お湯, 電気, 窓, 階段, つける/消す, 開く/開ける, 閉まる/閉める, 明るい/暗い, 置く; 〜がつきません, お湯が出ません, 申し訳ございません | N が ～ません (reporting a problem with an intransitive verb); 자/타동사 pairs; N ですが、～ | 開 明 暗 電 |
| u15 식당 2 | food and restaurant: 食べ物, 飲み物, 牛肉/豚肉/鶏肉, 焼き鳥, 塩, しょうゆ, はし, 皿, コップ, 〜杯, 定食, 食堂, 注文, 頼む; allergy and ingredient questions, 取り皿, とりあえずビールで | どんな N; N や N (など) / N か N; N に します | 物 牛 鳥 堂 |
| u20 동네 생활 | services and directions: 銀行, 郵便局, スーパー, 自転車, 〜台, 橋, 横, そば, 向こう, 間, 外, 所, 建物, 両替, 出す, 〜ごろ; ATM, money exchange, opening hours, queueing (並んでいますか) | location words 2; ～ごろ vs ～ぐらい; route を + motion verbs | 銀 所 自 転 台 |
| u22 옷차림과 색 | clothing and colours: 帽子, めがね, ズボン, スカート, くつ下, コート, セーター, ネクタイ, 黄色い, 茶色, 緑, かぶる, かける, 似合う, 厚い, 薄い | wearing verbs (쓰다 → かぶる/かける); ～ています (worn state); colour nouns vs adjectives (みどりの) | 赤 青 黒 服 |
| u28 어떤 분이세요? | other people's family and describing people: お父さん…お姉さん, おじいさん, おばあさん, 奥さん, ご主人, 大人, 元気, 顔, 髪, 背, 口, 低い, 優しい | honorific family terms; N は N が Adj; ～ている + N | 兄 姉 弟 妹 親 |
| u32 주·달·해와 기간 | time, dates, durations and frequency: 先週…来年, 先月, 今月, 来月, おととい, あさって, 〜時間, 〜週間, 〜か月, 〜年, 〜回; immigration "how long" | week/month/year words without に; durations with かかる/いる; frequency (一週間に 三回) | 年 去 回 曜 |

### 3.2 Words and expressions added to existing units

- u02: 学校 (moved).
- u09: 汚い, いい (moved).
- u12: **する** (replaces レストラン).
- u13: たくさん (replaces ケーキ).
- u14: 喫茶店, 紅茶 (respelled); **買い物** (replaces 店内; the canonical "N に行く" noun). G2 now includes かいものに いきます.
- u18:
  - Vocabulary: 呼ぶ, 押す (replace 開ける and 閉める, which moved to u10).
  - Expressions: 電話番号は何番ですか, タクシー乗り場はどこですか.
- u23: いろいろ (replaces いい).
- u24: 入れる (replaces ハンカチ).
- u26: 両親, 家, うち, 勤める, plus the expression 兄弟はいますか.
- u29: expression 風が強いですね.
- u31: 今朝, 夕方, 今晩, 出かける, 疲れる, 早い, 遅い (replacing the week/year words moved to u32, and 晩).
- u33: 作る, 渡す (replace 学校 and ペン).
- u34: expression かぜをひきました.
- u35: 約束 (replaces テレビ).
- u36: お城 (replaces 〜回). Kanji 光 and 度 replace 物 (→ u15) and 回 (→ u32).
- u37: 習う (replaces ひらがな).
- u38: 走る (replaces 元気).
- u39: 学会 (replaces 来月). Fits a learner who works in research.

### 3.3 Cards removed from units, and where they are now

| Removed card (draft unit) | Still covered by |
|---|---|
| チェックアウト (u09) | expression チェックアウトは何時ですか (u10); チェックイン stays in u08 |
| レストラン (u11) | katakana practice k03 |
| ケーキ (u12) | katakana practice k01 |
| きっさてん, こうちゃ (u13) | 喫茶店, 紅茶 (u14, respelled) |
| 店内 (u13) | expression 店内でお召し上がりですか (u14) |
| ハンカチ (u20) | katakana practice k03 (added) |
| 晩 (u26) | 今晩 (u31) and the 晩ごはん note in the u31 culture note |
| ペン (u27) | katakana practice k04 (added) |
| ひらがな (u31) | hiragana practice h11 |
| やさしい (u31) | 易しい (u37) and 優しい (u28) |
| どうぞ、ご自由に (u17) | ご自由にどうぞ (u19) |

### 3.4 Duplicates

- The validator reports no duplicate vocabulary, expression or kanji.
- `docs/curriculum/tmp/ja/check-ja.mjs` reports no cross-category duplicates.
- Pairs with the same spelling but a different reading are intentional and listed in the coverage notes:
  - 人 ひと / 〜人 じん / 〜人 にん
  - 十 じゅう / とお
  - 本 / 〜本
  - 目 / 〜目
  - 〜時 / 時
  - 時間 / 〜時間 (new)

---

## 4. Korean-learner traps (where each is now taught)

| Trap | Unit |
|---|---|
| は / が (new vs given information); question word + が | u08, u23 (new) |
| が好き / が上手 / が分かる | u13, u27 |
| に乗る / を降りる; に会う; に電話する | u17, u18 (already in the draft) |
| ～が되다 → ～に なる (はるが なりました ✗) | u29 (new) |
| 쓰다 → かぶる (hat) / かける (glasses); 입다 → 着る / はく | u22 (new), u21 |
| 쯤 → ～ごろ (time) / ～ぐらい (amount) | u20 (new) |
| 열리다/열다 → 自動詞 / 他動詞 pairs with が / を | u10 (new) |
| 내 가족 vs 남의 가족 (はは / お母さん) | u26, u28 (new) |
| ～에 다니다 → に勤める; 사는 곳 に vs 일하는 곳 で | u26 |
| 약을 먹다 → 飲む; 감기에 걸리다 → かぜを ひく | u34 |
| 그 가게 (shared memory) → あの店 | u38 |
| Voiced vs voiceless (でんき / てんき, しごと, ぶたにく, じてんしゃ) | u10, u31, u15, u20 |
| Long vowels (ぼうし, おじいさん / おじさん, ぎゅうにく, せんしゅう) | u22, u28, u15, u32 |
| 촉음 (あさって, いっぱい / はっぱい, いっしゅうかん) | u32, u15 |
| ん before [n] / [m] / [ŋ] (かいだん, よんで, かんぱい) | u10, u18, u12 |

---

## 5. Workload and structure

- All 40 units are within the ranges:
  - Vocabulary: 13 in u01, 16 in the other units.
  - Expressions: 4–8.
  - Grammar points: 2 in u01, 3 in the other units.
  - Kanji: 0–5.
  - The validator gives 0 warnings.
- Section sizes (vocabulary + expressions):

  | Section | Items |
  |---|---|
  | s1 | 110 |
  | s2 | 106 |
  | s3 | 110 |
  | s4 | 109 |
  | s5 | 104 |
  | s6 | 84 |
  | s7 | 109 |
  | s8 | 129 |

  The draft's s6 had 152 items in 7 units with no checkpoint before the mock exam.
- 40 units is the validator's upper bound. Nothing was split beyond that.

---

## 6. Checkpoints

| Final | Draft | After | Level | Questions | Change |
|---|---|---|---|---|---|
| cp1 | cp1 | u05 | N5 | 18 | unchanged |
| cp2 | cp2 (u09) | **u10** | N5 | 20 | scope adds the u10 grammar; 32 kanji (was 28); reading is a hotel facility notice |
| cp3 | cp3 (u13) | **u15** | N5 | 20 | scope adds する, 〜杯, どんな, や/か, ～にします |
| cp4 | cp4 (u17) | **u20** | N5 | 20 | scope adds verb groups, ごろ/ぐらい, location words 2, route を |
| cp5 | cp5 (u21) | **u25** | N5 | 21 | scope adds wearing verbs, colours, question word + が, adverbial forms |
| **cp6** | — | **u29** | N5 | 20 | NEW mini test for s6 (family, people, hobbies, weather) |
| cp7 | cp6 (u28) | **u34** | N5 | 56 | N5 mock now covers u01–u34 (about 730 items, 103 kanji) |
| cp8 | cp7 (u34) | **u40** | N4 | 35 | 用法 1→2, 즉시 응답 2→3, 내용 이해 단문 2→1 |

How the question mixes were set:
- The question-type names follow the current JLPT format (revised from the 2020 tests onward):
  - 文字・語彙: 漢字読み, 表記, 文脈規定, 言い換え類義, and 用法 (N4 and above only).
  - 文法: 文法形式の判断, 文の組み立て, 文章の文法.
  - 読解: 内容理解 (短文 / 中文), 情報検索.
  - 聴解: 課題理解, ポイント理解, 発話表現, 即時応答.
- The N5 mock keeps the draft's 56 questions. They follow the official N5 proportions (about 67 questions: 21 文字・語彙, 17 文法, 5 読解, 24 聴解). The draft was already close to these.
- The N4 test was scaled from the official N4 total of about 85 questions, and its counts were adjusted to match.
- The cp8 scope now says 用法 starts at N4, instead of "only in N4". It also says the kanji count is the 66 kanji outside the N5 list.
- Mini tests hold at about 20 questions. Every one includes all 4 listening types.
- cp1 keeps the draft's hiragana-only spelling replacement for 表記.

---

## 7. show_ko_pron and jlpt

- `show_ko_pron` is true only for u01–u05, as in the draft. It is false for all new units.
- `jlpt` is N5 for u01–u34 and N4 for u35–u40.
- A few words that common JLPT lists place above N5 appear in N5 units because travel needs them, for example 両替, 似合う and 注文. Lists differ, so these were not relabelled.

---

## 8. Meta texts

- **overview_ko:**
  - Rewritten for 40 units and 8 sections.
  - Grammar themes now include intransitive verbs, どんな/や and wearing verbs.
  - The dictionary form starts in u27.
  - Test sizes are stated: about 20, 56 and 35 questions.
- **coverage_notes_ko:**
  - Counts are recomputed by script.
  - Per-unit N5 grammar map renumbered.
  - New [어휘 범위] paragraph lists what is deliberately left for later.
  - Same-spelling and homophone policy updated.
  - ATM spelling note added.
  - Next free ids: ja-s9, ja-u41.
- **Section descriptions:**
  - s2–s5 updated for the new units.
  - s6 and s7 are new.
  - s8 is the old s7, unchanged.
- **katakana_placement_ko:** still accurate, so unchanged.
- **pronunciation_pitfalls:** one fix (section 1.4). The rest were checked and are correct.

---

## 9. Checks run

1. `node scripts/validate-curriculum.mjs ja docs/curriculum/ja.json` gives 0 errors and 0 warnings (output above).
2. `node docs/curriculum/tmp/ja/check-ja.mjs docs/curriculum/ja.json`:
   - 861 items; 169 kanji, of which 103/103 are N5 and 66 are outside N5.
   - No cross-category duplicates.
   - One expected flag: `ATMはどこにありますか` has a katakana reading (see Remaining concerns).
3. Custom script: every kanji is placed at or after the first unit containing a word that uses it.
4. Custom script: no "|" appears in any free-text field.
5. Custom script: every "N과" reference in the texts (unit, section, checkpoint, overview, coverage) points to the right unit after renumbering.
6. Diff against the draft: lists of added, removed and moved items (summarised in section 3).

---

## 10. Remaining concerns

1. **JLPT question counts per type are not verified against the official page.** jlpt.jp was under maintenance when checked. The N5 count (about 67) and N4 count (about 85) come from knowledge of the format revised from 2020 onward. Only the section times (N5 20/40/30 min, N4 25/55/35 min) were confirmed, from secondary sources. Re-check before relying on the cp7 and cp8 ratios.
2. **Some N5 words are still not unit cards:**
   - 新聞
   - 動物, and 犬/猫 (kana practice only)
   - 机/椅子 (いす as kana practice only)
   - 鼻, 砂糖, 売る, 〜匹, 切る, 速い, 問題, 交差点
   - 強い/弱い (強い only inside an expression)
   - school words such as 教室, 宿題 and 作文

   39 of the 40 units are already at 16 vocabulary items, so these need a review unit or the N4 extension.
3. **40 units is the validator's maximum** (it warns above 40). Any new N5 content must replace items or go into a new section (ja-s9 / ja-u41+), with the validator's limit raised.
4. **Expressions used before their grammar** (〜は入っていますか in u15, お湯が出ません in u10, 〜がつきません in u10): the app must teach them as fixed phrases with no conjugation drills, as the coverage notes say.
5. **ATM in a Japanese expression** (u20) uses Latin letters, with the reading field エーティーエム. TTS and furigana must use the reading field, not the spelling.
6. **`src/content` fixtures still use the draft's 34-unit numbering.** From ja-u10 onward every id now means a different unit. Regenerate with `scripts/sections-from-curriculum.mjs` (and the unit fixtures) when the app switches to `ja.json`. This was not run here because it rewrites app content outside this task.
7. **Price kanji come fairly late:** 円 in u11, 百千万 in u24, 月火木金 in u30. Learners see them with furigana from u04. Acceptable, but these could move earlier if kanji load allows.
8. **The "mostly N4" label for the 66 kanji outside N5 is approximate.** There has been no official kanji list since 2010, and lists differ; for example, 光, 度, 暗 and 台 are N3 on some lists.
9. **Pitch notes are simplified Tokyo-standard patterns** (높-낮). The app's TTS should be spot-checked on the minimal pairs 箸/橋, 雨/飴 and 厚い/暑い.
10. **Tax-free details are current as of the change on 2026-11-01.** Kiosk procedures may change, so re-check the Japan Tourism Agency page yearly.
11. **Workload:** 39 of 40 units carry the maximum 16 vocabulary items. Units dense in new-kanji words (u29, u31, u34, u38) may exceed 15 minutes a day. If that happens, split those units into 4–5 lessons.

---

## Sources

- Japan Tourism Agency (観光庁), リファンド方式とは: https://www.mlit.go.jp/kankocho/tax-free/page01_000001_00021.html. Source for: purchases from 2026-11-01; tax-inclusive price; customs kiosk within 90 days; goods must be carried; consumables used in Japan not refunded; ¥5,000 (excluding tax) per store per day.
- Japan Tourism Agency, 免税店向け よくある質問(リファンド方式): https://www.mlit.go.jp/kankocho/tax-free/page01_000001_00024.html
- 常用漢字表 (2010 revision), for the kun readings of 館 (やかた), 家 (いえ/や), 好 (す-く/この-む) and 来 (く-る).
- JLPT format and question types: from knowledge of the format revised from the 2020 tests onward (jlpt.jp was under maintenance; see Remaining concerns 1).
