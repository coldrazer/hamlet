// Add-on 48: spectator mode for streams. Open the game with ?watch=1 and it plays
// itself in demo mode: no start screen, no panels, a camera that follows whoever
// is doing something interesting, and a strip of live model numbers along the bottom.
// Options: &seed=123, &errand=schemer, &chroma=1 (only the numbers strip, on green, to key over a stream layout).

export function readWatchParams(search = '') {
  const q = new URLSearchParams(search);
  if (q.get('watch') !== '1') return null;
  const seed = parseInt(q.get('seed'), 10);
  const errand = ['watch', 'peacemaker', 'kingmaker', 'schemer'].includes(q.get('errand')) ? q.get('errand') : null;
  return { seed: Number.isFinite(seed) && seed > 0 ? seed : null, errand, chroma: q.get('chroma') === '1' };
}

// Who the camera should look at. Holds a pick for at least `hold` game seconds so
// the view doesn't jump about; the meeting always wins.
export function pickFocus(sim, prev = null, { hold = 8 } = {}) {
  const t = sim.clock;
  if (sim.meeting.phase !== 'none') {
    const p = sim.world.places.plaza;
    return { kind: 'place', id: 'plaza', x: p.x, y: p.y, until: t + hold, why: 'the meeting', reason: 'meeting' };
  }
  if (prev && prev.kind === 'villager' && t < prev.until && sim.byId[prev.id]) return prev;
  const speaking = sim.bubbles.filter((b) => sim.byId[b.who] && b.until > t).sort((a, b) => score(b) - score(a));
  const b = speaking[0];
  if (b) return { kind: 'villager', id: b.who, until: t + hold, why: b.lane === 'strong' ? 'a strong-lane thought' : 'talking', reason: b.lane === 'strong' ? 'strong' : 'talking' };
  if (prev && sim.byId[prev.id]) return { ...prev, until: t + hold / 2 };
  const v = sim.villagers.find((x) => !x.asleep) || sim.villagers[0];
  return { kind: 'villager', id: v.id, until: t + hold, why: 'out and about', reason: 'about' };
  function score(x) { return (x.lane === 'strong' ? 10 : 0) + x.at / 1000; }
}

// Where the camera looks for a focus, now.
export function focusPoint(sim, f) {
  if (!f) return sim.player;
  if (f.kind === 'villager' && sim.byId[f.id]) return sim.byId[f.id];
  return { x: f.x, y: f.y };
}

// The numbers and lines for the overlay strip.
export function overlayData(sim, { lines = 4 } = {}) {
  const s = sim.metrics.summary();
  const talk = sim.talkLog.slice(-lines).reverse().map((l) => ({ who: l.who, to: l.to, text: l.text, lane: l.lane || '', model: l.model && l.model !== '-' ? l.model : '' }));
  return {
    title: `Hamlet · ${sim.errand.title} · Day ${sim.day()} ${sim.clockText()}`,
    stats: [
      ['Thoughts', String(s.calls)],
      ['Fast lane', `${Math.round(s.fastShare * 100)}%`],
      ['Fast', s.fastAvgMs ? `${Math.round(s.fastAvgMs)} ms` : '-'],
      ['Strong', s.strongAvgMs ? `${(s.strongAvgMs / 1000).toFixed(1)} s` : '-'],
      ['Peak', s.peakTps ? `${Math.round(s.peakTps)} tok/s` : '-'],
      ['Spend', `$${s.cost.toFixed(3)}`],
    ],
    mode: sim.useLive() ? 'live' : 'demo',
    talk,
  };
}
