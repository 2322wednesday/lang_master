#!/usr/bin/env python3
"""Render the 치즈냥이 pet sprites (src/pet/sprites.json) to a labelled PNG sheet.

Dev tool for drawing and reviewing the pet art; the app itself renders the same data as SVG
(src/pet/PixelPet.tsx). Composition here mirrors composePet() in src/pet/sprites.ts:
body (or egg frame) -> face patch -> outfit overlays (hats, ribbon; on the egg they rise with the
frame's lidLift), with the skin's palette overrides.

Growth line: 0 알 (egg) -> 1 아기 -> 2 어린이 -> 3 청소년 (final form). Drawing rules: src/pet/STYLE.md.

Usage:
  python3 scripts/render-pet.py <out.png> [--scale 8] [--bg light|dark] [--skin christmas]
      sheet: egg frames, every stage x expression, every stage with the Santa hat (Christmas skin);
      with --skin christmas every expression wears the hat (and the eggs the ribbon).
  python3 scripts/render-pet.py <out.png> --lineup [--skin default|christmas] [--scale 8] [--bg ...]
      growth line side by side (egg, 아기, 어린이, 청소년; normal face) on one ground line.
  python3 scripts/render-pet.py <out.png> --real [--bg light|dark] [--dpr 3]
      real-size check: every stage at 48 px and 96 px CSS size (rendered at the device pixel ratio).
  python3 scripts/render-pet.py <out.png> --stage 3 [--scale 12] [--bg ...]
      one stage (all expressions, both skins) with a pixel grid, for close-up work.

Requires Pillow. Labels use /usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc.
"""
from __future__ import annotations

import argparse
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPRITES = os.path.join(ROOT, 'src', 'pet', 'sprites.json')
FONT_PATH = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'

EXPRESSIONS = ['normal', 'blink', 'happy', 'sad', 'sleepy']
EXPR_KO = {'normal': '기본', 'blink': '깜빡', 'happy': '기쁨', 'sad': '슬픔', 'sleepy': '졸림'}
STAGE_KO = {0: '알', 1: '아기', 2: '어린이', 3: '청소년'}
SKIN_KO = {'default': '기본', 'christmas': '크리스마스'}
BG = {
    'light': {'page': '#f4f6fa', 'card': '#ffffff', 'ink': '#101828', 'muted': '#5f6b7f', 'line': '#e4e7ec'},
    'dark': {'page': '#0e1116', 'card': '#1b212b', 'ink': '#f2f4f7', 'muted': '#8a94a3', 'line': '#2a313c'},
}


def hex_rgba(value: str, alpha: float = 1.0) -> tuple[int, int, int, int]:
    v = value.lstrip('#')
    r, g, b = int(v[0:2], 16), int(v[2:4], 16), int(v[4:6], 16)
    a = int(v[6:8], 16) if len(v) == 8 else round(255 * alpha)
    return (r, g, b, a)


# ----------------------------------------------------------------------------- composition (= sprites.ts)
def load(path: str = SPRITES) -> dict:
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def cat_stages(data: dict) -> list[int]:
    """The hatched stages in the data (1 아기, 2 어린이, 3 청소년)."""
    return sorted(int(s) for s in data['stages'])


def palette_for(data: dict, skin: str) -> dict:
    pal = dict(data['palette'])
    pal.update(data.get('skinPalette', {}).get(skin, {}))
    return pal


def overlay_pick(data: dict, acc_id: str, size: str | None) -> dict:
    sizes = data['accessories'][acc_id]
    if size and size in sizes:
        return sizes[size]
    return sizes[sorted(sizes)[0]]


def stamp(keys: list[list[str]], ov: dict, at: list[int]) -> None:
    ax, ay = ov['anchor']
    x0, y0 = at[0] - ax, at[1] - ay
    for dy, row in enumerate(ov['rows']):
        for dx, k in enumerate(row):
            if k == '.':
                continue
            x, y = x0 + dx, y0 + dy
            if 0 <= x < 32 and 0 <= y < 32:
                keys[y][x] = k


def compose_keys(data: dict, stage: int, expression: str = 'normal', crack: int = 0,
                 skin: str = 'default') -> list[list[str]]:
    lift = 0  # egg: rows the lid (and the ribbon on it) rises in this frame
    if stage == 0:
        egg = data['egg']
        crack = max(0, min(crack, len(egg['frames']) - 1))
        keys = [list(r) for r in egg['frames'][crack]]
        spec = egg
        lift = (egg.get('lidLift') or [0] * len(egg['frames']))[crack]
    else:
        spec = data['stages'][str(stage)]
        keys = [list(r) for r in spec['body']]
        if expression != 'normal':
            for x, y, k in spec.get('faces', {}).get(expression, []):
                keys[y][x] = k
    for item in spec.get('outfits', {}).get(skin, []):
        ov = overlay_pick(data, item['id'], item.get('size', spec.get('hatSize')))
        ax, ay = item.get('at', spec.get('hatAnchor'))
        stamp(keys, ov, [ax, ay - lift])
    return keys


