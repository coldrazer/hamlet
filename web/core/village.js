// Village life beyond the core loop: weather, night events, gossip ripples,
// quests, lies, groups, endings, scenario codes, cast and scenario edits.
// No DOM here. The Sim calls these hooks; the browser only draws them.
import { hashStr } from './rng.js';
import { GOODS } from './villagers.js';
import { guardPlayerText } from './guard.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------- groups (add-on 6) ----------
export const GROUPS = {
  land: { label: 'Fields & mill', work: ['fields', 'mill'] },
  river: { label: 'Tavern & river', work: ['tavern', 'dock'] },
  hall: { label: 'Chapel & hall', work: ['chapel', 'plaza', 'quill'] },
  craft: { label: 'Crafts & market', work: ['bakery', 'smithy', 'weaver', 'herbs', 'carpenter', 'stalls', 'stallsSouth'] },
};
export function groupOf(v) {
  if (!v || v.visitor || v.isPlayer) return null;
  for (const [id, g] of Object.entries(GROUPS)) if (g.work.includes(v.work)) return id;
  return 'craft';
}
export function groupReputation(sim) {
  const out = {};
  for (const [id, g] of Object.entries(GROUPS)) {
    const vs = sim.villagers.filter((v) => groupOf(v) === id);
    const avg = vs.length ? vs.reduce((s, v) => s + sim.opinion(v, sim.player), 0) / vs.length : 0;
    out[id] = { id, label: g.label, members: vs.map((v) => v.first), avg: Math.round(avg) };
  }
  return out;
}

// ---------- weather (add-on 8) ----------
export const WEATHER = {
  sun: { label: 'Sunny', mood: 0.05, line: 'The sun is out over Hamlet.' },
  rain: { label: 'Rain', mood: -0.1, line: 'It is raining hard; people keep under a roof.' },
  fog: { label: 'Fog', mood: -0.05, line: 'Thick fog lies on the river and you can barely see the bridge.' },
  fair: { label: 'Fair', mood: 0, line: 'It is a mild, grey day.' },
  festival: { label: 'Market festival', mood: 0.15, line: 'It is market festival day: music and stalls fill the plaza.' },
};
const OUTDOOR = new Set(['plaza', 'well', 'stalls', 'stallsSouth', 'fields', 'dock']);

// Day 1 is always sunny. Day 2 comes from the seed. Day 3 is a festival if
// the village is at peace with itself by then, otherwise a plain fair day.
export function rollWeather(sim, day) {
  if (sim.scenario?.weather?.[day]) return sim.scenario.weather[day];
  if (day <= 1) return 'sun';
  if (day === 2) return ['sun', 'rain', 'fog'][hashStr(`${sim.seed}:wx:2`) % 3];
  return sim.harmony() >= 50 ? 'festival' : 'fair';
}
export function setWeather(sim, day) {
  const w = rollWeather(sim, day);
  sim.weather = w;
  const shift = WEATHER[w].mood;
  if (shift) for (const v of sim.villagers) v.mood = clamp(v.mood + shift, -1, 1);
  sim.emit('weather', { day, weather: w });
  return w;
}
// Rain sends people who'd stand outside to the tavern instead.
export function weatherPlace(sim, v, key, hour) {
  if (sim.weather !== 'rain' || v.visitor || hour < 9 || hour >= 20) return key;
  // Farmers and fishers still work in the wet; nobody stands about in it.
  return OUTDOOR.has(key) && key !== v.work ? 'tavern' : key;
}

// ---------- gossip ripples (add-on 3) ----------
export function addRipple(sim, from, to, rumor) {
  if (!from || !to || from.isPlayer || to.isPlayer) return;
  sim.ripples.push({ fx: from.x, fy: from.y, tx: to.x, ty: to.y, t: sim.clock, s: rumor.sentiment || 0, theft: rumor.topic === 'theft' });
  if (sim.ripples.length > 40) sim.ripples.shift();
}

