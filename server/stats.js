// Add-on 36: play analytics. Anonymous: a random game id and a hashed
// visitor, never a name, address or anything the player typed.
export const EVENT_TYPES = ['start', 'day', 'end', 'quit', 'load'];

export function cleanEvent(e) {
  if (!e || typeof e !== 'object' || !EVENT_TYPES.includes(e.type)) return null;
  const s = (x, n = 24) => String(x ?? '').replace(/[^\w .:-]/g, '').slice(0, n);
  const num = (x, lo, hi) => (Number.isFinite(+x) ? Math.max(lo, Math.min(hi, +x)) : null);
  return {
    type: e.type,
    game: s(e.game, 16),
    errand: s(e.errand),
    mode: e.mode === 'live' ? 'live' : 'demo',
    day: num(e.day, 1, 3),
    clock: s(e.clock, 5),
    minutes: num(e.minutes, 0, 600),
    result: e.result === 'win' ? 'win' : e.result === 'loss' ? 'loss' : null,
    ending: s(e.ending),
    calls: num(e.calls, 0, 1e6),
    spend: num(e.spend, 0, 1000),
    phone: !!e.phone,
  };
}

export function createStats({ now = () => Date.now() } = {}) {
  const games = new Map(); // game -> { started, day, ended, minutes, errand, mode, lastAt }
  const endings = {};
  const errands = {};
  const quits = {}; // 'Day 2' -> n
  let started = 0, ended = 0, quit = 0, loads = 0, wins = 0;
  const lengths = [];
  function record(e) {
    if (!e) return;
    const g = games.get(e.game) || { day: 1 };
    if (e.type === 'start') { started++; errands[e.errand] = (errands[e.errand] || 0) + 1; Object.assign(g, { started: true, errand: e.errand, mode: e.mode }); }
    if (e.type === 'load') loads++;
    if (e.type === 'day' && e.day) g.day = e.day;
    if (e.type === 'end' && !g.ended) {
      ended++; g.ended = true;
      if (e.result === 'win') wins++;
      if (e.ending) endings[e.ending] = (endings[e.ending] || 0) + 1;
      if (e.minutes != null) lengths.push(e.minutes);
    }
    if (e.type === 'quit' && !g.ended && !g.quit) {
      quit++; g.quit = true;
      const k = `Day ${e.day || g.day}${e.clock ? ' ' + e.clock.slice(0, 2) + ':00' : ''}`;
      quits[k] = (quits[k] || 0) + 1;
      if (e.minutes != null) lengths.push(e.minutes);
    }
    g.lastAt = now();
    if (e.spend != null) g.spend = e.spend;
    games.set(e.game, g);
    if (games.size > 20000) games.delete(games.keys().next().value);
    if (lengths.length > 5000) lengths.shift();
  }
  function summary() {
    const sorted = [...lengths].sort((a, b) => a - b);
    const q = (p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0);
    return { started, ended, quit, loads, wins, medianMinutes: +q(0.5).toFixed(1), p90Minutes: +q(0.9).toFixed(1), endings, errands, quitsAt: quits };
  }
  // Production add-on 3: games still being played (heard from in 30 minutes).
  function inProgress(limit = 30) {
    const t = now();
    const out = [];
    for (const [id, g] of games) {
      if (!g.started || g.ended || g.quit || t - (g.lastAt || 0) > 1800_000) continue;
      out.push({ game: String(id).slice(0, 6), errand: g.errand || '', mode: g.mode || 'demo', day: g.day || 1, minutesAgo: Math.round((t - g.lastAt) / 60000) });
    }
    return out.sort((a, b) => a.minutesAgo - b.minutesAgo).slice(0, limit);
  }
  return { record, summary, inProgress };
}
