// The village map: tiles, buildings, places and path finding.
import { makeRng } from './rng.js';

export const T = { GRASS: 0, PATH: 1, WATER: 2, BRIDGE: 3, WALL: 4, FIELD: 5, TREE: 6, PLAZA: 7, DOCK: 8, PROP: 9 };
export const W = 48;
export const H = 30;
export const TILE = 16;

export const BUILDINGS = [
  { id: 'bakery', name: 'Bakery', x: 3, y: 9, w: 5, h: 4, door: [5, 13], roof: '#b5653a' },
  { id: 'smithy', name: 'Smithy', x: 9, y: 9, w: 4, h: 4, door: [11, 13], roof: '#5d5a66' },
  { id: 'weaver', name: 'Weaver', x: 8, y: 3, w: 5, h: 4, door: [10, 7], roof: '#8a5a8f' },
  { id: 'herbs', name: 'Herbalist', x: 2, y: 2, w: 4, h: 3, door: [4, 5], roof: '#4f7d4a' },
  { id: 'quill', name: 'Scribe', x: 13, y: 3, w: 4, h: 3, door: [14, 6], roof: '#3f5f87' },
  { id: 'chapel', name: 'Chapel', x: 20, y: 3, w: 6, h: 6, door: [22, 9], roof: '#c9c3b0' },
  { id: 'tavern', name: 'Tavern', x: 25, y: 10, w: 6, h: 4, door: [27, 14], roof: '#9b3d2e' },
  { id: 'carpenter', name: 'Carpenter', x: 25, y: 17, w: 5, h: 3, door: [26, 16], roof: '#a07a3c' },
  { id: 'cottA', name: 'Brannock cottage', x: 2, y: 17, w: 4, h: 3, door: [3, 16], roof: '#a8563a' },
  { id: 'cottB', name: 'Thorne cottage', x: 7, y: 17, w: 4, h: 3, door: [8, 16], roof: '#7d4a33' },
  { id: 'cottC', name: 'Ashgrove cottage', x: 2, y: 22, w: 4, h: 3, door: [3, 21], roof: '#9a6b3a' },
  { id: 'cottD', name: 'Quill cottage', x: 7, y: 22, w: 4, h: 3, door: [8, 21], roof: '#6e5a7a' },
  { id: 'cottE', name: 'Pell cottage', x: 12, y: 22, w: 4, h: 3, door: [13, 21], roof: '#5a7a8a' },
  { id: 'cottF', name: 'Marchbank cottage', x: 20, y: 22, w: 4, h: 3, door: [21, 21], roof: '#8a6a5a' },
  { id: 'cottG', name: 'Dusk cottage', x: 25, y: 22, w: 4, h: 3, door: [26, 21], roof: '#6a6a4a' },
  { id: 'dockhut', name: 'Dock hut', x: 29, y: 23, w: 3, h: 3, door: [30, 22], roof: '#6b5b45' },
  { id: 'mill', name: 'Mill', x: 40, y: 3, w: 4, h: 4, door: [41, 7], roof: '#c4a35a' },
  { id: 'farm', name: 'Farmhouse', x: 43, y: 10, w: 4, h: 3, door: [44, 13], roof: '#9c7b4a' },
];

export const PROPS = [
  { id: 'well', x: 20, y: 13, kind: 'well' },
  { id: 'stall1', x: 15, y: 12, kind: 'stall' },
  { id: 'stall2', x: 16, y: 12, kind: 'stall' },
  { id: 'stall3', x: 21, y: 18, kind: 'stall' },
  { id: 'stall4', x: 22, y: 18, kind: 'stall' },
  { id: 'wheel', x: 39, y: 4, kind: 'wheel' },
];

export function riverX(y) {
  return 36 + Math.round(1.2 * Math.sin(y / 3.5));
}

export const idx = (x, y) => y * W + x;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < W && y < H;

const WALKABLE = new Set([T.GRASS, T.PATH, T.BRIDGE, T.FIELD, T.PLAZA, T.DOCK]);

