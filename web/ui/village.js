// Village and Journal tabs, the relationship web, and the start-screen
// editors for villagers and player-made errands.
import { GROUPS, groupOf, groupReputation, WEATHER, ENDINGS, RENAMABLE, cleanCastEdits, cleanScenario, exportScenario, importScenario } from '../core/village.js';
import { CAST } from '../core/villagers.js';

export const store = {
  get(key, fallback = null) {
    try { const s = globalThis.localStorage?.getItem(key); return s ? JSON.parse(s) : fallback; } catch { return fallback; }
  },
  set(key, val) {
    try { globalThis.localStorage?.setItem(key, JSON.stringify(val)); return true; } catch { return false; }
  },
  del(key) { try { globalThis.localStorage?.removeItem(key); } catch { /* private mode */ } },
};

// ---------- relationship web (add-on 2) ----------
const GROUP_ORDER = Object.keys(GROUPS);
let webNodes = [];

export function drawWeb(canvas, sim, selectedId) {
  const w = canvas.clientWidth || 320;
  const h = Math.round(w * 0.9);
  const dpr = globalThis.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); canvas.style.height = h + 'px'; }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const vs = sim.villagers.filter((v) => !v.visitor).sort((a, b) => GROUP_ORDER.indexOf(groupOf(a)) - GROUP_ORDER.indexOf(groupOf(b)));
  const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 26;
  webNodes = vs.map((v, i) => { const a = -Math.PI / 2 + (i / vs.length) * Math.PI * 2; return { v, x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R }; });
  const at = Object.fromEntries(webNodes.map((n) => [n.v.id, n]));
  const sel = selectedId && at[selectedId] ? selectedId : null;
  // Pairs: how the two feel about each other, on average.
  for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) {
    const a = vs[i], b = vs[j];
    const o = (sim.opinion(a, b) + sim.opinion(b, a)) / 2;
    const involved = sel && (a.id === sel || b.id === sel);
    if (Math.abs(o) < (involved ? 12 : 28)) continue;
    const k = Math.min(1, Math.abs(o) / 70);
    g.strokeStyle = o > 0 ? `rgba(120,200,120,${(sel && !involved ? 0.08 : 0.25 + 0.6 * k).toFixed(2)})` : `rgba(230,90,80,${(sel && !involved ? 0.08 : 0.3 + 0.6 * k).toFixed(2)})`;
    g.lineWidth = 0.6 + 2.2 * k;
    g.beginPath(); g.moveTo(at[a.id].x, at[a.id].y); g.quadraticCurveTo(cx, cy, at[b.id].x, at[b.id].y); g.stroke();
  }
  // The stranger in the middle: how each villager feels about you.
  for (const n of webNodes) {
    const o = sim.opinion(n.v, sim.player);
    if (Math.abs(o) < 15 && n.v.id !== sel) continue;
    g.setLineDash([3, 3]);
    g.strokeStyle = o >= 0 ? 'rgba(240,180,90,0.7)' : 'rgba(230,90,80,0.7)';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(n.x, n.y); g.stroke();
    g.setLineDash([]);
  }
  g.fillStyle = '#f0b45a'; g.beginPath(); g.arc(cx, cy, 6, 0, 7); g.fill();
  g.font = '11px ui-rounded, system-ui, sans-serif'; g.textAlign = 'center';
  g.fillStyle = '#f1e6d2'; g.fillText('you', cx, cy + 18);
  for (const n of webNodes) {
    g.fillStyle = n.v.color; g.strokeStyle = n.v.id === sel ? '#f0b45a' : '#17140f'; g.lineWidth = n.v.id === sel ? 3 : 1.5;
    g.beginPath(); g.arc(n.x, n.y, 7, 0, 7); g.fill(); g.stroke();
    g.fillStyle = n.v.id === sel ? '#f0b45a' : '#cbbfa8';
    const below = n.y > cy;
    g.fillText(n.v.first, n.x, n.y + (below ? 19 : -11));
  }
}
export function hitWeb(canvas, clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  const x = clientX - r.left, y = clientY - r.top;
  let best = null, bd = 16;
  for (const n of webNodes) { const d = Math.hypot(n.x - x, n.y - y); if (d < bd) { bd = d; best = n.v; } }
  return best;
}

