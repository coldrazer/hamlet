import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld, BUILDINGS, findPath, T, W, H, idx, riverX } from '../web/core/world.js';

test('every door and place is reachable from the plaza', () => {
  for (const seed of [1214, 7, 31]) {
    const w = buildWorld(seed);
    for (const [k, p] of Object.entries(w.places)) {
      const path = findPath(w, w.places.plaza, p);
      assert.ok(path, `seed ${seed}: no path to ${k}`);
    }
  }
});

test('the river blocks except at the bridge and dock', () => {
  const w = buildWorld(1214);
  for (let y = 0; y < H; y++) {
    const t = w.tiles[idx(riverX(y), y)];
    if (y === 15) assert.equal(t, T.BRIDGE);
    else if (y !== 24) assert.equal(t, T.WATER);
  }
});

test('buildings are solid with doors outside', () => {
  const w = buildWorld(1214);
  for (const b of BUILDINGS) {
    assert.equal(w.tiles[idx(b.x, b.y)], T.WALL, b.id);
    assert.ok(w.walkable(b.door[0], b.door[1]), `${b.id} door`);
  }
  assert.equal(w.tiles.length, W * H);
});
