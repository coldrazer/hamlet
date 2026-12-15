import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../web/vendor/three.module.min.js';
import { makeView, buildTown, buildPerson, skyAt, cameraPose, PERSON_H } from '../web/ui/town3d.js';
import { Sim } from '../web/core/sim.js';
import { W, H, BUILDINGS } from '../web/core/world.js';

const newSim = (errand = 'watch') => { const s = new Sim({ seed: 1214, errand, settings: { provider: 'demo' } }); for (let i = 0; i < 50; i++) s.step(0.1); return s; };
const st = (extra = {}) => ({ settings: {}, zoom: 'follow', selected: null, laneOf: () => null, ...extra });

test('3D look: vendored three.js is r160 with its MIT license, loaded only on demand', () => {
  assert.equal(THREE.REVISION, '160');
  assert.match(readFileSync(new URL('../web/vendor/three.LICENSE', import.meta.url), 'utf8'), /MIT License/);
  const main = readFileSync(new URL('../web/main.js', import.meta.url), 'utf8');
  assert.ok(!/^import .*three\.module/m.test(main), 'three.js must not load with the page');
  assert.match(main, /import\('\.\/vendor\/three\.module\.min\.js'\)/);
  const sw = readFileSync(new URL('../web/sw.js', import.meta.url), 'utf8');
  assert.ok(sw.includes('vendor/three.module.min.js') && sw.includes('ui/town3d.js'), 'works offline too');
});

test('3D town builds from the tile map: ground, river, every building, trees, in a few draw calls', () => {
  const sim = newSim();
  const town = buildTown(THREE, sim.world, sim.seed);
  const names = new Set(); let meshes = 0;
  town.group.traverse((o) => { if (o.isMesh) { meshes++; names.add(o.name); } });
  for (const n of ['ground', 'water', 'buildings', 'windows', 'trees', 'wheat']) assert.ok(names.has(n), n);
  assert.ok(meshes < 20, `static town should be a handful of meshes, got ${meshes}`);
  assert.equal(town.roofs.length, BUILDINGS.length);
  assert.ok(town.roofs.find((r) => r.id === 'chapel').top > town.roofs.find((r) => r.id === 'cottA').top, 'chapel stands taller than a cottage');
  assert.ok(town.wheel && town.sails, 'water wheel and mill sails turn');
});

test('every villager, the player and the friend get a figure with their own colours', () => {
  const sim = newSim();
  const people = [...sim.villagers, sim.player];
  const cols = new Set();
  for (const p of people) {
    const r = buildPerson(THREE, p);
    const box = new THREE.Box3().setFromObject(r.body);
    assert.ok(box.max.y > 0.9 && box.max.y < 1.3, `${p.id} is about one tile tall`);
    r.body.traverse((o) => { if (o.isMesh && o.material.color) cols.add(o.material.color.getHex()); });
  }
  assert.ok(cols.size > 15, 'villagers look different from each other');
});

test('screen to ground and back lands on the same tile, and tapping a villager picks them', () => {
  const sim = newSim();
  const view = makeView(THREE, {});
  view.render(sim, st(), 1000, { w: 1280, h: 746 });
  for (const [x, y] of [[sim.player.x, sim.player.y], [10, 10], [30, 20]]) {
    const [sx, sy] = view.project(x, y);
    const [bx, by] = view.unproject(sx, sy);
    assert.ok(Math.abs(bx - x) < 0.01 && Math.abs(by - y) < 0.01);
  }
  const near = sim.villagers.filter((v) => Math.hypot(v.x - sim.player.x, v.y - sim.player.y) < 8);
  for (const v of near) {
    const [sx, sy] = view.project(v.x, v.y, PERSON_H * 0.5);
    const got = view.pick(sx, sy, sim.villagers);
    assert.ok(got, 'someone is under the tap');
    assert.ok(Math.hypot(got.x - v.x, got.y - v.y) < 1.2, 'the pick is the villager tapped or one standing with them');
  }
});

test('the whole-village view fits all four corners on screen, on a computer and on a phone', () => {
  const sim = newSim();
  for (const size of [{ w: 1280, h: 746 }, { w: 390, h: 560 }]) {
    const view = makeView(THREE, {});
    view.render(sim, st({ zoom: 'fit' }), 1000, size);
    for (const [x, y] of [[0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1]]) {
      const [sx, sy] = view.project(x, y);
      assert.ok(sx >= -2 && sx <= size.w + 2 && sy >= -2 && sy <= size.h + 2, `${size.w}: corner ${x},${y} at ${sx | 0},${sy | 0}`);
    }
  }
  const p = cameraPose({ zoom: 'follow', target: [-5, 99], aspect: 1.6 });
  assert.ok(p.look[0] >= 5 && p.look[2] <= H - 3, 'follow camera stays over the map');
});

test('day and night: bright at noon, dark at midnight, windows lit at night, rain dims the sun', () => {
  assert.ok(skyAt(12).sun > 0.9 && skyAt(12).night === 0);
  assert.ok(skyAt(0).night > 0.8 && skyAt(23).night > 0.6);
  assert.ok(skyAt(12, 'rain').sun < skyAt(12).sun);
  const sim = newSim();
  const view = makeView(THREE, {});
  sim.hour = () => 12;
  view.render(sim, st(), 1000, { w: 800, h: 600 });
  const noon = view.town.glowMat.emissiveIntensity;
  sim.hour = () => 23;
  view.render(sim, st(), 1100, { w: 800, h: 600 });
  assert.equal(noon, 0, 'windows dark at noon');
  assert.ok(view.town.glowMat.emissiveIntensity > 0.8, 'windows glow late at night');
});

test('thinking markers follow the lane: blue ball for fast, pink diamond for strong', () => {
  const sim = newSim();
  const view = makeView(THREE, {});
  const a = sim.villagers[0], b = sim.villagers[1];
  view.render(sim, st({ laneOf: (p) => (p === a ? 'fast' : p === b ? 'strong' : null) }), 1000, { w: 800, h: 600 });
  assert.ok(view.people.get(a.id).fast.visible && !view.people.get(a.id).strong.visible);
  assert.ok(view.people.get(b.id).strong.visible && !view.people.get(b.id).fast.visible);
  view.render(sim, st({ selected: a }), 1100, { w: 800, h: 600 });
  assert.ok(view.people.get(a.id).ring.visible, 'picked villager gets a ring');
  assert.ok(view.people.get('player') ? view.people.get('player').ring.visible : true);
});

test('a new game swaps the cast, and the spectator view leaves the player out', () => {
  const view = makeView(THREE, {});
  const s1 = newSim('watch');
  view.render(s1, st(), 1000, { w: 800, h: 600 });
  const n1 = view.people.size;
  const s2 = newSim('kingmaker');
  view.render(s2, st({ spectator: true, focusPoint: [20, 15] }), 2000, { w: 800, h: 600 });
  assert.equal(view.people.size, n1 - 1);
});
