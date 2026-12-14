// Add-on 47: the daily leaderboard. One small JSON file per day in dataDir/daily,
// or memory when there's no dataDir. Scores are sent by the player's browser, so
// treat the board as friendly rather than proof: the server checks the date, the
// range of the score and the name, and limits how often one visitor posts.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cleanName, utcDate, MAX_DAILY_SCORE } from '../web/core/daily.js';
import { guardPlayerText, filterReply } from '../web/core/guard.js';

const ENDING_RE = /^[a-z_]{2,20}$/;

export function createDailyBoard({ dir = null, now = () => Date.now(), keep = 50 } = {}) {
  const mem = new Map();
  async function load(date) {
    if (mem.has(date)) return mem.get(date);
    let list = [];
    if (dir) { try { list = JSON.parse(await readFile(join(dir, date + '.json'), 'utf8')); } catch { list = []; } }
    mem.set(date, list);
    for (const k of mem.keys()) if (k < utcDate(now() - 3 * 86_400_000)) mem.delete(k);
    return list;
  }
  function okDate(date) {
    const today = utcDate(now()), yesterday = utcDate(now() - 86_400_000);
    return date === today || date === yesterday; // a game that started before midnight still counts
  }
  async function submit(body, visitor = '') {
    const date = String(body?.date || '');
    if (!okDate(date)) return { ok: false, why: 'That daily village has closed' };
    let name = cleanName(body?.name);
    if (!name) return { ok: false, why: 'Pick a name of 2 to 16 letters' };
    // check the whole raw name too: a 16-letter cut can hide the end of a bad phrase
    const raw = guardPlayerText(String(body?.name ?? ''), 200), rawF = filterReply(String(body?.name ?? '').slice(0, 200), 200);
    const g = guardPlayerText(name, 16), f = filterReply(g.text, 16);
    if (raw.flagged || rawF.flagged || rawF.drop || g.flagged || f.flagged || f.drop) return { ok: false, why: 'Pick another name' };
    name = f.text;
    const score = Math.round(+body?.score);
    if (!Number.isFinite(score) || score < 0 || score > MAX_DAILY_SCORE) return { ok: false, why: 'That score doesn’t add up' };
    const entry = { name, score, win: !!body?.win, ending: ENDING_RE.test(body?.ending || '') ? body.ending : '', at: now(), v: visitor };
    const list = await load(date);
    // one entry per visitor per day: keep their best
    const mine = list.findIndex((e) => e.v && e.v === visitor);
    if (mine >= 0) { if (list[mine].score >= score) return { ok: true, rank: rankOf(list, list[mine]), kept: true }; list.splice(mine, 1); }
    list.push(entry);
    list.sort((a, b) => b.score - a.score || a.at - b.at);
    list.length = Math.min(list.length, keep);
    if (dir) { await mkdir(dir, { recursive: true }); await writeFile(join(dir, date + '.json'), JSON.stringify(list)); }
    const rank = list.indexOf(entry);
    return { ok: true, rank: rank >= 0 ? rank + 1 : null };
  }
  function rankOf(list, e) { return list.indexOf(e) + 1; }
  async function top(date, n = 20) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
    return (await load(date)).slice(0, n).map(({ name, score, win, ending }) => ({ name, score, win, ending }));
  }
  return { submit, top };
}
