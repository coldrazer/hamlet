// Production add-ons 6 to 9: accounts with cloud saves, the weekly board,
// replay links and content packs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.js';
import { createAccountStore } from '../server/accounts.js';
import { createWeeklyBoard } from '../server/weekly.js';
import { cleanPack, createPackStore } from '../server/packs.js';
import { isoWeek, weeklyEntry } from '../web/core/weekly.js';
import { DEFAULT_CONFIG } from '../web/core/config.js';
import { Sim } from '../web/core/sim.js';

const tmp = (p) => mkdtempSync(join(tmpdir(), p));
async function withApp(opts, fn) {
  const app = createApp({ config: DEFAULT_CONFIG, ...opts });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try { return await fn(base, app); } finally { await new Promise((r) => app.server.close(r)); }
}
const json = (method, body, headers = {}) => ({ method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
function finished(seed = 5, errand = 'watch', opts = {}) {
  const sim = new Sim({ seed, errand, ...opts });
  for (let i = 0; i < 40_000 && !sim.gameOver; i++) sim.step(0.25);
  return sim;
}

// ---------- 6: accounts ----------
test('P6: an account needs no email or password, keeps only a hash of the key, and holds the last three saves', async () => {
  const dataDir = tmp('hamlet-acct-');
  await withApp({ dataDir }, async (base) => {
    const cfg = await (await fetch(base + '/api/config')).json();
    assert.equal(cfg.features.accounts, true);
    const a = await (await fetch(base + '/api/account', json('POST'))).json();
    assert.match(a.id, /^[0-9a-f]{16}$/);
    assert.match(a.key, /^[0-9a-f]{48}$/);
    const auth = { authorization: `Account ${a.id}.${a.key}` };
    const onDisk = readFileSync(join(dataDir, 'accounts', a.id + '.json'), 'utf8');
    assert.ok(!onDisk.includes(a.key), 'the key itself is never stored');
    assert.equal((await fetch(base + '/api/account')).status, 401);
    assert.equal((await fetch(base + '/api/account', { headers: { authorization: `Account ${a.id}.${'0'.repeat(48)}` } })).status, 401);
    assert.equal((await (await fetch(base + '/api/account/name', json('POST', { name: 'Pat Reeve' }, auth))).json()).name, 'Pat Reeve');
    const sim = new Sim({ seed: 3 });
    for (let i = 0; i < 4; i++) { sim.step(30); assert.equal((await fetch(base + '/api/account/saves', json('POST', { save: sim.toSave() }, auth))).status, 200); }
    const me = await (await fetch(base + '/api/account', { headers: auth })).json();
    assert.equal(me.name, 'Pat Reeve');
    assert.equal(me.saves.length, 3, 'only the latest three are kept');
    const back = await (await fetch(base + '/api/account/saves/0', { headers: auth })).json();
    assert.equal(Sim.fromSave(back.save).clock, sim.clock, 'slot 0 is the newest');
    assert.equal((await fetch(base + '/api/account/saves', json('POST', { save: { nope: 1 } }, auth))).status, 400);
  });
});

test('P6: a one-time code links another device with its own key, and deleting removes everything', async () => {
  let t = 1_000_000;
  const store = createAccountStore({ now: () => t });
  const a = await store.create();
  const acct = await store.auth(`Account ${a.id}.${a.key}`);
  const { code } = store.pairCode(acct);
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const linked = await store.link(code.toLowerCase());
  assert.ok(linked.ok && linked.key !== a.key);
  assert.equal((await store.link(code)).ok, false, 'a code works once');
  assert.ok(await store.auth(`Account ${a.id}.${linked.key}`), 'the new device is signed in');
  assert.ok(await store.auth(`Account ${a.id}.${a.key}`), 'and the first one still is');
  const late = store.pairCode(acct);
  t += 11 * 60_000;
  assert.equal((await store.link(late.code)).ok, false, 'codes expire after ten minutes');
  await store.remove(acct);
  assert.equal(await store.auth(`Account ${a.id}.${a.key}`), null);
  const full = createAccountStore({ maxAccounts: 1 });
  await full.create();
  assert.equal((await full.create()).ok, false);
});

test('P6: making accounts is limited per visitor, and names go through the same filter as the boards', async () => {
  await withApp({}, async (base) => {
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await fetch(base + '/api/account', json('POST'))).status);
    assert.deepEqual(codes, [200, 200, 200, 429]);
  });
  const store = createAccountStore();
  const a = await store.create();
  const acct = await store.auth(`Account ${a.id}.${a.key}`);
  assert.equal((await store.setName(acct, 'see https://x.test')).ok, false);
  assert.equal((await store.setName(acct, 'x')).ok, false);
});

