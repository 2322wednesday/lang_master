import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  accessoryOverlay,
  breathRow,
  CAT_STAGES,
  clampStage,
  composeKeys,
  composePet,
  EXPRESSIONS,
  mergeRuns,
  overlayOrigin,
  paletteFor,
  runsToPaths,
  SKINS,
  SPRITES,
  SPRITE_SIZE,
  spriteBox,
  stageSprite,
  validateSprites,
  type ColorGrid,
  type SpriteData,
  type SpriteStage,
} from './sprites';
import { PixelPet, PET_MOTION_MS } from './PixelPet';

const ALL_COMBOS: { stage: SpriteStage; expression: (typeof EXPRESSIONS)[number]; eggCrack: number; skin: (typeof SKINS)[number] }[] = [];
for (const skin of SKINS) {
  for (let eggCrack = 0; eggCrack < 4; eggCrack++) ALL_COMBOS.push({ stage: 0, expression: 'normal', eggCrack, skin });
  for (const stage of CAT_STAGES) for (const expression of EXPRESSIONS) ALL_COMBOS.push({ stage, expression, eggCrack: 0, skin });
}

const opaque = (g: ColorGrid | string[][]) =>
  g.flatMap((row, y) => row.map((c, x) => ((c === null || c === '.') ? null : `${x},${y}`))).filter((v): v is string => v !== null);

/** Pixels of the given palette keys in a composed key grid, as "x,y". */
const pixelsOf = (keys: string[][], wanted: string) =>
  keys.flatMap((row, y) => row.map((k, x) => (wanted.includes(k) ? `${x},${y}` : null))).filter((v): v is string => v !== null);

// The baby the learner approved in the first review (draft v1): rows 14-30 of stage 1, pixel for pixel.
// Change it only on the learner's request.
const APPROVED_BABY = [
  '.........K...........K..........',
  '........KoKK.......KKOK.........',
  '........KOPOKKKKKKKOPOK.........',
  '........KooOOSOSOSOOOOK.........',
  '.......KoOOOOOOSOOOOOOOK........',
  '.......KOOOOOOOOOOOOOOOK........',
  '.......KOOHEOOOOOOOHEOOK........',
  '.......KSOEEOOOOOOOEEOSK........',
  '.......KOOEEOOCPCOOEEOOK........',
  '.......KOBBOCKCKCKCOBBOK........',
  '........KOOCCCKCKCCCOOK.........',
  '.........KOCCCCCCCCCOK..........',
  '.........KOKKKKKKKKKOK..K.......',
  '.........KOOCCCCCCCOOKKKOK......',
  '........KOOSCCCKCCCSOOOSOK......',
  '........KOOSCCCKCCCSOOOSK.......',
  '.........KKKKKKKKKKKKKKK........',
];