// ---------- night events (add-on 9) ----------
// One small event each night; its line greets the morning.
export function nightEvent(sim, day) {
  const r = sim.vrng;
  const vs = sim.villagers.filter((v) => !v.visitor);
  const kinds = ['secret', 'fight', 'purse'];
  const kind = kinds[r.int(0, kinds.length - 1)];
  let text = '';
  if (kind === 'fight') {
    const holders = vs.filter((v) => v.grudges.some((g) => g.weight > 0.15));
    if (holders.length) {
      const a = r.pick(holders);
      const g = a.grudges.reduce((x, y) => (y.weight > x.weight ? y : x));
      const b = sim.byId[g.to];
      g.weight = Math.min(1, g.weight + 0.1);
      sim.adjustOpinion(a, b, -6); sim.adjustOpinion(b, a, -6);
      sim.addTension(5);
      text = `In the night ${a.first} and ${b.first} came to blows outside the tavern. Wren had to pull them apart.`;
      const rumor = sim.newRumor(a.id, `${a.first} started a fight with ${b.first} last night`, 'wren', 'grievance', true);
      sim.learnRumor(sim.byId.wren || vs[0], rumor, null);
    }
  }
  if (!text && kind !== 'purse') {
    const a = r.pick(vs);
    const friends = vs.filter((o) => o !== a && sim.opinion(a, o) > 20);
    const b = friends.length ? r.pick(friends) : r.pick(vs.filter((o) => o !== a));
    const seer = r.pick(vs.filter((o) => o !== a && o !== b));
    text = `Past midnight ${seer.first} saw ${a.first} and ${b.first} talking low by the mill race.`;
    const rumor = sim.newRumor(a.id, `${a.first} and ${b.first} were meeting in secret by the mill at midnight`, seer.id, 'general', true);
    sim.learnRumor(seer, rumor, null);
  }
  if (!text) {
    const a = r.pick(vs.filter((v) => v.coins >= 3));
    if (a) {
      a.coins -= 3;
      a.mood = clamp(a.mood - 0.2, -1, 1);
      text = `${a.first} lost a purse of 3 coins somewhere between the tavern and home.`;
      sim.lostPurse = { owner: a.id, day: day + 1 };
    }
  }
  if (text) {
    sim.nightLog.push({ day: day + 1, text });
    sim.chronicle(text, 'night');
  }
  return text;
}

// ---------- quests (add-on 5) ----------
const WORDS = [
  'the {good} you wanted is set aside for you',
  'I’m sorry for the cross words last week',
  'supper is on me at the tavern tomorrow',
  'I’ll pay back what I borrowed by market day',
];
// After a friendly chat, a villager may ask a small favour.
export function maybeOfferQuest(sim, v) {
  if (v.visitor || sim.meeting.phase !== 'none') return null;
  if (sim.quests.filter((q) => q.status === 'open').length >= 3) return null;
  if (sim.quests.some((q) => q.giver === v.id && (q.status === 'open' || q.day === sim.day()))) return null;
  if (sim.opinion(v, sim.player) < -10 || !sim.vrng.chance(0.45)) return null;
  const id = 'q' + ++sim.questSeq;
  let q;
  const want = (v.needs || []).find((g) => sim.villagers.some((o) => o !== v && o.makes === g));
  if (want && sim.vrng.chance(0.55)) {
    const maker = sim.villagers.find((o) => o !== v && o.makes === want && !o.visitor);
    q = { id, kind: 'fetch', giver: v.id, good: want, hint: maker ? maker.first : '', text: `Bring ${v.first} some ${want}${maker ? ` (${maker.first} sells it)` : ''}.` };
    sim.say(v, `If you pass ${maker ? maker.first : 'the stalls'}, I need ${want}. I’d be grateful.`, sim.player);
  } else {
    const friends = sim.villagers.filter((o) => o !== v && !o.visitor && sim.opinion(v, o) > 15);
    if (!friends.length) return null;
    const to = sim.vrng.pick(friends);
    const message = sim.vrng.pick(WORDS).replace('{good}', v.makes || 'bread');
    q = { id, kind: 'word', giver: v.id, to: to.id, message, text: `Tell ${to.first} from ${v.first}: “${message}”.` };
    sim.say(v, `Would you tell ${to.first} something for me? ${message[0].toUpperCase() + message.slice(1)}.`, sim.player);
  }
  Object.assign(q, { status: 'open', day: sim.day(), at: sim.stamp() });
  sim.quests.push(q);
  sim.chronicle(`${v.first} asked you a favour: ${q.text}`, 'quest');
  sim.emit('quest', q);
  return q;
}
export function questFor(sim, v, kind) {
  return sim.quests.find((q) => q.status === 'open' && q.kind === kind && (kind === 'fetch' ? q.giver === v.id && (sim.player.inventory[q.good] || 0) > 0 : q.to === v.id));
}
export function completeQuest(sim, q, v) {
  q.status = 'done';
  q.doneAt = sim.stamp();
  const giver = sim.byId[q.giver];
  if (q.kind === 'fetch') {
    sim.player.inventory[q.good]--;
    giver.inventory[q.good] = (giver.inventory[q.good] || 0) + 1;
    sim.adjustOpinion(giver, sim.player, 10);
  } else {
    sim.adjustOpinion(v, giver, 6);
    sim.adjustOpinion(v, sim.player, 4);
    sim.adjustOpinion(giver, sim.player, 8);
  }
  giver.lean = clamp(giver.lean + 0.12, -1, 1);
  giver.mood = clamp(giver.mood + 0.2, -1, 1);
  sim.chronicle(`You did ${giver.first} a favour: ${q.text}`, 'quest');
  sim.playerMove(`Did ${giver.first} a favour`, 'win');
  sim.emit('quest', q);
}
export function expireQuests(sim) {
  for (const q of sim.quests) if (q.status === 'open') q.status = 'lapsed';
}

