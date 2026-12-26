# Lang Master

Personal daily study app (PWA) for English and Japanese. Korean UI, used on an iPhone from the home screen, offline-first, no API key. It is deployed to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`.

- Spec: `docs/SPEC.md`. Content model: `src/types/content.ts`. Curriculum blueprints: `docs/curriculum/{ja,en,toeic}.json` (+ `*.review.md`). Research notes: `docs/research/`.
- Stack: Vite + React + TypeScript, zustand, idb-keyval, ts-fsrs, vite-plugin-pwa, vitest.

## Commands

```bash
npm run dev                                   # local dev server
npm test                                      # vitest
npm run typecheck                             # tsc --noEmit
npm run build                                 # typecheck + production build (BASE_PATH=/<repo>/ in CI)
node scripts/validate-content.mjs [files…]    # content rules (exit 1 on errors); CONTENT_DIR=<dir> to check a staging tree
node scripts/validate-practice.mjs <file>     # langmaster.practice.v1 packs
node scripts/sections-from-curriculum.mjs     # docs/curriculum → src/content/sections.json (course outline)
node scripts/build-manifest.mjs               # sections.json + content files → src/content/manifest.json
node scripts/audio/lines.mjs --missing        # what the app says that has no recorded voice yet
node scripts/audio/build-packs.mjs            # audio/ → public/audio/ (also part of dev and build)
```

Run `build-manifest` after adding or removing any unit, deck set or checkpoint file; units listed in `sections.json` without a file show as "준비 중".

## Content layout

```
src/content/ja/kana.json                 kana chars + kana lessons
src/content/ja/units/ja-uNN.json         Japanese units (UnitContent)
src/content/ja/checkpoints/ja-cpNN.json  JLPT-style checkpoint tests
src/content/en/units/en-{c,a,b}NN.json   English units: c = conversation, a = academic, b = business
src/content/en/deck/en-tNN.json          TOEIC 850 deck sets; en-dNN = C1 deck sets
src/content/<lang>/practice/<unit>.json  extra practice packs (langmaster.practice.v1)
audio/clips.json, audio/<lang>/<key>.mp3  recorded voices of everything above (docs/SPEC.md §3.21)
```

Ids follow `docs/SPEC.md` §7 (items `<unit>-w01/-e01/-k01`, exercises `<unit>-x01`, lessons `<unit>-l1`, practice items `<unit>-ai01`…). Never change an existing item id: learners' review cards are keyed by it.

## Requests pasted from the app

The app's "Claude Code에 보내기" button produces a block that starts with `[Lang Master → Claude Code]`, followed by `요청:` (numbered requests and questions) and `학습 현황` (progress summary: finished units, weak cards, recent mistakes, JLPT scores). When one is pasted:

1. **질문** — answer in Korean in the chat. If the question exposes a mistake in built-in content, fix the content file too.
2. **연습 문제 요청** (more practice for a unit, a weak area, recent mistakes) — add items to `src/content/<lang>/practice/<unit_id>.json` (create it if missing; keep existing items and continue the id sequence). Use only material taught up to that unit (check the unit file and the curriculum); JA sentences use ruby markup `{漢字|かんじ}`; every item has exactly one correct answer and a Korean `explain_ko`. EN mcq items may carry `choices_ko` (a short Korean meaning per choice, same order, `""` for a Korean choice), shown under every choice after answering. Target the weak cards and mistakes listed in the progress summary. Validate with `validate-practice.mjs`.
3. **대화 예문·새 콘텐츠 요청** — follow the blueprint in `docs/curriculum/` and the content model; validate with `validate-content.mjs`, then run `build-manifest`.
4. Record the new sentences and words: `scripts/audio/README.md`, "Adding clips after a content change" (speech workspace: `LM_TTS_HOME=~/.local/share/lang-master-tts`, needs an idle GPU). Without that workspace or a GPU deploy anyway and say so in the summary: the phone's own voice reads what has no recording.
5. Then run `npm test` and `npm run build`. The learner has approved deploying without asking: when validation, tests and build all pass, commit and push to `main` (pushing deploys; the app shows a "새 버전" prompt on next open), then summarize in Korean what changed. If any check fails, fix it or report it instead of pushing.

## Rules

- The repository is public (GitHub Pages). Never commit personal details (name, email, test scores, school or employer). The learner's own profile text lives only in the app's settings on the phone.
- Content quality is the product: natural sentences, correct readings, natural Korean, one correct answer per exercise. Write original sentences; do not copy textbooks or word books.
- EN content carries tap-to-gloss and choice meanings (`docs/SPEC.md` §3.20): `glosses` for every English sentence of a unit or deck set (exact sentence → entries in sentence order: the words as they appear, " … " between the parts of an interrupted phrase, the Korean meaning in that sentence, `base` for the dictionary form), `choicesKo` on exercises with English choices, and `rightKo` / `wrongKo` on every item `avoid` pair (the Korean lines under the ✓ and ✗ sentences of the generated "더 자연스러운 문장을 고르세요" question: what each sentence says, the wrong one with a short tag such as (어색한 직역) or (문법 오류: …) that agrees with `why`). `validate-content.mjs` enforces all three, so add them whenever you add or change an English sentence, exercise or avoid pair.
- Recorded clips are found by a key made from the spoken text (`src/lib/spoken.ts`): never change `spokenText`, `clipText` or `lineKey`, and never rename files in `audio/`. A sentence whose text changes gets a new key and needs a new recording. When only its furigana was wrong, the key stays but the clip says the wrong reading: delete its entry from `audio/clips.json` and record it again. Only synthetic or properly licensed voices, never a clone of a real person.
- The learner's iPhone widget (`docs/SPEC.md` §3.22) reads the feed of `src/lib/widgetFeed.ts`: never rename its file or change what a field means, and change the widget too when the streak rules in `src/lib/gamify.ts` change. Never commit the id or address of the gist, and never ask for the GitHub token in the chat: it is pasted only into the app.
- Study-day logic uses Asia/Seoul with a 04:00 rollover (`src/lib/dates.ts`); keep tests timezone-independent.
