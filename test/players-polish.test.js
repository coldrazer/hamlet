// Add-ons 42-44: tutorial, settings kept between visits, accessibility.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PREFS, cleanPrefs, pickPrefs, loadPrefs, savePrefs, nextSpeed } from '../web/core/prefs.js';
import { PALETTES, setPalette, colors, contrast, direction, describeScene, keyAction, KEY_HELP, selectionOrder, TABS } from '../web/ui/access.js';
import { STEPS, emptyProgress, note, advance, createTutorial } from '../web/ui/tutorial.js';
import { DEFAULT_SETTINGS } from '../web/core/config.js';
import { Sim } from '../web/core/sim.js';

const memStore = () => { const m = new Map(); return { get: (k, f) => (m.has(k) ? JSON.parse(m.get(k)) : f), set: (k, v) => { m.set(k, JSON.stringify(v)); return true; }, m }; };

test('prefs keep only allowed values', () => {
  assert.deepEqual(cleanPrefs({ speed: 2, textSize: 9, voices: 'near', colors: 'neon', evil: '<script>' }), { speed: 2, voices: 'near' });
  assert.deepEqual(cleanPrefs(null), {});
  assert.deepEqual(cleanPrefs('nope'), {});
});

test('every pref has a default the game understands', () => {
  for (const [k, allowed] of Object.entries(PREFS)) {
    assert.ok(k in DEFAULT_SETTINGS, `${k} has a default`);
    assert.ok(allowed.includes(DEFAULT_SETTINGS[k]), `${k} default is allowed`);
  }
});

test('prefs save and load, and game settings stay out', () => {
  const store = memStore();
  savePrefs(store, { ...DEFAULT_SETTINGS, speed: 4, colors: 'cb', provider: 'live', sessionCapUsd: 99 });
  const back = loadPrefs(store);
  assert.equal(back.speed, 4);
  assert.equal(back.colors, 'cb');
  assert.ok(!('provider' in back) && !('sessionCapUsd' in back));
  assert.deepEqual(pickPrefs({ provider: 'live' }), {});
});

test('the system reduced-motion wish counts until the player picks', () => {
  const store = memStore();
  assert.equal(loadPrefs(store, { reducedMotionQuery: true }).reducedMotion, true);
  store.set('hamlet.prefs', { reducedMotion: false });
  assert.equal(loadPrefs(store, { reducedMotionQuery: true }).reducedMotion, false);
});

test('the speed button walks through every speed', () => {
  assert.deepEqual([0.5, 1, 2, 4, 3].map(nextSpeed), [1, 2, 4, 0.5, 1]);
});

test('lane colours stay readable on the dark panel in every palette', () => {
  for (const [name, p] of Object.entries(PALETTES)) {
    for (const k of ['fast', 'strong', 'warn']) assert.ok(contrast(p[k], '#221d17') >= 4.5, `${name}.${k}`);
    assert.notEqual(p.fast, p.strong);
  }
  setPalette('cb');
  assert.equal(colors.fast, PALETTES.cb.fast);
  setPalette('nonsense');
  assert.equal(colors.fast, PALETTES.default.fast);
});

test('directions read the way a person would say them', () => {
  assert.equal(direction(0, 0), 'right here');
  assert.equal(direction(3, 0), '3 steps east');
  assert.equal(direction(0, -1), '1 step north');
  assert.equal(direction(-2, 2), '3 steps south-west');
});

test('the scene description says when, where, who and how it is going', () => {
  const sim = new Sim({ seed: 1214, errand: 'watch' });
  for (let i = 0; i < 40; i++) sim.step(0.25);
  const text = describeScene(sim);
  assert.match(text, /^Day 1, \d\d:\d\d\./);
  assert.match(text, /You are (at .+|on the road)\./);
  assert.match(text, /Standing \d+%, reputation -?\d+\./);
  assert.ok(text.length < 600);
  const order = selectionOrder(sim);
  assert.equal(order.length, sim.villagers.length);
  const d = (v) => Math.hypot(v.x - sim.player.x, v.y - sim.player.y);
  assert.ok(d(order[0]) <= d(order[order.length - 1]));
});

test('keys: digits pick talk actions while talking and tabs otherwise', () => {
  assert.deepEqual(keyAction('Digit3', { talkOpen: true }), { type: 'talkAction', index: 2 });
  assert.deepEqual(keyAction('Digit8'), { type: 'tab', tab: 'settings' });
  assert.equal(keyAction('Digit9'), null);
  assert.equal(TABS.length, 8);
  assert.equal(keyAction('KeyL').type, 'describe');
  assert.equal(keyAction('KeyW'), null, 'walking keys stay with the walker');
  assert.equal(keyAction('KeyE'), null);
  assert.ok(KEY_HELP.length >= 10);
});

test('tutorial moves on only when the player does the thing', () => {
  const c = emptyProgress();
  assert.equal(advance(0, c), 0);
  note(c, 'moved', 4);
  assert.equal(advance(0, c), 1);
  note(c, 'talk'); note(c, 'act', 'ask_news'); note(c, 'tab', 'models');
  assert.equal(advance(1, c), STEPS.findIndex((s) => s.id === 'timeline'), 'stops at the timeline step');
  note(c, 'whatif'); note(c, 'tab', 'journal');
  assert.equal(advance(4, c), STEPS.length);
});

test('tutorial shows once, can be skipped, and remembers', () => {
  const els = {};
  const $ = (s) => (els[s] ||= { textContent: '', hidden: true, onclick: null });
  const store = memStore();
  const t = createTutorial({ $, store });
  assert.ok(t.shouldOffer());
  t.start();
  assert.equal($('#tutorial').hidden, false);
  assert.match($('#tutStep').textContent, /Step 1 of/);
  t.note('moved', 5);
  assert.match($('#tutStep').textContent, /Step 2 of/);
  $('#tutSkip').onclick();
  assert.equal($('#tutorial').hidden, true);
  assert.equal(t.shouldOffer(), false);
});