export function buildWorld(seed = 1) {
  const rng = makeRng(seed ^ 0x51ed);
  const tiles = new Uint8Array(W * H).fill(T.GRASS);
  const set = (x, y, t) => { if (inBounds(x, y)) tiles[idx(x, y)] = t; };
  const get = (x, y) => (inBounds(x, y) ? tiles[idx(x, y)] : T.TREE);

  // Fields east of the river.
  for (let y = 17; y <= 26; y++) for (let x = 39; x <= 46; x++) set(x, y, T.FIELD);
  // Plaza.
  for (let y = 11; y <= 19; y++) for (let x = 14; x <= 23; x++) set(x, y, T.PLAZA);
  // Roads and lanes.
  for (let x = 1; x <= 46; x++) set(x, 15, T.PATH);
  for (let y = 2; y <= 28; y++) set(18, y, T.PATH);
  for (let x = 3; x <= 18; x++) set(x, 8, T.PATH);
  for (let x = 2; x <= 32; x++) set(x, 21, T.PATH);
  for (let y = 7; y <= 15; y++) set(41, y, T.PATH);
  // Re-paint plaza over roads inside it.
  for (let y = 11; y <= 19; y++) for (let x = 14; x <= 23; x++) set(x, y, T.PLAZA);
  // River, three tiles wide; the road crosses on a bridge.
  for (let y = 0; y < H; y++) {
    const cx = riverX(y);
    for (let x = cx - 1; x <= cx + 1; x++) set(x, y, y === 15 ? T.BRIDGE : T.WATER);
  }
  // Dock planks out into the river.
  for (let x = 32; x <= riverX(24); x++) set(x, 24, T.DOCK);
  // Buildings.
  for (const b of BUILDINGS) {
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) set(x, y, T.WALL);
  }
  for (const p of PROPS) set(p.x, p.y, T.PROP);
  // Trees around the edge and in a few copses, never on roads or doors.
  const doorSet = new Set(BUILDINGS.map((b) => idx(b.door[0], b.door[1])));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (get(x, y) !== T.GRASS || doorSet.has(idx(x, y))) continue;
      const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1;
      const copse = (x < 12 && y > 25) || (x > 30 && x < 34 && y < 9) || (x > 44 && y < 9);
      if (edge || (copse && rng.chance(0.45)) || rng.chance(0.025)) set(x, y, T.TREE);
    }
  }
  // Door stubs: walk each door to the nearest road and pave it.
  for (const b of BUILDINGS) {
    const route = bfs(tiles, b.door, (x, y) => {
      const t = tiles[idx(x, y)];
      return t === T.PATH || t === T.PLAZA || t === T.BRIDGE;
    });
    if (route) for (const [x, y] of route) if (tiles[idx(x, y)] === T.GRASS) set(x, y, T.PATH);
  }

  const places = {};
  for (const b of BUILDINGS) places[b.id] = { x: b.door[0], y: b.door[1], name: b.name };
  places.plaza = { x: 18, y: 15, name: 'Plaza' };
  places.well = { x: 19, y: 13, name: 'Well' };
  places.stalls = { x: 16, y: 13, name: 'Market stalls' };
  places.stallsSouth = { x: 22, y: 17, name: 'Market stalls' };
  places.dock = { x: 34, y: 24, name: 'Dock' };
  places.fields = { x: 42, y: 20, name: 'Fields' };
  places.bridge = { x: riverX(15) + 2, y: 15, name: 'Bridge' };
  places.meeting = { x: 18, y: 14, name: 'Plaza' };

  return { tiles, places, walkable: (x, y) => inBounds(x, y) && WALKABLE.has(tiles[idx(x, y)]) };
}

// Breadth-first search from start until goalFn(x, y) is true. Returns the path
// as [[x, y], ...] including start and goal, or null.
export function bfs(tiles, start, goalFn, walkable) {
  const ok = walkable || ((x, y) => inBounds(x, y) && WALKABLE.has(tiles[idx(x, y)]));
  const [sx, sy] = start;
  const prev = new Int32Array(W * H).fill(-1);
  const seen = new Uint8Array(W * H);
  const q = [idx(sx, sy)];
  seen[idx(sx, sy)] = 1;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (q.length) {
    const cur = q.shift();
    const cx = cur % W;
    const cy = (cur - cx) / W;
    if (goalFn(cx, cy) && !(cx === sx && cy === sy)) {
      const out = [];
      let c = cur;
      while (c !== -1) { out.push([c % W, Math.floor(c / W)]); c = prev[c]; }
      return out.reverse();
    }
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(nx, ny)) continue;
      const n = idx(nx, ny);
      if (seen[n] || !ok(nx, ny)) continue;
      seen[n] = 1;
      prev[n] = cur;
      q.push(n);
    }
  }
  return null;
}

