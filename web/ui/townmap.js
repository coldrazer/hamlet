// PR 10: the town map screen and the way-marker.
// The map is drawn from the same world data as both looks, so it matches pixel and 3D.
// The pin and layout helpers are pure (no DOM) so tests can check them; drawTownMap needs
// a 2D canvas context, which the browser (or a test stub) supplies.
import { W, H, T, BUILDINGS, DISTRICTS, idx, mapPlaces } from '../core/world.js';

// Who and what an errand is about, so the map can pin it.
const ERRAND_PEOPLE = { peacemaker: ['garrick', 'mabel'], kingmaker: ['wren'], schemer: ['liesel'] };

// Every pin on the map, most important first. track: the current way-marker, if any.
export function mapPins(sim, { track = null, spectator = false } = {}) {
  const pins = [];
  const byId = sim.byId || {};
  const at = (v) => ({ x: v.x, y: v.y });
  if (!spectator && sim.player) pins.push({ kind: 'you', id: 'you', label: 'You', ...at(sim.player) });
  if (sim.companion) pins.push({ kind: 'friend', id: 'friend', label: 'Friend', ...at(sim.companion) });
  if (track) {
    const v = track.id && byId[track.id];
    pins.push({ kind: 'track', id: 'track', label: track.label, ...(v ? at(v) : { x: track.x, y: track.y }) });
  }
  // The errand's people (or, for the Watch, the chapel once the box is gone).
  const e = sim.errand || {};
  const who = ERRAND_PEOPLE[e.id] || (e.favoured ? [e.favoured] : []);
  for (const id of who) { const v = byId[id]; if (v) pins.push({ kind: 'errand', id: `errand:${id}`, villager: id, label: v.first, ...at(v) }); }
  if (e.id === 'watch' && sim.world?.places?.chapel && (sim.day?.() || 1) >= 2) {
    const p = sim.world.places.chapel;
    pins.push({ kind: 'errand', id: 'errand:chapel', label: p.name, x: p.x, y: p.y });
  }
  // Open favours: where to go next for each.
  for (const q of sim.quests || []) {
    if (q.status !== 'open') continue;
    let v = null;
    if (q.kind === 'word') v = byId[q.to];
    else if (q.kind === 'fetch') {
      const has = (sim.player?.inventory?.[q.good] || 0) > 0;
      v = has ? byId[q.giver] : (sim.villagers || []).find((o) => o.makes === q.good && o.id !== q.giver && !o.visitor) || null;
    }
    if (v) pins.push({ kind: 'favour', id: `favour:${q.id}`, villager: v.id, label: v.first, quest: q.id, ...at(v) });
  }
  // The meeting, from Day 3 or once it has been called.
  if (((sim.day?.() || 1) >= 3 || (sim.meeting && sim.meeting.phase !== 'none')) && sim.world?.places?.meeting) {
    const p = sim.world.places.meeting;
    pins.push({ kind: 'meeting', id: 'meeting', label: 'Meeting', x: p.x, y: p.y });
  }
  return pins;
}

// How to fit the 48 by 30 town into a w by h box with a margin.
export function mapLayout(w, h, pad = 12) {
  const s = Math.max(1, Math.min((w - pad * 2) / W, (h - pad * 2) / H));
  return { s, ox: Math.round((w - W * s) / 2), oy: Math.round((h - H * s) / 2) };
}

// The way-marker for the main view: on screen, a ring; off screen, an arrow at the edge.
// pt: the target's screen point; box: { w, h }; margin keeps the arrow off the very edge.
export function edgeMarker(pt, box, margin = 28) {
  const [x, y] = pt;
  if (x >= margin && y >= margin && x <= box.w - margin && y <= box.h - margin) return { on: true, x, y, angle: 0 };
  const cx = box.w / 2, cy = box.h / 2;
  const dx = x - cx, dy = y - cy;
  const k = Math.min(Math.abs((cx - margin) / (dx || 1e-6)), Math.abs((cy - margin) / (dy || 1e-6)));
  return { on: false, x: cx + dx * k, y: cy + dy * k, angle: Math.atan2(dy, dx) };
}

// Where a place or pin sends you: the walkable tile to path to.
export function walkTargetOf(sim, item) {
  if (item.villager && sim.byId?.[item.villager]) { const v = sim.byId[item.villager]; return { x: Math.round(v.x), y: Math.round(v.y) }; }
  return { x: Math.round(item.x), y: Math.round(item.y) };
}

const PIN_STYLE = {
  you: { fill: '#f0b45a', ring: '#5a3a12', r: 1.0 },
  friend: { fill: '#5ab0f0', ring: '#1a3a5a', r: 0.9 },
  track: { fill: 'rgba(240,180,90,0)', ring: '#f0b45a', r: 1.35 },
  errand: { fill: '#c94f4f', ring: '#4a1414', r: 0.85 },
  favour: { fill: '#5aa86a', ring: '#143a1e', r: 0.85 },
  meeting: { fill: '#8a5ad6', ring: '#2a1450', r: 0.95 },
};
export const PIN_KINDS = Object.keys(PIN_STYLE);

