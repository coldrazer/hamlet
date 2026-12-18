// Production add-on 7: the weekly leaderboard. Two boards for each errand,
// reset every ISO week (Monday 00:00 UTC): the fastest wins, in real minutes
// played, and the cheapest wins, by what the game's model calls cost.
export const MAX_MINUTES = 600;
export const MAX_COST = 10;

export function isoWeek(ms = Date.now()) {
  const d = new Date(ms);
  const day = (d.getUTCDay() + 6) % 7; // Monday 0
  const thursday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3);
  const year = new Date(thursday).getUTCFullYear();
  const week = 1 + Math.floor((thursday - Date.UTC(year, 0, 1)) / 604_800_000);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

// What the end screen sends for a finished game.
export function weeklyEntry(sim, g, name) {
  const s = g?.summary || {};
  const live = !!s.hasLive;
  return {
    week: isoWeek(), errand: sim.packKey || (sim.errand?.custom ? 'custom' : sim.errand?.id), name,
    win: !!g?.win, minutes: +((sim.playedMs || 0) / 60000).toFixed(2),
    costUsd: +(live ? s.liveSpend || 0 : s.simulatedSpend ?? s.spend ?? 0).toFixed(5), mode: live ? 'live' : 'demo', calls: s.calls || 0,
  };
}