// ---------- Village tab (add-ons 2, 6, 8, 10) ----------
export function villageTabHtml(sim, { esc }) {
  const w = WEATHER[sim.weather] || WEATHER.sun;
  const groups = Object.values(groupReputation(sim));
  const bar = (n) => `<div class="gbar"><i style="left:${n < 0 ? 50 + n / 2 : 50}%;width:${Math.abs(n) / 2}%;background:${n < 0 ? 'var(--bad)' : 'var(--good)'}"></i></div>`;
  const found = store.get('hamlet.endings', {});
  return `
    <div class="small"><b>Weather:</b> ${esc(w.label)}. <span class="muted">${esc(w.line)}</span></div>
    <h3>How each part of the village sees you</h3>
    ${groups.map((g) => `<div class="grow" title="${esc(g.members.join(', '))}"><span>${esc(g.label)}</span>${bar(g.avg)}<b>${g.avg > 0 ? '+' : ''}${g.avg}</b></div>`).join('')}
    <h3 class="row-h">Who likes whom <button id="webBigBtn" class="small">Bigger view</button></h3>
    <canvas id="webCanvas" aria-label="Relationship web: green lines are friends, red lines are bad blood, dashed lines are how villagers feel about you"></canvas>
    <div class="small muted">Green is friendship, red is bad blood, thicker is stronger. Dashed lines run to you. Tap a name to pick that villager.</div>
    <h3>Endings found</h3>
    <div class="chips">${Object.entries(ENDINGS).map(([id, e]) => `<span class="chip ${found[id] ? 'on' : ''}" title="${esc(found[id] ? e.line : 'Not found yet')}">${esc(found[id] ? e.title : '?')}</span>`).join('')}</div>`;
}

// ---------- Journal tab (add-on 11) ----------
// Open favours stay on top; done and missed ones fold away under a count.
export function favoursHtml(quests, label, esc) {
  const row = (q) => `<div class="small q-${q.status}"><span class="tag">${label[q.status]}</span> ${esc(q.text)}</div>`;
  const open = quests.filter((q) => q.status === 'open'), past = quests.filter((q) => q.status !== 'open');
  return (open.length ? open.map(row).join('') : '<div class="small muted">Nothing open right now.</div>') +
    (past.length ? `<details class="past"><summary class="small muted">Done and missed (${past.length})</summary>${past.map(row).join('')}</details>` : '');
}
export function journalHtml(sim, { esc }) {
  const known = [...sim.player.rumors].map((id) => sim.rumors.get(id)).filter((r) => r && r.source !== 'player');
  const clues = known.filter((r) => r.topic === 'theft');
  const news = known.filter((r) => r.topic !== 'theft');
  const quests = sim.quests.slice().reverse();
  const label = { open: 'to do', done: 'done', lapsed: 'too late' };
  const tone = { praise: 'praised', smear: 'ran down', blame: 'blamed for the chapel box' };
  return `
    <h3 style="margin-top:0">Favours</h3>
    ${quests.length ? favoursHtml(quests, label, esc) : '<div class="small muted">No one has asked you for anything yet. Chat with people.</div>'}
    ${sim.theft ? `<h3>Clues about the chapel box</h3>${clues.length ? clues.map((r) => `<div class="small">“${esc(r.claim)}” <span class="muted">from ${esc(sim.byId[r.source]?.first || 'someone')}</span></div>`).join('') : '<div class="small muted">Nothing yet. Ask around, and ask early risers.</div>'}` : ''}
    <h3>News you’ve heard</h3>
    ${news.length ? news.slice(-12).reverse().map((r) => `<div class="small">“${esc(r.claim)}”</div>`).join('') : '<div class="small muted">Nothing yet.</div>'}
    <h3>What you’ve told people</h3>
    ${sim.playerClaims.length ? sim.playerClaims.map((c) => `<div class="small">You ${tone[c.tone]} ${esc(sim.byId[c.about]?.first || '?')} to ${c.listeners.map((id) => esc(sim.byId[id]?.first || id)).join(', ')}</div>`).join('') : '<div class="small muted">Nothing made up so far.</div>'}
    ${sim.liesCaught ? `<div class="small" style="color:var(--bad)">Caught in a lie ${sim.liesCaught} time${sim.liesCaught > 1 ? 's' : ''}.</div>` : ''}
    ${sim.nightLog.length ? `<h3>By night</h3>${sim.nightLog.map((n) => `<div class="small">Day ${n.day}: ${esc(n.text)}</div>`).join('')}` : ''}
    <h3>Your notes</h3>
    <textarea id="journalNotes" rows="4" maxlength="2000" placeholder="Hunches, names, who to talk to next…">${esc(sim.notes || '')}</textarea>`;
}

// ---------- editors (add-ons 14, 15) ----------
const TRAITS = ['greed', 'gossip', 'temper', 'piety', 'kindness', 'suspicion'];
const castIds = CAST.map((c) => c.id);