// ---------- 7: weekly board ----------
test('P7: weeks follow the ISO calendar and reset on Monday', () => {
  assert.equal(isoWeek(Date.UTC(2026, 11, 18)), '2026-W51');
  assert.equal(isoWeek(Date.UTC(2026, 11, 20, 23)), '2026-W51');
  assert.equal(isoWeek(Date.UTC(2026, 11, 21)), '2026-W52');
  assert.equal(isoWeek(Date.UTC(2027, 0, 3)), '2026-W53');
  assert.equal(isoWeek(Date.UTC(2027, 0, 4)), '2027-W01');
});

test('P7: fastest and cheapest wins are ranked by errand, one entry per visitor, wins only', async () => {
  const t = Date.UTC(2026, 11, 18, 12);
  const dir = tmp('hamlet-weekly-');
  const b = createWeeklyBoard({ dir, now: () => t, errands: () => new Set(['watch', 'kingmaker']) });
  const week = isoWeek(t);
  const post = (v, x) => b.submit({ week, errand: 'watch', win: true, name: 'Player ' + v, mode: 'demo', ...x }, v);
  assert.deepEqual((await post('a', { minutes: 14, costUsd: 0.2 })).ranks, { fast: 1, cheap: 1 });
  assert.deepEqual((await post('b', { minutes: 11, costUsd: 0.3 })).ranks, { fast: 1, cheap: 2 });
  assert.deepEqual((await post('a', { minutes: 12, costUsd: 0.25 })).ranks, { fast: 2, cheap: 1 }, 'a better time replaces the old one; a worse cost keeps the old');
  const top = await b.top(week, 'watch');
  assert.deepEqual(top.fast.map((e) => [e.name, e.minutes]), [['Player b', 11], ['Player a', 12]]);
  assert.deepEqual(top.cheap.map((e) => [e.name, e.costUsd]), [['Player a', 0.2], ['Player b', 0.3]]);
  assert.deepEqual(await b.top(week, 'kingmaker'), { fast: [], cheap: [] });
  assert.ok(readdirSync(dir).includes(week + '.json'));
  for (const [x, why] of [
    [{ win: false }, /Only wins/], [{ errand: 'nope' }, /Unknown/], [{ minutes: 0.2 }, /time/], [{ costUsd: 99 }, /cost/],
    [{ name: 'a' }, /name/], [{ week: '2026-W40' }, /closed/],
  ]) assert.match((await b.submit({ week, errand: 'watch', win: true, name: 'Okay Name', minutes: 10, costUsd: 0.1, ...x }, 'z')).why, why);
});

test('P7: a finished game becomes a board entry with real minutes played and its cost', () => {
  const sim = finished(9, 'kingmaker');
  sim.playedMs = 15.5 * 60000;
  const e = weeklyEntry(sim, sim.gameOver, 'Sam');
  assert.equal(e.errand, 'kingmaker');
  assert.equal(e.minutes, 15.5);
  assert.equal(e.mode, 'demo');
  assert.ok(e.costUsd > 0, 'a demo game reports its estimated cost');
  assert.equal(e.week, isoWeek());
});

// ---------- 8: replay links ----------
test('P8: a finished game is kept under a code and opens again finished, with its result and router log', async () => {
  const dataDir = tmp('hamlet-replay-');
  const sim = finished(5, 'watch');
  await withApp({ dataDir }, async (base) => {
    assert.equal((await fetch(base + '/api/replay', json('POST', { save: new Sim({ seed: 1 }).toSave() }))).status, 400, 'an unfinished game can’t be shared');
    const r = await (await fetch(base + '/api/replay', json('POST', { save: sim.toSave() }))).json();
    assert.match(r.code, /^[a-z]+-[a-z]+-[a-z]+-[a-z]+-\d{2}$/);
    assert.equal(r.expiresDays, 30);
    const d = await (await fetch(base + '/api/replay/' + r.code)).json();
    const back = Sim.fromSave(d.save);
    assert.deepEqual(back.gameOver.tally, sim.gameOver.tally);
    assert.equal(back.gameOver.ending, sim.gameOver.ending);
    assert.ok(back.routerLog.length > 10);
    assert.equal((await fetch(base + '/api/replay/oak-oak-oak-oak-00')).status, 404);
    assert.equal((await fetch(base + '/api/replay/bad')).status, 400);
  });
});

