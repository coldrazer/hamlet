// Add-ons 16-20: pixel art, portraits, voices, talking out loud, music and sound.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { personLook, personGrid, facing, tileRects, buildingRects, treeRects, windowSpots, SPRITE_W, SPRITE_H, DIRS } from '../web/ui/sprites.js';
import { portraitGrid, portraitPalette, expressionFor, EXPRESSIONS, PORTRAIT } from '../web/ui/portraits.js';
import { voiceParams, shouldSpeak, speakable, canListen, createListener, partOfDay, musicBar, MOODS, SFX, midiHz } from '../web/ui/audio.js';
import { CAST, PEDDLER } from '../web/core/villagers.js';
import { BUILDINGS } from '../web/core/world.js';
import { makeRng } from '../web/core/rng.js';
import { Sim } from '../web/core/sim.js';
import { DEFAULT_SETTINGS } from '../web/core/config.js';

const everyone = [...CAST, PEDDLER, { id: 'player', isPlayer: true }];

test('16: every villager has a sprite for each direction and step, the right size, every pixel in the palette', () => {
  for (const p of everyone) {
    const look = personLook(p);
    for (const d of DIRS) for (const s of [0, 1]) {
      const g = personGrid(look, d, s);
      assert.equal(g.length, SPRITE_H);
      for (const row of g) {
        assert.equal(row.length, SPRITE_W);
        for (const ch of row) assert.ok(ch === '.' || look.pal[ch], `${p.id} ${d} uses ${ch}`);
      }
      assert.ok(g.join('').includes('o'), 'has an outline');
    }
  }
});

test('16: sprites are the same every time, differ between villagers, and the walk step moves the feet', () => {
  const a = personGrid(personLook(CAST[0]), 'down', 0).join('\n');
  assert.equal(a, personGrid(personLook(CAST[0]), 'down', 0).join('\n'));
  const looks = new Set(CAST.map((p) => JSON.stringify(personLook(p).pal) + personLook(p).style));
  assert.ok(looks.size >= 18, `only ${looks.size} distinct looks`);
  assert.notEqual(personGrid(personLook(CAST[0]), 'down', 1).join(''), a);
  assert.notEqual(personGrid(personLook(CAST[0]), 'up', 0).join(''), a, 'back view differs');
  assert.ok(!personGrid(personLook(CAST[0]), 'up', 0).join('').includes('e'), 'no eyes from behind');
});

test('16: facing follows movement and keeps the last direction when still', () => {
  assert.equal(facing(1, 0.2), 'right');
  assert.equal(facing(-1, 0), 'left');
  assert.equal(facing(0, -1), 'up');
  assert.equal(facing(0, 0, 'left'), 'left');
});

test('16: ground tiles, trees and buildings stay inside their space', () => {
  const rng = makeRng(3);
  for (const k of ['grass', 'path', 'plaza', 'water', 'field', 'bridge', 'dock']) for (let i = 0; i < 30; i++) {
    for (const [x, y, w, h] of tileRects(k, rng, { left: true, right: true })) assert.ok(x >= 0 && y >= 0 && x + w <= 16 && y + h <= 16, `${k} ${x},${y},${w},${h}`);
  }
  for (const b of BUILDINGS) {
    const R = buildingRects(b);
    assert.ok(R.length > 10);
    for (const [x, y] of R) assert.ok(x >= b.x * 16 - 12 && y >= b.y * 16 - 12, b.id);
    for (const [x, y] of windowSpots(b)) assert.ok(x >= b.x * 16 && x < (b.x + b.w) * 16 && y > b.y * 16, b.id);
  }
  assert.ok(treeRects(40, 40, rng).length > 10);
});

test('17: portraits are 24x24 in the palette, and each expression shows a different face', () => {
  for (const p of everyone) {
    const pal = portraitPalette(p);
    const faces = new Set();
    for (const e of EXPRESSIONS) {
      const g = portraitGrid(p, e);
      assert.equal(g.length, PORTRAIT);
      for (const row of g) { assert.equal(row.length, PORTRAIT); for (const ch of row) assert.ok(ch === '.' || pal[ch], `${p.id} ${e} ${ch}`); }
      faces.add(g.join(''));
    }
    assert.equal(faces.size, EXPRESSIONS.length, `${p.id} has ${faces.size} distinct faces`);
  }
});

test('17: expressions follow mood and opinion only', () => {
  const sim = new Sim({ seed: 1214, errand: 'watch', settings: { ...DEFAULT_SETTINGS } });
  const v = sim.villagers.find((x) => !x.visitor && x.id !== 'mabel');
  v.mood = 0; v.opinions[sim.player.id] = 0; v.asleep = false;
  assert.equal(expressionFor(sim, v), 'neutral');
  v.opinions[sim.player.id] = 40; assert.equal(expressionFor(sim, v), 'happy');
  v.opinions[sim.player.id] = -40; assert.equal(expressionFor(sim, v), 'angry');
  v.opinions[sim.player.id] = 0; v.mood = -0.6; assert.equal(expressionFor(sim, v), 'worried');
  v.asleep = true; assert.equal(expressionFor(sim, v), 'asleep');
  // The thief's face says nothing: Juniper's expression comes from the same rules as everyone's.
  const j = sim.byId.juniper;
  j.mood = 0; j.opinions[sim.player.id] = 0; j.asleep = false;
  assert.equal(expressionFor(sim, j), 'neutral');
});

