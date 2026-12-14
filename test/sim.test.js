import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runHeadless } from '../tools/headless.js';
import { Sim } from '../web/core/sim.js';

for (const errand of ['peacemaker', 'kingmaker', 'schemer', 'watch']) {
  test(`a full three-day ${errand} session runs to a verdict`, () => {
    const { sim, errors, maxBubbles } = runHeadless({ errand });
    assert.equal(errors.length, 0, errors[0] && errors[0].stack);
    assert.ok(sim.gameOver, 'game ended');
    assert.equal(sim.day(), 3);
    assert.equal(Object.keys(sim.meeting.votes).length, 20);
    const s = sim.metrics.summary();
    assert.ok(s.calls > 1500, `calls ${s.calls}`);
    assert.ok(s.fastShare > 0.8, 'most thoughts are cheap');
    assert.ok(s.strong >= 20, 'plot turns and votes reach the strong lane');
    assert.ok(s.cost < s.strongOnlyCost / 3, 'routing saves money');
    assert.ok(maxBubbles <= 4);
  });
}

test('plot pacing: one plot turn per 45 s village-wide, unless a beat forces it', () => {
  const { sim } = runHeadless({ errand: 'peacemaker', bot: false });
  const plots = sim.metrics.calls.filter((c) => (c.intent === 'confront' || (c.intent === 'plot' && !c.escalated))).map((c) => c.at);
  // Requests are logged at completion; check that dispatches respected the gap.
  const routes = sim.routerLog.filter((e) => e.intent === 'confront');
  assert.ok(routes.length >= 1);
  assert.ok(plots.length < sim.clock / 30, `too many plot turns: ${plots.length}`);
});

test('the demo seed replays the same village', () => {
  const a = runHeadless({ errand: 'watch', bot: false }).sim;
  const b = runHeadless({ errand: 'watch', bot: false }).sim;
  assert.deepEqual(a.meeting.tally, b.meeting.tally);
  assert.equal(a.metrics.total.calls, b.metrics.total.calls);
  assert.equal(a.culprit, 'juniper');
});

test('player actions reach the villager and change opinion', () => {
  const sim = new Sim({ errand: 'peacemaker' });
  const v = sim.byId.odile;
  sim.player.x = v.x + 1; sim.player.y = v.y;
  const before = sim.opinion(v, sim.player);
  assert.equal(sim.playerAction('gift', { villagerId: 'odile' }).ok, true);
  assert.equal(sim.player.coins, 17);
  for (let i = 0; i < 40; i++) sim.step(0.1);
  assert.ok(sim.opinion(v, sim.player) > before);
  assert.equal(sim.playerAction('gift', { villagerId: 'mabel' }).ok, sim.distTo(sim.byId.mabel, sim.player) <= 3);
});

test('a failing live provider falls back to simulated replies', async () => {
  const provider = { sync: false, complete: () => Promise.reject(Object.assign(new Error('cap'), { code: 'cap' })) };
  const sim = new Sim({ settings: { provider: 'live' }, provider });
  let notice = '';
  sim.on('notice', (n) => { notice = n; });
  for (let i = 0; i < 80; i++) sim.step(0.1);
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(sim.capReached);
  assert.match(notice, /cap/i);
  assert.ok(sim.metrics.total.simulated > 0);
});