test('P8: the page opens ?replay= links read-only and never counts the viewer’s endings or stats', async () => {
  const src = readFileSync(new URL('../web/main.js', import.meta.url), 'utf8');
  for (const s of ['readReplayLink()', 'function openReplay', "if (g.ending && !state.replay)", 'if (!state.replay) state.ops?.event', "$('#replayNote').hidden = !state.replay"]) assert.ok(src.includes(s), s);
  const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  for (const id of ['replayLinkBtn', 'replayNote', 'weeklyBox', 'accountBtn']) assert.ok(html.includes(`id="${id}"`), id);
});

// ---------- 9: content packs ----------
test('P9: the sample pack loads, and its errands play to an ending with its villagers', async () => {
  const store = createPackStore({ dir: new URL('../content/packs/', import.meta.url).pathname });
  const [pack] = await store.list();
  assert.equal(pack.id, 'harvest-week');
  assert.equal(pack.errands.length, 2);
  assert.equal(pack.cast.odile.name, 'Rosalind');
  assert.deepEqual(store.errors(), []);
  for (const e of pack.errands) {
    const sim = finished(14, undefined, { scenario: e.scenario, castEdits: pack.cast });
    assert.ok(sim.gameOver, e.key);
    assert.equal(sim.errand.title, e.scenario.title);
    assert.equal(sim.byId.odile.first, 'Rosalind');
  }
});

test('P9: packs are cleaned like the editors, bad files are skipped and reported, and new files show up', async () => {
  const dir = tmp('hamlet-packs-');
  let t = 0;
  const store = createPackStore({ dir, now: () => t, everyMs: 1000 });
  writeFileSync(join(dir, 'a.json'), JSON.stringify({ id: 'A Pack!', title: '<b>Spring</b>', errands: [{ type: 'choose', title: 'Pick', candidates: ['sela', 'nobody', 'hugo'] }, { type: 'choose', candidates: ['sela'] }], cast: { maud: { role: 'drover', traits: { kindness: 5 } }, ghost: { role: 'x' } } }));
  writeFileSync(join(dir, 'broken.json'), '{ not json');
  writeFileSync(join(dir, 'empty.json'), JSON.stringify({ id: 'empty', errands: [] }));
  let packs = await store.list();
  assert.equal(packs.length, 1);
  const p = packs[0];
  assert.equal(p.id, 'apack');
  assert.ok(!p.title.includes('<'));
  assert.equal(p.errands.length, 1, 'an errand with one real candidate is dropped');
  assert.deepEqual(p.errands[0].scenario.candidates, ['sela', 'hugo']);
  assert.equal(p.errands[0].key, 'pack:apack:0');
  assert.equal(p.cast.maud.traits.kindness, 1);
  assert.equal(p.cast.ghost, undefined);
  assert.deepEqual(store.errors().map((e) => e.file).sort(), ['broken.json', 'empty.json']);
  writeFileSync(join(dir, 'b.json'), JSON.stringify({ id: 'b', errands: [{ type: 'yesno', title: 'New one' }] }));
  assert.equal((await store.list()).length, 1, 'read at most once a minute (here, a second)');
  t += 1500;
  packs = await store.list();
  assert.equal(packs.length, 2);
  assert.ok(store.errandKeys().has('pack:b:0'));
  assert.equal(cleanPack({ errands: [{ type: 'yesno' }] }), null, 'a pack needs an id');
});

test('P9: the server lists packs, and their errands count on the weekly board', async () => {
  const packsDir = tmp('hamlet-packs2-');
  writeFileSync(join(packsDir, 'p.json'), JSON.stringify({ id: 'mine', title: 'Mine', errands: [{ type: 'yesno', title: 'Mill roof' }] }));
  await withApp({ packsDir }, async (base) => {
    const d = await (await fetch(base + '/api/packs')).json();
    assert.equal(d.packs[0].errands[0].key, 'pack:mine:0');
    const r = await fetch(base + '/api/weekly', json('POST', { week: isoWeek(), errand: 'pack:mine:0', win: true, name: 'Robin', minutes: 9, costUsd: 0.1, mode: 'demo' }));
    assert.equal(r.status, 200);
    const top = await (await fetch(base + '/api/weekly?errand=pack:mine:0')).json();
    assert.equal(top.fast[0].name, 'Robin');
  });
});