test('18: each villager gets a steady voice in range, picked from the browser’s voices', () => {
  const voices = [{ name: 'A', lang: 'en-US' }, { name: 'B', lang: 'en-GB' }, { name: 'C', lang: 'fr-FR' }];
  const seen = new Set();
  for (const v of [...CAST, PEDDLER]) {
    const p = voiceParams(v, voices);
    assert.deepEqual(p, voiceParams(v, voices));
    assert.ok(p.pitch >= 0.5 && p.pitch <= 1.6 && p.rate >= 0.75 && p.rate <= 1.25);
    assert.ok(['A', 'B'].includes(p.voice), 'English voice preferred');
    seen.add(`${p.pitch}|${p.rate}`);
  }
  assert.ok(seen.size >= 15);
  assert.equal(voiceParams(CAST[0], []).voice, null);
});

test('18: voices read only what the setting allows, never the player', () => {
  const line = { whoId: 'odile', nearPlayer: true };
  assert.equal(shouldSpeak(line, { mode: 'off', talkWith: 'odile' }), false);
  assert.equal(shouldSpeak(line, { mode: 'talk', talkWith: 'nils' }), false);
  assert.equal(shouldSpeak(line, { mode: 'talk', talkWith: 'odile' }), true);
  assert.equal(shouldSpeak(line, { mode: 'near' }), true);
  assert.equal(shouldSpeak({ whoId: 'odile', nearPlayer: false }, { mode: 'near' }), false);
  assert.equal(shouldSpeak({ whoId: 'player', nearPlayer: true }, { mode: 'near', playerId: 'player' }), false);
  assert.equal(speakable('  *Hello*  <b>there</b> '), 'Hello bthere/b');
  assert.ok(speakable('x'.repeat(500)).length <= 160);
});

test('19: talking out loud is offered only where the browser can listen, and hands back words', () => {
  assert.equal(canListen({}), false);
  assert.equal(createListener({ onText() {}, win: {} }), null);
  let made = null;
  class FakeRec { start() { made = this; } stop() { this.onend(); } }
  const got = [], states = [];
  const L = createListener({ onText: (t, f) => got.push([t, f]), onState: (s) => states.push(s), win: { webkitSpeechRecognition: FakeRec } });
  assert.ok(canListen({ webkitSpeechRecognition: FakeRec }));
  L.start();
  assert.equal(made.lang, 'en-US');
  assert.ok(L.on);
  made.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'hello baker ' }], { isFinal: true })] });
  assert.deepEqual(got, [['hello baker', true]]);
  L.stop();
  assert.equal(L.on, false);
  assert.deepEqual(states, ['listening', 'idle']);
});

test('20: the music follows the time of day and the meeting', () => {
  assert.equal(partOfDay(6), 'dawn');
  assert.equal(partOfDay(12), 'day');
  assert.equal(partOfDay(19), 'evening');
  assert.equal(partOfDay(23), 'night');
  assert.equal(partOfDay(2), 'night');
  assert.equal(partOfDay(12, { meeting: true }), 'meeting');
  assert.equal(partOfDay(12, { meeting: true, over: true }), 'end');
  for (const part of Object.keys(MOODS)) {
    const a = musicBar(part, 3, 1214);
    assert.deepEqual(a, musicBar(part, 3, 1214), 'same bar, same notes');
    for (const n of a) { assert.ok(n.beat >= 0 && n.beat < 4); assert.ok(n.vel > 0 && n.vel < 0.5); if (n.part !== 'drum') assert.ok(midiHz(n.midi) > 30 && midiHz(n.midi) < 3000, `${part} ${n.midi}`); }
  }
  const lead = (p) => [...Array(16).keys()].reduce((s, b) => s + musicBar(p, b, 1).filter((n) => n.part === 'lead').length, 0);
  assert.ok(lead('night') < lead('day'), 'night is quieter than day');
  assert.ok(musicBar('meeting', 0, 1).some((n) => n.part === 'drum'), 'the meeting has a drum');
  for (const [name, parts] of Object.entries(SFX)) for (const s of parts) assert.ok(s.dur > 0 && s.f0 > 20 && s.vel <= 0.3, name);
});

test('16-20: settings have defaults and the page offers them', () => {
  assert.equal(DEFAULT_SETTINGS.art, 'village'); // Chris's 3D village is the default look; pixel art is the fallback
  assert.equal(DEFAULT_SETTINGS.voices, 'talk');
  assert.ok(DEFAULT_SETTINGS.music > 0 && DEFAULT_SETTINGS.sfx > 0);
  const main = readFileSync(new URL('../web/main.js', import.meta.url), 'utf8');
  for (const k of ["seg('art'", "seg('music'", "seg('sfx'", "seg('voices'", 'micBtn', 'portraitCanvas', 'sound.setPart']) assert.ok(main.includes(k), k);
  assert.ok(readFileSync(new URL('../web/index.html', import.meta.url), 'utf8').includes('id="talkFace"'));
});

test('16-20: no image, audio or voice files and no paid calls: everything is made in the browser', () => {
  for (const f of ['sprites.js', 'portraits.js', 'audio.js']) {
    const src = readFileSync(new URL(`../web/ui/${f}`, import.meta.url), 'utf8');
    assert.ok(!/fetch\(|https?:\/\//.test(src), `${f} makes no network calls`);
  }
});
