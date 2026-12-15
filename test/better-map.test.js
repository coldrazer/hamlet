// PR 10: the better map. Decor, districts, signposts and the town map screen.
// The map is drawn on top of the same tiles, so the sim and the demo replay never change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { W, H, T, BUILDINGS, DISTRICTS, SIGNPOSTS, idx, buildWorld, decorFor, districtAt, mapPlaces } from '../web/core/world.js';
import { mapPins, mapLayout, edgeMarker, drawTownMap, hitMap, walkTargetOf, PIN_KINDS } from '../web/ui/townmap.js';
import { decorRects, decorGlow } from '../web/ui/sprites.js';
import { Sim } from '../web/core/sim.js';
import { missingKeys, t } from '../web/core/i18n.js';
import * as THREE from '../web/vendor/three.module.min.js';
import { buildTown } from '../web/ui/town3d.js';

const newSim = (errand = 'watch') => { const s = new Sim({ seed: 1214, errand, settings: { provider: 'demo' } }); for (let i = 0; i < 30; i++) s.step(0.1); return s; };
const fnv = (arr) => { let x = 2166136261; for (const v of arr) { x ^= v; x = Math.imul(x, 16777619) >>> 0; } return x; };
// A 2D context that accepts every call, so drawing can run without a browser.
const stubCtx = () => new Proxy({ measureText: (s) => ({ width: String(s).length * 6 }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });

test('better map leaves every tile and place exactly as PR 9 had them, so villager routes never change', () => {
  // Hashes taken from the PR 9 world for three seeds.
  const want = { 1: 53397400, 1214: 4005796772, 7: 2767492476 };
  for (const [seed, h] of Object.entries(want)) {
    const w = buildWorld(Number(seed));
    const before = fnv(w.tiles);
    decorFor(w);
    assert.equal(fnv(w.tiles), before, 'decor must not write tiles');
    assert.equal(before, h, `tiles changed for seed ${seed}`);
  }
});

test('decor sits only on open ground it fits, never on paths, doors, walls or the bridge', () => {
  const w = buildWorld(1214);
  const decor = decorFor(w);
  const doors = new Set(BUILDINGS.map((b) => `${b.door[0]},${b.door[1]}`));
  const seen = new Set();
  for (const d of decor) {
    const tile = w.tiles[idx(d.x, d.y)];
    assert.ok(![T.PATH, T.WALL, T.BRIDGE, T.DOCK].includes(tile), `${d.kind} on tile ${tile} at ${d.x},${d.y}`);
    assert.ok(!doors.has(`${d.x},${d.y}`), `${d.kind} blocks a door`);
    assert.ok(!seen.has(`${d.x},${d.y}`), `two pieces on ${d.x},${d.y}`);
    seen.add(`${d.x},${d.y}`);
  }
  const kinds = new Set(decor.map((d) => d.kind));
  for (const k of ['lamp', 'sign', 'grave', 'bench', 'board', 'boat', 'haystack', 'scarecrow', 'sheep', 'reeds', 'fence', 'flowerbed', 'barrel', 'anvil']) assert.ok(kinds.has(k), `missing ${k}`);
  assert.equal(decor.filter((d) => d.kind === 'sign').length, SIGNPOSTS.length);
  assert.equal(w.tiles[idx(decor.find((d) => d.kind === 'boat').x, decor.find((d) => d.kind === 'boat').y)], T.WATER, 'the boat floats');
  for (const d of decor) assert.ok(decorRects(d, 16).length > 0, `${d.kind} has pixel art`);
  assert.equal(decor.filter((d) => decorGlow(d, 16).length).length, decor.filter((d) => d.kind === 'lamp').length, 'only lamps glow');
});

test('every building belongs to the district its blueprint names', () => {
  const want = { bakery: 'craft', smithy: 'craft', weaver: 'craft', herbs: 'craft', quill: 'craft', chapel: 'chapel', tavern: 'tavern', carpenter: 'tavern', dockhut: 'riverside', mill: 'millfields', farm: 'millfields' };
  for (const b of BUILDINGS) {
    const d = districtAt(b.x + b.w / 2, b.y + b.h / 2);
    assert.ok(d, `${b.id} has a district`);
    if (want[b.id]) assert.equal(d.id, want[b.id], b.id);
    if (b.id.startsWith('cott')) assert.equal(d.id, 'cottage', b.id);
  }
  assert.equal(districtAt(18, 15).id, 'market', 'the square is the market');
  for (const d of DISTRICTS) assert.ok(t('district.' + d.id, 'en') !== 'district.' + d.id && t('district.' + d.id, 'es') !== 'district.' + d.id, `${d.id} has a name in both languages`);
  const places = mapPlaces(buildWorld(1214));
  for (const k of ['well', 'stalls', 'dock', 'fields', 'bridge', ...BUILDINGS.map((b) => b.id)]) assert.ok(places.find((p) => p.key === k), `map lists ${k}`);
});

test('map pins: you, the errand people, a favour and the meeting from Day 3', () => {
  const peace = newSim('peacemaker');
  let pins = mapPins(peace);
  assert.ok(pins.find((p) => p.kind === 'you'));
  assert.deepEqual(pins.filter((p) => p.kind === 'errand').map((p) => p.villager).sort(), ['garrick', 'mabel']);
  assert.ok(!pins.find((p) => p.kind === 'meeting'), 'no meeting pin before Day 3');
  assert.ok(!mapPins(peace, { spectator: true }).find((p) => p.kind === 'you'), 'spectators have no "you" pin');
  const track = mapPins(peace, { track: { id: 'wren', label: 'Wren' } }).find((p) => p.kind === 'track');
  assert.equal(track.x, peace.byId.wren.x, 'a tracked villager pin follows them');

  const word = newSim();
  word.quests.push({ id: 'qtest', kind: 'word', to: 'wren', status: 'open' });
  assert.ok(mapPins(word).find((p) => p.kind === 'favour' && p.villager === 'wren'), 'a word favour points at who to tell');

  const late = newSim();
  late.time = (late.time || 0) + 2 * 24 * 60; // jump to Day 3
  if (late.day() >= 3) assert.ok(mapPins(late).find((p) => p.kind === 'meeting'), 'Day 3 shows the meeting');
  for (const p of pins) assert.ok(PIN_KINDS.includes(p.kind));
});

test('map layout fits the box and keeps the town’s shape; edge marker points off screen', () => {
  for (const [w, h] of [[960, 600], [360, 620], [1280, 400]]) {
    const { s, ox, oy } = mapLayout(w, h);
    assert.ok(ox >= 0 && oy >= 0 && ox + W * s <= w + 0.01 && oy + H * s <= h + 0.01, `${w}x${h}`);
  }
  const box = { w: 400, h: 300 };
  assert.equal(edgeMarker([200, 150], box).on, true);
  const off = edgeMarker([900, 150], box);
  assert.equal(off.on, false);
  assert.ok(off.x <= 400 && off.x >= 372, 'marker hugs the right edge');
  assert.ok(Math.abs(off.angle) < 0.01, 'and points right');
});

test('town map draws on a plain canvas and every place, villager and pin can be tapped', () => {
  const sim = newSim('kingmaker');
  const out = drawTownMap(stubCtx(), sim, 960, 600, { pins: mapPins(sim), names: {} });
  const places = out.regions.filter((r) => r.kind === 'place');
  assert.equal(places.length, mapPlaces(sim.world).length);
  assert.ok(out.regions.filter((r) => r.kind === 'villager').length >= sim.villagers.length - 1);
  const pin = out.regions.find((r) => r.kind === 'pin');
  assert.ok(pin, 'kingmaker has a pin on Wren');
  // A tap on the pin wins over the villager dot under it.
  const hit = hitMap(out.regions, pin.circle[0], pin.circle[1]);
  assert.equal(hit.kind, 'pin');
  const chapel = places.find((r) => r.key === 'chapel');
  const [bx, by, bw, bh] = chapel.box;
  const onChapel = hitMap(out.regions.filter((r) => r.kind === 'place'), bx + bw / 2, by + bh / 2);
  assert.equal(onChapel.key, 'chapel');
  assert.equal(hitMap(out.regions, -50, -50), null);
  const to = walkTargetOf(sim, { kind: 'place', key: 'chapel', x: chapel.x, y: chapel.y });
  assert.ok(Number.isFinite(to.x) && Number.isFinite(to.y));
});

test('3D town carries the same decor, with lamps that glow at night', () => {
  const sim = newSim();
  const plain = buildTown(THREE, sim.world, sim.seed, { decor: [] });
  const full = buildTown(THREE, sim.world, sim.seed);
  const count = (town, name) => { let n = 0; town.group.traverse((o) => { if (o.name === name) n = o.geometry.attributes.position.count; }); return n; };
  assert.ok(count(full, 'buildings') > count(plain, 'buildings') + 1000, 'decor adds shapes');
  assert.ok(count(full, 'windows') > count(plain, 'windows'), 'lamps add glowing heads');
  assert.equal(full.roofs.length, BUILDINGS.length);
});

test('map screen is wired: M key, Map button first in the HUD, both languages, works offline', () => {
  const main = readFileSync(new URL('../web/main.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const access = readFileSync(new URL('../web/ui/access.js', import.meta.url), 'utf8');
  assert.match(access, /KeyM: \{ type: 'map' \}/);
  assert.match(main, /a\.type === 'map'\) openMap\(\)/);
  assert.match(html, /id="mapBtn"[^>]*data-i18n="hud\.map"/);
  assert.ok(html.indexOf('id="mapBtn"') < html.indexOf('id="panelBtn"'), 'Map comes first');
  assert.deepEqual(missingKeys('es'), []);
  assert.ok(readFileSync(new URL('../web/sw.js', import.meta.url), 'utf8').includes('ui/townmap.js'));
});