export function openCastEditor({ $, esc, toast }) {
  const edits = store.get('hamlet.cast', {});
  let cur = CAST[0].id;
  const box = $('#editor');
  const form = () => {
    const base = CAST.find((c) => c.id === cur);
    const e = edits[cur] || {};
    const val = (k) => e[k] ?? base[k];
    const tr = { ...base.traits, ...(e.traits || {}) };
    return `
      <div class="ed-grid">
        <select id="edWho" size="10">${CAST.map((c) => `<option value="${c.id}" ${c.id === cur ? 'selected' : ''}>${esc(edits[c.id]?.name || c.name)}${edits[c.id] ? ' •' : ''}</option>`).join('')}</select>
        <div class="ed-form">
          <label>Name <input id="edName" maxlength="30" value="${esc(val('name'))}" ${RENAMABLE.includes(cur) ? '' : 'disabled title="The story names this villager, so the name stays"'}></label>
          <label>Role <input id="edRole" maxlength="40" value="${esc(val('role'))}"></label>
          <label>Voice <input id="edVoice" maxlength="120" value="${esc(val('voice'))}"></label>
          <label>Colour <input id="edColor" type="color" value="${esc(val('color'))}"></label>
          ${TRAITS.map((t) => `<label class="trait">${t} <input type="range" min="0" max="1" step="0.05" data-trait="${t}" value="${tr[t]}"><span>${(+tr[t]).toFixed(2)}</span></label>`).join('')}
          <div class="small muted">${RENAMABLE.includes(cur) ? 'Changes apply to your next game. The model sees the new role and voice.' : 'The story mentions this villager by name, so only the role, voice, colour and traits can change.'}</div>
        </div>
      </div>`;
  };
  const read = () => {
    const base = CAST.find((c) => c.id === cur);
    const e = {};
    const name = $('#edName').value.trim();
    if (RENAMABLE.includes(cur) && name && name !== base.name) e.name = name;
    for (const [k, id] of [['role', '#edRole'], ['voice', '#edVoice'], ['color', '#edColor']]) { const v = $(id).value.trim(); if (v && v !== base[k]) e[k] = v; }
    const traits = {};
    box.querySelectorAll('[data-trait]').forEach((r) => { if (+r.value !== base.traits[r.dataset.trait]) traits[r.dataset.trait] = +r.value; });
    if (Object.keys(traits).length) e.traits = traits;
    const clean = cleanCastEdits({ [cur]: e })[cur];
    if (clean) edits[cur] = clean; else delete edits[cur];
  };
  const render = () => {
    $('#editorBody').innerHTML = form();
    $('#edWho').onchange = () => { read(); cur = $('#edWho').value; render(); };
    box.querySelectorAll('[data-trait]').forEach((r) => r.oninput = () => { r.nextElementSibling.textContent = (+r.value).toFixed(2); });
  };
  $('#editorTitle').textContent = 'Edit the villagers';
  $('#editorActions').innerHTML = '<button id="edReset">Reset everyone</button><button id="edSave" class="primary">Save</button>';
  render();
  $('#edReset').onclick = () => { for (const k of Object.keys(edits)) delete edits[k]; store.del('hamlet.cast'); render(); toast('Villagers reset to the originals.'); };
  $('#edSave').onclick = () => { read(); store.set('hamlet.cast', edits); box.hidden = true; toast(Object.keys(edits).length ? `Saved changes to ${Object.keys(edits).length} villager${Object.keys(edits).length > 1 ? 's' : ''}. They apply to your next game.` : 'No changes.'); };
  $('#editorClose').onclick = () => { box.hidden = true; };
  box.hidden = false;
}

