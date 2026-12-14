import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runHeadless } from '../tools/headless.js';
import { Sim } from '../web/core/sim.js';

test('villagers carry a note on the stranger into the next day, and it reaches their prompt', () => {
  const { sim } = runHeadless({ errand: 'kingmaker', maxSec: 900 }); // into Day 3
  const withNotes = sim.villagers.filter((v) => v.playerMemory.length);
  assert.ok(withNotes.length >= 5, `only ${withNotes.length} villagers remember the stranger`);
  const v = withNotes[0];
  assert.ok(withNotes.some((x) => x.playerMemory[0].day === 1), 'a Day 1 note');
  sim.think(v, { intent: 'small_talk', target: sim.villagers.find((o) => o !== v).id });
  const req = sim.routerLog.at(-1).req;
  assert.match(req.messages[1].content, /What you remember of the stranger/);
  assert.ok(sim.metrics.calls.some((c) => c.intent === 'reflect'), 'reflections go through the router and are billed');
});

test('what-if replay runs the same moment on the other lane without touching the village', async () => {
  const sim = new Sim({ errand: 'watch' });
  for (let i = 0; i < 300; i++) sim.step(0.1);
  const e = sim.routerLog.find((x) => x.done && x.lane === 'fast');
  assert.ok(e, 'a finished fast-lane moment');
  const before = { calls: sim.metrics.total.calls, rng: sim.rng.next };
  const opinions = JSON.stringify(sim.villagers.map((v) => v.opinions));
  const r = await sim.whatIf(e.id, 'strong');
  assert.ok(r.ok);
  assert.equal(r.lane, 'strong');
  assert.ok(r.latencyMs > 0 && r.cost > 0 && r.say);
  assert.equal(sim.metrics.total.calls, before.calls, 'lane stats untouched');
  assert.equal(sim.metrics.total.extraCalls, 1);
  assert.equal(JSON.stringify(sim.villagers.map((v) => v.opinions)), opinions);
  assert.equal((await sim.whatIf(-1, 'strong')).ok, false);
});

test('replays leave a seeded session replaying the same way', async () => {
  const a = new Sim({ errand: 'watch' });
  const b = new Sim({ errand: 'watch' });
  for (let i = 0; i < 400; i++) { a.step(0.1); b.step(0.1); if (i === 200) await a.whatIf(a.routerLog[3].id, 'strong'); }
  assert.equal(a.talkLog.map((l) => l.text).join('|'), b.talkLog.map((l) => l.text).join('|'));
});

test('the recap keeps the player’s key moves and their outcomes', () => {
  const { sim } = runHeadless({ errand: 'peacemaker' });
  assert.ok(sim.playerMoves.length > 20);
  assert.ok(sim.playerMoves.some((m) => m.kind === 'win'));
  assert.ok(sim.playerMoves.every((m) => m.text && m.at));
});
