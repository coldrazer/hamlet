// The player's side of add-ons 35 to 38: error reports, anonymous play stats,
// the feedback box and save codes. Each needs the Hamlet server; on a static
// host (or offline) they stay quiet, and feedback falls back to copying.
import { store } from './village.js';
import { FLAG_CHOICES, flagPayload, flagText } from '../core/flagline.js';

export function createOps({ state, $, esc, toast }) {
  const has = (f) => !!state.features?.[f];
  const gameId = () => state.sim?.gameId || '';
  let errorsSent = 0;

  function post(path, body, { beacon = false } = {}) {
    const json = JSON.stringify(body);
    if (beacon && navigator.sendBeacon) {
      try { if (navigator.sendBeacon(path, new Blob([json], { type: 'application/json' }))) return Promise.resolve(); } catch { /* fall through */ }
    }
    return fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: json, keepalive: json.length < 60_000 });
  }

  // ---------- add-on 35: browser errors ----------
  function reportError(message, stack = '', source = '') {
    if (!has('logs') || errorsSent >= 10) return;
    errorsSent++;
    post('api/log', { message: String(message).slice(0, 300), stack: String(stack).slice(0, 1200), source: String(source).slice(0, 120), game: gameId() }).catch(() => {});
  }
  addEventListener('error', (e) => reportError(e.message, e.error?.stack, `${e.filename || ''}:${e.lineno || ''}`));
  addEventListener('unhandledrejection', (e) => reportError(e.reason?.message || e.reason, e.reason?.stack, 'promise'));

  // ---------- add-on 36: anonymous play stats ----------
  const statsOn = () => has('analytics') && state.settings.shareStats !== false && navigator.doNotTrack !== '1' && globalThis.doNotTrack !== '1';
  function event(type, extra = {}, opts) {
    const sim = state.sim;
    if (!statsOn() || !sim) return;
    const base = { type, game: sim.gameId, errand: sim.errand.custom ? 'custom' : sim.errand.id, mode: sim.useLive() ? 'live' : 'demo', day: sim.day(), clock: sim.clockText(), minutes: +((performance.now() - (sim.startedAtMs || performance.now())) / 60000).toFixed(1), phone: matchMedia('(pointer: coarse)').matches };
    post('api/event', { ...base, ...extra }, opts).catch(() => {});
  }
  addEventListener('pagehide', () => { if (state.sim && !state.sim.gameOver) event('quit', {}, { beacon: true }); });

  // ---------- add-on 37: feedback ----------
  function openFeedback() {
    const box = $('#editor');
    let rating = null;
    const sim = state.sim;
    $('#editorTitle').textContent = 'Tell us what you think';
    $('#editorBody').innerHTML = `
      <div class="row fb-rate">${[['good', 'Loved it'], ['ok', 'It’s OK'], ['bad', 'Something’s wrong']].map(([k, l]) => `<button data-r="${k}">${l}</button>`).join('')}</div>
      <label class="ed-form"><textarea id="fbText" rows="5" maxlength="1000" placeholder="What worked, what didn’t, what you’d add…"></textarea></label>
      ${sim ? `<label class="small"><input type="checkbox" id="fbCtx" checked> Include where I am in the game (day, errand, village code)</label>` : ''}
      <div class="small muted">${has('feedback') ? 'Goes to whoever runs this Hamlet server. Please leave out anything private.' : 'This copy of Hamlet has no server to send to, so the button copies your note instead.'}</div>`;
    $('#editorActions').innerHTML = `<button id="fbSend" class="primary">${has('feedback') ? 'Send' : 'Copy note'}</button>`;
    box.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => { rating = b.dataset.r; box.querySelectorAll('[data-r]').forEach((x) => x.classList.toggle('on', x === b)); });
    $('#fbSend').onclick = async () => {
      const text = $('#fbText').value.trim();
      if (!text && !rating) return toast('Pick one or write a line first.', 'warn');
      const context = sim && $('#fbCtx')?.checked ? { day: sim.day(), errand: sim.errand.title, code: state.code?.() || '', mode: sim.useLive() ? 'live' : 'demo' } : null;
      if (!has('feedback')) {
        const note = `Hamlet feedback (${rating || 'note'}): ${text}${context ? ` [Day ${context.day}, ${context.errand}, ${context.code}]` : ''}`;
        try { await navigator.clipboard.writeText(note); toast('Copied. Paste it wherever you share feedback.'); } catch { toast(note); }
        box.hidden = true;
        return;
      }
      try {
        const r = await fetch('api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: text || `(${rating})`, rating, context }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) return toast(d.error || 'That didn’t send. Try again in a bit.', 'warn');
        toast('Thanks, that’s been sent.');
        box.hidden = true;
      } catch { toast('That didn’t send. You may be offline.', 'warn'); }
    };
    $('#editorClose').onclick = () => { box.hidden = true; };
    box.hidden = false;
    setTimeout(() => $('#fbText')?.focus(), 0);
  }

  // ---------- production add-on 10: flag one villager line ----------
  function openFlag(entryId) {
    const sim = state.sim;
    const entry = sim?.routerLog.find((e) => e.id === entryId);
    if (!entry?.say) return toast('That line is no longer in the log.', 'warn');
    const box = $('#editor');
    let reason = null;
    const hasPrompt = Array.isArray(entry.req?.messages);
    $('#editorTitle').textContent = `Flag ${entry.name}’s line`;
    $('#editorBody').innerHTML = `
      <blockquote class="flag-line">“${esc(entry.say)}”</blockquote>
      <div class="small muted">${esc(String(entry.served || entry.source || '').split('/').pop())} · ${esc(entry.lane)} lane${entry.latencyMs != null ? ` · ${Math.round(entry.latencyMs)} ms` : ''}</div>
      <div class="row fb-rate">${FLAG_CHOICES.map(([k, l]) => `<button data-fr="${k}">${l}</button>`).join('')}</div>
      <label class="ed-form"><textarea id="flagNote" rows="3" maxlength="500" placeholder="Anything else? (optional)"></textarea></label>
      ${hasPrompt ? '<label class="small"><input type="checkbox" id="flagPrompt" checked> Include the prompt this line answered (it can hold what you said to this villager)</label>' : ''}
      <div class="small muted">${has('flags') ? 'Goes to whoever runs this Hamlet server, with the model that wrote it.' : 'This copy of Hamlet has no server, so the button copies the flag instead.'}</div>`;
    $('#editorActions').innerHTML = `<button id="flagSend" class="primary">${has('flags') ? 'Send flag' : 'Copy flag'}</button>`;
    box.querySelectorAll('[data-fr]').forEach((b) => b.onclick = () => { reason = b.dataset.fr; box.querySelectorAll('[data-fr]').forEach((x) => x.classList.toggle('on', x === b)); });
    $('#flagSend').onclick = async () => {
      if (!reason) return toast('Pick what’s wrong with it first.', 'warn');
      const p = flagPayload(sim, entry, { reason, note: $('#flagNote').value.trim(), includePrompt: !!$('#flagPrompt')?.checked });
      if (!has('flags')) {
        try { await navigator.clipboard.writeText(flagText(p)); toast('Copied. Paste it wherever you share feedback.'); } catch { toast(flagText(p)); }
        box.hidden = true;
        return;
      }
      try {
        const r = await post('api/flag', p);
        const d = await r.json().catch(() => ({}));
        if (!r.ok) return toast(d.error || 'That didn’t send. Try again in a bit.', 'warn');
        entry.flagged = true;
        toast('Thanks. That line has been flagged.');
        box.hidden = true;
      } catch { toast('That didn’t send. You may be offline.', 'warn'); }
    };
    $('#editorClose').onclick = () => { box.hidden = true; };
    box.hidden = false;
  }

  // ---------- add-on 38: save codes ----------
  async function saveToCode() {
    const sim = state.sim;
    if (!sim) return;
    if (!has('cloudSave')) return toast('Save codes need the Hamlet server. Your game is still saved in this browser.', 'warn');
    toast('Saving…');
    try {
      const r = await fetch('api/save', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ save: sim.toSave() }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return toast(d.error || 'The save didn’t go through.', 'warn');
      store.set('hamlet.lastCode', d.code);
      const box = $('#editor');
      $('#editorTitle').textContent = 'Your save code';
      $('#editorBody').innerHTML = `<p class="save-code"><b>${esc(d.code)}</b></p><p class="small muted">Type this on the start screen of any phone or computer that opens this Hamlet to pick up where you are. Anyone with the code can load the game, and it lasts ${d.expiresDays} days. No account needed.</p>`;
      $('#editorActions').innerHTML = '<button id="scCopy" class="primary">Copy code</button>';
      $('#scCopy').onclick = async () => { try { await navigator.clipboard.writeText(d.code); toast('Code copied.'); } catch { toast(d.code); } };
      $('#editorClose').onclick = () => { box.hidden = true; };
      box.hidden = false;
    } catch { toast('The save didn’t go through. You may be offline.', 'warn'); }
  }
  async function loadFromCode(code) {
    code = String(code || '').trim().toLowerCase().replace(/\s+/g, '-');
    if (!/^[a-z]+-[a-z]+-[a-z]+-[a-z]+-\d{2}$/.test(code)) { toast('Save codes look like oak-river-lamp-wren-42.', 'warn'); return null; }
    if (!has('cloudSave')) { toast('Save codes need the Hamlet server.', 'warn'); return null; }
    try {
      const r = await fetch('api/save/' + encodeURIComponent(code));
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.error || 'No save with that code.', 'warn'); return null; }
      return d.save;
    } catch { toast('Couldn’t reach the server.', 'warn'); return null; }
  }

  return { event, openFeedback, openFlag, saveToCode, loadFromCode, reportError, statsOn };
}