def to_image(data: dict, keys: list[list[str]], skin: str, shadow: list | None, silhouette: bool = False) -> Image.Image:
    pal = palette_for(data, skin)
    img = Image.new('RGBA', (32, 32), (0, 0, 0, 0))
    px = img.load()
    if shadow:
        col = hex_rgba(data['shadow']['color'], data['shadow']['opacity'])
        for x0, x1, y in shadow:
            for x in range(x0, x1 + 1):
                px[x, y] = col
    for y in range(32):
        for x in range(32):
            k = keys[y][x]
            if k == '.':
                continue
            if silhouette:
                px[x, y] = hex_rgba(pal['K'] if k == 'K' else '#ffffff')
            else:
                px[x, y] = hex_rgba(pal[k])
    return img


def sprite(data: dict, stage: int, expression: str = 'normal', crack: int = 0, skin: str = 'default',
           shadow: bool = True, silhouette: bool = False) -> Image.Image:
    keys = compose_keys(data, stage, expression, crack, skin)
    spec = data['egg'] if stage == 0 else data['stages'][str(stage)]
    return to_image(data, keys, skin, spec.get('shadow') if shadow else None, silhouette)


# ----------------------------------------------------------------------------- drawing helpers
def font(size: int) -> ImageFont.FreeTypeFont:
    try:
        return ImageFont.truetype(FONT_PATH, size)
    except OSError:
        return ImageFont.load_default()


def scaled(img: Image.Image, px: int) -> Image.Image:
    return img.resize((px, px), Image.NEAREST)


def cell(data: dict, theme: dict, img: Image.Image, scale: int, label: str, grid: bool = False) -> Image.Image:
    size = 32 * scale
    pad = max(8, scale)
    f = font(max(14, min(26, scale * 2 + 4)))
    lab_h = f.size + 10
    out = Image.new('RGBA', (size + 2 * pad, size + 2 * pad + lab_h), theme['card'])
    big = scaled(img, size)
    if grid:
        d = ImageDraw.Draw(out)
        for i in range(33):
            c = theme['line']
            d.line([(pad + i * scale, pad), (pad + i * scale, pad + size)], fill=c)
            d.line([(pad, pad + i * scale), (pad + size, pad + i * scale)], fill=c)
    out.alpha_composite(big, (pad, pad))
    d = ImageDraw.Draw(out)
    w = d.textlength(label, font=f)
    d.text(((out.width - w) / 2, pad + size + 4), label, font=f, fill=theme['ink'])
    return out


def assemble(rows: list[tuple[str, list[Image.Image]]], theme: dict, title: str) -> Image.Image:
    gap = 10
    f_row = font(24)
    f_title = font(30)
    head_w = 150
    width = head_w + max(sum(c.width for c in cells) + gap * (len(cells) - 1) for _, cells in rows) + 2 * gap
    height = 70 + sum(max(c.height for c in cells) + gap for _, cells in rows) + gap
    sheet = Image.new('RGBA', (width, height), theme['page'])
    d = ImageDraw.Draw(sheet)
    d.text((gap * 2, 18), title, font=f_title, fill=theme['ink'])
    y = 70
    for name, cells in rows:
        h = max(c.height for c in cells)
        d.text((gap * 2, y + h / 2 - 16), name, font=f_row, fill=theme['ink'])
        x = head_w + gap
        for c in cells:
            sheet.alpha_composite(c, (x, y))
            x += c.width + gap
        y += h + gap
    return sheet


# ----------------------------------------------------------------------------- sheets
def full_sheet(data: dict, scale: int, theme: dict, skin: str = 'default') -> Image.Image:
    """skin 'default': every expression + two Santa cells per stage; 'christmas': every expression in the
    Christmas skin (Santa hats, green scarf) and the egg frames with the ribbon."""
    rows: list[tuple[str, list[Image.Image]]] = []
    frames = range(len(data['egg']['frames']))
    if skin == 'default':
        eggs = [cell(data, theme, sprite(data, 0, crack=c), scale, f'금 {c}') for c in frames]
        eggs += [cell(data, theme, sprite(data, 0, crack=c, skin='christmas'), scale, f'리본 {c}') for c in frames]
    else:
        eggs = [cell(data, theme, sprite(data, 0, crack=c, skin=skin), scale, f'리본 {c}') for c in frames]
    rows.append(('0 알', eggs))
    for s in cat_stages(data):
        cells = [cell(data, theme, sprite(data, s, e, skin=skin), scale, EXPR_KO[e]) for e in EXPRESSIONS]
        if skin == 'default':
            cells.append(cell(data, theme, sprite(data, s, 'normal', skin='christmas'), scale, '산타'))
            cells.append(cell(data, theme, sprite(data, s, 'happy', skin='christmas'), scale, '산타 기쁨'))
        rows.append((f'{s} {STAGE_KO.get(s, "")}', cells))
    if skin == 'default':
        return assemble(rows, theme, '치즈냥이 — 기본 표정 · 깜빡 · 기쁨 · 슬픔 · 졸림 · 크리스마스(산타 모자)')
    return assemble(rows, theme, f'치즈냥이 {SKIN_KO.get(skin, skin)} — 기본 표정 · 깜빡 · 기쁨 · 슬픔 · 졸림')


