// Production add-on 7: weekly boards by errand, for fastest and cheapest
// wins. Like the daily board, scores come from the player's browser, so the
// board is friendly rather than proof: the server checks the week, the errand,
// the ranges and the name, keeps one entry per visitor per board, and limits
// how often one visitor posts. One file per week in dataDir/weekly.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cleanName } from '../web/core/daily.js';
import { isoWeek, MAX_MINUTES, MAX_COST } from '../web/core/weekly.js';
import { guardPlayerText, filterReply } from '../web/core/guard.js';

const BOARDS = { fast: (a, b) => a.minutes - b.minutes || a.at - b.at, cheap: (a, b) => a.costUsd - b.costUsd || a.minutes - b.minutes || a.at - b.at };

export function createWeeklyBoard({ dir = null, now = () => Date.now(), keep = 50, errands = () => new Set() } = {}) {
  const mem = new Map(); // week -> { [errand]: { fast: [], cheap: [] } }
  async function load(week) {
    if (mem.has(week)) return mem.get(week);
    let data = {};
    if (dir) { try { data = JSON.parse(await readFile(join(dir, week + '.json'), 'utf8')); } catch { data = {}; } }
    mem.set(week, data);
    const keepWeeks = new Set([isoWeek(now()), isoWeek(now() - 7 * 86_400_000)]);
    for (const k of mem.keys()) if (!keepWeeks.has(k)) mem.delete(k);
    return data;
  }
  function okWeek(week) { return week === isoWeek(now()) || week === isoWeek(now() - 86_400_000); }
  function okName(raw) {
    const name = cleanName(raw);
    if (!name) return null;
    const r = guardPlayerText(String(raw ?? ''), 200), rf = filterReply(String(raw ?? '').slice(0, 200), 200), f = filterReply(name, 16);
    return r.flagged || rf.flagged || rf.drop || f.flagged || f.drop ? null : f.text;
  }
  async function submit(body, visitor = '') {
    const week = String(body?.week || '');
    if (!okWeek(week)) return { ok: false, why: 'That week’s board has closed' };
    const errand = String(body?.errand || '');
    if (!errands().has(errand)) return { ok: false, why: 'Unknown errand' };
    if (!body?.win) return { ok: false, why: 'Only wins go on the weekly board' };
    const name = okName(body?.name);
    if (!name) return { ok: false, why: 'Pick another name of 2 to 16 letters' };
    const minutes = +body?.minutes, costUsd = +body?.costUsd;
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > MAX_MINUTES) return { ok: false, why: 'That time doesn’t add up' };
    if (!Number.isFinite(costUsd) || costUsd < 0 || costUsd > MAX_COST) return { ok: false, why: 'That cost doesn’t add up' };
    const entry = { name, minutes: +minutes.toFixed(2), costUsd: +costUsd.toFixed(5), mode: body.mode === 'live' ? 'live' : 'demo', at: now(), v: visitor };
    const data = await load(week);
    const boards = (data[errand] ||= { fast: [], cheap: [] });
    const ranks = {};
    for (const [b, cmp] of Object.entries(BOARDS)) {
      const list = boards[b];
      const mine = list.findIndex((e) => e.v && e.v === visitor);
      if (mine >= 0) {
        if (cmp(list[mine], entry) <= 0) { ranks[b] = mine + 1; continue; }
        list.splice(mine, 1);
      }
      const e = { ...entry };
      list.push(e);
      list.sort(cmp);
      list.length = Math.min(list.length, keep);
      const at = list.indexOf(e);
      ranks[b] = at >= 0 ? at + 1 : null;
    }
    if (dir) { await mkdir(dir, { recursive: true }); await writeFile(join(dir, week + '.json'), JSON.stringify(data)); }
    return { ok: true, ranks };
  }
  async function top(week, errand, n = 10) {
    if (!/^\d{4}-W\d{2}$/.test(week)) return { fast: [], cheap: [] };
    const b = (await load(week))[errand] || { fast: [], cheap: [] };
    const view = (l) => l.slice(0, n).map(({ name, minutes, costUsd, mode }) => ({ name, minutes, costUsd, mode }));
    return { fast: view(b.fast), cheap: view(b.cheap) };
  }
  return { submit, top };
}