// ---------- lies (add-on 7) ----------
const OPPOSITE = { praise: ['smear', 'blame'], smear: ['praise'], blame: ['praise'] };
// The stranger made up a claim. Does this listener know it contradicts an earlier one?
export function checkLie(sim, v, about, tone) {
  let caught = null;
  for (const c of sim.playerClaims) {
    const heard = c.listeners.includes(v.id) || v.rumors.has(c.rumorId);
    if (!heard) continue;
    if (c.about === about && OPPOSITE[tone]?.includes(c.tone)) caught = c;
    else if (tone === 'blame' && c.tone === 'blame' && c.about !== about) caught = c;
    if (caught) break;
  }
  return caught;
}
export function recordClaim(sim, v, about, tone, rumorId, text) {
  let c = sim.playerClaims.find((x) => x.about === about && x.tone === tone);
  if (!c) { c = { about, tone, rumorId, text, listeners: [], at: sim.stamp() }; sim.playerClaims.push(c); }
  if (!c.listeners.includes(v.id)) c.listeners.push(v.id);
  return c;
}
export function catchLie(sim, v, earlier) {
  sim.liesCaught++;
  sim.adjustOpinion(v, sim.player, -12);
  v.mood = clamp(v.mood - 0.1, -1, 1);
  sim.chronicle(`${v.first} caught you out: earlier you said “${earlier.text}”.`, 'lie');
  sim.playerMove(`${v.first} caught you in a lie`, 'loss');
  // Word of it gets round.
  const r = sim.newRumor(null, `The stranger tells one tale to one person and another to the next, says ${v.first}`, v.id, 'grievance', true);
  for (const o of sim.nearby(v, 4)) sim.learnRumor(o, r, v);
  for (const o of sim.nearby(v, 4)) sim.adjustOpinion(o, sim.player, -3);
}

// ---------- endings (add-on 10) ----------
export const ENDINGS = {
  beloved: { title: 'Beloved of Hamlet', line: 'You won, and half the village would have you stay.' },
  landslide: { title: 'Landslide', line: 'The village was of one mind, and it was yours.' },
  carried: { title: 'Carried the vote', line: 'You won the vote fair and square.' },
  whisker: { title: 'By a whisker', line: 'One voice the other way and it would have gone against you.' },
  liar: { title: 'Known liar', line: 'People remember what you told them, and what you told the next one.' },
  so_close: { title: 'So close', line: 'You lost by a single vote.' },
  outvoted: { title: 'Outvoted', line: 'The village made up its own mind.' },
  sent_away: { title: 'Sent away', line: 'You wore out your welcome before the meeting.' },
};
export function voteMargin(sim, tally) {
  if (!tally) return 0;
  const mine = myOption(sim);
  const me = tally[mine] || 0;
  const best = Math.max(0, ...Object.entries(tally).filter(([k]) => k !== mine).map(([, n]) => n));
  return me - best;
}
export function myOption(sim) {
  const e = sim.errand;
  if (e.id === 'custom') return e.type === 'choose' ? sim.byId[e.mineId].first : e.mine;
  if (e.id === 'kingmaker') return 'Wren';
  if (e.id === 'watch') return sim.byId[sim.culprit].first;
  return 'yes';
}
export function pickEnding(sim, win, tally, sentAway) {
  if (sentAway) return 'sent_away';
  if (sim.liesCaught >= 3) return 'liar';
  const m = voteMargin(sim, tally);
  if (win) {
    if (sim.reputation() >= 40) return 'beloved';
    if (m >= 8) return 'landslide';
    if (m <= 1) return 'whisker';
    return 'carried';
  }
  return m >= -1 ? 'so_close' : 'outvoted';
}