// Draws the whole town as a map into g (a 2D context, already scaled for the screen's
// pixel ratio) in a w by h box. Returns the hit regions for taps and keys.
// opts: { pins, villagers (bool), focusKey, selectedId, names (district id -> name), placeName (key -> name) }
export function drawTownMap(g, sim, w, h, opts = {}) {
  const { s, ox, oy } = mapLayout(w, h);
  const X = (x) => ox + x * s, Y = (y) => oy + y * s;
  const tiles = sim.world.tiles;
  const regions = [];
  g.save();
  g.fillStyle = '#e6d8b8'; g.fillRect(0, 0, w, h);
  // Ground.
  const C = { [T.GRASS]: '#d4d9a6', [T.TREE]: '#d4d9a6', [T.WALL]: '#d4d9a6', [T.PATH]: '#c9a874', [T.PLAZA]: '#d9c39a', [T.PROP]: '#d9c39a', [T.WATER]: '#7fb0cf', [T.BRIDGE]: '#9a7448', [T.DOCK]: '#9a7448', [T.FIELD]: '#e3c97a' };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { g.fillStyle = C[tiles[idx(x, y)]] || '#d4d9a6'; g.fillRect(X(x), Y(y), Math.ceil(s), Math.ceil(s)); }
  // District tints.
  g.globalAlpha = 0.12;
  for (const d of DISTRICTS) for (const [x0, y0, x1, y1] of d.rects) { g.fillStyle = d.tint; g.fillRect(X(x0), Y(y0), (x1 - x0 + 1) * s, (y1 - y0 + 1) * s); }
  g.globalAlpha = 1;
  // Trees as small dots.
  g.fillStyle = '#6f8f55';
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (tiles[idx(x, y)] === T.TREE) { g.beginPath(); g.arc(X(x + 0.5), Y(y + 0.5), s * 0.38, 0, 7); g.fill(); }
  // Buildings with their roof colour and a dark outline.
  for (const b of BUILDINGS) {
    g.fillStyle = b.roof; g.fillRect(X(b.x), Y(b.y), b.w * s, b.h * s);
    g.strokeStyle = '#3a2a1a'; g.lineWidth = Math.max(1, s * 0.08); g.strokeRect(X(b.x) + 0.5, Y(b.y) + 0.5, b.w * s - 1, b.h * s - 1);
  }
  // District names, large and quiet.
  const names = opts.names || {};
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `600 ${Math.round(Math.max(10, s * 0.95))}px ui-serif, Georgia, serif`;
  for (const d of DISTRICTS) {
    const label = names[d.id] || d.name;
    g.fillStyle = 'rgba(58,38,20,0.55)';
    g.fillText(label.toUpperCase(), X(d.label[0] + 0.5), Y(d.label[1] + 0.5));
  }
  // Place names and hit regions.
  const places = mapPlaces(sim.world);
  g.font = `${Math.round(Math.max(9, s * 0.7))}px ui-rounded, system-ui, sans-serif`;
  for (const p of places) {
    const name = opts.placeName ? opts.placeName(p) : p.name;
    const focus = opts.focusKey === p.key;
    if (p.rect) {
      const [bx, by, bw, bh] = p.rect;
      if (opts.labels !== false && (p.kind !== 'home' || s >= 14 || focus)) {
        g.fillStyle = 'rgba(255,250,236,0.92)';
        const tw = g.measureText(name).width + 6;
        g.fillRect(X(bx + bw / 2) - tw / 2, Y(by + bh / 2) - s * 0.45, tw, s * 0.9);
        g.fillStyle = '#2a1e12'; g.fillText(name, X(bx + bw / 2), Y(by + bh / 2));
      }
      regions.push({ kind: 'place', key: p.key, label: name, x: p.x, y: p.y, box: [X(bx), Y(by), bw * s, bh * s] });
    } else {
      g.fillStyle = '#2a1e12'; g.beginPath(); g.arc(X(p.x + 0.5), Y(p.y + 0.5), s * 0.22, 0, 7); g.fill();
      if (opts.labels !== false && (s >= 11 || focus)) { g.fillStyle = 'rgba(42,30,18,0.8)'; g.fillText(name, X(p.x + 0.5), Y(p.y + 0.5) - s * 0.7); }
      regions.push({ kind: 'place', key: p.key, label: name, x: p.x, y: p.y, circle: [X(p.x + 0.5), Y(p.y + 0.5), Math.max(10, s * 0.8)] });
    }
    if (focus) {
      g.strokeStyle = '#f0b45a'; g.lineWidth = 3;
      if (p.rect) g.strokeRect(X(p.rect[0]) - 3, Y(p.rect[1]) - 3, p.rect[2] * s + 6, p.rect[3] * s + 6);
      else { g.beginPath(); g.arc(X(p.x + 0.5), Y(p.y + 0.5), s * 0.9, 0, 7); g.stroke(); }
    }
  }
  // Villagers as coloured dots with an initial.
  if (opts.villagers !== false) {
    g.font = `700 ${Math.round(Math.max(8, s * 0.5))}px ui-rounded, system-ui, sans-serif`;
    for (const v of sim.villagers || []) {
      const cx = X(v.x + 0.5), cy = Y(v.y + 0.5), r = Math.max(5, s * 0.42);
      g.fillStyle = v.color || '#8a7a6a'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
      g.strokeStyle = opts.selectedId === v.id ? '#f0b45a' : '#2a1e12'; g.lineWidth = opts.selectedId === v.id ? 3 : 1; g.stroke();
      g.fillStyle = '#1a120c'; g.fillText((v.first || '?')[0], cx, cy + 0.5);
      regions.push({ kind: 'villager', villager: v.id, label: v.first, x: v.x, y: v.y, circle: [cx, cy, Math.max(12, r + 4)] });
    }
  }
  // Pins on top.
  for (const p of opts.pins || []) {
    const st = PIN_STYLE[p.kind] || PIN_STYLE.errand;
    const cx = X(p.x + 0.5), cy = Y(p.y + 0.5), r = Math.max(6, s * 0.5 * st.r);
    if (p.kind === 'track') { g.strokeStyle = st.ring; g.lineWidth = 3; g.setLineDash?.([4, 3]); g.beginPath(); g.arc(cx, cy, r + 4, 0, 7); g.stroke(); g.setLineDash?.([]); continue; }
    // A teardrop pin above the spot.
    g.fillStyle = st.fill; g.strokeStyle = st.ring; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy - r * 1.6, r, Math.PI * 0.8, Math.PI * 2.2); g.closePath(); g.fill(); g.stroke();
    if (p.kind !== 'you') regions.push({ kind: 'pin', pin: p.kind, villager: p.villager, label: p.label, x: p.x, y: p.y, circle: [cx, cy - r * 1.6, Math.max(14, r + 6)] });
  }
  g.restore();
  return { regions, s, ox, oy };
}

