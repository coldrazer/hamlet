import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { placeBoxes, bubbleRank } from '../web/ui/bubbles.js';
import { favoursHtml } from '../web/ui/village.js';
import { STRINGS } from '../web/core/i18n.js';

const css = readFileSync(new URL('../web/style.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
const main = readFileSync(new URL('../web/main.js', import.meta.url), 'utf8');

test('overlapping bubbles are nudged apart or dropped, never drawn on top of each other', () => {
  const boxes = Array.from({ length: 6 }, (_, i) => ({ x: 100 + i * 3, y: 200, w: 120, h: 30 }));
  const kept = placeBoxes(boxes, { w: 800, max: 6 });
  for (let i = 0; i < kept.length; i++) for (let j = i + 1; j < kept.length; j++) {
    const a = kept[i], b = kept[j];
    assert.ok(!(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h), 'two bubbles overlap');
  }
  assert.ok(kept.length >= 2);
});

test('phones keep at most three bubbles, and the player and talk partner come first', () => {
  const kept = placeBoxes(Array.from({ length: 8 }, (_, i) => ({ x: i * 130, y: 300, w: 120, h: 30 })), { w: 390, max: 3 });
  assert.equal(kept.length, 3);
  const info = { talkWith: 'v2', selected: 'v3', dist: () => 0.5 };
  const order = [{ who: 'v9' }, { who: 'v2' }, { who: 'player' }, { who: 'v3' }].map((b) => ({ b, r: bubbleRank(b, null, info) })).sort((a, z) => a.r - z.r).map((x) => x.b.who);
  assert.deepEqual(order, ['player', 'v2', 'v3', 'v9']);
});

test('bubbles stay inside the screen sideways', () => {
  const [k] = placeBoxes([{ x: -50, y: 100, w: 120, h: 30 }], { w: 390, max: 3 });
  assert.ok(k.x >= 4);
  const [k2] = placeBoxes([{ x: 380, y: 100, w: 120, h: 30 }], { w: 390, max: 3 });
  assert.ok(k2.x + k2.w <= 386);
});

test('open favours come first and finished ones fold away under a count', () => {
  const esc = (s) => s;
  const label = { open: 'to do', done: 'done', lapsed: 'too late' };
  const out = favoursHtml([{ status: 'done', text: 'A' }, { status: 'open', text: 'B' }, { status: 'lapsed', text: 'C' }], label, esc);
  assert.ok(out.indexOf('B') < out.indexOf('<details'));
  assert.match(out, /Done and missed \(2\)/);
});

test('the daily leaderboard no longer shares the 3-column .board grid', () => {
  assert.ok(!/class="board"[^>]*>\$\{list/.test(main));
  assert.match(main, /<ol class="daily-board">/);
  assert.ok(!/ol\.board/.test(css));
});

test('new HUD, tab and talk labels exist in English and Spanish', () => {
  for (const k of ['hud.vote', 'hud.coins', 'hud.harmony', 'hud.reputation', 'hud.tension', 'hud.live', 'hud.demo', 'hud.simCap', 'hud.fast', 'hud.clock', 'tabs.nexus', 'tabs.village', 'talk.grpQuest', 'talk.grpTalk', 'talk.grpSway', 'talk.grpTrade', 'start.moreOpts', 'end.report', 'set.feedback']) {
    assert.ok(STRINGS.en[k], 'en ' + k); assert.ok(STRINGS.es[k], 'es ' + k);
  }
});

test('phone layout: map first, panel is a bottom sheet, talk box spans the width', () => {
  assert.match(css, /body:not\(\.sheet\) #panel \.tab \{ display: none; \}/);
  assert.match(css, /#hud:not\(\.more\) \.meter\.minor \{ display: none; \}/);
  assert.match(css, /body\.talking #timeline/);
  assert.match(html, /id="panelBtn"/);
});

test('start screen keeps one main button and folds the rarer options away', () => {
  const start = html.slice(html.indexOf('id="startBtn"') - 200, html.indexOf('</details>', html.indexOf('start-more')));
  assert.equal((start.match(/class="primary"/g) || []).length, 1);
  const more = html.slice(html.indexOf('class="start-more"'));
  for (const id of ['startEffort', 'startSeed', 'startCoop']) assert.ok(more.includes(`id="${id}"`), id + ' is under More options');
  assert.ok(html.indexOf('id="recap"') < html.indexOf('id="endStats"'), 'recap card comes before the stats');
});