// ---------- scenario codes (add-on 13) ----------
const ERRAND_LETTER = { peacemaker: 'P', kingmaker: 'K', schemer: 'S', watch: 'W' };
const EFFORT_LETTER = { low: 'L', normal: 'N', high: 'H', max: 'M' };
const flip = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k]));
export function scenarioCode({ seed, errand, effort }) {
  const e = ERRAND_LETTER[errand];
  if (!e) return null;
  return `HAM-${(seed >>> 0).toString(36).toUpperCase()}-${e}${EFFORT_LETTER[effort] || 'N'}`;
}
export function parseScenarioCode(code) {
  const m = /^HAM-([0-9A-Z]{1,7})-([PKSW])([LNHM])$/i.exec(String(code || '').trim());
  if (!m) return null;
  const seed = parseInt(m[1], 36);
  if (!Number.isFinite(seed) || seed < 1) return null;
  return { seed, errand: flip(ERRAND_LETTER)[m[2].toUpperCase()], effort: flip(EFFORT_LETTER)[m[3].toUpperCase()] };
}

// ---------- villager editor (add-on 14) ----------
// Story text names the other villagers, so only these can be renamed.
export const RENAMABLE = ['odile', 'nils', 'juniper', 'maud', 'aldous', 'hugo', 'agnes', 'ines', 'bram'];
const TRAITS = ['greed', 'gossip', 'temper', 'piety', 'kindness', 'suspicion'];
// Editor text reaches villagers' prompts, so it gets the same guard as what the player says (add-on 31).
const cleanText = (s, n) => guardPlayerText(s, n).text;
export function cleanCastEdits(edits) {
  const out = {};
  if (!edits || typeof edits !== 'object') return out;
  for (const [id, e] of Object.entries(edits)) {
    if (!e || typeof e !== 'object') continue;
    const o = {};
    if (e.role) o.role = cleanText(e.role, 40);
    if (e.voice) o.voice = cleanText(e.voice, 120);
    if (/^#[0-9a-f]{6}$/i.test(e.color || '')) o.color = e.color;
    if (e.name && RENAMABLE.includes(id)) {
      const n = cleanText(e.name, 30).replace(/[^\p{L}\p{M}' .-]/gu, '');
      if (/^\p{L}/u.test(n) && n.split(' ')[0].length >= 2) o.name = n;
    }
    if (e.traits && typeof e.traits === 'object') {
      o.traits = {};
      for (const t of TRAITS) if (Number.isFinite(+e.traits[t])) o.traits[t] = clamp(+e.traits[t], 0, 1);
    }
    if (Object.keys(o).length) out[id] = o;
  }
  return out;
}
export function applyCastEdits(villagers, edits) {
  const clean = cleanCastEdits(edits);
  for (const v of villagers) {
    const e = clean[v.id];
    if (!e) continue;
    if (e.role) v.role = e.role;
    if (e.voice) v.voice = e.voice;
    if (e.color) v.color = e.color;
    if (e.traits) v.traits = { ...v.traits, ...e.traits };
    if (e.name) {
      const taken = villagers.some((o) => o !== v && o.first.toLowerCase() === e.name.split(' ')[0].toLowerCase());
      if (!taken) { v.name = e.name; v.first = e.name.split(' ')[0]; }
    }
  }
  return clean;
}

// ---------- scenario editor (add-on 15) ----------
export const SCENARIO_PREFIX = 'HAMS1.';
// type: 'yesno' | 'choose' | 'thief'
export function cleanScenario(sc, castIds) {
  if (!sc || typeof sc !== 'object') return null;
  const ids = new Set(castIds);
  const type = ['yesno', 'choose', 'thief'].includes(sc.type) ? sc.type : 'yesno';
  const out = {
    type,
    title: cleanText(sc.title, 40) || 'Your errand',
    blurb: cleanText(sc.blurb, 240),
    motion: cleanText(sc.motion, 160),
  };
  if (type === 'yesno') {
    out.mine = sc.mine === 'no' ? 'no' : 'yes';
    if (!out.motion) out.motion = 'Should the village agree?';
  }
  if (type === 'choose') {
    const cands = [...new Set((sc.candidates || []).filter((id) => ids.has(id)))].slice(0, 3);
    if (cands.length < 2) return null;
    out.candidates = cands;
    out.mine = cands.includes(sc.mine) ? sc.mine : cands[0];
    if (!out.motion) out.motion = 'Who should the village choose?';
  }
  if (type === 'thief') out.motion = out.motion || 'Who emptied the chapel collection box?';
  if (sc.culprit && ['rook', 'elric', 'liesel', 'nils', 'juniper'].includes(sc.culprit)) out.culprit = sc.culprit;
  out.rumors = (sc.rumors || []).slice(0, 3).map((r) => ({ about: ids.has(r.about) ? r.about : null, claim: cleanText(r.claim, 120), knowers: clamp(Math.round(+r.knowers || 3), 1, 8) })).filter((r) => r.claim);
  return out;
}
export function exportScenario(sc) {
  const json = JSON.stringify(sc);
  const b64 = typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(json))) : Buffer.from(json, 'utf8').toString('base64');
  return SCENARIO_PREFIX + b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function importScenario(str, castIds) {
  const s = String(str || '').trim();
  if (!s.startsWith(SCENARIO_PREFIX) || s.length > 4000) return null;
  try {
    const b64 = s.slice(SCENARIO_PREFIX.length).replace(/-/g, '+').replace(/_/g, '/');
    const json = typeof atob === 'function' ? decodeURIComponent(escape(atob(b64))) : Buffer.from(b64, 'base64').toString('utf8');
    return cleanScenario(JSON.parse(json), castIds);
  } catch {
    return null;
  }
}
export function makeCustomErrand(sc, ERRANDS) {
  if (sc.type === 'thief') {
    return { ...ERRANDS.watch, custom: true, title: sc.title, blurb: sc.blurb || ERRANDS.watch.blurb, motion: sc.motion, pitch: 'name the true thief of the chapel box' };
  }
  const base = { id: 'custom', custom: true, type: sc.type, title: sc.title, blurb: sc.blurb, motion: sc.motion, mine: sc.mine };
  if (sc.type === 'yesno') {
    return { ...base, options: ['yes', 'no'], pitch: `vote ${sc.mine} on: ${sc.motion}`, win: (t) => (t[sc.mine] || 0) > (t[sc.mine === 'yes' ? 'no' : 'yes'] || 0) };
  }
  // choose: options and mine become first names once the cast exists
  return { ...base, candidates: sc.candidates, mineId: sc.mine, options: null, pitch: `choose ${sc.mine}`,
    win: (t, sim) => { const me = sim.byId[sc.mine].first; return (t[me] || 0) > Math.max(0, ...Object.entries(t).filter(([k]) => k !== me).map(([, n]) => n)); } };
}

// ---------- routines (add-on 4) ----------
export function dailyRound(v, scheduledPlace, placeName) {
  const out = [];
  for (let h = 6; h < 22; h += 0.5) {
    const k = scheduledPlace(v, h);
    const last = out[out.length - 1];
    if (last && last.key === k) last.to = h + 0.5;
    else out.push({ key: k, from: h, to: h + 0.5, name: placeName(k) });
  }
  return out;
}
export const hhmm = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${h % 1 ? '30' : '00'}`;

// ---------- prompt lines ----------
export function villageNotes(sim, v) {
  const lines = [];
  if (sim.weather && WEATHER[sim.weather]) lines.push(`Weather: ${WEATHER[sim.weather].line}`);
  const q = sim.quests?.find((x) => x.giver === v.id && x.status === 'open');
  if (q) lines.push(`You asked the stranger a favour: ${q.text}`);
  return lines.join('\n');
}

export { GOODS };
