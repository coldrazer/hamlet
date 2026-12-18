// Production add-on 2: tell the host when spend gets close to the hourly cap.
// Every alert goes to the log and the admin page. If ALERT_WEBHOOK_URL is set
// on the server, the alert is also posted there as JSON, so it can reach an
// email or chat service the host already uses. Each kind fires at most once
// an hour, and nothing about players goes in it.
export function createAlerter({ log, webhookUrl = '', fetchImpl = fetch, now = () => Date.now(), everyMs = 3600_000 } = {}) {
  const last = new Map(); // kind -> t
  const recent = [];
  let url = '';
  try { const u = new URL(webhookUrl); if (u.protocol === 'https:' || u.protocol === 'http:') url = u.href; } catch { /* not set */ }
  function fire(a) {
    const t = now();
    if (t - (last.get(a.kind) ?? -Infinity) < everyMs) return false;
    last.set(a.kind, t);
    const text = a.kind === 'capHit'
      ? `Hamlet: the hourly spend cap ($${(+a.capUsd).toFixed(2)}) was reached. Live calls wait until spend drops; players carry on in demo mode.`
      : `Hamlet: $${(+a.hourUsd).toFixed(2)} spent in the last hour, ${Math.round((a.hourUsd / a.capUsd) * 100)}% of the $${(+a.capUsd).toFixed(2)} hourly cap.`;
    const line = { t: new Date(t).toISOString(), kind: a.kind, text, hourUsd: +(+a.hourUsd || 0).toFixed(4), capUsd: +a.capUsd || 0 };
    recent.push(line); if (recent.length > 50) recent.shift();
    log?.write('alert', { kind: a.kind, hourUsd: line.hourUsd, capUsd: line.capUsd });
    if (url) {
      fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, ...line }) })
        .catch((e) => log?.error('alert', e));
    }
    return true;
  }
  return { fire, recent: (n = 20) => recent.slice(-n).reverse(), webhook: !!url };
}
