// Draws Hamlet's app icons in code (no image tools, no AI art) and writes PNGs.
// Run: node tools/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
export function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// 16×16 pixel design, scaled up: a cottage with a lit window and two lane dots.
const ART = [
  '................',
  '.......RR.......',
  '......RRRR......',
  '.....RRRRRR.....',
  '....RRRRRRRR....',
  '...RRRRRRRRRR...',
  '..RRRRRRRRRRRR..',
  '...WWWWWWWWWW...',
  '...WWYYWWWWWW...',
  '...WWYYWWDDWW...',
  '...WWWWWWDDWW...',
  '...WWWWWWDDWW...',
  '..GGGGGGGGGGGG..',
  '................',
  '....FF....SS....',
  '....FF....SS....',
];
const PAL = { '.': [23, 20, 15, 255], R: [240, 180, 90, 255], W: [214, 190, 150, 255], Y: [255, 224, 140, 255], D: [110, 70, 40, 255], G: [90, 130, 70, 255], F: [63, 208, 255, 255], S: [255, 90, 217, 255] };

function render(size) {
  const buf = Buffer.alloc(size * size * 4);
  const cell = size / 16;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const ch = ART[Math.min(15, Math.floor(y / cell))][Math.min(15, Math.floor(x / cell))];
    const c = PAL[ch];
    buf.set(c, (y * size + x) * 4);
  }
  return buf;
}

const out = new URL('../web/icons/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const s of [192, 512]) writeFileSync(new URL(`icon-${s}.png`, out), encodePng(s, s, render(s)));
const rects = [];
ART.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') rects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="rgb(${PAL[ch].slice(0, 3).join(',')})"/>`); }));
writeFileSync(new URL('icon.svg', out), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges"><rect width="16" height="16" fill="rgb(23,20,15)"/>${rects.join('')}</svg>\n`);
console.log('wrote web/icons/icon-192.png, icon-512.png, icon.svg');
