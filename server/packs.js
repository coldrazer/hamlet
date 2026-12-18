// Production add-on 9: content packs. A pack is one JSON file in
// content/packs/ (or PACKS_DIR) that adds errands and reworks villagers
// (names, roles, voices, colours, traits) using the same rules as the
// start-screen editors, so a pack can't carry anything the editors couldn't.
// Packs are read when the server starts and checked again on each request
// for the list, at most once a minute, so a new file shows up without a
// restart.
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { cleanScenario, cleanCastEdits } from '../web/core/village.js';
import { CAST } from '../web/core/villagers.js';

const CAST_IDS = CAST.map((c) => c.id);
const clip = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);

export function cleanPack(raw, fileId = '') {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || fileId).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
  if (!id) return null;
  const errands = (Array.isArray(raw.errands) ? raw.errands : []).slice(0, 8).map((e) => cleanScenario(e, CAST_IDS)).filter(Boolean);
  const cast = Object.fromEntries(Object.entries(cleanCastEdits(raw.cast)).filter(([k]) => CAST_IDS.includes(k)));
  if (!errands.length) return null;
  return {
    id, title: clip(raw.title, 40) || id, by: clip(raw.by, 40), about: clip(raw.about, 240),
    errands: errands.map((scenario, i) => ({ key: `pack:${id}:${i}`, scenario })),
    cast: Object.keys(cast).length ? cast : null,
  };
}

export function createPackStore({ dir = null, now = () => Date.now(), everyMs = 60_000, log = null } = {}) {
  let packs = [];
  let readAt = -Infinity;
  let errors = [];
  let loading = null;
  function load() {
    readAt = now();
    loading = read().finally(() => { loading = null; });
    return loading;
  }
  async function read() {
    if (!dir) { packs = []; return packs; }
    const files = (await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.json')).sort().slice(0, 40);
    const out = [];
    errors = [];
    for (const f of files) {
      try {
        if ((await stat(join(dir, f))).size > 200_000) throw new Error('over 200 KB');
        const p = cleanPack(JSON.parse(await readFile(join(dir, f), 'utf8')), f.replace(/\.json$/, ''));
        if (!p) throw new Error('no usable errands');
        if (out.some((x) => x.id === p.id)) throw new Error('duplicate id ' + p.id);
        out.push(p);
      } catch (e) { errors.push({ file: f, error: String(e.message || e).slice(0, 120) }); log?.write?.('pack', { file: f, error: String(e.message || e).slice(0, 120) }); }
    }
    packs = out;
    return packs;
  }
  return {
    load,
    async list() { if (loading) await loading; else if (now() - readAt >= everyMs) await load(); return packs; },
    errandKeys: () => new Set(packs.flatMap((p) => p.errands.map((e) => e.key))),
    errors: () => errors,
  };
}
