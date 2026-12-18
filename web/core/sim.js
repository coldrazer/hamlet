// The village simulation. No DOM here: the browser and the headless tests
// both drive it with step(dt).
import { makeRng, hashStr } from './rng.js';
import { buildWorld, findPath, nearbyFree } from './world.js';
import { CAST, PEDDLER, BONDS, GRUDGES, makeVillager, scheduledPlace } from './villagers.js';
import { modelFor, route } from './router.js';
import { chooseIntent, buildRequest, parseReply, needsEscalation, sanitizeAction, applyReply, topicOf, sentimentOf, EFFORT_HINT } from './mind.js';
import { ERRANDS, errandOptions, demoVote, standing, normalizeVote } from './errands.js';
import { DemoProvider } from './providers.js';
import { Metrics } from './metrics.js';
import { DEFAULT_CONFIG, DEFAULT_SETTINGS, DEMO_SEED } from './config.js';
import { GOODS } from './villagers.js';
import * as village from './village.js';
import { guardPlayerText, filterReply } from './guard.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const DAY_REAL_SEC = 360; // six real minutes per in-game day
export const DAY_START = 6 * 60;
export const DAY_END = 22 * 60;
export const GM_PER_SEC = (DAY_END - DAY_START) / DAY_REAL_SEC;
const THINK = { calm: [6, 10], normal: [3, 6], lively: [2, 4] };
const ASLEEP = [15, 20];
const WALK = 2.6; // tiles per second
const PLAYER_SPEED = 4;

// One stroll stream per villager, kept beside the sim (not on the villager) so
// saved games stay plain data.
const STROLLS = new WeakMap();
function strollRng(sim, v) {
  let m = STROLLS.get(sim);
  if (!m) STROLLS.set(sim, (m = new Map()));
  if (!m.has(v.id)) m.set(v.id, makeRng(hashStr(v.id) ^ sim.seed));
  return m.get(v.id);
}

export class Sim {
  constructor(opts = {}) {
    this.seed = opts.seed ?? DEMO_SEED;
    this.rng = makeRng(this.seed);
    this.settings = { ...DEFAULT_SETTINGS, ...(opts.settings || {}) };
    this.config = { ...DEFAULT_CONFIG, ...(opts.config || {}) };
    this.demo = new DemoProvider(this.seed);
    this.whatIfDemo = new DemoProvider(this.seed + 7); // replays never disturb the village's own dice
    this.playerMoves = []; // [{ at, text, kind }] for the recap card
    this.provider = opts.provider || null; // live provider, if any
    this.metrics = new Metrics();
    this.world = buildWorld(this.seed);
    this.scenario = opts.scenario || null; // a player-made errand (add-on 15)
    this.errand = this.scenario ? village.makeCustomErrand(this.scenario, ERRANDS) : ERRANDS[opts.errand || 'peacemaker'];
    this.castEdits = opts.castEdits || null;
    // Village life has its own dice so the sim's own dice replay unchanged.
    this.vrng = makeRng((this.seed ^ 0x51f15e) >>> 0);
    this.weather = 'sun';
    this.ripples = [];
    this.quests = [];
    this.questSeq = 0;
    this.playerClaims = [];
    this.liesCaught = 0;
    this.safety = { guarded: 0, filtered: 0, dropped: 0 }; // add-ons 31 and 32
    this.nightLog = [];
    this.notes = '';
    this.listeners = {};
    this.clock = 0;
    this.time = 11 * 60 + 15; // Day 1, 11:15
    this.paused = false;
    this.pending = [];
    this.inFlight = 0;
    this.bubbles = [];
    this.chronicleLog = [];
    this.talkLog = [];
    this.routerLog = [];
    this.talkCache = new Map(); // small-talk lines a villager may reuse within the day
    this.burstSeq = 0;
    this.bursts = {}; // id -> { started, total, done, tokens, maxMs, sumMs, cost }
    this.rumors = new Map();
    this.rumorSeq = 0;
    this.routeSeq = 0;
    this.tension = 30;
    this.trades = 0;
    this.lastPlotAt = 0; // first plot turn no sooner than 45 s in
    this.beats = {};
    this.theft = false;
    this.capReached = false;
    this.playerOffer = null;
    this.meeting = { phase: 'none', order: [], next: 0, nextAt: 0, votes: {}, asked: new Set() };
    this.gameOver = null;

    this.villagers = CAST.map((d) => makeVillager(d, this.rng));
    if (this.castEdits) village.applyCastEdits(this.villagers, this.castEdits);
    this.byId = Object.fromEntries(this.villagers.map((v) => [v.id, v]));
    this.player = { id: 'player', name: 'the stranger', first: 'Stranger', role: 'traveller', x: 18, y: 16, path: [], input: { x: 0, y: 0 }, coins: 20, inventory: {}, rumors: new Set(), isPlayer: true, stats: { lastLane: null, lastModel: '' } };
    // Add-on 49: a second stranger on the same keyboard. The village sees the two of
    // you as one party: one purse, one reputation, one errand. The friend has their
    // own body, so you can work two corners of the village at once.
    this.companion = opts.coop ? { id: 'companion', name: 'the stranger’s friend', first: 'Friend', role: 'traveller', x: 19, y: 16, path: [], input: { x: 0, y: 0 }, isPlayer: true, isCompanion: true, stats: { lastLane: null, lastModel: '' } } : null;

    for (const a of this.villagers) {
      for (const b of this.villagers) if (a !== b) a.opinions[b.id] = Math.round(this.rng.range(-5, 15));
      a.opinions.player = Math.round(a.traits.kindness * 12 - a.traits.suspicion * 12);
    }
    for (const [a, b, n] of BONDS) { this.byId[a].opinions[b] = n; this.byId[b].opinions[a] = n; }
    for (const g of GRUDGES) {
      this.byId[g.from].grudges.push({ to: g.to, reason: g.reason, weight: g.weight });
      this.byId[g.from].opinions[g.to] = -Math.round(20 + 40 * g.weight);
    }
    // The chapel box culprit is fixed on the demo seed so a demo replays.
    const suspects = ['rook', 'elric', 'liesel', 'nils', 'juniper'];
    this.culprit = this.seed === DEMO_SEED ? 'juniper' : this.rng.pick(suspects);
    if (this.scenario?.culprit) this.culprit = this.scenario.culprit;
    this.witness = this.rng.pick(['juniper', 'pip', 'ines', 'hugo', 'maud'].filter((id) => id !== this.culprit));

    // Gossip already going round when the player arrives.
    this.seedRumor('mabel', 'Mabel short-weighted Tobin’s flour', 'tobin', ['tobin', 'pip', 'odile'], true);
    this.seedRumor('liesel', 'Liesel undercut Sela’s cloth at market', 'sela', ['sela', 'agnes'], true);
    this.seedRumor('rook', 'Rook stole apples from Dame Hester’s tree', 'hester', ['hester', 'corwin'], true);
    for (const r of this.scenario?.rumors || []) {
      const pool = this.vrng.shuffle(this.villagers.filter((v) => v.id !== r.about).map((v) => v.id));
      this.seedRumor(r.about, r.claim, pool[0], pool.slice(0, r.knowers), false);
    }
    this.weather = village.rollWeather(this, 1);

    const hour = this.hour();
    for (const v of this.villagers) {
      const key = scheduledPlace(v, hour);
      const p = this.spot(key);
      v.x = p.x; v.y = p.y; v.goalKey = key;
      v.nextThink = this.rng.range(0.5, 5);
    }
    this.chronicle(`You arrive in Hamlet on the noon road. Your errand: ${this.errand.title}. ${this.errand.blurb}`, 'beat');
  }

