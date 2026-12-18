// Production add-on 10: a player flags a villager line that went wrong. The
// flag keeps the line, the model that wrote it, the lane, the timing and,
// if the player leaves the box ticked, the prompt it answered, so whoever
// runs the server can see why. Flags are kept apart from the general log,
// one file a day, and never hold a key or the player's address.
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { filterReply } from '../web/core/guard.js';

export const FLAG_REASONS = ['rude', 'out_of_character', 'nonsense', 'wrong_facts', 'other'];
const clip = (s, n) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, n);
const num = (x, max) => (Number.isFinite(+x) && +x >= 0 ? Math.min(+x, max) : null);

export function cleanFlag(b) {
  if (!b || typeof b !== 'object') return null;
  const line = clip(b.line, 400);
  if (!line) return null;
  const reason = FLAG_REASONS.includes(b.reason) ? b.reason : 'other';
  // The note is the player's own words: links, emails and numbers are masked.
  const note = filterReply(clip(b.note, 500), 500).text;
  const prompt = Array.isArray(b.prompt)
    ? b.prompt.slice(0, 6).filter((m) => m && ['system', 'user', 'assistant'].includes(m.role)).map((m) => ({ role: m.role, content: clip(m.content, 6000) }))
    : null;
  return {
    line, reason, note,
    villager: clip(b.villager, 24), intent: clip(b.intent, 24), lane: b.lane === 'strong' ? 'strong' : 'fast',
    servedModel: clip(b.servedModel, 120), requestedModel: clip(b.requestedModel, 120),
    source: ['live', 'simulated', 'cache'].includes(b.source) ? b.source : 'simulated',
    latencyMs: num(b.latencyMs, 600_000), costUsd: num(b.costUsd, 10), score: num(b.score, 10),
    replacementReason: clip(b.replacementReason, 40) || null,
    game: clip(b.game, 16), errand: clip(b.errand, 24), day: num(b.day, 9), clock: clip(b.clock, 8),
    prompt: prompt && prompt.length ? prompt : null,
  };
}

export function createFlagStore({ dir = null, now = () => Date.now(), keep = 100 } = {}) {
  const recent = [];
  let total = 0;
  async function add(flag) {
    const rec = { at: new Date(now()).toISOString(), ...flag };
    recent.push(rec);
    if (recent.length > keep) recent.shift();
    total++;
    if (dir) {
      await mkdir(dir, { recursive: true });
      await appendFile(join(dir, rec.at.slice(0, 10) + '.jsonl'), JSON.stringify(rec) + '\n');
    }
    return rec;
  }
  return {
    add,
    recent: (n = 30) => recent.slice(-n).reverse(),
    count: () => total,
    byModel() {
      const m = {};
      for (const f of recent) { const k = f.servedModel || 'unknown'; m[k] = (m[k] || 0) + 1; }
      return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([model, n]) => ({ model, n }));
    },
  };
}
