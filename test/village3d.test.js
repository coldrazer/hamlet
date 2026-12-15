// Chris's 3D village (web/ui/village3d), now the default look, plus the
// route and vote checks from his verify.mjs, run against main's game logic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Sim } from '../web/core/sim.js';
import { ERRANDS } from '../web/core/errands.js';
import { BUILDINGS, findPath } from '../web/core/world.js';
import { DEFAULT_SETTINGS } from '../web/core/config.js';

// Just enough of a browser for the village to build in node: a 2D canvas
// for its painted textures and a renderer that does nothing but keep the
// scene's matrices current (so picking works).
const noop = () => {};
const grad = { addColorStop: noop };
const ctx2d = new Proxy({}, {
  get: (t, k) => (k in t ? t[k] : (k === 'createRadialGradient' || k === 'createLinearGradient') ? () => grad : k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : k === 'measureText' ? () => ({ width: 10 }) : noop),
  set: (t, k, v) => { t[k] = v; return true; },
});
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d, style: {}, addEventListener: noop }) };
const fakeRenderer = () => {
  let pr = 1;
  return { shadowMap: { enabled: false, needsUpdate: false }, setPixelRatio: (x) => { pr = x; }, getPixelRatio: () => pr, setSize: noop, render: (s) => s.updateMatrixWorld(), dispose: noop };
};
const { createVillage3d, PERSON_H } = await import('../web/ui/village3d/view.js');

const newSim = (errand = 'watch') => new Sim({ seed: 1214, errand, settings: { provider: 'demo' } });
const st = (extra = {}) => ({ settings: {}, zoom: 'follow', selected: null, talkWith: null, ...extra });

test('village: the default look, loaded only on demand, offline too, with pixel art as the fallback', () => {
  assert.equal(DEFAULT_SETTINGS.art, 'village');
  const main = readFileSync(new URL('../web/main.js', import.meta.url), 'utf8');
  assert.match(main, /import\('\.\/ui\/village3d\/view\.js'\)/);
  assert.ok(!/^import .*village3d/m.test(main), 'the village must not load with the page');
  assert.ok(main.includes("state.settings.art = 'pixel'"), 'no WebGL falls back to pixel art');
  const sw = readFileSync(new URL('../web/sw.js', import.meta.url), 'utf8');
  for (const f of ['craft', 'town', 'landscape', 'people', 'view']) assert.ok(sw.includes(`ui/village3d/${f}.js`), f);
  assert.ok(readFileSync(new URL('../web/index.html', import.meta.url), 'utf8').includes('id="village3d"'));
  for (const f of ['craft', 'town', 'landscape', 'people', 'view']) {
    const src = readFileSync(new URL(`../web/ui/village3d/${f}.js`, import.meta.url), 'utf8');
    assert.ok(!/from "three"/.test(src), `${f}.js uses the vendored three.js`);
    assert.ok(!/fetch\(|TextureLoader|GLTFLoader|new Image\(|\.glb|\.gltf/.test(src), `${f}.js makes everything in code`);
  }
});

test('village: builds the whole town, every character gets a figure, and the camera maths round-trips', () => {
  const sim = newSim();
  const v = createVillage3d({ makeRenderer: fakeRenderer });
  assert.ok(v && v.village);
  v.render(sim, st(), 0, { w: 1440, h: 900 });
  let meshes = 0; v.scene.traverse((o) => { if (o.isMesh) meshes++; });
  assert.ok(meshes > 100, `a detailed town, got ${meshes} meshes`);
  for (const p of [sim.player, ...sim.villagers]) assert.ok(v.actors.has(p.id), p.id);
  assert.ok(PERSON_H > 1 && PERSON_H < 2);
  let t = 0;
  for (let i = 0; i < 100; i++) { sim.step(0.05); t += 16; v.render(sim, st(), t, { w: 1440, h: 900 }); }
  const [sx, sy] = v.project(sim.player.x, sim.player.y, 0);
  const [x, z] = v.unproject(sx, sy);
  assert.ok(Math.hypot(x - sim.player.x, z - sim.player.y) < 0.05, 'screen to ground and back lands on the player');
  v.dispose();
});

test('village: tapping picks a villager or a building, and Fit shows the whole town on a phone', () => {
  const sim = newSim();
  const v = createVillage3d({ makeRenderer: fakeRenderer, phone: true });
  let t = 0;
  for (let i = 0; i < 60; i++) { sim.step(0.05); t += 16; v.render(sim, st(), t, { w: 390, h: 844 }); }
  const near = sim.villagers.slice().sort((a, b) => Math.hypot(a.x - v.x, a.y - v.z) - Math.hypot(b.x - v.x, b.y - v.z))[0];
  const pos = v.actors.get(near.id).group.position; // drawn spot, nudged apart from anyone standing on the same tile
  const [hx, hy] = v.project(pos.x, pos.z, 0.75);
  assert.equal(v.pick(hx, hy, sim.villagers)?.id, near.id);
  v.overview();
  for (let i = 0; i < 80; i++) { t += 16; v.render(sim, st({ zoom: 'fit' }), t, { w: 390, h: 844 }); }
  const chapel = BUILDINGS.find((b) => b.id === 'chapel');
  const [bx, by] = v.project(chapel.x + chapel.w / 2 - 0.5, chapel.y + chapel.h / 2 - 0.5, 2);
  assert.equal(v.building(bx, by)?.id, 'chapel');
  for (const [cx, cy] of [[0, 0], [47, 0], [0, 29], [47, 29]]) {
    const [px, py] = v.project(cx, cy, 0);
    assert.ok(px > -40 && px < 430 && py > -40 && py < 884, `corner ${cx},${cy} is on screen`);
  }
  sim.weather = 'rain';
  t += 16; v.render(sim, st({ zoom: 'fit' }), t, { w: 390, h: 844 });
  v.dispose();
});

test('his route checks: every door is reachable and the player can walk to the far field, for every errand', () => {
  for (const errand in ERRANDS) {
    const sim = newSim(errand);
    assert.ok(sim.villagers.length >= 20);
    for (const { door: [x, y], id } of BUILDINGS) assert.ok(findPath(sim.world, sim.player, { x, y }), `${errand}: ${id} door`);
    assert.ok(sim.walkPlayerTo(43, 21), errand);
  }
});

test('his vote check: each errand runs to the Day 3 vote with 20 votes and the player where they walked', () => {
  for (const errand in ERRANDS) {
    const sim = newSim(errand);
    sim.walkPlayerTo(43, 21);
    let n = 0;
    while (!sim.gameOver && n++ < 40000) sim.step(0.05);
    assert.ok(sim.gameOver, errand);
    assert.equal(sim.day(), 3);
    assert.equal(Object.keys(sim.meeting.votes).length, 20, errand);
    assert.deepEqual([sim.player.x, sim.player.y], [43, 21]);
  }
});

test('his short walks: villagers wander a few steps around their workplace, the same way every run', () => {
  const run = () => {
    const sim = newSim();
    while (sim.clockText() < '13:00') sim.step(0.1);
    return sim;
  };
  const a = run(), b = run();
  assert.ok(a.villagers.some((v) => v.nextStroll > 0), 'strolls are scheduled during the day');
  assert.deepEqual(a.villagers.map((v) => [v.x, v.y]), b.villagers.map((v) => [v.x, v.y]), 'same seed, same walks');
  assert.doesNotThrow(() => JSON.stringify(a.toSave()), 'saves stay plain data');
});
