// Add-on 35: logs for live sessions. One JSON line per event in
// logs/YYYY-MM-DD.jsonl, plus the latest few in memory for the admin page.
// Message text from players or models is never logged, and anything that
// looks like a key is scrubbed before it's written.
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const SECRET = /\b(fw|sk|pk|rk|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{12,}\b/g;
export function redact(v) {
  if (typeof v === 'string') return v.replace(SECRET, '[redacted]').replace(/Bearer\s+\S+/gi, 'Bearer [redacted]');
  if (Array.isArray(v)) return v.map(redact);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, /key|token|secret|password|authorization/i.test(k) ? '[redacted]' : redact(x)]));
  return v;
}

export function createLog({ dir = null, now = () => Date.now(), echo = false, keep = 200 } = {}) {
  const recent = { error: [], feedback: [], request: [], guard: [] };
  let queue = Promise.resolve();
  let made = false;
  const counts = {};
  function write(kind, data = {}) {
    const line = redact({ t: new Date(now()).toISOString(), kind, ...data });
    counts[kind] = (counts[kind] || 0) + 1;
    if (recent[kind]) { recent[kind].push(line); if (recent[kind].length > keep) recent[kind].shift(); }
    if (echo && kind === 'error') console.error('[hamlet]', line.where || '', line.message || '');
    if (dir) {
      const file = join(dir, `${line.t.slice(0, 10)}.jsonl`);
      queue = queue.then(async () => {
        if (!made) { await mkdir(dir, { recursive: true }); made = true; }
        await appendFile(file, JSON.stringify(line) + '\n');
      }).catch(() => {});
    }
    return line;
  }
  return {
    write,
    error: (where, err, extra = {}) => write('error', { where, message: String(err?.message || err).slice(0, 500), ...extra }),
    recent: (kind, n = 50) => (recent[kind] || []).slice(-n).reverse(),
    counts: () => ({ ...counts }),
    flush: () => queue,
  };
}