def lineup_sheet(data: dict, scale: int, theme: dict, skin: str) -> Image.Image:
    """Egg and every stage with the normal face, side by side on one ground line (one skin)."""
    cells = [cell(data, theme, sprite(data, 0, skin=skin), scale, f'0 {STAGE_KO[0]}')]
    cells += [cell(data, theme, sprite(data, s, skin=skin), scale, f'{s} {STAGE_KO.get(s, "")}') for s in cat_stages(data)]
    return assemble([(SKIN_KO.get(skin, skin), cells)], theme, f'치즈냥이 성장 — {SKIN_KO.get(skin, skin)}')


def stage_sheet(data: dict, stage: int, scale: int, theme: dict) -> Image.Image:
    rows: list[tuple[str, list[Image.Image]]] = []
    if stage == 0:
        for skin in ('default', 'christmas'):
            rows.append((skin, [cell(data, theme, sprite(data, 0, crack=c, skin=skin), scale, f'금 {c}', grid=True)
                                for c in range(len(data['egg']['frames']))]))
    else:
        for skin in ('default', 'christmas'):
            rows.append((skin, [cell(data, theme, sprite(data, stage, e, skin=skin), scale, EXPR_KO[e], grid=True)
                                for e in EXPRESSIONS]))
    return assemble(rows, theme, f'{stage} {STAGE_KO[stage]} (확대)')


def real_sheet(data: dict, theme: dict, dpr: int) -> Image.Image:
    """Each stage at 48 and 96 CSS px as a phone shows them (nearest-neighbour, like crispEdges), both skins."""
    f = font(13 * dpr)
    pad = 8 * dpr
    stages = cat_stages(data)
    items = [(0, 1, 'default'), (0, 3, 'default')] + [(s, 0, 'default') for s in stages] + \
            [(0, 3, 'christmas')] + [(s, 0, 'christmas') for s in stages]
    blocks = []
    for css in (48, 96):
        px = css * dpr
        per_row = 7 if css == 48 else 6
        rows = [items[i:i + per_row] for i in range(0, len(items), per_row)]
        blocks.append((css, px, rows))
    width = pad + 7 * (48 * dpr + pad)
    width = max(width, pad + 6 * (96 * dpr + pad))
    height = sum(f.size + 6 + len(rows) * (px + pad) + pad for _, px, rows in blocks) + pad
    out = Image.new('RGBA', (width, height), theme['card'])
    d = ImageDraw.Draw(out)
    y = pad
    for css, px, rows in blocks:
        d.text((pad, y), f'{css} px (DPR {dpr}) — 알 금1 · 알 금3 · 아기 · 어린이 · 청소년 · 크리스마스', font=f, fill=theme['muted'])
        y += f.size + 6
        for row in rows:
            x = pad
            for st, crack, sk in row:
                out.alpha_composite(scaled(sprite(data, st, crack=crack, skin=sk), px), (x, y))
                x += px + pad
            y += px + pad
        y += pad
    return out


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('out')
    ap.add_argument('--scale', type=int, default=8)
    ap.add_argument('--bg', choices=['light', 'dark'], default='light')
    ap.add_argument('--real', action='store_true', help='real-size check (48 px and 96 px)')
    ap.add_argument('--dpr', type=int, default=3)
    ap.add_argument('--stage', type=int, choices=range(0, 4), help='close-up of one stage')
    ap.add_argument('--lineup', action='store_true', help='growth line side by side (normal face)')
    ap.add_argument('--skin', choices=['default', 'christmas'], default='default', help='skin for --lineup and the full sheet')
    ap.add_argument('--json', default=SPRITES)
    a = ap.parse_args(argv)
    data = load(a.json)
    theme = BG[a.bg]
    if a.real:
        img = real_sheet(data, theme, a.dpr)
    elif a.lineup:
        img = lineup_sheet(data, a.scale, theme, a.skin)
    elif a.stage is not None:
        img = stage_sheet(data, a.stage, a.scale, theme)
    else:
        img = full_sheet(data, a.scale, theme, a.skin)
    img.convert('RGB').save(a.out)
    print(f'wrote {a.out} ({img.width}x{img.height})')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
