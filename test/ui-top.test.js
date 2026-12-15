import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { Sim } from '../web/core/sim.js';
import { recapText } from '../web/ui/recap.js';

const WEB = new URL('../web/', import.meta.url).pathname;
function walk(dir, base = '') {
  return readdirSync(dir).flatMap((f) => statSync(join(dir, f)).isDirectory() ? walk(join(dir, f), base + f + '/') : [base + f]);
}

test('offline cache lists every game file, so a new file never breaks offline play', () => {
  const sw = readFileSync(join(WEB, 'sw.js'), 'utf8');
  const listed = new Set([...sw.matchAll(/^\s+'([^']+)',$/gm)].map((m) => m[1]));
  const files = walk(WEB).filter((f) => f !== 'sw.js' && /\.(js|css|html|png|svg|webmanifest)$/.test(f));
  for (const f of files) assert.ok(listed.has(f), `sw.js is missing ${f}`);
  for (const f of listed) if (f !== './') assert.ok(existsSync(join(WEB, f)), `sw.js lists ${f}, which doesn't exist`);
});

test('install manifest points at real icons', () => {
  const m = JSON.parse(readFileSync(join(WEB, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.short_name, 'Hamlet');
  assert.ok(m.icons.some((i) => i.sizes === '512x512'));
  for (const i of m.icons) assert.ok(existsSync(join(WEB, i.src)), i.src);
});

test('recap summary names the errand, the result and the routing numbers', () => {
  const sim = new Sim({ seed: 1214, errand: 'watch' });
  for (let i = 0; i < 600; i++) sim.step(0.5);
  sim.playerMoves.push({ at: 'Day 1', text: 'Won Odile over', kind: 'win' });
  const g = { win: false, reason: 'Test reason.', summary: sim.metrics.summary() };
  const t = recapText(sim, g);
  assert.match(t, /Hamlet/);
  assert.match(t, new RegExp(sim.errand.title));
  assert.match(t, /Won Odile over/);
  assert.match(t, /fast lane/);
  assert.match(t, /simulated/);
});
