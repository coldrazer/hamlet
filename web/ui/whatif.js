// What-if replay: ask the other lane the same question and show both answers.
export function createWhatIf({ $, esc, usd, ms, intentLabel, getSim }) {
  const box = $('#whatIf');
  let wasPaused = false;
  let current = null;

  function close() {
    box.hidden = true;
    const sim = getSim();
    if (sim && !wasPaused) sim.paused = false;
    current = null;
  }

  function side(title, lane, model, latency, cost, say, action, note) {
    return `<div class="wi-side ${lane}"><div class="wi-title"><span class="lane ${lane}"></span> ${esc(title)}</div>
      <div class="wi-model">${esc(model)} · ${ms(latency)} · ${usd(cost)}${note ? ` · ${esc(note)}` : ''}</div>
      <blockquote>${esc(say || '(nothing said)')}</blockquote>${action && action !== 'none' ? `<div class="small muted">Action: ${esc(action)}</div>` : ''}</div>`;
  }

  async function ask() {
    const sim = getSim();
    const e = current;
    const other = e.lane === 'fast' ? 'strong' : 'fast';
    const out = $('#wiOther');
    out.innerHTML = `<div class="wi-side ${other}"><div class="wi-title"><span class="lane ${other} busy"></span> Asking the ${other} lane…</div></div>`;
    $('#wiAgain').disabled = true;
    const r = await sim.whatIf(e.id, other);
    if (current !== e) return;
    $('#wiAgain').disabled = false;
    if (!r.ok) { out.innerHTML = `<p class="muted">${esc(r.why)}</p>`; return; }
    out.innerHTML = side(`What the ${other} lane says`, other, r.model, r.latencyMs, r.cost, r.say, r.action, r.simulated ? 'simulated' : 'live');
    const faster = r.latencyMs < e.latencyMs ? `${other} was ${(e.latencyMs / Math.max(1, r.latencyMs)).toFixed(1)}× faster` : `${e.lane} was ${(r.latencyMs / Math.max(1, e.latencyMs)).toFixed(1)}× faster`;
    const pricier = r.cost > e.cost ? `${other} cost ${(r.cost / Math.max(1e-9, e.cost)).toFixed(1)}× more` : `${other} cost ${(e.cost / Math.max(1e-9, r.cost)).toFixed(1)}× less`;
    $('#wiVerdict').textContent = `${faster}; ${pricier}. The village keeps the original answer; the replay is only for you.`;
  }

  function open(entryId) {
    const sim = getSim();
    if (!sim) return;
    const e = sim.routerLog.find((x) => x.id === entryId);
    if (!e || !e.done) return;
    if (box.hidden) wasPaused = sim.paused; // opening over an open replay keeps the first answer
    current = e;
    sim.paused = true;
    $('#wiHead').innerHTML = `<b>${esc(e.name)}</b>, ${esc(intentLabel[e.intent] || e.intent)} at ${esc(e.at)} · score ${e.score.toFixed(2)} vs bar ${e.threshold.toFixed(2)}`;
    $('#wiOrig').innerHTML = side(`What happened (${e.lane} lane)`, e.lane, String(e.served || e.model || '').split('/').pop(), e.latencyMs, e.cost, e.say, e.action, e.replacementReason ? 'simulated · ' + e.replacementReason : e.source || (e.simulated ? 'simulated' : 'live'));
    $('#wiVerdict').textContent = '';
    box.hidden = false;
    ask();
  }

  $('#wiAgain').onclick = () => { if (current) ask(); };
  $('#wiClose').onclick = close;
  box.addEventListener('click', (ev) => { if (ev.target === box) close(); });
  return { open, close, isOpen: () => !box.hidden };
}