export function findPath(world, from, to) {
  const fx = Math.round(from.x);
  const fy = Math.round(from.y);
  if (fx === to.x && fy === to.y) return [];
  const p = bfs(world.tiles, [fx, fy], (x, y) => x === to.x && y === to.y, (x, y) => world.walkable(x, y) || (x === fx && y === fy));
  return p ? p.slice(1).map(([x, y]) => ({ x, y })) : null;
}

// A walkable tile near (x, y), so a crowd at the plaza doesn't stack.
export function nearbyFree(world, x, y, rng, radius = 2) {
  for (let i = 0; i < 12; i++) {
    const nx = x + rng.int(-radius, radius);
    const ny = y + rng.int(-radius, radius);
    if (world.walkable(nx, ny)) return { x: nx, y: ny };
  }
  return { x, y };
}

// ---------- Better map (PR 10): districts, decoration and named places ----------
// Everything below is drawn on top of the tiles. None of it changes a tile, a path or a
// schedule, so villagers walk the same routes and the demo replays the same.

// Seven districts. rects are [x0, y0, x1, y1] in tiles, inclusive; the first that holds a
// tile wins, so the square is listed before the lanes around it. label is where the name sits.
export const DISTRICTS = [
  { id: 'market', name: 'Market Square', rects: [[14, 11, 23, 19]], label: [18.5, 17.6], tint: '#c9a86a' },
  { id: 'chapel', name: 'Chapel Hill', rects: [[19, 0, 27, 9]], label: [23, 0.9], tint: '#c9c3b0' },
  { id: 'craft', name: 'Craft Row', rects: [[0, 0, 18, 14]], label: [9.5, 0.9], tint: '#b5653a' },
  { id: 'tavern', name: 'Tavern Row', rects: [[24, 9, 31, 20], [28, 0, 33, 8]], label: [28, 8.9], tint: '#9b3d2e' },
  { id: 'cottage', name: 'Cottage Lane', rects: [[0, 15, 28, 29]], label: [16, 27.4], tint: '#7d9a5a' },
  { id: 'riverside', name: 'Riverside', rects: [[29, 9, 38, 29], [34, 0, 38, 8]], label: [33.2, 19.4], tint: '#4f86a8' },
  { id: 'millfields', name: 'Millfields', rects: [[39, 0, 47, 29]], label: [43.5, 0.9], tint: '#c4a35a' },
];

export function districtAt(x, y) {
  const tx = Math.round(x), ty = Math.round(y);
  for (const d of DISTRICTS) for (const [x0, y0, x1, y1] of d.rects) if (tx >= x0 && tx <= x1 && ty >= y0 && ty <= y1) return d;
  return null;
}

// Signposts at the main junctions. Each arm names the district it points to.
export const SIGNPOSTS = [
  { id: 'signWest', x: 13, y: 14, arms: [['craft', 'left'], ['cottage', 'down'], ['market', 'right']] },
  { id: 'signEast', x: 24, y: 14, arms: [['tavern', 'right'], ['riverside', 'right'], ['market', 'left']] },
  { id: 'signBridge', x: 33, y: 16, arms: [['millfields', 'right'], ['market', 'left']] },
  { id: 'signMill', x: 42, y: 14, arms: [['millfields', 'up'], ['riverside', 'left']] },
];

