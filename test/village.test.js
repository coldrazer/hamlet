import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../web/core/sim.js';
import { runHeadless } from '../tools/headless.js';
import { CAST } from '../web/core/villagers.js';
import { errandOptions, standing } from '../web/core/errands.js';
import {
  groupReputation, groupOf, rollWeather, scenarioCode, parseScenarioCode, cleanCastEdits, RENAMABLE,
  exportScenario, importScenario, cleanScenario, pickEnding, ENDINGS, dailyRound, questFor,
} from '../web/core/village.js';
import { scheduledPlace } from '../web/core/villagers.js';
import { makeRng } from '../web/core/rng.js';

const ids = CAST.map((c) => c.id);
const run = (sim, sec, dt = 0.1) => { const end = sim.clock + sec; while (sim.clock < end && !sim.gameOver) sim.step(dt); };
const near = (sim, v) => { sim.player.x = v.x + 0.5; sim.player.y = v.y; };

test('every villager belongs to one of four groups, and group standing is an average', () => {
  const sim = new Sim();
  for (const v of sim.villagers) assert.ok(groupOf(v), v.id);
  const g = groupReputation(sim);
  assert.equal(Object.keys(g).length, 4);
  assert.equal(Object.values(g).reduce((n, x) => n + x.members.length, 0), 20);
});

test('weather: sunny Day 1, Day 2 from the seed, a festival on Day 3 only in a calm village', () => {
  const sim = new Sim();
  assert.equal(sim.weather, 'sun');
  assert.equal(rollWeather(sim, 2), rollWeather(new Sim(), 2), 'same seed, same weather');
  const seen = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9].map((seed) => rollWeather(new Sim({ seed }), 2)));
  assert.ok(seen.size >= 2, 'Day 2 varies by seed');
  sim.harmony = () => 70; assert.equal(rollWeather(sim, 3), 'festival');
  sim.harmony = () => 30; assert.equal(rollWeather(sim, 3), 'fair');
});

test('rain moves outdoor gossips under a roof', () => {
  const sim = new Sim();
  sim.weather = 'rain';
  const pip = sim.byId.pip; // a gossip who spends noon in the plaza
  sim.time = 12 * 60 + 15;
  sim.moveVillager(pip, 0.01);
  assert.equal(pip.goalKey, 'tavern');
});

test('nightfall brings a night event and the next day’s weather', () => {
  const { sim } = runHeadless({ errand: 'peacemaker', bot: false, maxSec: 400 });
  assert.ok(sim.day() >= 2);
  assert.ok(sim.nightLog.length >= 1, 'a night event happened');
  assert.ok(sim.chronicleLog.some((e) => e.kind === 'weather'));
});

test('gossip leaves ripples between teller and listener', () => {
  const sim = new Sim();
  run(sim, 60);
  assert.ok(sim.ripples.length > 0);
  const r = sim.ripples[0];
  assert.ok(Number.isFinite(r.fx) && Number.isFinite(r.ty));
});

test('a favour: offered after a chat, done by bringing the good, and it pays off', () => {
  const sim = new Sim();
  const v = sim.byId.odile; // the baker needs flour
  sim.vrng.chance = () => true;
  near(sim, v);
  sim.playerAction('chat', { villagerId: v.id });
  run(sim, 3);
  const q = sim.quests.find((x) => x.giver === 'odile');
  assert.ok(q, 'Odile asked a favour');
  assert.equal(q.kind, 'fetch');
  assert.equal(q.good, 'flour');
  assert.equal(sim.playerAction('give', { villagerId: v.id }).ok, false, 'nothing to give yet');
  sim.player.inventory.flour = 1;
  const before = sim.opinion(v, sim.player);
  const lean = v.lean;
  assert.ok(questFor(sim, v, 'fetch'));
  assert.equal(sim.playerAction('give', { villagerId: v.id }).ok, true);
  assert.equal(q.status, 'done');
  assert.equal(sim.player.inventory.flour, 0);
  assert.ok(sim.opinion(v, sim.player) > before);
  assert.ok(v.lean > lean);
});

test('a message favour is done by talking to the right person', () => {
  const sim = new Sim();
  const v = sim.byId.hugo;
  sim.vrng.chance = (p) => p !== 0.55; // always offer, never pick a fetch
  near(sim, v);
  sim.playerAction('chat', { villagerId: v.id });
  run(sim, 3);
  const q = sim.quests.find((x) => x.giver === 'hugo');
  assert.ok(q && q.kind === 'word', 'Hugo asked you to pass on a word');
  const to = sim.byId[q.to];
  near(sim, to);
  assert.equal(sim.playerAction('deliver', { villagerId: to.id }).ok, true);
  assert.equal(q.status, 'done');
});