export function openScenarioEditor({ $, esc, toast, onSaved }) {
  const sc = store.get('hamlet.scenario', null) || { type: 'yesno', title: '', blurb: '', motion: '', mine: 'yes', candidates: ['wren', 'liesel'], rumors: [] };
  const box = $('#editor');
  const opt = (id, sel) => `<option value="${id}" ${id === sel ? 'selected' : ''}>${esc(CAST.find((c) => c.id === id)?.name || id)}</option>`;
  const people = (sel, blank) => (blank ? `<option value="">${blank}</option>` : '') + CAST.map((c) => opt(c.id, sel)).join('');
  const render = () => {
    const r = sc.rumors || [];
    $('#editorBody').innerHTML = `
      <div class="ed-form">
        <label>Title <input id="scTitle" maxlength="40" value="${esc(sc.title)}" placeholder="Fix the bridge"></label>
        <label>What you’re trying to do <input id="scBlurb" maxlength="240" value="${esc(sc.blurb)}" placeholder="The bridge rail is rotten. Get the village to pay Bram to rebuild it."></label>
        <label>The question at the meeting <input id="scMotion" maxlength="160" value="${esc(sc.motion)}" placeholder="Should the village pay Bram to rebuild the bridge rail?"></label>
        <label>Kind of vote <select id="scType"><option value="yesno" ${sc.type === 'yesno' ? 'selected' : ''}>Yes or no</option><option value="choose" ${sc.type === 'choose' ? 'selected' : ''}>Choose a person</option><option value="thief" ${sc.type === 'thief' ? 'selected' : ''}>Name the chapel box thief</option></select></label>
        ${sc.type === 'yesno' ? `<label>Your side <select id="scMine"><option value="yes" ${sc.mine !== 'no' ? 'selected' : ''}>Yes</option><option value="no" ${sc.mine === 'no' ? 'selected' : ''}>No</option></select></label>` : ''}
        ${sc.type === 'choose' ? [0, 1, 2].map((i) => `<label>Candidate ${i + 1} <select data-cand="${i}">${people(sc.candidates?.[i], i === 2 ? '(none)' : '')}</select></label>`).join('') + `<label>Your candidate <select id="scMine">${(sc.candidates || []).filter(Boolean).map((id) => opt(id, sc.mine)).join('')}</select></label>` : ''}
        <label>Chapel box thief <select id="scThief"><option value="">Random</option>${['rook', 'elric', 'liesel', 'nils', 'juniper'].map((id) => opt(id, sc.culprit)).join('')}</select></label>
        <h3>Gossip already going round (up to 3)</h3>
        ${[0, 1, 2].map((i) => `<div class="row"><select data-rabout="${i}">${people(r[i]?.about, '(nobody in particular)')}</select><input data-rclaim="${i}" maxlength="120" value="${esc(r[i]?.claim || '')}" placeholder="What people are saying"><input data-rknow="${i}" type="number" min="1" max="8" value="${r[i]?.knowers || 3}" title="How many have heard it"></div>`).join('')}
        <h3>Share it</h3>
        <div class="row"><input id="scCode" placeholder="Paste a code that starts HAMS1." autocomplete="off"><button id="scImport">Import</button><button id="scExport">Copy code</button></div>
      </div>`;
    $('#scType').onchange = () => { read(); sc.type = $('#scType').value; render(); };
    box.querySelectorAll('[data-cand]').forEach((s) => s.onchange = () => { read(); render(); });
    $('#scExport').onclick = async () => {
      read();
      const clean = cleanScenario(sc, castIds);
      if (!clean) return toast('Pick at least two different candidates first.', 'warn');
      const code = exportScenario(clean);
      $('#scCode').value = code;
      try { await navigator.clipboard.writeText(code); toast('Code copied. Anyone can paste it here to play your errand.'); } catch { toast('Copy the code from the box.'); }
    };
    $('#scImport').onclick = () => {
      const got = importScenario($('#scCode').value, castIds);
      if (!got) return toast('That code didn’t work. It should start with HAMS1.', 'warn');
      Object.assign(sc, { candidates: ['wren', 'liesel'], rumors: [] }, got);
      render();
      toast(`Imported “${got.title}”.`);
    };
  };
  const read = () => {
    sc.title = $('#scTitle').value; sc.blurb = $('#scBlurb').value; sc.motion = $('#scMotion').value;
    if (document.querySelector('#scMine')) sc.mine = $('#scMine').value;
    if (sc.type === 'choose') sc.candidates = [0, 1, 2].map((i) => box.querySelector(`[data-cand="${i}"]`)?.value).filter(Boolean);
    sc.culprit = $('#scThief').value || undefined;
    sc.rumors = [0, 1, 2].map((i) => ({ about: box.querySelector(`[data-rabout="${i}"]`).value || null, claim: box.querySelector(`[data-rclaim="${i}"]`).value, knowers: +box.querySelector(`[data-rknow="${i}"]`).value })).filter((x) => x.claim.trim());
  };
  $('#editorTitle').textContent = 'Make your own errand';
  $('#editorActions').innerHTML = '<button id="scDelete">Remove it</button><button id="scSave" class="primary">Save errand</button>';
  render();
  $('#scDelete').onclick = () => { store.del('hamlet.scenario'); box.hidden = true; onSaved?.(null); toast('Your errand was removed.'); };
  $('#scSave').onclick = () => {
    read();
    const clean = cleanScenario(sc, castIds);
    if (!clean) return toast('Pick at least two different candidates.', 'warn');
    store.set('hamlet.scenario', clean);
    box.hidden = true;
    onSaved?.(clean);
    toast(`Saved “${clean.title}”. Pick it from the errands.`);
  };
  $('#editorClose').onclick = () => { box.hidden = true; };
  box.hidden = false;
}