// The furniture of each district, in tiles. on: the tile kinds a piece may stand on.
// A piece whose tile is anything else (a road, a door step, a wall) is dropped, so the
// list can stay simple and never blocks a door or a lane.
const GRASSY = [T.GRASS];
const DECOR_PLAN = [
  // Chapel Hill: a churchyard either side of the chapel.
  ...[[19, 4], [19, 6], [19, 7], [26, 4], [26, 5], [26, 7]].map(([x, y]) => ({ kind: 'grave', x, y })),
  { kind: 'yew', x: 19, y: 3 }, { kind: 'yew', x: 26, y: 3 },
  // Craft Row.
  { kind: 'herbbed', x: 6, y: 3 }, { kind: 'herbbed', x: 6, y: 4 }, { kind: 'herbbed', x: 1, y: 6 },
  { kind: 'dyerack', x: 7, y: 5 },
  { kind: 'woodpile', x: 2, y: 10 }, { kind: 'woodpile', x: 2, y: 11 },
  { kind: 'anvil', x: 13, y: 11 }, { kind: 'barrel', x: 13, y: 12 }, { kind: 'barrel', x: 8, y: 11 },
  { kind: 'crate', x: 17, y: 4 },
  // Market Square: lamps at the corners, benches, the notice board.
  { kind: 'lamp', x: 14, y: 11, on: [T.PLAZA] }, { kind: 'lamp', x: 23, y: 11, on: [T.PLAZA] },
  { kind: 'lamp', x: 14, y: 19, on: [T.PLAZA] }, { kind: 'lamp', x: 23, y: 19, on: [T.PLAZA] },
  { kind: 'bench', x: 15, y: 18, on: [T.PLAZA] }, { kind: 'bench', x: 22, y: 12, on: [T.PLAZA] },
  { kind: 'board', x: 17, y: 11, on: [T.PLAZA] },
  { kind: 'flowerbed', x: 20, y: 16, on: [T.PLAZA] }, { kind: 'flowerbed', x: 16, y: 16, on: [T.PLAZA] },
  // Lamps along the main road, on the verge.
  ...[[4, 14], [10, 16], [28, 16], [32, 14], [44, 16]].map(([x, y]) => ({ kind: 'lamp', x, y })),
  // Tavern Row.
  { kind: 'barrel', x: 31, y: 12 }, { kind: 'barrel', x: 31, y: 13 }, { kind: 'cart', x: 24, y: 12 },
  { kind: 'timber', x: 30, y: 18 }, { kind: 'timber', x: 30, y: 19 }, { kind: 'sawhorse', x: 24, y: 18 },
  // Cottage Lane: flower beds and washing lines (cottage pieces are added below).
  { kind: 'washing', x: 3, y: 20 }, { kind: 'washing', x: 8, y: 20 },
  // Riverside.
  { kind: 'boat', x: riverX(25), y: 25, on: [T.WATER] }, { kind: 'crate', x: 32, y: 23 }, { kind: 'crate', x: 33, y: 25 },
  { kind: 'barrel', x: 32, y: 25 },
  // Millfields.
  { kind: 'haystack', x: 45, y: 18, on: [T.FIELD] }, { kind: 'haystack', x: 40, y: 25, on: [T.FIELD] },
  { kind: 'scarecrow', x: 43, y: 21, on: [T.FIELD] },
  ...[39, 40, 41, 43, 44, 45, 46].map((x) => ({ kind: 'fence', x, y: 16, dir: 'h' })),
  { kind: 'sheep', x: 45, y: 14 }, { kind: 'sheep', x: 45, y: 13 }, { kind: 'sheep', x: 46, y: 13 }, { kind: 'sheep', x: 46, y: 14 },
];

// Every piece of decoration for this world, with its district. Pure and cheap: both looks
// and the tests call it.
export function decorFor(world) {
  const tiles = world.tiles;
  const tileAt = (x, y) => (inBounds(x, y) ? tiles[idx(x, y)] : -1);
  const doors = new Set(BUILDINGS.map((b) => idx(b.door[0], b.door[1])));
  const out = [];
  const taken = new Set();
  const put = (d) => {
    const x = Math.round(d.x), y = Math.round(d.y);
    if (!inBounds(x, y) || doors.has(idx(x, y)) || taken.has(idx(x, y))) return;
    if (!(d.on || GRASSY).includes(tileAt(x, y))) return;
    taken.add(idx(x, y));
    out.push({ ...d, district: districtAt(x, y)?.id || null });
  };
  for (const d of DECOR_PLAN) put(d);
  for (const s of SIGNPOSTS) put({ kind: 'sign', x: s.x, y: s.y, id: s.id, arms: s.arms });
  // Cottages: a flower bed either side of the door step.
  for (const b of BUILDINGS) {
    if (!b.id.startsWith('cott')) continue;
    for (const dx of [-1, 1]) put({ kind: 'flowerbed', x: b.door[0] + dx, y: b.door[1] });
  }
  // Reeds along both banks, every other row, where the bank is grass.
  for (let y = 0; y < H; y += 2) for (const dx of [-2, 2]) put({ kind: 'reeds', x: riverX(y) + dx, y });
  return out;
}

// Places worth naming on the map screen: every building and the open-air landmarks.
export function mapPlaces(world) {
  const out = BUILDINGS.map((b) => ({ key: b.id, name: b.name, kind: b.id.startsWith('cott') ? 'home' : 'building', x: b.door[0], y: b.door[1], rect: [b.x, b.y, b.w, b.h], district: districtAt(b.x + b.w / 2, b.y + b.h / 2)?.id || null }));
  for (const key of ['well', 'stalls', 'dock', 'fields', 'bridge']) {
    const p = world.places[key];
    if (p) out.push({ key, name: p.name, kind: 'landmark', x: p.x, y: p.y, rect: null, district: districtAt(p.x, p.y)?.id || null });
  }
  return out;
}
