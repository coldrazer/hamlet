// Add-on 47: the daily village. Everyone who plays on the same UTC day gets the
// same seed and errand, so scores can be compared on one leaderboard.
import { hashStr } from './rng.js';

export const DAILY_ERRANDS = ['watch', 'peacemaker', 'kingmaker', 'schemer'];

export function utcDate(ms = Date.now()) { return new Date(ms).toISOString().slice(0, 10); }

export function dailySpec(date = utcDate()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('date must be YYYY-MM-DD');
  const h = hashStr('hamlet-daily:' + date) >>> 0;
  const dayNo = Math.floor(Date.parse(date + 'T00:00:00Z') / 86_400_000);
  return { date, seed: (h % 999_983) + 17, errand: DAILY_ERRANDS[((dayNo % 4) + 4) % 4], effort: 'normal' };
}

// One number for a finished game. Winning counts most; then how the vote would
// have gone, how the village saw you, favours done and how few lies were caught.
export function dailyScore(g) {
  if (!g || !g.measures) return 0;
  const m = g.measures;
  const s = (g.win ? 1000 : 0) + 4 * clamp(m.standing, 0, 100) + 3 * clamp(m.reputation, -100, 100) + 40 * clamp(g.favours || 0, 0, 10) - 60 * clamp(g.liesCaught || 0, 0, 10);
  return Math.max(0, Math.round(s));
}
export const MAX_DAILY_SCORE = 1000 + 400 + 300 + 400;

// Names on the board: letters, digits, spaces and a few marks, 2 to 16 long.
export function cleanName(raw) {
  const s = String(raw ?? '').normalize('NFKC').replace(/[^\p{L}\p{N} ._'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return s.length >= 2 ? s : null;
}

// Local best scores when there's no server: { date: [{ name, score, win, ending }] }.
export function addLocal(board, date, entry, keep = 10) {
  const list = (board[date] || []).concat(entry).sort((a, b) => b.score - a.score).slice(0, keep);
  const out = { [date]: list };
  // keep only the last 7 days
  for (const d of Object.keys(board).sort().reverse().filter((d) => d !== date).slice(0, 6)) out[d] = board[d];
  return out;
}

function clamp(x, a, b) { return Math.max(a, Math.min(b, +x || 0)); }
