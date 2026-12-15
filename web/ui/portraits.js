// Add-on 17: a portrait for every villager, with a face that changes with how they feel.
// Drawn by code on a 24x24 grid from the same look as their sprite (add-on 16).
import { personLook, shade } from './sprites.js';

export const PORTRAIT = 24;
export const EXPRESSIONS = ['neutral', 'happy', 'worried', 'angry', 'sly', 'asleep'];

// How a villager looks at you right now. Reads only what the panel already shows
// (mood and what they think of you), so a face never gives away a secret.
export function expressionFor(sim, v) {
  if (!v || v.isPlayer) return 'neutral';
  if (v.asleep) return 'asleep';
  const op = sim.opinion(v, sim.player);
  const mood = v.mood || 0;
  if (op <= -25 || (mood < -0.3 && op < -5)) return 'angry';
  if (mood < -0.3) return 'worried';
  if (op >= 25 || mood > 0.4) return 'happy';
  if ((v.traits?.greed || 0) > 0.7 && mood >= 0) return 'sly';
  return 'neutral';
}

export const EXPRESSION_WORD = { neutral: 'steady', happy: 'pleased', worried: 'worried', angry: 'cross', sly: 'calculating', asleep: 'asleep' };

export function portraitGrid(p, expr = 'neutral') {
  const look = personLook(p);
  const L = look.look;
  const N = PORTRAIT;
  const g = Array.from({ length: N }, () => Array(N).fill('.'));
  const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < N && y < N) g[y][x] = c; };
  const rect = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(x, y, c); };
  const inFace = (x, y) => ((x - 11.5) / 6.2) ** 2 + ((y - 11.5) / 6.8) ** 2 <= 1;
  // Shoulders and clothes.
  for (let y = 19; y < N; y++) for (let x = 3; x < 21; x++) if (Math.abs(x - 11.5) <= 6 + (y - 19) * 1.5) put(x, y, L.robe || L.cloak ? 'r' : 'b');
  if (L.apron) rect(8, 21, 15, 23, 'a');
  if (L.vest) { rect(5, 20, 8, 23, 'a'); rect(15, 20, 18, 23, 'a'); }
  if (L.trim) rect(10, 19, 13, 23, 't');
  // Neck.
  rect(9, 16, 14, 19, 'S');
  // Hair behind the head.
  const st = look.style;
  if (st === 'long') { rect(4, 6, 6, 19, 'h'); rect(17, 6, 19, 19, 'h'); }
  if (st === 'bun') { rect(9, 1, 14, 3, 'h'); rect(10, 0, 13, 0, 'h'); }
  // Face.
  for (let y = 4; y < 19; y++) for (let x = 4; x < 20; x++) if (inFace(x, y)) put(x, y, 's');
  // Ears.
  rect(4, 10, 5, 13, 'S'); rect(18, 10, 19, 13, 'S');
  // Hair on top.
  if (st !== 'bald') for (let y = 3; y <= (st === 'crop' ? 6 : 7); y++) for (let x = 4; x < 20; x++) if (inFace(x, y) || inFace(x, y + 2)) put(x, y, 'h');
  if (st === 'short' || st === 'long') { rect(5, 7, 6, 10, 'h'); rect(17, 7, 18, 10, 'h'); }
  // Hat.
  if (L.hat) { rect(6, 2, 17, 6, 'c'); rect(4, 6, 19, 7, 'c'); rect(6, 5, 17, 5, 'C'); }
  // Brows.
  const browL = { neutral: [0, 0], happy: [-1, -1], worried: [1, -1], angry: [-1, 1], sly: [0, -1], asleep: [0, 0] }[expr] || [0, 0];
  // [outer, inner] row offsets: angry = inner end lower, worried = inner end higher.
  const by = 9;
  put(8, by + browL[0], 'h'); put(9, by + Math.round((browL[0] + browL[1]) / 2), 'h'); put(10, by + browL[1], 'h');
  const browR = expr === 'sly' ? [-1, -1] : browL;
  put(15, by + browR[0], 'h'); put(14, by + Math.round((browR[0] + browR[1]) / 2), 'h'); put(13, by + browR[1], 'h');
  // Eyes.
  if (expr === 'asleep') { rect(8, 11, 10, 11, 'e'); rect(13, 11, 15, 11, 'e'); }
  else {
    rect(8, 11, 10, 12, 'w'); rect(13, 11, 15, 12, 'w');
    const look = expr === 'sly' ? 1 : 0;
    rect(9 + look, 11, 9 + look, 12, 'e'); rect(14 + look, 11, 14 + look, 12, 'e');
    if (expr === 'angry') { put(8, 11, 's'); put(15, 11, 's'); }
  }
  // Nose.
  rect(11, 13, 12, 14, 'S');
  // Beard under the mouth.
  if (look.beard) for (let y = 15; y < 19; y++) for (let x = 6; x < 18; x++) if (inFace(x, y) && (y > 15 || x < 9 || x > 14)) put(x, y, 'h');
  // Mouth.
  const M = {
    neutral: () => rect(10, 16, 13, 16, 'm'),
    happy: () => { rect(10, 17, 13, 17, 'm'); put(9, 16, 'm'); put(14, 16, 'm'); put(7, 14, 'k'); put(16, 14, 'k'); },
    worried: () => { rect(10, 16, 13, 16, 'm'); put(9, 17, 'm'); put(14, 17, 'm'); },
    angry: () => { rect(10, 16, 13, 16, 'm'); put(9, 17, 'm'); put(14, 17, 'm'); rect(10, 17, 13, 17, 'S'); },
    sly: () => { rect(10, 16, 12, 16, 'm'); put(13, 15, 'm'); },
    asleep: () => rect(11, 16, 12, 16, 'm'),
  };
  (M[expr] || M.neutral)();
  // Outline.
  const out = g.map((r) => r.slice());
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (g[y][x] !== '.') continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => g[y + dy]?.[x + dx] && g[y + dy][x + dx] !== '.')) out[y][x] = 'o';
  }
  return out.map((r) => r.join(''));
}

export function portraitPalette(p) {
  const { pal } = personLook(p);
  return { ...pal, S: shade(pal.s, 0.85), C: shade(pal.c === '#000000' ? '#888888' : pal.c, 0.7), w: '#f6efe2', m: '#7a2a2a', k: '#e08a80' };
}

// ---------- browser ----------
const cache = new Map();
export function portraitCanvas(p, expr, px = 4) {
  const key = `${p.id}|${p.color}|${expr}|${px}`;
  if (cache.has(key)) return cache.get(key).cloneNode ? copy(cache.get(key)) : cache.get(key);
  const c = document.createElement('canvas');
  c.width = PORTRAIT; c.height = PORTRAIT;
  c.className = 'portrait';
  c.style.width = c.style.height = `${PORTRAIT * px}px`;
  const g = c.getContext('2d');
  const pal = portraitPalette(p);
  const grid = portraitGrid(p, expr);
  for (let y = 0; y < PORTRAIT; y++) for (let x = 0; x < PORTRAIT; x++) {
    const ch = grid[y][x];
    if (ch === '.') continue;
    g.fillStyle = pal[ch] || '#ff00ff';
    g.fillRect(x, y, 1, 1);
  }
  cache.set(key, c);
  return copy(c);
}
function copy(src) {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height; c.className = src.className; c.style.cssText = src.style.cssText;
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}
