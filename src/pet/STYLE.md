# 치즈냥이 — pixel pet style guide

One pet, one species: a **치즈냥이** (orange tabby kitten) that hatches from an egg and grows with the
learner's XP. It is always cute and never punished: no adult or "cool" forms, no realistic proportions.

| Stage | Name | Size (incl. outline) | What shows the growth |
|---|---|---|---|
| 0 | 알 | 15 wide, 17 tall | tabby-striped egg; cracks 0-3 (3 = the lid lifts 2 px and the kitten peeks out: orange fur and two eyes in the gap; 19 tall) |
| 1 | 아기 | 17 tall, head 17 wide | **approved by the learner (v1)**, pinned pixel for pixel by `sprites.test.ts` |
| 2 | 어린이 | 21 tall, head 19 wide | eyes 2×4, taller ears, longer body, 2-px striped tail flicked up |
| 3 | 청소년 (final) | 24 tall, head 21 wide | knitted scarf (hanging end, gold star charm), long S-curved striped tail |

Sizes include the outline. All four stand on the same ground line, so on screen the pet visibly grows.

Learner feedback (2026-12-22): "어른이랑 마스터는 하나도 안 귀여워서 아기 어린이 청소년 정도면 될 거 같아.
아기 귀엽게 잘 만들었다." So the line ends at 청소년, and the baby is not to be changed without the learner asking.

## Files

- `sprites.json` — all pixel data (this file's format below). One sprite row per line: edit by hand.
- `sprites.ts` — types, `composeKeys` / `composePet` (body → face patch → skin outfits), run merging for SVG,
  `validateSprites` (run by the tests), `clampStage` (a stage outside 0-3, e.g. one saved by an older build,
  draws the nearest stage instead of crashing).
- `PixelPet.tsx` + `pet.css` — the inline SVG and its motions (idle breathing + blinks, cheer, shake, hatch, evolve).
- `scripts/render-pet.py` — preview sheets (Pillow):
  - `python3 scripts/render-pet.py out.png [--bg dark]` — everything: egg frames, every stage × expression, Santa.
  - `--lineup [--skin christmas]` — egg, 아기, 어린이, 청소년 side by side on one ground line.
  - `--stage N --scale 12` — one stage with a pixel grid; `--real` — 48 px and 96 px as on the phone.
  Look at every change in light and dark and at real size before committing.

## Canvas and shared rules

- 32 × 32, `viewBox="0 0 32 32"`, crisp edges. Centre column **x = 15** (bodies are drawn mirrored around it);
  bottom outline on **row 30** for every stage and the egg; ground shadow on rows 30-31 (`shadow` spans).
- 1-px outline `K` (warm dark brown) around every silhouette; inner lines (chin line, paw split, mouth) also `K`.
- Light comes from the top-left: `o` on the top-left edge and the left ear tip, the eye highlight `H` in the
  top-left pixel of **both** eyes. Shade/stripes `S` on the right and on the haunches.
- Tabby marks: three forehead stripes at x = 13 / 15 / 17 (+ the centre one a row lower), cheek stripes on the
  head's edge, stripes across the tail. Cream (`C`) muzzle, chest and paws; pink (`P`) nose and inner ears.
- Face: eyes 2 wide (2×3 baby, 2×4 kid and teen) at x = 10-11 and 19-20, a 2-px blush `B` on the row under
  each eye, shifted 1 px outward; nose `P` at x = 15 on the eyes' bottom row, then the `ω` mouth (`K` at
  13/15/17, then 14/16); one cream row under the mouth, then the chin line (teen: the scarf).
- Big head, low eyes: ears-to-chin is about 3/4 of the baby's height and still about 3/5 of the teen's.
  Growth = a little taller and wider each stage, never longer limbs, a smaller head or narrower eyes.
- Kid and teen tails are 2 px thick and ringed (the baby has a little curled stub): a stripe is a whole
  row across the tail (`SS`) with two light rows between rings. Never a per-pixel `S`/`O` checkerboard: at
  48 px it reads as noise, not stripes.
