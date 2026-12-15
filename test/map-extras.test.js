// PR 11: notice board text, the Village tab link to the map, the start-screen pan and the vote map.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BUILDINGS, buildWorld, decorFor } from '../web/core/world.js';
import { boardNotes, voteDots, VOTE_COLORS, NO_VOTE, drawTownMap } from '../web/ui/townmap.js';
import { errandOptions } from '../web/core/errands.js';
import { Sim } from '../web/core/sim.js';
import { t, missingKeys } from '../web/core/i18n.js';

const newSim = (errand = 'watch') => { const s = new Sim({ seed: 1214, errand, settings: { provider: 'demo' } }); for (let i = 0; i < 20; i++) s.step(0.1); return s; };
const stubCtx = () => new Proxy({ measureText: (s) => ({ width: String(s).length * 6 }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });

test('notice board: meeting date, market, theft from Day 2, then the result', () => {
  const sim = newSim('watch');
  let keys = boardNotes(sim).map((n) => n.key);
  assert.ok(keys.includes('board.meeting') && keys.includes('board.market'));
  assert.ok(!keys.includes('board.theft'), 'nothing is missing on Day 1');
  sim.time += 1440;
  assert.ok(boardNotes(sim).some((n) => n.key === 'board.theft'), 'Day 2 posts the theft');
  sim.time += 1440;
  assert.equal(boardNotes(sim)[0].key, 'board.tonight');
  sim.meeting.phase = 'voting';
  assert.equal(boardNotes(sim)[0].key, 'board.now');
  sim.meeting.phase = 'done'; sim.meeting.tally = { Juniper: 9, Rook: 4 };
  const res = boardNotes(sim)[0];
  assert.deepEqual(res, { key: 'board.result', vars: { choice: 'Juniper', n: 9 } });
  assert.match(t(res.key, 'en', res.vars), /Juniper \(9 votes\)/);
  assert.ok(boardNotes(newSim('kingmaker')).every((n) => n.key !== 'board.theft'), 'only the Watch errand posts the theft');
  assert.ok(boardNotes(sim).length <= 3, 'a short board');
  assert.ok(decorFor(buildWorld(1214)).some((d) => d.kind === 'board'), 'the board stands on the square');
});

test('vote map: each local at their workplace in their vote colour, visitors left out', () => {
  const sim = newSim('kingmaker');
  const opts = errandOptions(sim);
  const locals = sim.villagers.filter((v) => !v.visitor);
  sim.meeting.votes = { [locals[0].id]: { choice: opts[0] }, [locals[1].id]: { choice: opts[1] } };
  const dots = voteDots(sim, opts);
  assert.equal(dots.length, locals.length);
  assert.equal(dots.find((d) => d.id === locals[0].id).color, VOTE_COLORS[0]);
  assert.equal(dots.find((d) => d.id === locals[1].id).color, VOTE_COLORS[1]);
  assert.equal(dots.filter((d) => d.color === NO_VOTE).length, locals.length - 2);
  for (const d of dots) {
    const v = sim.byId[d.id];
    const b = BUILDINGS.find((x) => x.id === v.work) || BUILDINGS.find((x) => x.id === v.home);
    if (b) assert.ok(d.x >= b.x && d.x <= b.x + b.w && d.y >= b.y && d.y <= b.y + b.h + 1, `${d.first} sits on ${b.id}`);
  }
  const seen = new Set(dots.map((d) => `${d.x.toFixed(2)},${d.y.toFixed(2)}`));
  assert.ok(seen.size >= dots.length - 2, 'dots at one building fan out');
  const out = drawTownMap(stubCtx(), { world: sim.world, villagers: dots }, 560, 350, { labels: false });
  assert.equal(out.regions.filter((r) => r.kind === 'villager').length, dots.length);
});

test('start screen pans over the town, the Village tab opens the map, the vote map is on the end screen', () => {
  const main = readFileSync(new URL('../web/main.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../web/style.css', import.meta.url), 'utf8');
  assert.match(html, /id="startMap"/);
  assert.match(css, /@keyframes startPan/);
  assert.match(css, /body\.reduced \.start-map \{ animation: none; \}/, 'reduced motion stops the pan');
  assert.match(main, /villageMapBtn[\s\S]{0,200}openMap\(\)/);
  assert.match(html, /id="endMapBox"[^>]*hidden/);
  assert.match(main, /paintVoteMap\(sim\)/);
  assert.match(main, /drawNoticeBoard\(sim, cam, fs\)/);
  assert.deepEqual(missingKeys('es'), []);
  for (const k of ['board.title', 'village.openMap', 'endmap.title']) assert.notEqual(t(k, 'es'), t(k, 'en'), `${k} is translated`);
});
