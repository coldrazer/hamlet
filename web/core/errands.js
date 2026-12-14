// The four errands a player can take on. Each ends in the Day 3 meeting,
// where all twenty villagers vote.

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export const ERRANDS = {
  peacemaker: {
    id: 'peacemaker',
    title: 'Peacemaker',
    blurb: 'Garrick the smith says Mabel the miller never paid for the millstone irons. Get the village to settle the feud.',
    motion: 'Should Garrick and Mabel’s quarrel over the millstone irons be settled and the debt forgiven?',
    pitch: 'settle Garrick and Mabel’s quarrel',
    options: ['yes', 'no'],
    win: (tally) => tally.yes > tally.no,
  },
  kingmaker: {
    id: 'kingmaker',
    title: 'Kingmaker',
    blurb: 'The village chooses a reeve at the meeting. Get Wren Halloway, the innkeeper, chosen over Liesel and Corwin.',
    motion: 'Who should be reeve of Hamlet for the coming year: Wren, Liesel or Corwin?',
    pitch: 'choose Wren Halloway as reeve',
    options: ['Wren', 'Liesel', 'Corwin'],
    candidates: ['wren', 'liesel', 'corwin'],
    favoured: 'wren',
    win: (tally) => (tally.Wren || 0) > Math.max(tally.Liesel || 0, tally.Corwin || 0),
  },
  schemer: {
    id: 'schemer',
    title: 'Schemer',
    blurb: 'Liesel the merchant undercuts everyone at market. Get the village to close her stall, by fair means or foul.',
    motion: 'Should Liesel Vonn’s market stall be closed?',
    pitch: 'close Liesel’s stall',
    options: ['yes', 'no'],
    win: (tally) => tally.yes > tally.no,
  },
  watch: {
    id: 'watch',
    title: 'Watch',
    blurb: 'On Day 2 the chapel collection box turns up empty. Find who took it and get the village to name the right person.',
    motion: 'Who emptied the chapel collection box?',
    pitch: 'name the true thief of the chapel box',
    options: null, // filled with suspects at the meeting
    win: (tally, sim) => {
      const top = Object.entries(tally).sort((a, b) => b[1] - a[1]);
      return top.length > 0 && top[0][0].toLowerCase() === sim.byId[sim.culprit].first.toLowerCase() && (top.length < 2 || top[0][1] > top[1][1]);
    },
  },
};

export const SUSPECTS = ['rook', 'elric', 'liesel', 'nils', 'juniper'];

export function errandOptions(sim) {
  const e = sim.errand;
  if (e.id === 'watch') return SUSPECTS.map((id) => sim.byId[id].first);
  if (e.candidates && e.custom) return e.candidates.map((id) => sim.byId[id].first);
  return e.options;
}

// How a villager leans, from the village's state and the player's work.
// Used for the demo vote, the live fallback, and the Standing meter.
export function voteScores(sim, v) {
  const e = sim.errand;
  const op = (a, b) => sim.opinion(a, b);
  const pl = op(v, sim.player) / 100; // how much the stranger's word counts
  const sway = v.lean * (0.6 + Math.max(0, pl));
  if (e.id === 'peacemaker') {
    const g = sim.byId.garrick;
    const m = sim.byId.mabel;
    const grudge = g.grudges.find((x) => x.to === 'mabel');
    const feud = grudge ? grudge.weight : 0;
    let yes = 0.1 + v.traits.kindness * 0.3 + v.traits.piety * 0.35 - sim.tension / 300 - feud * 0.2;
    yes += (op(v, m) - op(v, g)) / 300;
    if (v.id === 'garrick') yes = 0.4 - feud;
    if (v.id === 'mabel') yes = 0.9;
    if (v.id === 'tobin') yes -= 0.2;
    return { yes: yes + sway, no: 0.3 };
  }
  if (e.id === 'schemer') {
    const l = sim.byId.liesel;
    let yes = 0.12 - op(v, l) / 120 + v.traits.suspicion * 0.1 - v.traits.kindness * 0.15;
    if (v.id === 'sela') yes += 0.3;
    if (v.id === 'liesel') yes = -1;
    return { yes: yes + sway, no: 0.3 };
  }
  if (e.id === 'custom') {
    // A player-made errand: kind folk lean yes, tension leans no, the stranger sways.
    if (e.type === 'yesno') {
      const base = 0.05 + v.traits.kindness * 0.2 + v.traits.piety * 0.1 - sim.tension / 400;
      return e.mine === 'no' ? { yes: base + 0.25, no: 0.3 + sway } : { yes: base + sway, no: 0.3 };
    }
    const s = {};
    for (const id of e.candidates) {
      const c = sim.byId[id];
      s[c.first] = 0.3 + op(v, c) / 100 + (id === v.id ? 0.6 : 0);
    }
    s[sim.byId[e.mineId].first] += sway * 0.8;
    return s;
  }
  if (e.id === 'kingmaker') {
    const s = {};
    for (const id of e.candidates) {
      const c = sim.byId[id];
      s[c.first] = 0.3 + op(v, c) / 100 + (id === v.id ? 0.6 : 0);
    }
    s.Wren += sway * 0.8;
    s.Liesel -= v.traits.suspicion * 0.15 - v.traits.greed * 0.15;
    s.Corwin += 0.08 + v.traits.suspicion * 0.15;
    return s;
  }
  // watch
  const s = {};
  for (const id of SUSPECTS) {
    const c = sim.byId[id];
    s[c.first] = (v.suspects[id] || 0) - op(v, c) / 300 + (id === v.id ? -5 : 0) + (v.playerNamed === id ? sway : 0);
  }
  return s;
}

export function demoVote(sim, v, rng) {
  const s = voteScores(sim, v);
  let best = null;
  let bv = -Infinity;
  for (const [k, val] of Object.entries(s)) {
    const x = val + (rng ? rng.range(-0.08, 0.08) : 0);
    if (x > bv) { bv = x; best = k; }
  }
  return best;
}

export function projectTally(sim) {
  const tally = {};
  for (const v of sim.villagers) {
    if (v.visitor) continue;
    const c = demoVote(sim, v, null);
    tally[c] = (tally[c] || 0) + 1;
  }
  return tally;
}

// 0..100: how the vote would go if held now, from the player's side.
export function standing(sim) {
  const t = projectTally(sim);
  const e = sim.errand;
  const n = Object.values(t).reduce((a, b) => a + b, 0) || 1;
  let mine = 0;
  if (e.id === 'custom') mine = t[e.type === 'yesno' ? e.mine : sim.byId[e.mineId].first] || 0;
  else if (e.id === 'peacemaker' || e.id === 'schemer') mine = t.yes || 0;
  else if (e.id === 'kingmaker') mine = t.Wren || 0;
  else mine = t[sim.byId[sim.culprit].first] || 0;
  return Math.round(clamp((mine / n) * 100, 0, 100));
}

export function normalizeVote(sim, claim) {
  const opts = errandOptions(sim);
  const c = String(claim || '').toLowerCase();
  for (const o of opts) if (c.includes(o.toLowerCase())) return o;
  if (/\b(aye|agree|settle|forgive|close)\b/.test(c) && opts.includes('yes')) return 'yes';
  if (/\b(nay|refuse|keep|never)\b/.test(c) && opts.includes('no')) return 'no';
  return null;
}