describe('sprites.json', () => {
  it('is valid: 32×32 grids, known palette keys, all faces, existing accessories', () => {
    expect(validateSprites()).toEqual([]);
    expect(SPRITES.size).toBe(SPRITE_SIZE);
  });

  it('has exactly the growth line egg → 아기 → 어린이 → 청소년 (no adult, master or grad cap)', () => {
    expect(Object.keys(SPRITES.stages).sort()).toEqual(['1', '2', '3']);
    expect(Object.keys(SPRITES.accessories).sort()).toEqual(['eggRibbon', 'santaHat']);
    const extra = { ...SPRITES, stages: { ...SPRITES.stages, 4: SPRITES.stages[3] } } as unknown as SpriteData;
    expect(validateSprites(extra)).toContain('stage 4: not in the growth line (1-3)');
  });

  it('keeps the approved v1 baby pixel for pixel', () => {
    const body = stageSprite(1).body;
    expect(body.slice(14, 31)).toEqual(APPROVED_BABY);
    expect(body.slice(0, 14).every((r) => r === '.'.repeat(32))).toBe(true);
    expect(body[31]).toBe('.'.repeat(32));
  });

  it('every body and egg frame is 32×32 with known keys', () => {
    const keys = new Set(Object.keys(SPRITES.palette));
    const grids = [...SPRITES.egg.frames, ...CAT_STAGES.map((s) => stageSprite(s).body)];
    for (const g of grids) {
      expect(g).toHaveLength(32);
      for (const row of g) {
        expect(row).toHaveLength(32);
        for (const k of row) expect(k === '.' || keys.has(k)).toBe(true);
      }
    }
  });

  it('face patches stay inside the canvas, above the breathing line, and change the face', () => {
    for (const s of CAT_STAGES) {
      const st = stageSprite(s);
      for (const e of EXPRESSIONS) {
        if (e === 'normal') continue;
        const patch = st.faces[e]!;
        expect(patch.length, `stage ${s} ${e}`).toBeGreaterThan(0);
        for (const [x, y, k] of patch) {
          expect(x >= 0 && x < 32 && y >= 0 && y < 32, `stage ${s} ${e} (${x},${y})`).toBe(true);
          expect(y, `stage ${s} ${e} row ${y} must move with the head`).toBeLessThan(st.breath);
          expect(k === '.' || k in SPRITES.palette).toBe(true);
        }
        const normal = composeKeys({ stage: s }).map((r) => r.join(''));
        const other = composeKeys({ stage: s, expression: e }).map((r) => r.join(''));
        expect(other).not.toEqual(normal);
      }
    }
  });

  it('hats and ribbons stay inside the canvas and move with the head', () => {
    const parts = [
      { name: 'egg', part: SPRITES.egg, breath: 32 },
      ...CAT_STAGES.map((s) => ({ name: `stage ${s}`, part: stageSprite(s), breath: stageSprite(s).breath })),
    ];
    for (const { name, part, breath } of parts) {
      for (const skin of SKINS) {
        for (const o of part.outfits[skin] ?? []) {
          const ov = accessoryOverlay(o.id, o.size ?? ('hatSize' in part ? part.hatSize : undefined));
          expect(ov, `${name} ${o.id}`).toBeDefined();
          const [ox, oy] = overlayOrigin(ov!, o.at ?? part.hatAnchor);
          ov!.rows.forEach((row, dy) => {
            [...row].forEach((k, dx) => {
              if (k === '.') return;
              const x = ox + dx;
              const y = oy + dy;
              expect(x >= 0 && x < 32 && y >= 0 && y < 32, `${name} ${skin} ${o.id} pixel (${x},${y})`).toBe(true);
              expect(y, `${name} ${skin} ${o.id} pixel (${x},${y}) below the head`).toBeLessThan(breath);
            });
          });
        }
      }
    }
  });

  it('the Christmas skin puts a Santa hat on every cat stage and a ribbon on the egg; 기본 wears nothing', () => {
    const red = paletteFor('christmas').R;
    for (const s of CAT_STAGES) {
      expect(stageSprite(s).outfits.christmas?.map((o) => o.id)).toEqual(['santaHat']);
      expect(stageSprite(s).outfits.default ?? []).toEqual([]);
      expect(composePet({ stage: s, skin: 'christmas' }).flat()).toContain(red);
      expect(composePet({ stage: s }).flat()).not.toContain(red);
    }
    expect(SPRITES.egg.outfits.christmas?.map((o) => o.id)).toEqual(['eggRibbon']);
    expect(composeKeys({ stage: 0, skin: 'christmas' }).flat()).toContain('R');
    expect(composeKeys({ stage: 0 }).flat()).not.toContain('R');
    // one hat size per stage, growing with the head
    expect(CAT_STAGES.map((s) => stageSprite(s).hatSize)).toEqual(['s', 'm', 'l']);
  });

  it('the Santa hat never hides the eyes or the face', () => {
    for (const s of CAT_STAGES) {
      for (const e of EXPRESSIONS) {
        const plain = composeKeys({ stage: s, expression: e });
        const santa = composeKeys({ stage: s, expression: e, skin: 'christmas' });
        // every eye, highlight, blush, mouth, tear pixel is still there under the hat
        const face = pixelsOf(plain, 'EHBMT');
        expect(face.length, `stage ${s} ${e}`).toBeGreaterThan(0);
        for (const p of face) {
          const [x, y] = p.split(',').map(Number);
          expect(santa[y][x], `stage ${s} ${e} (${p})`).toBe(plain[y][x]);
        }
      }
      // the hat (with its outline) ends above the top row of the eyes
      const eyesTop = Math.min(...pixelsOf(composeKeys({ stage: s }), 'EH').map((p) => Number(p.split(',')[1])));
      const st = stageSprite(s);
      const ov = accessoryOverlay('santaHat', st.hatSize)!;
      const [, oy] = overlayOrigin(ov, st.hatAnchor);
      expect(oy + ov.rows.length - 1, `stage ${s}`).toBeLessThan(eyesTop);
    }
  });

  it('shadows are inside the canvas', () => {
    for (const part of [SPRITES.egg, ...CAT_STAGES.map((s) => stageSprite(s))]) {
      for (const [x0, x1, y] of part.shadow) {
        expect(x0 >= 0 && x1 < 32 && x0 <= x1 && y >= 0 && y < 32).toBe(true);
      }
    }
  });

  it('the pet grows gently: about 16 → 20 → 24 px tall, wider each stage, all on one ground line', () => {
    const box = (stage: SpriteStage) => spriteBox({ stage });
    const height = (stage: SpriteStage) => box(stage).y1 - box(stage).y0 + 1;
    expect(height(1)).toBe(17); // outline included
    expect(height(2)).toBeGreaterThanOrEqual(19);
    expect(height(2)).toBeLessThanOrEqual(21);
    expect(height(3)).toBeGreaterThanOrEqual(23);
    expect(height(3)).toBeLessThanOrEqual(24);
    // head width (widest row above the chin) grows: 17 → 19 → 21 px
    const headWidth = (stage: 1 | 2 | 3) => {
      const body = stageSprite(stage).body;
      const top = box(stage).y0;
      return Math.max(...body.slice(top, top + 10).map((r) => r.lastIndexOf('K') - r.indexOf('K') + 1));
    };
    expect([headWidth(1), headWidth(2), headWidth(3)]).toEqual([17, 19, 21]);
    for (const stage of [0, 1, 2, 3] as const) expect(box(stage).y1, `stage ${stage}`).toBe(30);
  });

  it('egg frame 3: the lid lifts and the orange kitten peeks out with two shining eyes; the ribbon rises with the lid', () => {
    expect(SPRITES.egg.lidLift).toEqual([0, 0, 0, 2]);
    const box = (crack: number) => spriteBox({ stage: 0, eggCrack: crack });
    expect(box(3).y0).toBe(box(0).y0 - 2);
    expect(box(3).y1).toBe(30);
    // between the lid and the shell: orange fur and two eyes (H over E, like the cat's eyes), symmetric around x = 15
    const f3 = composeKeys({ stage: 0, eggCrack: 3 });
    const gap = f3.slice(18, 21).map((r) => r.join('').slice(9, 22));
    expect(gap.join('')).toMatch(/O/);
    expect(pixelsOf(f3, 'H')).toEqual(['11,18', '18,18']);
    for (const [x, y] of [[12, 18], [11, 19], [12, 19], [19, 18], [18, 19], [19, 19]]) expect(f3[y][x]).toBe('E');
    // the ribbon is tied to the lid: frame 3 shows it 2 rows higher, unchanged
    const ribbon = (crack: number) =>
      pixelsOf(composeKeys({ stage: 0, eggCrack: crack, skin: 'christmas' }), 'Rr').map((p) => p.split(',').map(Number));
    expect(ribbon(3)).toEqual(ribbon(0).map(([x, y]) => [x, y - 2]));
  });

  it('the 청소년 scarf and star charm move with the head while breathing (no thinning in the idle dip)', () => {
    const st = stageSprite(3);
    const keys = composeKeys({ stage: 3 });
    const band = keys.findIndex((row) => row.includes('N'));
    expect(band).toBeGreaterThan(0);
    expect(band + 1, 'both scarf rows above the breath line').toBeLessThan(st.breath);
    for (const p of pixelsOf(keys, 'Gg')) expect(Number(p.split(',')[1]), `star ${p}`).toBeLessThan(st.breath);
  });

  it('clean silhouettes: no 1-px transparent slots or orphan pixels (tails keep a 2-px gap or share the outline)', () => {
    const slots = (keys: string[][]) => {
      const op = (x: number, y: number) => x >= 0 && y >= 0 && x < 32 && y < 32 && keys[y][x] !== '.';
      const out: string[] = [];
      keys.forEach((row, y) =>
        row.forEach((k, x) => {
          if (k === '.' && ((op(x - 1, y) && op(x + 1, y)) || (op(x, y - 1) && op(x, y + 1)))) out.push(`slot ${x},${y}`);
          if (k !== '.' && !op(x - 1, y) && !op(x + 1, y) && !op(x, y - 1) && !op(x, y + 1)) out.push(`orphan ${x},${y}`);
        }),
      );
      return out;
    };
    for (const c of ALL_COMBOS.filter((c) => c.skin === 'default')) expect(slots(composeKeys(c)), JSON.stringify(c)).toEqual([]);
    // Santa hats m and l sit flush on the 어린이 / 청소년 heads (the v1 hat on the baby keeps its approved ear notches)
    for (const stage of [2, 3] as const) {
      for (const expression of EXPRESSIONS) expect(slots(composeKeys({ stage, expression, skin: 'christmas' })), `stage ${stage} ${expression}`).toEqual([]);
    }
  });

  it('the 청소년 (final form) wears the scarf and the gold star charm; the younger cats do not', () => {
    const gold = SPRITES.palette.G;
    expect(composePet({ stage: 3 }).flat()).toContain(gold);
    expect(composePet({ stage: 3 }).flat()).toContain(paletteFor('default').N);
    for (const s of [1, 2] as const) {
      expect(composePet({ stage: s }).flat()).not.toContain(gold);
      expect(composePet({ stage: s }).flat()).not.toContain(paletteFor('default').N);
    }
  });
});