  // ---------- events ----------
  on(evt, fn) { (this.listeners[evt] ||= []).push(fn); return () => { this.listeners[evt] = this.listeners[evt].filter((f) => f !== fn); }; }
  emit(evt, data) { for (const fn of this.listeners[evt] || []) fn(data); }

  // ---------- time ----------
  day() { return Math.floor(this.time / 1440) + 1; }
  minuteOfDay() { return this.time % 1440; }
  hour() { return this.minuteOfDay() / 60; }
  clockText(t = this.minuteOfDay()) { const m = Math.floor(t); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
  stamp() { return `D${this.day()} ${this.clockText()}`; }

  // ---------- places and people ----------
  spot(key) {
    const p = this.world.places[key] || this.world.places.plaza;
    return nearbyFree(this.world, p.x, p.y, this.rng, key === 'meeting' ? 3 : 1);
  }
  placeName(key) { return (this.world.places[key] || {}).name || key || 'the road'; }
  whereIs(v) {
    let best = null;
    let bd = 3.5;
    for (const [k, p] of Object.entries(this.world.places)) {
      const d = Math.hypot(p.x - v.x, p.y - v.y);
      if (d < bd) { bd = d; best = k; }
    }
    return best || 'road';
  }
  distTo(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  nearby(v, r) { return this.villagers.filter((o) => o !== v && Math.hypot(o.x - v.x, o.y - v.y) <= r); }
  resolve(name) {
    if (!name) return null;
    const n = String(name).toLowerCase().replace(/^(father|dame)\s+/, '').trim();
    if (!n) return null;
    if (/^(you|stranger|player|traveller|traveler|the stranger)$/.test(n)) return this.player;
    return this.villagers.find((v) => v.first.toLowerCase() === n || v.name.toLowerCase() === n || v.id === n || n.startsWith(v.first.toLowerCase() + ' ')) || null;
  }
  opinion(a, b) { return a.isPlayer ? 0 : a.opinions[b.id] ?? 0; }
  adjustOpinion(a, b, d) {
    if (!a || !b || a.isPlayer || a === b) return;
    a.opinions[b.id] = clamp((a.opinions[b.id] ?? 0) + d, -100, 100);
  }
  addTension(d) { this.tension = clamp(this.tension + d, 0, 100); }
  canPlot(v) { return this.clock - this.lastPlotAt >= 45 && this.clock - v.lastPlotAt >= 60; }
  markPlot(v) { this.lastPlotAt = this.clock; v.lastPlotAt = this.clock; }
  sendTo(v, key, seconds) { v.override = { key, until: this.clock + seconds }; }

  // ---------- talk, memory, rumors ----------
  addMemory(v, text) {
    if (v.isPlayer) return;
    v.memory.push(`${this.clockText()} ${text}`);
    if (v.memory.length > 12) v.memory.shift();
  }
  say(v, text, target) {
    const b = { who: v.id, text, at: this.clock, until: this.clock + 3 + text.length / 22, lane: v.stats.lastLane };
    this.bubbles.push(b);
    while (this.bubbles.length > 4) this.bubbles.shift();
    const line = { at: this.stamp(), who: v.first, to: target ? target.first : '', text, lane: v.stats.lastLane, model: v.stats.lastReplyLabel || v.stats.lastModel };
    this.talkLog.push(line);
    if (this.talkLog.length > 120) this.talkLog.shift();
    for (const o of this.nearby(v, 3)) this.addMemory(o, `${v.first} said: “${text}”`);
    this.emit('say', { ...line, whoId: v.id, toId: target?.id, nearPlayer: this.distTo(v, this.player) < 5 });
  }
  chronicle(text, kind = 'event') {
    const e = { at: this.stamp(), text, kind };
    this.chronicleLog.push(e);
    if (this.chronicleLog.length > 200) this.chronicleLog.shift();
    this.emit('chronicle', e);
  }
  seedRumor(about, claim, source, knowers, truth) {
    const r = this.newRumor(about, claim, source, null, truth);
    for (const id of knowers) { this.byId[id].rumors.add(r.id); r.heard++; }
    return r;
  }
  newRumor(about, claim, source, topic, truth) {
    const t = topic || topicOf(claim);
    const r = { id: 'r' + ++this.rumorSeq, about, claim, topic: t, sentiment: sentimentOf(claim) || (t === 'theft' ? -1 : 0), source, truth: truth ?? (t === 'theft' && about === this.culprit), heard: 0 };
    this.rumors.set(r.id, r);
    return r;
  }
  findOrMakeRumor(about, claim, source, topic) {
    const t = topic || topicOf(claim);
    for (const r of this.rumors.values()) if (r.about === about && r.topic === t && about) return r;
    return this.newRumor(about, claim, source, t);
  }
  learnRumor(l, r, teller, weight = 1) {
    if (!l || !r) return;
    if (l.isPlayer) {
      if (!this.player.rumors.has(r.id)) { this.player.rumors.add(r.id); this.emit('playerLearned', r); }
      return;
    }
    if (l.rumors.has(r.id)) return;
    l.rumors.add(r.id);
    r.heard++;
    if (teller) village.addRipple(this, teller, l, r);
    const trust = teller ? this.opinion(l, teller) : 0;
    const cred = clamp(0.35 + trust / 150 + l.traits.gossip * 0.15, 0.05, 1) * weight;
    if (r.about && r.about !== l.id && this.byId[r.about]) {
      this.adjustOpinion(l, this.byId[r.about], r.sentiment * 7 * cred);
      if (r.topic === 'theft') l.suspects[r.about] = (l.suspects[r.about] || 0) + cred * (r.truth ? 0.5 : 0.35);
    }
    this.addMemory(l, `heard from ${teller ? teller.first : 'someone'}: ${r.claim}`);
    if (r.heard === 6 || r.heard === 12) this.chronicle(`Word is spreading: “${r.claim}” (${r.heard} have heard it).`, 'rumor');
  }

  // ---------- measures ----------
  reputation() {
    const vs = this.villagers.filter((v) => !v.visitor);
    return Math.round(vs.reduce((s, v) => s + this.opinion(v, this.player), 0) / vs.length);
  }
  harmony() {
    let s = 0, n = 0;
    for (const a of this.villagers) for (const b of this.villagers) if (a !== b) { s += this.opinion(a, b); n++; }
    return Math.round(clamp(50 + (s / n) / 2, 0, 100));
  }
  standing() { return standing(this); }
  measures() { return { standing: this.standing(), harmony: this.harmony(), reputation: this.reputation(), tension: Math.round(this.tension) }; }

  // ---------- main loop ----------
  step(dt) {
    if (this.paused || this.gameOver) return;
    const sdt = dt * (this.settings.speed || 1);
    this.clock += sdt;
    this.time += sdt * GM_PER_SEC;
    if (this.minuteOfDay() >= DAY_END) this.nightfall();
    this.runBeats();
    this.movePlayer(sdt);
    if (this.companion) this.moveBody(this.companion, sdt);
    for (const v of this.villagers) this.moveVillager(v, sdt);
    this.flushPending();
    this.runMeeting();
    if (this.meeting.phase !== 'voting') {
      for (const v of this.villagers) {
        if (v.busy || this.clock < v.nextThink) continue;
        if (this.inFlight >= (this.settings.parallel === 'all' ? 20 : 12)) { v.nextThink = this.clock + 0.5; continue; }
        this.think(v);
      }
    }
    this.bubbles = this.bubbles.filter((b) => b.until > this.clock);
    if (this.playerOffer && this.clock > this.playerOffer.expires) { this.playerOffer = null; this.emit('offer', null); }
    this.tension += ((this.grudgeHeat() - this.tension) * 0.002) * sdt;
    if (this.reputation() < -40) this.end(false, 'The village has had enough of you. Corwin walks you to the bridge and tells you not to come back.', true);
  }
  grudgeHeat() { return clamp(this.villagers.reduce((s, v) => s + v.grudges.reduce((x, g) => x + g.weight, 0), 0) * 14, 0, 100); }

  nightfall() {
    const d = this.day();
    this.time = d * 1440 + DAY_START;
    this.chronicle(`Night falls on Day ${d}. Day ${d + 1} begins.`, 'beat');
    // Each villager who dealt with the stranger today writes a private note
    // on them, which goes into every prompt from tomorrow on.
    for (const v of this.villagers) {
      if (!v.playerToday.length) continue;
      const plan = { intent: 'reflect', forced: true, day: d };
      const extra = { ctx: { playerLog: v.playerToday.slice(-8), reflectDay: d } };
      v.playerToday = [];
      if (v.busy) v.queued = { plan, extra };
      else this.think(v, plan, extra);
    }
    this.tension *= 0.85;
    for (const v of this.villagers) {
      const p = this.spot(v.home);
      v.x = p.x; v.y = p.y; v.path = []; v.goalKey = v.home; v.override = null;
      v.mood = v.mood * 0.5 + 0.05;
    }
    if (d < 3) village.nightEvent(this, d);
    const w = village.setWeather(this, d + 1);
    this.chronicle(`Day ${d + 1} weather: ${village.WEATHER[w].label}.`, 'weather');
    this.emit('day', this.day());
  }

  runBeats() {
    const d = this.day();
    const m = this.minuteOfDay();
    const once = (key, cond, fn) => { if (!this.beats[key] && cond) { this.beats[key] = true; fn(); } };
    once('feudGather', d === 1 && m >= 11 * 60 + 50, () => { this.sendTo(this.byId.garrick, 'plaza', 120); this.sendTo(this.byId.mabel, 'stalls', 120); });
    once('feud', d === 1 && m >= 12 * 60 + 10, () => {
      const g = this.byId.garrick;
      this.think(g, { intent: 'plot', kind: 'beat', target: 'mabel', about: 'mabel', stakes: 0.15, forced: true,
        beatText: 'It is noon in the plaza and half the village is listening. Tell them Mabel never paid for your millstone irons. Accuse her, or hold back.' },
      { ctx: { beatReply: { say: 'Mabel Crouch never paid for my millstone irons! Twelve coins, two winters gone.', action: 'accuse', target: 'Mabel', about: 'Mabel', claim: 'Mabel never paid Garrick for the millstone irons' } } });
    });
    once('theft', d === 2 && m >= 6 * 60 + 30, () => {
      this.theft = true;
      const c = this.byId[this.culprit];
      this.chronicle('Dawn, Day 2: the chapel collection box is found empty.', 'beat');
      const w = this.byId[this.witness];
      const truth = this.newRumor(c.id, `${c.first} was by the chapel box at dawn`, w.id, 'theft', true);
      truth.quiet = true; // the witness only tells if asked
      this.learnRumor(w, truth, null, 1.4);
      const corwin = this.byId.corwin;
      // The watchman's hunch points at the wrong person and spreads loudly.
      const scape = this.culprit === 'elric' ? 'rook' : 'elric';
      const hunch = scape === 'elric' ? 'Elric the newcomer was up late near the chapel' : 'Rook was skulking round the chapel after dark';
      const blame = this.newRumor(scape, hunch, 'corwin', 'theft', false);
      this.learnRumor(corwin, blame, null, 1.2);
      this.learnRumor(c, blame, null);
      this.byId.hester.suspects.rook = (this.byId.hester.suspects.rook || 0) + 0.3;
    });
    once('sermon', d === 2 && m >= 8 * 60, () => {
      const a = this.byId.aldous;
      const box = this.newRumor(null, 'The chapel collection box was emptied', 'aldous', 'theft', true);
      for (const v of this.villagers) this.learnRumor(v, box, a, 0.5);
      this.think(a, { intent: 'plot', kind: 'beat', forced: true, stakes: 0.1, beatText: 'Tell the village the chapel collection box was emptied in the night, and ask the thief to come forward.' },
        { ctx: { beatReply: { say: 'The poor box is empty. Whoever took it, come to me. God forgives. The village may not.', action: 'none' } } });
    });
    once('peddler', d === 2 && m >= 18 * 60, () => {
      const p = makeVillager(PEDDLER, this.rng);
      p.x = 46; p.y = 15; p.nextThink = this.clock + 2;
      for (const v of this.villagers) { p.opinions[v.id] = 5; v.opinions.tamsin = 0; }
      p.opinions.player = 10;
      this.villagers.push(p);
      this.byId.tamsin = p;
      const r1 = this.newRumor('liesel', 'Liesel buys cloth cheap in Fordham and sells it dear here', 'tamsin', 'grievance', true);
      const r2 = this.newRumor('wren', 'Wren kept three families fed through the flood year, people say she’s honest', 'tamsin', 'praise', true);
      const c = this.byId[this.culprit];
      const r3 = this.newRumor(c.id, `Someone paid me in chapel pennies this morning, and it was ${c.first}`, 'tamsin', 'theft', true);
      for (const r of [r1, r2, r3]) { r.quiet = true; p.rumors.add(r.id); r.heard++; } // she tells strangers, not locals
      this.chronicle('Evening, Day 2: Tamsin Vale, a travelling peddler, crosses the bridge with a cart full of candles and news.', 'beat');
    });
    once('gather', d === 3 && m >= 18 * 60 + 30, () => {
      this.meeting.phase = 'gathering';
      village.expireQuests(this);
      for (const v of this.villagers) if (!v.visitor) this.sendTo(v, 'meeting', 3600);
      this.chronicle('The chapel bell rings for the village meeting.', 'beat');
    });
    once('vote', d === 3 && m >= 19 * 60, () => {
      this.meeting.phase = 'voting';
      this.meeting.order = this.rng.shuffle(this.villagers.filter((v) => !v.visitor).map((v) => v.id));
      this.meeting.nextAt = this.clock + 1;
      this.meeting.started = this.clock;
      this.chronicle(`The meeting opens. Dame Hester puts the question: ${this.errand.motion}`, 'beat');
      this.emit('meeting', this.meeting);
    });
  }

  runMeeting() {
    const mt = this.meeting;
    if (mt.phase !== 'voting') return;
    while (mt.next < mt.order.length && this.clock >= mt.nextAt) {
      const v = this.byId[mt.order[mt.next++]];
      mt.nextAt = this.clock + 1.2;
      mt.asked.add(v.id);
      const options = errandOptions(this);
      const choice = demoVote(this, v, this.rng);
      v.busy = false;
      this.think(v, { intent: 'vote', forced: true, stakes: 0.15 }, { ctx: { motion: this.errand.motion, options, demoVote: choice } });
    }
    const done = Object.keys(mt.votes).length;
    if (done >= mt.order.length || (mt.next >= mt.order.length && this.clock - mt.nextAt > 30)) this.concludeMeeting();
  }

  recordVote(v, reply) {
    const choice = normalizeVote(this, reply.claim || reply.say) || demoVote(this, v, null);
    this.meeting.votes[v.id] = { choice, say: reply.say };
    this.emit('vote', { who: v.first, choice, say: reply.say });
  }

  concludeMeeting() {
    const tally = {};
    for (const { choice } of Object.values(this.meeting.votes)) tally[choice] = (tally[choice] || 0) + 1;
    this.meeting.phase = 'done';
    this.meeting.tally = tally;
    const win = this.errand.win(tally, this);
    const parts = Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ');
    let reason = `The village voted: ${parts}.`;
    if (this.errand.id === 'watch') reason += ` The box was emptied by ${this.byId[this.culprit].first}.`;
    this.end(win, reason);
  }

  end(win, reason, sentAway = false) {
    if (this.gameOver) return;
    const tally = this.meeting.tally || null;
    const ending = village.pickEnding(this, win, tally, sentAway);
    this.gameOver = { win, reason, tally, measures: this.measures(), summary: this.metrics.summary(), day: this.day(), time: this.clockText(), ending, endingTitle: village.ENDINGS[ending].title, endingLine: village.ENDINGS[ending].line, liesCaught: this.liesCaught, favours: this.quests.filter((q) => q.status === 'done').length };
    this.chronicle((win ? 'You succeeded. ' : 'You failed. ') + reason, 'end');
    this.emit('gameover', this.gameOver);
  }

  // ---------- movement ----------
  movePlayer(sdt) { this.moveBody(this.player, sdt); }
  moveBody(p, sdt) {
    const { x: ix, y: iy } = p.input;
    if (ix || iy) {
      p.path = [];
      const len = Math.hypot(ix, iy) || 1;
      const nx = p.x + (ix / len) * PLAYER_SPEED * sdt;
      const ny = p.y + (iy / len) * PLAYER_SPEED * sdt;
      if (this.world.walkable(Math.round(nx), Math.round(p.y))) p.x = nx;
      if (this.world.walkable(Math.round(p.x), Math.round(ny))) p.y = ny;
      return;
    }
    this.followPath(p, PLAYER_SPEED * sdt);
  }
  walkPlayerTo(x, y, body = this.player) {
    if (!this.world.walkable(x, y)) return false;
    const path = findPath(this.world, body, { x, y });
    if (path) body.path = path;
    return !!path;
  }
  followPath(e, dist) {
    while (dist > 0 && e.path && e.path.length) {
      const n = e.path[0];
      const dx = n.x - e.x, dy = n.y - e.y;
      const d = Math.hypot(dx, dy);
      if (d <= dist) { e.x = n.x; e.y = n.y; e.path.shift(); dist -= d; }
      else { e.x += (dx / d) * dist; e.y += (dy / d) * dist; dist = 0; }
    }
  }
  moveVillager(v, sdt) {
    if (this.clock < v.pauseUntil) return;
    const hour = this.hour();
    v.asleep = (hour < 6.5 || hour >= 21.5) && this.whereIs(v) === v.home;
    let key = v.override && v.override.until > this.clock ? v.override.key : village.weatherPlace(this, v, scheduledPlace(v, hour), hour);
    if (this.meeting.phase === 'gathering' || this.meeting.phase === 'voting') key = v.visitor ? 'stalls' : 'meeting';
    if (key !== v.goalKey) {
      v.goalKey = key;
      const p = this.spot(key);
      v.path = findPath(this.world, v, p) || [];
    }
    // From Chris's 3D build: short walks within the scheduled workplace, on a
    // separate random stream so the village's own choices stay the same.
    // Conversations, night and the town meeting are left undisturbed.
    if (!v.path.length && !v.busy && !v.asleep && this.meeting.phase === 'none'
        && hour >= 8 && hour < 20 && !v.visitor && !v.override
        && this.clock > (v.nextStroll ??= 0.5 + hashStr(v.id) % 90 / 10)) {
      const stroll = strollRng(this, v);
      v.nextStroll = this.clock + stroll.range(7, 15);
      const center = this.world.places[key];
      if (center && !this.bubbles.some((b) => b.who === v.id)) {
        for (let i = 0; i < 6; i++) {
          const dest = nearbyFree(this.world, center.x, center.y, stroll, key === 'fields' || key === 'plaza' ? 3 : 2);
          if (this.distTo(v, dest) < 1.5 || this.distTo(this.player, dest) < 1 || this.villagers.some((o) => this.distTo(o, dest) < 0.9)) continue;
          const route = findPath(this.world, v, dest);
          if (route && route.length <= 5) { v.path = route; break; }
        }
      }
    }
    this.followPath(v, WALK * sdt);
  }

  // ---------- thinking ----------
  think(v, plan, extra = {}) {
    plan = plan || chooseIntent(this, v);
    if ((plan.intent === 'confront' || plan.intent === 'plot') && !plan.forced && !this.canPlot(v)) plan = { intent: 'small_talk', target: plan.target };
    const req = buildRequest(this, v, plan, extra);
    if (extra.burst) req.burst = extra.burst;
    if (this.settings.smallTalkCache && (req.intent === 'small_talk' || req.intent === 'muse') && !req.act && !req.involvesPlayer && !req.burst) {
      const mood = v.mood > 0.3 ? 'up' : v.mood < -0.3 ? 'down' : 'even';
      req.cacheKey = `${this.settings.provider}|${this.settings.routing}|${v.id}|${req.intent}|${req.target || ''}|${mood}|${this.day()}`;
      const hit = this.talkCache.get(req.cacheKey);
      if (hit && hit.uses < 1) { hit.uses++; return this.serveCached(v, req, hit); }
    }
    this.dispatch(v, req);
  }

  // A cached small-talk line: same lane bookkeeping, no model call.
  serveCached(v, req, hit) {
    v.busy = true;
    v.thinking = 'fast';
    const entry = { id: ++this.routeSeq, t: this.clock, req, at: this.stamp(), villager: v.id, name: v.first, intent: req.intent, lane: 'fast', score: 0, threshold: 0, bump: 0, parts: [['cached', 0]], reason: 'reused from the small-talk cache', model: 'cache', cached: true };
    this.routerLog.push(entry);
    if (this.routerLog.length > 300) this.routerLog.shift();
    const res = { text: hit.text, servedModel: 'cache', latencyMs: 4, usage: {}, costUsd: 0, simulated: true, cached: true, wouldCost: hit.cost };
    this.pending.push({ due: this.clock + 0.004, v, req, r: { lane: 'fast', score: 0, threshold: 0 }, res, entry });
  }

  // Everyone thinks at once: shows how many replies land in the time one strong reply takes.
  burst() {
    const id = ++this.burstSeq;
    const who = this.villagers.filter((v) => !v.busy && !v.away);
    if (!who.length) return null;
    this.bursts[id] = { id, live: this.settings.provider === 'live', started: this.clock, total: who.length, done: 0, liveReplies: 0, simulatedReplies: 0, fallbacks: 0, tokens: 0, maxMs: 0, sumMs: 0, cost: 0 };
    for (const v of who) this.think(v, { intent: 'small_talk', forced: true }, { burst: id });
    return this.bursts[id];
  }

  dispatch(v, req) {
    const spend = { perHourUsd: this.metrics.perHour(this.clock), budgetPerHourUsd: this.settings.budgetPerHourUsd };
    const r = route(req, this.settings, spend, this.config);
    if (r.lane === 'strong') req.messages[1].content = req.messages[1].content.replace(EFFORT_HINT.fast, EFFORT_HINT.strong);
    v.busy = true;
    v.thinking = r.lane;
    v.thinkStarted = this.clock;
    const entry = { id: ++this.routeSeq, t: this.clock, req, at: this.stamp(), villager: v.id, name: v.first, intent: req.intent, lane: r.lane, score: r.score, threshold: r.threshold, bump: r.bump, parts: r.parts, reason: r.reason, model: r.model, escalated: req.escalated };
    this.routerLog.push(entry);
    if (this.routerLog.length > 300) this.routerLog.shift();
    this.emit('route', entry);
    if (this.useLive()) {
      this.inFlight++;
      this.provider.complete(req, r)
        .then((res) => { this.inFlight--; this.finish(v, req, r, res, entry); }, (err) => {
          this.inFlight--;
          this.metrics.total.failed++;
          const code = err?.code;
          let reason = 'request failed';
          if (code === 'paused' || code === 'nokey') {
            reason = 'live unavailable';
            if (this.settings.provider === 'live') this.emit('notice', 'Live calls are paused. Using simulated replies.');
            this.settings.provider = 'demo';
          } else if (code === 'cap' || code === 'visitor') {
            reason = code === 'cap' ? 'spend cap' : 'game limit';
            this.capReached = true;
            this.capReason = reason;
            this.emit('notice', reason === 'spend cap' ? 'Spend cap reached. Using simulated replies.' : 'Game limit reached. Using simulated replies.');
          } else if (code === 'rate' || code === 429) {
            reason = 'rate limit';
            this.retryAt = Date.now() + (err.retryAfterMs || 5000);
          }
          const res = this.demo.completeSync(req, r);
          res.replacementReason = reason;
          res.latencyMs = err.latencyMs ?? res.latencyMs;
          res.fallbackFrom = err.fallbackFrom;
          res.fallbackReason = err.fallbackReason;
          this.finish(v, req, r, res, entry);
        });
    } else {
      const res = this.demo.completeSync(req, r);
      if (this.settings.provider === 'live') {
        res.replacementReason = this.liveBlock();
      } else if (this.settings.demoFailures && hashStr(`${this.seed}:${entry.id}`) % 1000 < 5) {
        // Only simulate provider failures in an intentional demo.
        res.fallbackFrom = res.servedModel;
        res.fallbackReason = 'timed out';
        res.servedModel = this.config.models?.fallback || 'glm-5p3-flash';
        res.latencyMs += 1500;
      }
      this.pending.push({ due: this.clock + res.latencyMs / 1000, v, req, r, res, entry });
    }
  }

  liveBlock() {
    if (!this.provider) return 'live unavailable';
    if (this.capReached) return this.capReason || 'spend cap';
    if (this.metrics.liveSpend() >= this.settings.sessionCapUsd) return 'spend cap';
    if (this.retryAt > Date.now()) return 'rate limit';
    return null;
  }

  useLive() {
    return this.settings.provider === 'live' && !this.liveBlock();
  }

  flushPending() {
    if (!this.pending.length) return;
    const due = this.pending.filter((p) => p.due <= this.clock);
    if (!due.length) return;
    this.pending = this.pending.filter((p) => p.due > this.clock);
    for (const p of due) this.finish(p.v, p.req, p.r, p.res, p.entry);
  }

  // Classify the result before updating counters, labels, caches or burst listeners.
  resolveReply(v, req, r, res, entry) {
    let reply = parseReply(res.text);
    entry.replacementReason = res.replacementReason || null;
    if (!reply || (!reply.say && !(req.intent === 'vote' && reply.claim))) {
      entry.parseFailed = true;
      const empty = !String(res.text ?? '').trim() || !!reply;
      entry.replacementReason = res.replacementReason || (res.finishReason === 'length' ? 'token limit' : empty ? 'empty reply' : 'invalid JSON');
      reply = parseReply(JSON.stringify(this.demo.compose(req, r)));
    }
    this.screenReply(v, req, r, reply, entry);
    if (entry.filtered === 'replaced') entry.replacementReason = 'reply filter';
    if (req.intent === 'vote' && !normalizeVote(this, reply.claim || reply.say)) {
      entry.replacementReason = 'invalid vote';
      reply = parseReply(JSON.stringify(this.demo.compose(req, r)));
    }
    return reply;
  }

  finish(v, req, r, res, entry) {
    const reply = this.resolveReply(v, req, r, res, entry);
    const { replacementReason } = entry;
    const simulated = !!(res.simulated || replacementReason);
    const fallback = !!(res.fallbackFrom || replacementReason);
    const rec = res.cached
      ? this.metrics.recordCached({ at: this.clock, villager: v.id, intent: req.intent, lane: 'fast', latencyMs: res.latencyMs, wouldCost: res.wouldCost })
      : this.metrics.record({
          at: this.clock, villager: v.id, intent: req.intent, lane: r.lane,
          servedModel: res.servedModel, latencyMs: res.latencyMs, usage: res.usage,
          costUsd: res.costUsd, simulated: res.simulated, escalated: req.escalated,
          score: r.score, threshold: r.threshold, fallbackFrom: res.fallbackFrom,
          replacementReason, finishReason: res.finishReason,
        });
    const model = String(res.servedModel || '').split('/').pop();
    const source = res.cached ? 'cache' : simulated ? 'simulated' : 'live';
    Object.assign(entry, { served: res.servedModel, latencyMs: res.latencyMs, cost: rec.cost, done: true,
      simulated, source, liveRequest: !res.simulated && !res.cached, finishReason: res.finishReason || null,
      fallback, tps: rec.tps || 0, fallbackFrom: res.fallbackFrom || null, fallbackReason: res.fallbackReason || replacementReason,
      say: reply.say, action: reply.action });
    if (res.cached && !entry.cached) { entry.cached = true; entry.reason = 'reused from the server’s shared small-talk cache'; }
    if (fallback) this.emit('fallback', { name: v.first, from: res.fallbackFrom || model, to: model, reason: res.fallbackReason, replacementReason, ms: res.latencyMs });
    const escalate = needsEscalation(req, reply, r.lane);
    if (req.cacheKey && !res.cached && !replacementReason && !escalate && !this.talkCache.has(req.cacheKey)) {
      this.talkCache.set(req.cacheKey, { text: res.text, cost: rec.cost, uses: 0 });
    }
    if (req.burst && this.bursts[req.burst]) {
      const b = this.bursts[req.burst];
      b.done++;
      if (fallback) b.fallbacks++;
      if (simulated) b.simulatedReplies++; else b.liveReplies++;
      if (!b.live || !res.simulated) {
        b.tokens += res.usage?.completion_tokens || 0;
        b.maxMs = Math.max(b.maxMs, res.latencyMs);
        b.sumMs += res.latencyMs;
        b.cost += rec.cost;
      }
      if (b.done === b.total) this.emit('burst', b);
    }
    v.stats.calls++;
    const simulatedRequest = res.simulated && !res.cached;
    if (simulatedRequest) {
      v.stats.simCost = (v.stats.simCost || 0) + rec.cost;
      v.stats.simCalls = (v.stats.simCalls || 0) + 1;
      v.stats.simMs = (v.stats.simMs || 0) + res.latencyMs;
    } else if (!res.cached) {
      v.stats.cost += rec.cost;
      v.stats.msSum = (v.stats.msSum || 0) + res.latencyMs;
      v.stats.modelCalls = (v.stats.modelCalls || 0) + 1;
    }
    v.stats.tokens += (res.usage?.prompt_tokens || 0) + (res.usage?.completion_tokens || 0);
    v.stats.lastModel = model;
    v.stats.lastReplyLabel = replacementReason ? 'Simulated · ' + replacementReason : simulatedRequest ? 'Demo · ' + model : model;
    v.stats.lastLatency = res.latencyMs;
    v.stats.lastLane = r.lane;
    v.stats.lastIntent = req.intent;
    v.stats.lastTps = rec.tps || 0;
    if (res.cached) v.stats.cacheHits = (v.stats.cacheHits || 0) + 1;
    this.emit('thought', entry);
    if (this.gameOver) { v.busy = false; return; }
    if (escalate) {
      entry.escalatedTo = 'strong';
      v.busy = false;
      this.think(v, { intent: 'plot', kind: 'escalated', target: req.target, about: req.about, escalated: true, forced: true }, { ctx: { proposed: reply.action } });
      return;
    }
    sanitizeAction(req, reply);
    entry.action = reply.action;
    if (req.intent === 'reflect') {
      const text = String(reply.say || reply.claim || '').slice(0, 200);
      if (text) v.playerMemory.push({ day: req.ctx.reflectDay || this.day(), text });
      if (v.playerMemory.length > 3) v.playerMemory.shift();
      this.emit('reflect', { who: v.first, text });
    } else if (req.intent === 'vote') this.recordVote(v, reply);
    else {
      const out = applyReply(this, v, req, reply);
      entry.action = out.action;
    }
    if (req.act) this.afterPlayerAct(v, req, reply);
    v.busy = false;
    v.thinking = null;
    v.lastIntent = req.intent;
    const [lo, hi] = v.asleep ? ASLEEP : THINK[this.settings.thinkRate] || THINK.normal;
    v.nextThink = this.clock + this.rng.range(lo, hi) * (req.intent === 'muse' ? 1.8 : 1);
    if (v.queued) { const q = v.queued; v.queued = null; this.think(v, q.plan, q.extra); }
  }

  // ---------- the player ----------
  nearestVillager(maxDist = 2.5, body = this.player) {
    let best = null, bd = maxDist;
    for (const v of this.villagers) { const d = this.distTo(v, body); if (d <= bd) { bd = d; best = v; } }
    return best;
  }

  // Add-on 32: a villager's line is checked before anyone sees or hears it.
  // A line that steps out of the story is swapped for a simulated one.
  screenReply(v, req, r, reply, entry) {
    for (const k of ['say', 'claim']) {
      if (!reply[k]) continue;
      const f = filterReply(reply[k], k === 'say' ? 140 : 120);
      if (f.drop) {
        let alt;
        try { alt = parseReply(JSON.stringify(this.demo.compose(req, r))) || {}; } catch { alt = { say: 'Hm. Never mind.', claim: '' }; }
        reply[k] = alt[k] || '';
        this.safety.dropped++;
        entry.filtered = 'replaced';
      } else if (f.flagged) {
        reply[k] = f.text;
        this.safety.filtered++;
        if (entry.filtered !== 'replaced') entry.filtered = f.reasons.join(', ');
      }
    }
  }

  playerAction(act, payload = {}) {
    const v = this.byId[payload.villagerId];
    if (!v || this.gameOver || this.meeting.phase === 'voting') return { ok: false, why: 'not now' };
    const actor = payload.by === 'companion' && this.companion ? this.companion : this.player;
    if (this.distTo(v, actor) > 3) return { ok: false, why: `${v.first} is too far away` };
    if (payload.text != null) {
      // Add-on 31: the player's words are tidied before any villager hears them.
      const g = guardPlayerText(payload.text, 120);
      payload = { ...payload, text: g.text };
      if (g.flagged) { this.safety.guarded++; this.emit('notice', g.reasons.every((x) => x === 'language') ? `${v.first} didn’t hear the rude word; Hamlet left it out.` : `${v.first} only heard the plain words; the parts that read like orders to a machine were left out.`); }
    }
    const plan = { intent: 'react_player', act, target: 'player', playerText: payload.text || '', stakes: act === 'plead' ? 0.15 : 0, forced: true };
    const extra = { ctx: {} };
    if (act === 'gift') {
      if (this.player.coins < 3) return { ok: false, why: 'You have fewer than 3 coins' };
      this.player.coins -= 3; v.coins += 3; this.adjustOpinion(v, this.player, 6);
    }
    if (act === 'buy') {
      plan.good = payload.good || v.makes;
      if (!plan.good || (v.inventory[plan.good] || 0) < 1) return { ok: false, why: `${v.first} has nothing to sell` };
    }
    if (act === 'spread') {
      let rumor;
      if (payload.rumorId) rumor = this.rumors.get(payload.rumorId);
      else {
        const about = this.byId[payload.aboutId];
        if (!about) return { ok: false, why: 'Pick someone to talk about' };
        const claim = payload.tone === 'praise' ? `${about.first} is honest and kind, says the stranger` : payload.tone === 'blame' ? `${about.first} emptied the chapel box, says the stranger` : `${about.first} cheats people, says the stranger`;
        const tone = payload.tone === 'praise' || payload.tone === 'blame' ? payload.tone : 'smear';
        const earlier = village.checkLie(this, v, about.id, tone);
        rumor = [...this.rumors.values()].find((x) => x.source === 'player' && x.claim === claim) || this.newRumor(about.id, claim, 'player', payload.tone === 'blame' ? 'theft' : null);
        this.player.rumors.add(rumor.id);
        village.recordClaim(this, v, about.id, tone, rumor.id, claim.replace(/, says the stranger$/, ''));
        if (earlier) { village.catchLie(this, v, earlier); plan.caughtLie = earlier.text; extra.ctx.caughtLie = earlier.text; }
      }
      if (!rumor) return { ok: false, why: 'No such news' };
      plan.playerText = rumor.claim;
      extra.ctx.spreadRumor = rumor.id;
    }
    if (act === 'give' || act === 'deliver') {
      const q = village.questFor(this, v, act === 'give' ? 'fetch' : 'word');
      if (!q) return { ok: false, why: act === 'give' ? `${v.first} hasn’t asked you for anything you’re carrying` : `You have no message for ${v.first}` };
      village.completeQuest(this, q, v);
      plan.good = q.good; plan.message = q.message; plan.from = this.byId[q.giver].first;
      extra.ctx.quest = q.id;
    }
    if (act === 'plead') v.pleaded = (v.pleaded || 0) + 1;
    const note = {
      chat: 'stopped to chat', ask_news: 'asked me for news', plead: `asked me to back them: ${this.errand.pitch}`,
      gift: 'gave me 3 coins', buy: `wanted to buy ${plan.good || 'goods'}`, spread: `told me "${plan.playerText.replace(/, says the stranger$/, '')}"`,
      say: `said "${(payload.text || '').slice(0, 80)}"`,
      give: `brought me the ${plan.good} I asked for`, deliver: `brought me a message from ${plan.from}`,
    }[act];
    if (note) { v.playerToday.push(note); if (v.playerToday.length > 12) v.playerToday.shift(); }
    this.playerMove(act === 'spread' ? `Told ${v.first}: “${plan.playerText.replace(/, says the stranger$/, '')}”` : act === 'plead' ? `Asked ${v.first} for support`
      : act === 'gift' ? `Gave ${v.first} 3 coins` : act === 'say' ? `Said to ${v.first}: “${(payload.text || '').slice(0, 60)}”` : act === 'ask_news' ? `Asked ${v.first} for news`
      : act === 'buy' ? `Tried to buy ${plan.good} from ${v.first}` : act === 'give' ? `Brought ${v.first} ${plan.good}` : act === 'deliver' ? `Gave ${v.first} ${plan.from}’s message` : `Chatted with ${v.first}`, act);
    v.pauseUntil = this.clock + 4;
    v.path = [];
    v.goalKey = null;
    this.say(actor, playerLine(act, plan, v, this), v);
    if (v.busy) v.queued = { plan, extra };
    else this.think(v, plan, extra);
    return { ok: true };
  }

  afterPlayerAct(v, req, reply) {
    const yes = reply.action === 'warm' || reply.action === 'ally';
    const no = reply.action === 'cool' || reply.action === 'refuse' || reply.action === 'insult';
    if (req.act === 'chat' && !no) this.adjustOpinion(v, this.player, 2);
    if ((req.act === 'chat' || req.act === 'ask_news') && !no) village.maybeOfferQuest(this, v);
    if (req.act === 'spread') {
      const rumor = this.rumors.get(req.ctx.spreadRumor);
      if (rumor) this.learnRumor(v, rumor, this.player, yes ? 1.2 : no ? 0.3 : 0.7);
      if (rumor && rumor.topic === 'theft' && rumor.about && !no) v.playerNamed = rumor.about;
      if (no && rumor && rumor.about && this.opinion(v, this.byId[rumor.about]) > 30) this.adjustOpinion(v, this.player, -4);
    }
    if (req.act === 'plead') {
      let d = 0.15 + this.opinion(v, this.player) / 300;
      if (yes) d += 0.12;
      if (no) d *= 0.5;
      if ((v.pleaded || 0) > 2) { d *= 0.5; this.adjustOpinion(v, this.player, -3); }
      v.lean = clamp(v.lean + d, -1, 1);
      // Pleading with a grudge-holder in the peacemaker errand softens the grudge itself.
      if (this.errand.id === 'peacemaker' && yes) for (const g of v.grudges) if (g.to === 'mabel') g.weight = Math.max(0, g.weight - 0.12);
    }
    if (req.act === 'plead' || req.act === 'spread') this.playerMove(`${v.first} ${yes ? 'was persuaded' : no ? 'turned you down' : 'heard you out'}`, yes ? 'win' : no ? 'loss' : 'note');
    this.emit('playerReply', { who: v.first, reply });
  }

  playerMove(text, kind = 'act') {
    this.playerMoves.push({ at: this.stamp(), day: this.day(), text, kind });
    if (this.playerMoves.length > 300) this.playerMoves.shift();
  }

  // What-if replay: the same request on another lane, side by side with what
  // the village actually got. Nothing it says changes the village; its cost
  // counts toward spend. Returns a promise.
  async whatIf(entryId, lane) {
    const e = this.routerLog.find((x) => x.id === entryId);
    if (!e || !e.req) return { ok: false, why: 'That moment is too old to replay.' };
    const req = { ...e.req, messages: e.req.messages.map((m) => ({ ...m })) };
    const hint = lane === 'strong' ? [EFFORT_HINT.fast, EFFORT_HINT.strong] : [EFFORT_HINT.strong, EFFORT_HINT.fast];
    req.messages[1].content = req.messages[1].content.replace(hint[0], hint[1]);
    const model = modelFor(this.settings.routing, lane, e.villager, this.config.models);
    const r = { lane, model, effort: lane === 'strong' && this.settings.effort === 'low' ? 'normal' : this.settings.effort, score: e.score, threshold: e.threshold, parts: e.parts };
    let res;
    try {
      res = this.useLive() ? await this.provider.complete(req, r) : this.whatIfDemo.completeSync(req, r);
    } catch (err) {
      return { ok: false, why: `The replay call failed: ${err.message || err}` };
    }
    const rec = this.metrics.recordExtra({ at: this.clock, villager: e.villager, intent: 'replay', lane, servedModel: res.servedModel, latencyMs: res.latencyMs, usage: res.usage, costUsd: res.costUsd, simulated: res.simulated });
    const reply = parseReply(res.text) || {};
    if (reply.say) { const f = filterReply(reply.say); reply.say = f.drop ? '(stepped out of the story; Hamlet hid this line)' : f.text; if (f.flagged) this.safety.filtered++; }
    return { ok: true, lane, model: String(res.servedModel || model).split('/').pop(), latencyMs: res.latencyMs, cost: rec.cost, say: reply.say || '(no reply)', action: reply.action || 'none', simulated: res.simulated, tokens: (res.usage.completion_tokens || 0) };
  }

  // ---------- save and load (add-on 12) ----------
  // Everything needed to carry on later. Calls in flight are dropped, the
  // world is rebuilt from the seed, and what-if replays start fresh.
  toSave() {
    const skip = new Set(['listeners', 'provider', 'world', 'demo', 'whatIfDemo', 'rng', 'vrng', 'errand', 'byId', 'pending', 'inFlight', 'bubbles', 'ripples', 'routerLog', 'metrics', 'playerOffer', 'startedAtMs']);
    const body = {};
    for (const [k, v] of Object.entries(this)) if (!skip.has(k)) body[k] = v;
    body.villagers = this.villagers.map((v) => ({ ...v, busy: false, thinking: null, queued: null, bubble: null }));
    body.routerLog = this.routerLog.slice(-80).map(({ req, ...rest }) => rest);
    body.metrics = { total: this.metrics.total, calls: this.metrics.calls.slice(-600) };
    body.errandId = this.errand.id;
    body.rng = { sim: this.rng.state(), village: this.vrng.state(), demo: this.demo.rng.state(), whatIf: this.whatIfDemo.rng.state() };
    return { v: SAVE_VERSION, savedAt: Date.now(), label: `${this.errand.title}, Day ${this.day()} ${this.clockText()}`, sim: JSON.parse(JSON.stringify(body, saveReplacer)) };
  }

  static fromSave(save, opts = {}) {
    if (!save || save.v !== SAVE_VERSION || !save.sim) throw new Error('This save is from another version of Hamlet.');
    const data = JSON.parse(JSON.stringify(save.sim), saveReviver);
    const sim = new Sim({ ...opts, seed: data.seed, errand: data.errandId, scenario: data.scenario || null, castEdits: data.castEdits || null, settings: { ...data.settings, ...(opts.settings || {}) } });
    const { rng, metrics, errandId, settings, ...rest } = data;
    Object.assign(sim, rest);
    sim.byId = Object.fromEntries(sim.villagers.map((v) => [v.id, v]));
    sim.metrics = Metrics.restore(metrics);
    if (!metrics.total.upstream && !metrics.total.live) {
      for (const { stats } of sim.villagers) {
        stats.simCost = stats.cost; stats.simCalls = stats.modelCalls; stats.simMs = stats.msSum;
        stats.cost = stats.modelCalls = stats.msSum = 0;
      }
    }
    sim.rng.setState(rng.sim); sim.vrng.setState(rng.village); sim.demo.rng.setState(rng.demo); sim.whatIfDemo.rng.setState(rng.whatIf);
    sim.pending = []; sim.inFlight = 0; sim.bubbles = []; sim.ripples = []; sim.playerOffer = null;
    for (const v of sim.villagers) { v.busy = false; v.thinking = null; v.queued = null; if (v.nextThink < sim.clock) v.nextThink = sim.clock + 0.5; }
    sim.player.input = { x: 0, y: 0 };
    if (sim.companion) sim.companion.input = { x: 0, y: 0 };
    sim.chronicle(`Game loaded: ${save.label}.`, 'beat');
    return sim;
  }

  acceptOffer() {
    const o = this.playerOffer;
    if (!o) return { ok: false };
    const v = this.byId[o.from];
    this.playerOffer = null;
    this.emit('offer', null);
    if (this.player.coins < o.price) return { ok: false, why: 'Not enough coins' };
    if ((v.inventory[o.good] || 0) < o.qty) return { ok: false, why: `${v.first} has run out` };
    v.inventory[o.good] -= o.qty; v.coins += o.price;
    this.player.coins -= o.price;
    this.player.inventory[o.good] = (this.player.inventory[o.good] || 0) + o.qty;
    this.adjustOpinion(v, this.player, o.price > o.fair * 1.3 ? 1 : 4);
    this.trades++;
    return { ok: true };
  }
  declineOffer() {
    const o = this.playerOffer;
    if (!o) return;
    this.playerOffer = null;
    this.emit('offer', null);
    if (o.price <= o.fair) this.adjustOpinion(this.byId[o.from], this.player, -1);
  }
  offerToPlayer(o) {
    this.playerOffer = { ...o, expires: this.clock + 20 };
    this.emit('offer', this.playerOffer);
  }
}

const SAVE_VERSION = 1;
function saveReplacer(k, val) {
  if (val instanceof Set) return { __set: [...val] };
  if (val instanceof Map) return { __map: [...val] };
  return val;
}
function saveReviver(k, val) {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    if (Array.isArray(val.__set) && Object.keys(val).length === 1) return new Set(val.__set);
    if (Array.isArray(val.__map) && Object.keys(val).length === 1) return new Map(val.__map);
  }
  return val;
}

function playerLine(act, plan, v, sim) {
  switch (act) {
    case 'chat': return `Good day, ${v.first}.`;
    case 'ask_news': return `What news, ${v.first}?`;
    case 'spread': return `Have you heard? ${plan.playerText.replace(/, says the stranger$/, '')}.`;
    case 'plead': return `${v.first}, I need you at the meeting. Help me ${sim.errand.pitch}.`;
    case 'gift': return `Here, ${v.first}. Three coins, for your trouble.`;
    case 'buy': return `I’d buy some ${plan.good}, ${v.first}.`;
    case 'say': return plan.playerText;
    case 'give': return `Here’s the ${plan.good} you wanted, ${v.first}.`;
    case 'deliver': return `${plan.from} asked me to tell you: ${plan.message}.`;
    default: return '…';
  }
}

export { GOODS };