test('a villager who heard you praise someone catches you smearing them', () => {
  const sim = new Sim();
  const v = sim.byId.agnes;
  near(sim, v);
  sim.playerAction('spread', { villagerId: v.id, aboutId: 'bram', tone: 'praise' });
  run(sim, 3);
  const before = sim.opinion(v, sim.player);
  sim.playerAction('spread', { villagerId: v.id, aboutId: 'bram', tone: 'smear' });
  assert.equal(sim.liesCaught, 1);
  assert.ok(sim.opinion(v, sim.player) <= before - 12);
  // Someone who never heard the first claim isn't fooled into catching you.
  const w = sim.byId.maud;
  near(sim, w);
  run(sim, 3);
  sim.playerAction('spread', { villagerId: w.id, aboutId: 'nils', tone: 'smear' });
  assert.equal(sim.liesCaught, 1);
});

test('endings follow the margin, the welcome and the lies', () => {
  const sim = new Sim({ errand: 'peacemaker' });
  sim.reputation = () => 0;
  assert.equal(pickEnding(sim, true, { yes: 15, no: 5 }), 'landslide');
  assert.equal(pickEnding(sim, true, { yes: 11, no: 9 }), 'carried');
  assert.equal(pickEnding(sim, true, { yes: 10, no: 9 }), 'whisker');
  assert.equal(pickEnding(sim, false, { yes: 9, no: 10 }), 'so_close');
  assert.equal(pickEnding(sim, false, { yes: 4, no: 16 }), 'outvoted');
  assert.equal(pickEnding(sim, false, null, true), 'sent_away');
  sim.reputation = () => 50;
  assert.equal(pickEnding(sim, true, { yes: 15, no: 5 }), 'beloved');
  sim.liesCaught = 3;
  assert.equal(pickEnding(sim, true, { yes: 15, no: 5 }), 'liar');
  for (const id of Object.keys(ENDINGS)) assert.ok(ENDINGS[id].title && ENDINGS[id].line);
});

test('a finished game names its ending', () => {
  const { sim } = runHeadless({ errand: 'kingmaker' });
  assert.ok(sim.gameOver.ending in ENDINGS);
  assert.equal(sim.gameOver.endingTitle, ENDINGS[sim.gameOver.ending].title);
});

test('save and load: the village carries on where it left off', () => {
  const sim = new Sim({ errand: 'watch' });
  run(sim, 420); // into Day 2
  sim.notes = 'Juniper looked nervous';
  const save = sim.toSave();
  const json = JSON.stringify(save);
  assert.ok(json.length < 2_000_000, `save is ${json.length} bytes`);
  const back = Sim.fromSave(JSON.parse(json));
  assert.equal(back.day(), sim.day());
  assert.equal(back.clockText(), sim.clockText());
  assert.equal(back.errand.id, 'watch');
  assert.equal(back.culprit, sim.culprit);
  assert.equal(back.notes, 'Juniper looked nervous');
  assert.deepEqual(back.measures(), sim.measures());
  assert.ok(back.villagers[0].rumors instanceof Set);
  assert.ok(back.rumors instanceof Map && back.rumors.size === sim.rumors.size);
  assert.equal(back.byId.pip, back.villagers.find((v) => v.id === 'pip'));
  assert.equal(back.metrics.total.calls, sim.metrics.total.calls);
  assert.equal(back.rng.state(), sim.rng.state());
  run(back, 900);
  assert.ok(back.gameOver, 'the loaded game plays to the end');
  assert.throws(() => Sim.fromSave({ v: 99, sim: {} }));
});

test('rng state round-trips', () => {
  const a = makeRng(42); a.next(); a.next();
  const b = makeRng(1); b.setState(a.state());
  assert.equal(a.next(), b.next());
});

test('scenario codes carry seed, errand and effort', () => {
  const code = scenarioCode({ seed: 1214, errand: 'watch', effort: 'high' });
  assert.match(code, /^HAM-[0-9A-Z]+-WH$/);
  assert.deepEqual(parseScenarioCode(code), { seed: 1214, errand: 'watch', effort: 'high' });
  assert.deepEqual(parseScenarioCode(code.toLowerCase()), { seed: 1214, errand: 'watch', effort: 'high' });
  assert.equal(parseScenarioCode('HAM-zz-QQ'), null);
  assert.equal(parseScenarioCode('<script>'), null);
  assert.equal(scenarioCode({ seed: 5, errand: 'custom', effort: 'low' }), null);
});

