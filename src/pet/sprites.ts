// 치즈냥이 sprite data (sprites.json) + pure composition helpers for the pixel pet.
// Growth line: 0 알 (egg) → 1 아기 → 2 어린이 → 3 청소년 (final form).
// Format and drawing rules: src/pet/STYLE.md. Preview sheet: `python3 scripts/render-pet.py out.png`.
import raw from './sprites.json';

export const SPRITE_SIZE = 32;

export type SpriteStage = 0 | 1 | 2 | 3;
export type SpriteExpression = 'normal' | 'blink' | 'happy' | 'sad' | 'sleepy';
export type SpriteSkin = 'default' | 'christmas';
export type EggCrack = 0 | 1 | 2 | 3;
export type HatSize = 's' | 'm' | 'l';

/** [x, y, paletteKey] — one pixel of a face patch; key '.' erases. */
export type PixelPatch = [x: number, y: number, key: string];
/** [x0, x1, y] — an inclusive horizontal span of the ground shadow. */
export type ShadowSpan = [x0: number, x1: number, y: number];

/** A small sprite drawn on top of the body. `anchor` is the overlay pixel that lands on the target point. */
export interface Overlay {
  rows: string[];
  anchor: [number, number];
}

/** An accessory worn in a skin: `id` in `accessories`; `size`/`at` default to the part's hatSize/hatAnchor. */
export interface Outfit {
  id: string;
  size?: HatSize;
  at?: [number, number];
}

interface PartBase {
  hatAnchor: [number, number];
  shadow: ShadowSpan[];
  outfits: Partial<Record<SpriteSkin, Outfit[]>>;
}

export interface StageSprite extends PartBase {
  body: string[];
  faces: Partial<Record<Exclude<SpriteExpression, 'normal'>, PixelPatch[]>>;
  hatSize: HatSize;
  /** First row of the static lower body; rows above it (head, hat) dip 1 px in the idle breathing loop. */
  breath: number;
}

export interface EggSprite extends PartBase {
  frames: string[][];
  /** Rows the lid has risen in each frame (the last frame lifts it to show the kitten peeking out).
   *  Outfits worn on the lid (the Christmas ribbon) rise with it. Missing = 0 for every frame. */
  lidLift?: number[];
}

export interface SpriteData {
  size: number;
  palette: Record<string, string>;
  skinPalette: Partial<Record<SpriteSkin, Record<string, string>>>;
  shadow: { color: string; opacity: number };
  egg: EggSprite;
  stages: Record<'1' | '2' | '3', StageSprite>;
  accessories: Record<string, Partial<Record<HatSize, Overlay>>>;
}

export const SPRITES = raw as unknown as SpriteData;

export const EXPRESSIONS: readonly SpriteExpression[] = ['normal', 'blink', 'happy', 'sad', 'sleepy'];
export const SKINS: readonly SpriteSkin[] = ['default', 'christmas'];
/** The hatched stages: 1 아기, 2 어린이, 3 청소년 (final form). */
export const CAT_STAGES = [1, 2, 3] as const;

/** Palette key → colour for a skin (base palette + the skin's overrides). */
export function paletteFor(skin: SpriteSkin = 'default', data: SpriteData = SPRITES): Record<string, string> {
  return { ...data.palette, ...(data.skinPalette[skin] ?? {}) };
}

/**
 * Any number → a stage that has art: below 1 (or not a number) → the egg, above 3 → 청소년, fractions round
 * down. Keeps the renderer safe from out-of-range values, e.g. a stage saved by an older 6-stage build.
 */
export function clampStage(stage: number): SpriteStage {
  if (!(stage >= 1)) return 0;
  return Math.min(3, Math.floor(stage)) as SpriteStage;
}

export function stageSprite(stage: Exclude<SpriteStage, 0>, data: SpriteData = SPRITES): StageSprite {
  const s = clampStage(stage) || 1;
  return data.stages[String(s) as keyof SpriteData['stages']];
}

/** The overlay of an accessory in the wanted size, falling back to its first size. */
export function accessoryOverlay(id: string, size?: HatSize, data: SpriteData = SPRITES): Overlay | undefined {
  const sizes = data.accessories[id];
  if (!sizes) return undefined;
  if (size && sizes[size]) return sizes[size];
  const first = (Object.keys(sizes) as HatSize[]).sort()[0];
  return first ? sizes[first] : undefined;
}

/** Top-left canvas position of an overlay placed with its anchor on `at`. */
export function overlayOrigin(ov: Overlay, at: [number, number]): [number, number] {
  return [at[0] - ov.anchor[0], at[1] - ov.anchor[1]];
}

export interface ComposeOptions {
  stage: SpriteStage;
  expression?: SpriteExpression;
  eggCrack?: EggCrack | number;
  skin?: SpriteSkin;
}

function partOf(stage: SpriteStage, data: SpriteData): StageSprite | EggSprite {
  const s = clampStage(stage);
  return s === 0 ? data.egg : stageSprite(s, data);
}

