// Production add-on 6: optional accounts with cloud saves. No email, no
// password and no outside sign-in service: the server makes an account id and
// a long random device key, keeps only a hash of the key, and the browser
// keeps the key. A short code (ten minutes, one use) links another device,
// which gets its own key. An account holds a display name and its latest
// three saves. Players can delete the whole account at any time.
import { mkdir, readFile, writeFile, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { cleanName } from '../web/core/daily.js';
import { guardPlayerText, filterReply } from '../web/core/guard.js';

const hash = (s) => createHash('sha256').update(String(s)).digest('hex');
const ID_RE = /^[0-9a-f]{16}$/;
const KEY_RE = /^[0-9a-f]{48}$/;
const PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PAIR_RE = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

export function createAccountStore({ dir = null, now = () => Date.now(), maxAccounts = 5000, keepSaves = 3, maxSaveBytes = 2_000_000, maxDevices = 5 } = {}) {
  const mem = new Map();
  const pairs = new Map(); // code hash -> { id, until }
  const file = (id) => join(dir, id + '.json');
  async function read(id) {
    if (!ID_RE.test(id)) return null;
    if (!dir) return mem.get(id) || null;
    try { return JSON.parse(await readFile(file(id), 'utf8')); } catch { return null; }
  }
  async function write(a) {
    if (!dir) { mem.set(a.id, a); return; }
    await mkdir(dir, { recursive: true });
    await writeFile(file(a.id), JSON.stringify(a), { mode: 0o600 });
  }
  async function count() { return dir ? (await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.json')).length : mem.size; }
  const newKey = () => randomBytes(24).toString('hex');

  async function create() {
    if ((await count()) >= maxAccounts) return { ok: false, why: 'Cloud saves are full right now' };
    const id = randomBytes(8).toString('hex');
    const key = newKey();
    await write({ id, name: '', createdAt: now(), keys: [{ h: hash(key), at: now() }], saves: [] });
    return { ok: true, id, key };
  }
  // "Account <id>.<key>" in the authorization header.
  async function auth(header) {
    const m = String(header || '').match(/^Account ([0-9a-f]{16})\.([0-9a-f]{48})$/);
    if (!m || !KEY_RE.test(m[2])) return null;
    const a = await read(m[1]);
    if (!a) return null;
    const h = Buffer.from(hash(m[2]), 'hex');
    return a.keys.some((k) => timingSafeEqual(Buffer.from(k.h, 'hex'), h)) ? a : null;
  }
  function view(a) { return { id: a.id, name: a.name, createdAt: a.createdAt, devices: a.keys.length, saves: a.saves.map((s, slot) => ({ slot, at: s.at, label: s.label })) }; }
  async function setName(a, raw) {
    const name = cleanName(raw);
    const r = guardPlayerText(String(raw ?? ''), 200), f = filterReply(name || '', 16);
    if (!name || r.flagged || f.flagged || f.drop || filterReply(String(raw ?? '').slice(0, 200), 200).flagged) return { ok: false, why: 'Pick another name of 2 to 16 letters' };
    a.name = f.text;
    await write(a);
    return { ok: true, name: a.name };
  }
  async function putSave(a, save) {
    if (!save || typeof save !== 'object' || save.v == null || !save.sim) return { ok: false, why: 'Not a Hamlet save' };
    const text = JSON.stringify(save);
    if (text.length > maxSaveBytes) return { ok: false, why: 'Save too large' };
    a.saves.unshift({ at: now(), label: String(save.label || 'Hamlet').slice(0, 80), text });
    a.saves.length = Math.min(a.saves.length, keepSaves);
    await write(a);
    return { ok: true, slot: 0, kept: a.saves.length };
  }
  function getSave(a, slot) { const s = a.saves[+slot]; return s ? JSON.parse(s.text) : null; }
  function pairCode(a) {
    for (const [h, p] of pairs) if (p.id === a.id || p.until < now()) pairs.delete(h);
    const raw = Array.from({ length: 8 }, () => PAIR_ALPHABET[randomInt(PAIR_ALPHABET.length)]).join('');
    const code = raw.slice(0, 4) + '-' + raw.slice(4);
    pairs.set(hash(code), { id: a.id, until: now() + 10 * 60_000 });
    return { code, expiresInMin: 10 };
  }
  async function link(code) {
    code = String(code || '').toUpperCase().trim();
    if (!PAIR_RE.test(code)) return { ok: false, why: 'That code looks like ABCD-1234' };
    const h = hash(code);
    const p = pairs.get(h);
    pairs.delete(h); // one use
    if (!p || p.until < now()) return { ok: false, why: 'That code has expired or was already used' };
    const a = await read(p.id);
    if (!a) return { ok: false, why: 'That account is gone' };
    const key = newKey();
    a.keys.push({ h: hash(key), at: now() });
    if (a.keys.length > maxDevices) a.keys.splice(0, a.keys.length - maxDevices); // oldest device drops off
    await write(a);
    return { ok: true, id: a.id, key };
  }
  async function remove(a) {
    for (const [h, p] of pairs) if (p.id === a.id) pairs.delete(h);
    if (!dir) mem.delete(a.id); else await unlink(file(a.id)).catch(() => {});
    return { ok: true };
  }
  return { create, auth, view, setName, putSave, getSave, pairCode, link, remove, count };
}