test('villager edits: roles, voices and traits for anyone, names only outside the story', () => {
  const edits = cleanCastEdits({
    nils: { name: 'Osric Brannock', role: 'cooper', voice: 'gruff', traits: { greed: 3, kindness: 0.2 }, color: '#112233' },
    garrick: { name: 'Bob', role: 'farrier' },
    pip: { name: '<b>x</b>' },
  });
  assert.equal(edits.nils.name, 'Osric Brannock');
  assert.equal(edits.nils.traits.greed, 1, 'traits clamp to 0..1');
  assert.equal(edits.garrick.name, undefined, 'Garrick is named in the story');
  assert.equal(edits.garrick.role, 'farrier');
  assert.equal(edits.pip, undefined);
  const sim = new Sim({ castEdits: { nils: { name: 'Osric Brannock', role: 'cooper' } } });
  assert.equal(sim.byId.nils.first, 'Osric');
  assert.equal(sim.byId.nils.role, 'cooper');
  assert.ok(RENAMABLE.every((id) => ids.includes(id)));
  const { sim: s2, errors } = runHeadless({ errand: 'peacemaker', bot: true, maxSec: 200 });
  assert.equal(errors.length, 0);
  assert.ok(s2);
});

test('a player-made yes/no errand runs to a verdict', () => {
  const sc = cleanScenario({ type: 'yesno', title: 'Fix the bridge', motion: 'Should the village pay Bram to rebuild the bridge rail?', mine: 'yes', rumors: [{ about: 'bram', claim: 'Bram says the bridge rail will not last the winter', knowers: 4 }] }, ids);
  const sim = new Sim({ scenario: sc });
  assert.equal(sim.errand.id, 'custom');
  assert.deepEqual(errandOptions(sim), ['yes', 'no']);
  assert.ok([...sim.rumors.values()].some((r) => r.claim.startsWith('Bram says')));
  assert.ok(standing(sim) >= 0);
  run(sim, 1500);
  assert.ok(sim.gameOver);
  assert.equal(Object.keys(sim.meeting.votes).length, 20);
});

test('a player-made choose-one errand and a custom thief', () => {
  const sc = cleanScenario({ type: 'choose', title: 'New miller', candidates: ['juniper', 'tobin', 'nope'], mine: 'juniper', culprit: 'nils' }, ids);
  assert.deepEqual(sc.candidates, ['juniper', 'tobin']);
  const sim = new Sim({ scenario: sc });
  assert.deepEqual(errandOptions(sim), ['Juniper', 'Tobin']);
  assert.equal(sim.culprit, 'nils');
  assert.equal(sim.errand.win({ Juniper: 11, Tobin: 9 }, sim), true);
  assert.equal(sim.errand.win({ Juniper: 9, Tobin: 11 }, sim), false);
  const th = new Sim({ scenario: cleanScenario({ type: 'thief', title: 'Who did it', culprit: 'elric' }, ids) });
  assert.equal(th.errand.id, 'watch');
  assert.equal(th.culprit, 'elric');
});

test('scenarios export to a string and import back, and junk is refused', () => {
  const sc = cleanScenario({ type: 'yesno', title: 'Café ☕', motion: 'Open a café?', mine: 'no' }, ids);
  const str = exportScenario(sc);
  assert.ok(str.startsWith('HAMS1.'));
  assert.deepEqual(importScenario(str, ids), sc);
  assert.equal(importScenario('HAMS1.!!!', ids), null);
  assert.equal(importScenario('nonsense', ids), null);
  assert.equal(cleanScenario({ type: 'choose', candidates: ['wren'] }, ids), null, 'choose needs two names');
});

test('a villager’s daily round covers the waking day', () => {
  const v = new Sim().byId.odile;
  const round = dailyRound(v, scheduledPlace, (k) => k);
  assert.equal(round[0].from, 6);
  assert.equal(round[round.length - 1].to, 22);
  assert.ok(round.some((r) => r.key === 'bakery'));
});

test('the demo seed still replays the same village with all of this on', () => {
  const a = runHeadless({ errand: 'schemer', bot: true }).sim;
  const b = runHeadless({ errand: 'schemer', bot: true }).sim;
  assert.deepEqual(a.meeting.tally, b.meeting.tally);
  assert.equal(a.quests.length, b.quests.length);
  assert.equal(a.gameOver.ending, b.gameOver.ending);
});