/** Egg frame index for a crack value: rounded and clamped to the frames there are (NaN → 0). */
export function eggFrameIndex(eggCrack: number | undefined, data: SpriteData = SPRITES): number {
  const last = data.egg.frames.length - 1;
  return Math.max(0, Math.min(last, Math.round(eggCrack ?? 0) || 0));
}

/** 32×32 grid of palette keys ('.' = transparent): body or egg frame → face patch → outfits (skin). */
export function composeKeys(opts: ComposeOptions, data: SpriteData = SPRITES): string[][] {
  const { expression = 'normal', skin = 'default' } = opts;
  const stage = clampStage(opts.stage);
  const part = partOf(stage, data);
  let rows: string[];
  let lift = 0;
  if (stage === 0) {
    const frame = eggFrameIndex(opts.eggCrack, data);
    rows = data.egg.frames[frame];
    lift = data.egg.lidLift?.[frame] ?? 0;
  } else {
    rows = (part as StageSprite).body;
  }
  const grid = rows.map((r) => r.split(''));
  const put = (x: number, y: number, k: string) => {
    if (x >= 0 && y >= 0 && x < SPRITE_SIZE && y < SPRITE_SIZE) grid[y][x] = k;
  };
  if (stage !== 0 && expression !== 'normal') {
    for (const [x, y, k] of (part as StageSprite).faces[expression] ?? []) put(x, y, k);
  }
  for (const outfit of part.outfits[skin] ?? []) {
    const ov = accessoryOverlay(outfit.id, outfit.size ?? (part as StageSprite).hatSize, data);
    if (!ov) continue;
    const [ax, ay] = outfit.at ?? part.hatAnchor;
    const [ox, oy] = overlayOrigin(ov, [ax, ay - lift]);
    ov.rows.forEach((row, dy) => {
      for (let dx = 0; dx < row.length; dx++) if (row[dx] !== '.') put(ox + dx, oy + dy, row[dx]);
    });
  }
  return grid;
}

export type ColorGrid = (string | null)[][];

/** Colours for `composeKeys` (null = transparent). `silhouette`: outline stays, everything else turns white. */
export function composePet(opts: ComposeOptions & { silhouette?: boolean }, data: SpriteData = SPRITES): ColorGrid {
  const pal = paletteFor(opts.skin ?? 'default', data);
  return keysToColors(composeKeys(opts, data), pal, opts.silhouette);
}

export function keysToColors(keys: string[][], pal: Record<string, string>, silhouette = false): ColorGrid {
  return keys.map((row) =>
    row.map((k) => {
      if (k === '.') return null;
      if (silhouette) return k === 'K' ? pal.K : '#ffffff';
      return pal[k] ?? null;
    }),
  );
}