describe('composePet', () => {
  it('works for every stage × expression × egg crack × skin', () => {
    for (const combo of ALL_COMBOS) {
      const g = composePet(combo);
      expect(g).toHaveLength(32);
      for (const row of g) {
        expect(row).toHaveLength(32);
        for (const c of row) expect(c === null || /^#[0-9a-f]{6}$/i.test(c)).toBe(true);
      }
      expect(opaque(g).length, JSON.stringify(combo)).toBeGreaterThan(80);
    }
  });

  it('out-of-range stages draw the nearest stage instead of crashing', () => {
    expect([-1, 0, 0.5, 1, 2, 2.7, 3, 4, 5, 99, Number.NaN].map(clampStage)).toEqual([0, 0, 0, 1, 2, 2, 3, 3, 3, 3, 0]);
    const teen = JSON.stringify(composeKeys({ stage: 3 }));
    for (const old of [4, 5]) {
      expect(JSON.stringify(composeKeys({ stage: old as SpriteStage }))).toBe(teen);
      expect(breathRow(old as SpriteStage)).toBe(breathRow(3));
      const html = renderToStaticMarkup(createElement(PixelPet, { stage: old as SpriteStage, fromStage: 4 as SpriteStage, motion: 'evolve' }));
      expect(html).toContain('data-stage="3"');
    }
    expect(renderToStaticMarkup(createElement(PixelPet, { stage: 5 as SpriteStage }))).toContain('data-stage="3"');
    // below 1, fractional or not a number: the egg (composeKeys used to read the egg's missing body and throw)
    const egg = JSON.stringify(composeKeys({ stage: 0 }));
    for (const odd of [-1, 0.5, Number.NaN]) {
      expect(JSON.stringify(composeKeys({ stage: odd as SpriteStage })), String(odd)).toBe(egg);
      expect(() => spriteBox({ stage: odd as SpriteStage })).not.toThrow();
    }
  });

  it('validateSprites rejects a lidLift that does not fit the egg frames', () => {
    const bad = { ...SPRITES, egg: { ...SPRITES.egg, lidLift: [0, 0, 2] } } as SpriteData;
    expect(validateSprites(bad)).toContain('egg lidLift: 3 values, want one per frame');
    const neg = { ...SPRITES, egg: { ...SPRITES.egg, lidLift: [0, 0, 0, -1] } } as SpriteData;
    expect(validateSprites(neg)).toContain('egg lidLift[3]: -1 is not a row count');
  });

  it('egg frames differ and clamp out-of-range cracks', () => {
    const frames = [0, 1, 2, 3].map((c) => JSON.stringify(composeKeys({ stage: 0, eggCrack: c })));
    expect(new Set(frames).size).toBe(4);
    expect(JSON.stringify(composeKeys({ stage: 0, eggCrack: 9 }))).toBe(frames[3]);
    expect(JSON.stringify(composeKeys({ stage: 0, eggCrack: -2 }))).toBe(frames[0]);
  });

  it('the skin palette recolours (scarf turns green at Christmas)', () => {
    expect(paletteFor('christmas').N).not.toBe(paletteFor('default').N);
    expect(composePet({ stage: 3 }).flat()).toContain(paletteFor('default').N);
    expect(composePet({ stage: 3, skin: 'christmas' }).flat()).toContain(paletteFor('christmas').N);
    expect(composePet({ stage: 3, skin: 'christmas' }).flat()).not.toContain(paletteFor('default').N);
  });

  it('silhouette keeps the shape: outline stays, the rest turns white', () => {
    for (const stage of CAT_STAGES) {
      const normal = composePet({ stage });
      const sil = composePet({ stage, silhouette: true });
      expect(opaque(sil)).toEqual(opaque(normal));
      expect(new Set(sil.flat().filter(Boolean))).toEqual(new Set([SPRITES.palette.K, '#ffffff']));
    }
  });
});

describe('mergeRuns', () => {
  it('rebuilds the exact grid and keeps every sprite to a few hundred blocks', () => {
    for (const combo of ALL_COMBOS) {
      const g = composePet(combo);
      const runs = mergeRuns(g);
      expect(runs.length, JSON.stringify(combo)).toBeLessThan(300);
      const back: ColorGrid = Array.from({ length: 32 }, () => Array<string | null>(32).fill(null));
      for (const r of runs) {
        for (let y = r.y; y < r.y + r.h; y++) {
          for (let x = r.x; x < r.x + r.w; x++) {
            expect(back[y][x], `overlap at ${x},${y}`).toBeNull();
            back[y][x] = r.color;
          }
        }
      }
      expect(back).toEqual(g);
    }
  });

  it('respects the row window used for the breathing split', () => {
    for (const stage of CAT_STAGES) {
      const g = composePet({ stage });
      const cut = breathRow(stage);
      const upper = mergeRuns(g, 0, cut);
      const lower = mergeRuns(g, cut, 32);
      expect(upper.every((r) => r.y + r.h <= cut)).toBe(true);
      expect(lower.every((r) => r.y >= cut)).toBe(true);
      const count = (rs: typeof upper) => rs.reduce((n, r) => n + r.w * r.h, 0);
      expect(count(upper) + count(lower)).toBe(opaque(g).length);
    }
    expect(breathRow(0)).toBe(0);
  });

  it('runsToPaths makes one path per colour', () => {
    const runs = mergeRuns(composePet({ stage: 3, skin: 'christmas' }));
    const paths = runsToPaths(runs);
    expect(new Set(paths.map((p) => p.fill)).size).toBe(paths.length);
    expect(paths.length).toBeLessThan(24);
    for (const p of paths) expect(p.d).toMatch(/^(M\d+ \d+h\d+v\d+h-\d+z)+$/);
  });
});

describe('PixelPet', () => {
  it('renders an accessible inline SVG', () => {
    const html = renderToStaticMarkup(createElement(PixelPet, { stage: 3, title: '치즈 (청소년)', size: 64 }));
    expect(html).toMatch(/^<svg[^>]*viewBox="0 0 32 32"/);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="치즈 (청소년)"');
    expect(html).toContain('shape-rendering="crispEdges"');
    expect(html).toContain('width="64"');
    expect(html).toContain('pp-idle');
    expect((html.match(/<path /g) ?? []).length).toBeLessThan(40);
  });

  it('defaults: 96 px, idle, default label; egg shows its crack frame', () => {
    const html = renderToStaticMarkup(createElement(PixelPet, { stage: 0, eggCrack: 2 }));
    expect(html).toContain('width="96"');
    expect(html).toContain('aria-label="치즈냥이"');
    expect(html).toContain('data-crack="2"');
    expect(html).toContain('pp-egg');
    // out-of-range cracks are clamped like the drawing, so the rocking speed (pet.css) matches the frame shown
    expect(renderToStaticMarkup(createElement(PixelPet, { stage: 0, eggCrack: (7 as number) as 3 }))).toContain('data-crack="3"');
    expect(renderToStaticMarkup(createElement(PixelPet, { stage: 0, eggCrack: Number.NaN as 0 }))).toContain('data-crack="0"');
  });

  it('the Christmas skin draws the Santa hat red; 기본 does not', () => {
    const red = paletteFor('christmas').R;
    for (const stage of CAT_STAGES) {
      expect(renderToStaticMarkup(createElement(PixelPet, { stage, skin: 'christmas' }))).toContain(`fill="${red}"`);
      expect(renderToStaticMarkup(createElement(PixelPet, { stage }))).not.toContain(`fill="${red}"`);
    }
  });

  it('starts a hatch on the egg (no flash of the kitten) and an evolve on the old stage', () => {
    const hatch = renderToStaticMarkup(createElement(PixelPet, { stage: 1, motion: 'hatch' }));
    expect(hatch).toContain('data-stage="0"');
    expect(hatch).toContain('pp-hatch-wobble');
    const evolve = renderToStaticMarkup(createElement(PixelPet, { stage: 3, motion: 'evolve' }));
    expect(evolve).toContain('data-stage="2"');
    expect(evolve).toContain('pp-flicker');
  });

  describe('timers', () => {
    let root: Root | null = null;
    let host: HTMLElement | null = null;
    afterEach(() => {
      if (root) act(() => root!.unmount());
      host?.remove();
      root = null;
      host = null;
      vi.useRealTimers();
    });
    const mount = (props: Parameters<typeof PixelPet>[0]) => {
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
      host = document.createElement('div');
      document.body.appendChild(host);
      root = createRoot(host);
      act(() => root!.render(createElement(PixelPet, props)));
      return host;
    };

    it('blinks now and then while idle and clears its timer on unmount', () => {
      vi.useFakeTimers();
      const el = mount({ stage: 2 });
      const markup = () => el.innerHTML;
      const open = markup();
      let sawBlink = false;
      for (let i = 0; i < 80 && !sawBlink; i++) {
        act(() => {
          vi.advanceTimersByTime(100);
        });
        if (markup() !== open) sawBlink = true;
      }
      expect(sawBlink).toBe(true);
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      act(() => root!.unmount());
      root = null;
      expect(vi.getTimerCount()).toBe(0);
    });

    it('does not blink when motion is "none" or the face is not normal', () => {
      vi.useFakeTimers();
      mount({ stage: 2, motion: 'none' });
      expect(vi.getTimerCount()).toBe(0);
      act(() => root!.unmount());
      root = null;
      mount({ stage: 2, expression: 'happy' });
      expect(vi.getTimerCount()).toBe(0);
    });

    it('runs the hatch sequence to the kitten and reports the end once', () => {
      vi.useFakeTimers();
      const onMotionEnd = vi.fn();
      const el = mount({ stage: 1, motion: 'hatch', onMotionEnd });
      const svg = () => el.querySelector('svg')!;
      expect(svg().getAttribute('data-stage')).toBe('0');
      act(() => {
        vi.advanceTimersByTime(1200);
      });
      expect(svg().getAttribute('class')).toContain('pp-flash');
      act(() => {
        vi.advanceTimersByTime(PET_MOTION_MS.hatch);
      });
      expect(svg().getAttribute('data-stage')).toBe('1');
      expect(svg().getAttribute('class')).toContain('pp-idle');
      expect(onMotionEnd).toHaveBeenCalledTimes(1);
    });

    it('evolves from the previous stage to the new one (아기 → 어린이 → 청소년)', () => {
      vi.useFakeTimers();
      for (const stage of [2, 3] as const) {
        const onMotionEnd = vi.fn();
        const el = mount({ stage, motion: 'evolve', onMotionEnd });
        const svg = () => el.querySelector('svg')!;
        expect(svg().getAttribute('data-stage')).toBe(String(stage - 1));
        act(() => {
          vi.advanceTimersByTime(PET_MOTION_MS.evolve + 50);
        });
        expect(svg().getAttribute('data-stage')).toBe(String(stage));
        expect(onMotionEnd).toHaveBeenCalledTimes(1);
        act(() => root!.unmount());
        root = null;
        host?.remove();
      }
    });

    it('cheer reports its end after the jump; unmount mid-motion leaves no timers', () => {
      vi.useFakeTimers();
      const onMotionEnd = vi.fn();
      mount({ stage: 2, expression: 'happy', motion: 'cheer', onMotionEnd });
      act(() => {
        vi.advanceTimersByTime(PET_MOTION_MS.cheer + 10);
      });
      expect(onMotionEnd).toHaveBeenCalledTimes(1);
      act(() => root!.unmount());
      root = null;
      mount({ stage: 1, motion: 'hatch' });
      act(() => root!.unmount());
      root = null;
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