- No 1-px transparent slot or notch anywhere in a silhouette (it reads as a crack; tested): a tail either
  shares the body's outline or keeps a gap of 2 px or more, and the body under the teen's scarf is as wide as
  the scarf's lower row. Only exceptions: the ribbon bow's pinch and the approved v1 hat's ear notches.
- Everything inside x, y = 0…31 including outlines.
- Idle breathing moves the rows above `breath` down 1 px over the static rows. Put `breath` below anything that
  must stay whole (the teen's scarf and star charm: above it they would lose a row in every dip) and across a
  vertical stretch of the tail (a diagonal stretch kinks).

## Palette (`palette`, one character per colour)

`K` outline · `O` fur · `o` light fur · `S` stripes/shade · `C` cream · `c` cream shade (egg) · `P` pink ·
`B` blush · `E` eye · `H` eye highlight · `M` open mouth · `T` tear · `W` white (hat trim, pom-pom, egg shine) ·
`w` white shade · `R` Santa red · `r` dark red (ribbon) · `G` gold (star charm, hatch burst) · `g` dark gold ·
`N` scarf · `n` scarf stripe.

Skins override colours in `skinPalette`: `christmas` turns the scarf `N`/`n` green. Light/dark theme is the
app's (`data-theme` / `prefers-color-scheme`); sprites do not change with it, only the ground shadow (pet.css).

## Data format (`sprites.json`)

```
size: 32
palette, skinPalette, shadow: { color, opacity }
egg:    { frames: [4 × 32 rows], hatAnchor, shadow, outfits: { christmas: [{ id: 'eggRibbon', at }] },
          lidLift: [0, 0, 0, 2] }              rows the lid has risen per frame; the ribbon rises with it
stages: { "1" | "2" | "3": {
          body: 32 rows,                       normal face included
          faces: { blink|happy|sad|sleepy: [[x, y, key], …] },   patches over the body
          hatAnchor: [x, y], hatSize: 's'|'m'|'l',
          breath: row,                         rows above it (head, hat) dip 1 px while idle
          shadow: [[x0, x1, y], …],
          outfits: { default: [], christmas: [{ id: 'santaHat' }] } } }
accessories: { santaHat: { s, m, l }, eggRibbon: { s } }   each { rows, anchor }
```

Overlays are stamped with their `anchor` pixel on the part's `hatAnchor` (or the outfit's `at`); `.` is
transparent. Face patch and hat pixels must sit above the stage's `breath` row so they move with the head.
Do not add stages: `validateSprites` rejects anything but 1-3.

## Expressions (every stage has all five)

- `normal` — the body itself. `blink` — eyes become one `K` line on their bottom row (auto every 3-6 s).
- `happy` — `^ ^` eye arcs + open mouth `KMMMK` / `KPK` (right answer, cheer).
- `sad` — slanted brows above the eyes, eyes one row shorter with the highlight moved down, a tear `T` under the
  left eye, mouth turned down (wrong answer). Sad, never scary.
- `sleepy` — closed eyes 3 px wide and a tiny mouth (days not yet studied). Never sick, hurt or crying in bed.

## Christmas skin (크리스마스 에디션)

- Santa hat, one style in three sizes, all drawn like the v1 hat (`s`, baby) that the learner saw: a red dome
  leaning right that sits **between the ears**, a 1-row white brim centred on x = 15, and the tip flopping
  into the right ear, ending in a pom-pom (`s` 1 px, `m`/`l` 2×2 with a `w` shade at the bottom right). The
  right ear's tip stays visible above the fold; the left ear stays whole (inner pink showing). Both ears
  visible = it still reads as a cat. The hat's bottom outline lies on the row just above the eyes (as on the
  baby) and never covers eyes, blush, mouth or tear (tested). Outlines are shared with the ears, never doubled.
- The egg wears a small red ribbon tied to the lid (it rises with `lidLift`); the teen's scarf turns green
  (`skinPalette`), the star stays gold.
