// Add-on 38: keep a save across devices without an account. The server keeps
// the save under a code of four words and a number; whoever has the code can
// load it on another phone or computer. Saves are dropped after 30 days.
import { mkdir, readFile, writeFile, readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomInt } from 'node:crypto';

const WORDS = 'acorn alder amber anvil apple aster badger barley basket beacon birch bramble brook candle cedar chapel clover cobble copper cricket daisy dove ember fern fiddle finch flint forge fox garnet hazel heron hollow honey ivy juniper kettle lantern larch linen maple marsh meadow mill mint moss nettle oak orchard otter owl pebble pine plum quill raven reed river robin rook rowan rye saffron sage salt sparrow spindle spruce stone sorrel tansy thatch thistle thyme tinder wagon walnut wheat willow wren yarrow'.split(' ');
export const CODE_RE = /^[a-z]+-[a-z]+-[a-z]+-[a-z]+-\d{2}$/;
const MAX_AGE = 30 * 86_400_000;

export function makeCode(rand = randomInt) {
  return [0, 1, 2, 3].map(() => WORDS[rand(WORDS.length)]).join('-') + '-' + String(rand(100)).padStart(2, '0');
}

export function createSaveStore({ dir = null, now = () => Date.now(), maxBytes = 2_000_000, maxSaves = 5000, rand = randomInt } = {}) {
  const mem = new Map(); // code -> { at, text }
  async function count() { return dir ? (await readdir(dir).catch(() => [])).length : mem.size; }
  async function put(save) {
    if (!save || typeof save !== 'object' || save.v == null || !save.sim) return { ok: false, why: 'Not a Hamlet save' };
    const text = JSON.stringify(save);
    if (text.length > maxBytes) return { ok: false, why: 'Save too large' };
    if ((await count()) >= maxSaves) { await prune(); if ((await count()) >= maxSaves) return { ok: false, why: 'Save storage is full right now' }; }
    let code;
    for (let i = 0; i < 5; i++) { code = makeCode(rand); if (!(await has(code))) break; }
    if (dir) { await mkdir(dir, { recursive: true }); await writeFile(join(dir, code + '.json'), text); }
    else mem.set(code, { at: now(), text });
    return { ok: true, code, expiresDays: 30 };
  }
  async function has(code) {
    if (!dir) return mem.has(code);
    return stat(join(dir, code + '.json')).then(() => true, () => false);
  }
  async function get(code) {
    code = String(code || '').toLowerCase().trim();
    if (!CODE_RE.test(code)) return null;
    if (!dir) { const m = mem.get(code); return m && now() - m.at < MAX_AGE ? JSON.parse(m.text) : null; }
    try {
      const st = await stat(join(dir, code + '.json'));
      if (now() - st.mtimeMs > MAX_AGE) return null;
      return JSON.parse(await readFile(join(dir, code + '.json'), 'utf8'));
    } catch { return null; }
  }
  async function prune() {
    const t = now();
    if (!dir) { for (const [k, m] of mem) if (t - m.at >= MAX_AGE) mem.delete(k); return; }
    for (const f of await readdir(dir).catch(() => [])) {
      const p = join(dir, f);
      const st = await stat(p).catch(() => null);
      if (st && t - st.mtimeMs >= MAX_AGE) await unlink(p).catch(() => {});
    }
  }
  return { put, get, prune, count };
}