/** A merged block of same-coloured pixels: `w` wide, `h` tall, top-left (x, y). */
export interface Run {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

/** Run-length merge for rendering: horizontal runs per row, then identical runs stacked in consecutive rows
 *  are joined into taller blocks. Rows outside [fromRow, toRow) are skipped. */
export function mergeRuns(grid: ColorGrid, fromRow = 0, toRow = grid.length): Run[] {
  const out: Run[] = [];
  let open = new Map<string, Run>(); // `${x}:${w}:${color}` → block still growing downward
  for (let y = Math.max(0, fromRow); y < Math.min(grid.length, toRow); y++) {
    const next = new Map<string, Run>();
    const row = grid[y];
    let x = 0;
    while (x < row.length) {
      const c = row[x];
      if (c === null) {
        x++;
        continue;
      }
      let w = 1;
      while (x + w < row.length && row[x + w] === c) w++;
      const key = `${x}:${w}:${c}`;
      const prev = open.get(key);
      if (prev && prev.y + prev.h === y) {
        prev.h++;
        next.set(key, prev);
      } else {
        const run = { x, y, w, h: 1, color: c };
        out.push(run);
        next.set(key, run);
      }
      x += w;
    }
    open = next;
  }
  return out;
}

/** One SVG path per colour from merged runs: [{ fill, d }]. */
export function runsToPaths(runs: Run[]): { fill: string; d: string }[] {
  const byColor = new Map<string, string[]>();
  for (const r of runs) {
    const list = byColor.get(r.color) ?? [];
    list.push(`M${r.x} ${r.y}h${r.w}v${r.h}h-${r.w}z`);
    byColor.set(r.color, list);
  }
  return [...byColor].map(([fill, parts]) => ({ fill, d: parts.join('') }));
}

/** Ground-shadow spans of a stage as a path `d` (drawn translucent under the sprite). */
export function shadowPath(stage: SpriteStage, data: SpriteData = SPRITES): string {
  return partOf(stage, data)
    .shadow.map(([x0, x1, y]) => `M${x0} ${y}h${x1 - x0 + 1}v1h-${x1 - x0 + 1}z`)
    .join('');
}

/** Row where the static lower body starts; rows above it dip in the breathing loop (0 for the egg: all static). */
export function breathRow(stage: SpriteStage, data: SpriteData = SPRITES): number {
  const s = clampStage(stage);
  return s === 0 ? 0 : stageSprite(s, data).breath;
}

/** Bounding box of the opaque pixels (inclusive), e.g. to place a "Zzz" bubble next to the head. */
export function spriteBox(opts: ComposeOptions, data: SpriteData = SPRITES): { x0: number; y0: number; x1: number; y1: number } {
  const keys = composeKeys(opts, data);
  let x0 = SPRITE_SIZE, y0 = SPRITE_SIZE, x1 = -1, y1 = -1;
  keys.forEach((row, y) =>
    row.forEach((k, x) => {
      if (k === '.') return;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }),
  );
  return { x0, y0, x1, y1 };
}

/** Problems in a sprite sheet (empty = valid). Used by the tests; handy after hand-editing sprites.json. */
export function validateSprites(data: SpriteData = SPRITES): string[] {
  const errs: string[] = [];
  const keys = new Set(Object.keys(data.palette));
  const hex = /^#[0-9a-f]{6}$/i;
  for (const [k, v] of Object.entries(data.palette)) {
    if (k.length !== 1 || k === '.') errs.push(`palette key "${k}" must be one character other than "."`);
    if (!hex.test(v)) errs.push(`palette ${k}: "${v}" is not #rrggbb`);
  }
  for (const [skin, over] of Object.entries(data.skinPalette)) {
    for (const [k, v] of Object.entries(over ?? {})) {
      if (!keys.has(k)) errs.push(`skinPalette.${skin}.${k}: unknown key`);
      if (!hex.test(v)) errs.push(`skinPalette.${skin}.${k}: "${v}" is not #rrggbb`);
    }
  }
  const checkGrid = (name: string, rows: string[]) => {
    if (rows.length !== data.size) errs.push(`${name}: ${rows.length} rows, want ${data.size}`);
    rows.forEach((r, y) => {
      if (r.length !== data.size) errs.push(`${name} row ${y}: ${r.length} columns, want ${data.size}`);
      for (const k of r) if (k !== '.' && !keys.has(k)) errs.push(`${name} row ${y}: unknown key "${k}"`);
    });
  };
  const checkPatch = (name: string, pts: PixelPatch[]) => {
    for (const [x, y, k] of pts) {
      if (!(x >= 0 && y >= 0 && x < data.size && y < data.size)) errs.push(`${name}: (${x},${y}) outside the canvas`);
      if (k !== '.' && !keys.has(k)) errs.push(`${name}: unknown key "${k}"`);
    }
  };
  data.egg.frames.forEach((f, i) => checkGrid(`egg frame ${i}`, f));
  if (data.egg.frames.length !== 4) errs.push(`egg: ${data.egg.frames.length} frames, want 4`);
  const lift = data.egg.lidLift;
  if (lift !== undefined) {
    if (lift.length !== data.egg.frames.length) errs.push(`egg lidLift: ${lift.length} values, want one per frame`);
    lift.forEach((v, i) => {
      if (!(Number.isInteger(v) && v >= 0 && v <= data.egg.hatAnchor[1])) errs.push(`egg lidLift[${i}]: ${v} is not a row count`);
    });
  }
  for (const s of Object.keys(data.stages)) {
    if (!(CAT_STAGES as readonly number[]).includes(Number(s))) errs.push(`stage ${s}: not in the growth line (1-3)`);
  }
  for (const s of ['1', '2', '3'] as const) {
    const st = data.stages[s];
    if (!st) {
      errs.push(`stage ${s} missing`);
      continue;
    }
    checkGrid(`stage ${s} body`, st.body);
    for (const e of EXPRESSIONS) {
      if (e === 'normal') continue;
      const p = st.faces[e];
      if (!p || p.length === 0) errs.push(`stage ${s}: face "${e}" missing`);
      else checkPatch(`stage ${s} face ${e}`, p);
    }
    if (!(st.breath > 0 && st.breath < data.size)) errs.push(`stage ${s}: breath row ${st.breath} out of range`);
  }
  for (const [id, sizes] of Object.entries(data.accessories)) {
    for (const [size, ov] of Object.entries(sizes ?? {})) {
      const w = ov.rows[0]?.length ?? 0;
      ov.rows.forEach((r, y) => {
        if (r.length !== w) errs.push(`${id}.${size} row ${y}: ragged (${r.length} vs ${w})`);
        for (const k of r) if (k !== '.' && !keys.has(k)) errs.push(`${id}.${size} row ${y}: unknown key "${k}"`);
      });
    }
  }
  for (const part of [data.egg, ...Object.values(data.stages)]) {
    for (const outfits of Object.values(part.outfits)) {
      for (const o of outfits ?? []) if (!data.accessories[o.id]) errs.push(`outfit "${o.id}": no such accessory`);
    }
  }
  return errs;
}
