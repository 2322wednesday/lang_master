#!/usr/bin/env node
// Generates the Lang Master app icons (PNG) from one SVG design with sharp.
// Usage: node scripts/gen-icons.mjs
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve('public/icons');
fs.mkdirSync(out, { recursive: true });

const BG = '#0F172A';
const EN = '#3366FF';
const JA = '#F2542D';
const FONT = "'Noto Sans CJK JP', 'Hiragino Sans', sans-serif";

// scale < 1 shrinks the artwork toward the centre (maskable safe zone)
function svg(scale = 1) {
  const t = (1 - scale) * 512;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <rect width="1024" height="1024" fill="${BG}"/>
  <g transform="translate(${t} ${t}) scale(${scale})">
    <rect x="140" y="150" width="500" height="410" rx="130" fill="${EN}"/>
    <path d="M250 520 L215 680 L380 548 Z" fill="${EN}"/>
    <text x="390" y="462" font-family="${FONT}" font-weight="700" font-size="310" fill="#fff" text-anchor="middle">A</text>
    <g stroke="${BG}" stroke-width="28" stroke-linejoin="round">
      <rect x="390" y="420" width="500" height="410" rx="130" fill="${JA}"/>
      <path d="M780 790 L815 945 L650 818 Z" fill="${JA}"/>
    </g>
    <rect x="390" y="420" width="500" height="410" rx="130" fill="${JA}"/>
    <path d="M770 780 L815 945 L640 800 Z" fill="${JA}"/>
    <text x="640" y="728" font-family="${FONT}" font-weight="700" font-size="290" fill="#fff" text-anchor="middle">あ</text>
  </g>
</svg>`;
}

const jobs = [
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['apple-touch-icon.png', 180, 1],
  ['maskable-512.png', 512, 0.78],
  ['favicon-32.png', 32, 1],
];
for (const [name, size, scale] of jobs) {
  await sharp(Buffer.from(svg(scale))).resize(size, size).png().toFile(path.join(out, name));
}
fs.writeFileSync(path.join(out, 'icon.svg'), svg(1));
console.log('icons written to', out, fs.readdirSync(out));