// The region under a tap, pins and villagers before places.
export function hitMap(regions, px, py) {
  const order = { pin: 0, villager: 1, place: 2 };
  const hits = regions.filter((r) => {
    if (r.circle) return Math.hypot(px - r.circle[0], py - r.circle[1]) <= r.circle[2];
    const [x, y, w, h] = r.box;
    return px >= x - 4 && py >= y - 4 && px <= x + w + 4 && py <= y + h + 4;
  });
  hits.sort((a, b) => order[a.kind] - order[b.kind]);
  return hits[0] || null;
}

// ---------- PR 11: notice board, vote map ----------
// What the notice board on the square says today. Keys for i18n, with their values.
export function boardNotes(sim) {
  const d = sim.day(), phase = sim.meeting?.phase || 'none';
  const notes = [];
  if (phase === 'done') {
    const tally = sim.meeting.tally || {};
    const top = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
    notes.push(top ? { key: 'board.result', vars: { choice: top[0], n: top[1] } } : { key: 'board.done' });
  } else if (phase === 'gathering' || phase === 'voting') notes.push({ key: 'board.now' });
  else if (d >= 3) notes.push({ key: 'board.tonight' });
  else notes.push({ key: 'board.meeting' });
  if (phase !== 'done') notes.push({ key: 'board.market' });
  if (sim.errand?.id === 'watch' && d >= 2 && phase !== 'done') notes.push({ key: 'board.theft' });
  if (sim.weather === 'festival') notes.push({ key: 'board.festival' });
  else if (sim.weather === 'rain') notes.push({ key: 'board.rain' });
  return notes.slice(0, 3);
}

// One colour for each vote option, in option order; no vote is grey.
export const VOTE_COLORS = ['#c94f4f', '#4f7fc9', '#5aa86a', '#d6a03a', '#8a5ad6', '#3aa8a8', '#c96fa8'];
export const NO_VOTE = '#9a9088';

// Each villager as a dot at their workplace, coloured by how they voted.
// Shows how the trades of the village split. Dots at one building fan out across it.
export function voteDots(sim, options = []) {
  const votes = sim.meeting?.votes || {};
  const byBuilding = {};
  const out = [];
  for (const v of sim.villagers) {
    if (v.visitor) continue;
    const key = BUILDINGS.find((b) => b.id === v.work) ? v.work : v.home;
    const b = BUILDINGS.find((x) => x.id === key);
    const n = (byBuilding[key] = (byBuilding[key] || 0) + 1) - 1;
    let x, y;
    if (b) {
      const cols = Math.max(1, b.w - 1);
      x = b.x + 0.5 + (n % cols) * ((b.w - 1) / cols) + (cols === 1 ? (b.w - 1) / 2 : 0);
      y = b.y + 0.5 + Math.floor(n / cols) * 0.9;
    } else { x = v.x; y = v.y; }
    const choice = votes[v.id]?.choice ?? null;
    const i = choice == null ? -1 : options.indexOf(choice);
    out.push({ id: v.id, first: v.first, x, y, choice, color: choice == null ? NO_VOTE : VOTE_COLORS[(i < 0 ? options.length : i) % VOTE_COLORS.length] });
  }
  return out;
}
