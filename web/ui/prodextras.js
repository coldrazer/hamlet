// The player's side of production add-ons 6 to 8: cloud saves on an optional
// account, the weekly board on the end screen, and replay links. Each needs
// the Hamlet server; on a static host they stay hidden.
import { store } from './village.js';
import { cleanName } from '../core/daily.js';
import { weeklyEntry, isoWeek } from '../core/weekly.js';

export const ACCOUNT_KEY = 'hamlet.account';

export function createExtras({ state, $, esc, toast, usd, loadGame }) {
  const has = (f) => !!state.features?.[f];
  const acct = () => store.get(ACCOUNT_KEY, null);
  const authHeader = () => { const a = acct(); return a ? { authorization: `Account ${a.id}.${a.key}` } : {}; };
  async function api(path, { method = 'GET', body, auth = true } = {}) {
    const r = await fetch(path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(auth ? authHeader() : {}) }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401 && auth) store.del(ACCOUNT_KEY); // the account was deleted elsewhere
    if (!r.ok) throw new Error(d.error || 'That didn’t work. Try again in a bit.');
    return d;
  }

  // ---------- 6: optional account with cloud saves ----------
  async function cloudSave(sim, { quiet = false } = {}) {
    if (!has('accounts') || !acct() || !sim || state.replay) return false;
    try { await api('api/account/saves', { method: 'POST', body: { save: sim.toSave() } }); if (!quiet) toast('Saved here and to your cloud saves.'); return true; }
    catch (e) { if (!quiet) toast(e.message, 'warn'); return false; }
  }
  async function openAccount() {
    const box = $('#editor');
    $('#editorTitle').textContent = 'Cloud saves';
    $('#editorActions').innerHTML = '';
    $('#editorClose').onclick = () => { box.hidden = true; };
    box.hidden = false;
    const draw = async () => {
      if (!acct()) {
        $('#editorBody').innerHTML = `<p>An optional account keeps your last three saves on this Hamlet server, so you can carry on from another device. No email and no password: this browser keeps a private key, and a short code links another device.</p>
          <div class="row"><button id="acctNew" class="primary">Make an account</button></div>
          <h3>Already have one?</h3><p class="small">On a device that's signed in, open Cloud saves and tap Link a device, then type the code here.</p>
          <div class="row"><input id="acctCode" placeholder="ABCD-1234" maxlength="9" autocomplete="off"><button id="acctLink">Link this device</button></div>`;
        $('#acctNew').onclick = async () => { try { const d = await api('api/account', { method: 'POST', auth: false }); store.set(ACCOUNT_KEY, { id: d.id, key: d.key }); toast('Account made. Your saves now go to the cloud too.'); draw(); } catch (e) { toast(e.message, 'warn'); } };
        $('#acctCode').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') $('#acctLink').click(); };
        $('#acctLink').onclick = async () => { try { const d = await api('api/account/link', { method: 'POST', body: { code: $('#acctCode').value }, auth: false }); store.set(ACCOUNT_KEY, { id: d.id, key: d.key }); toast('This device is linked.'); draw(); } catch (e) { toast(e.message, 'warn'); } };
        return;
      }
      let a;
      try { a = await api('api/account'); } catch (e) { $('#editorBody').innerHTML = `<p class="muted">${esc(e.message)}</p>`; if (!acct()) setTimeout(draw, 0); return; }
      $('#editorBody').innerHTML = `
        <div class="row"><input id="acctName" maxlength="16" placeholder="Name on the boards" value="${esc(a.name || store.get('hamlet.dailyName', ''))}"><button id="acctNameSave">Save name</button></div>
        <h3>Your saves</h3>${a.saves.length ? `<ol class="acct-saves">${a.saves.map((s) => `<li>${esc(s.label)} <span class="muted small">${esc(new Date(s.at).toLocaleString())}</span> <button data-slot="${s.slot}">Load</button></li>`).join('')}</ol>` : '<p class="muted small">None yet. Every time you save, the game goes here too.</p>'}
        ${state.sim && !state.sim.gameOver && !state.replay ? '<div class="row"><button id="acctSaveNow" class="primary">Save this game now</button></div>' : ''}
        <h3>Other devices</h3><p class="small">Signed in on ${a.devices} device${a.devices === 1 ? '' : 's'}.</p><div class="row"><button id="acctPair">Link a device</button></div><p id="acctPairCode" class="small"></p>
        <h3>Leave</h3><div class="row"><button id="acctOut">Sign out here</button><button id="acctDel">Delete account</button></div>
        <p class="muted small">Signing out removes the key from this browser; keep another device linked or you can't get back in. Deleting removes the account and its saves from the server.</p>`;
      $('#acctName').onkeydown = (e) => e.stopPropagation();
      $('#acctNameSave').onclick = async () => { const n = cleanName($('#acctName').value); if (!n) return toast('Pick a name of 2 to 16 letters.', 'warn'); try { const d = await api('api/account/name', { method: 'POST', body: { name: n } }); store.set('hamlet.dailyName', d.name); toast('Name saved.'); } catch (e) { toast(e.message, 'warn'); } };
      $('#editorBody').querySelectorAll('[data-slot]').forEach((b) => b.onclick = async () => { try { const d = await api(`api/account/saves/${b.dataset.slot}`); box.hidden = true; loadGame(d.save); } catch (e) { toast(e.message, 'warn'); } });
      if (document.querySelector('#acctSaveNow')) $('#acctSaveNow').onclick = async () => { if (await cloudSave(state.sim)) draw(); };
      $('#acctPair').onclick = async () => { try { const d = await api('api/account/pair', { method: 'POST' }); $('#acctPairCode').innerHTML = `Type <b>${esc(d.code)}</b> on the other device within ${d.expiresInMin} minutes. It works once.`; } catch (e) { toast(e.message, 'warn'); } };
      $('#acctOut').onclick = () => { store.del(ACCOUNT_KEY); toast('Signed out on this device.'); draw(); };
      $('#acctDel').onclick = async () => {
        if (!confirm('Delete your cloud saves account and every save in it? This can’t be undone.')) return;
        try { await api('api/account', { method: 'DELETE' }); store.del(ACCOUNT_KEY); toast('Account deleted.'); draw(); } catch (e) { toast(e.message, 'warn'); }
      };
    };
    await draw();
  }

  // ---------- 7: weekly board on the end screen ----------
  async function renderWeekly(sim, g) {
    const box = $('#weeklyBox');
    if (!has('weekly') || state.replay || state.spectator) { box.hidden = true; return; }
    const errand = sim.packKey || (sim.errand.custom ? 'custom' : sim.errand.id);
    const week = isoWeek();
    const list = (rows, kind) => rows.length ? `<ol class="daily-board">${rows.map((e) => `<li><b>${esc(e.name)}</b> <span>${kind === 'fast' ? `${e.minutes.toFixed(1)} min` : `${usd(e.costUsd)}${e.mode === 'demo' ? ' est.' : ''}`}</span></li>`).join('')}</ol>` : '<p class="muted small">No wins yet this week.</p>';
    box.hidden = false;
    const entry = weeklyEntry(sim, g, '');
    box.innerHTML = `<h3>This week’s board: ${esc(sim.errand.title)}</h3>
      ${g.win ? `<p class="small">Your win: <b>${entry.minutes.toFixed(1)} minutes</b> played, <b>${usd(entry.costUsd)}</b>${entry.mode === 'demo' ? ' estimated (demo game)' : ' of model calls'}.</p>
      <div class="row"><input id="weeklyName" maxlength="16" placeholder="Your name" value="${esc(store.get('hamlet.dailyName', ''))}" autocomplete="nickname"><button id="weeklyPost" class="primary">Post my win</button></div>` : '<p class="small muted">Only wins go on the weekly board. It resets every Monday (UTC).</p>'}
      <div class="weekly-boards"><div><h4>Fastest wins</h4><div id="weeklyFast"><p class="muted small">Loading…</p></div></div><div><h4>Cheapest wins</h4><div id="weeklyCheap"><p class="muted small">Loading…</p></div></div></div>
      <p class="muted small">Scores come from players’ own browsers, so treat the board as friendly rather than proof.</p>`;
    const load = async () => {
      try { const d = await api(`api/weekly?week=${encodeURIComponent(week)}&errand=${encodeURIComponent(errand)}`, { auth: false }); $('#weeklyFast').innerHTML = list(d.fast, 'fast'); $('#weeklyCheap').innerHTML = list(d.cheap, 'cheap'); }
      catch { $('#weeklyFast').innerHTML = $('#weeklyCheap').innerHTML = '<p class="muted small">The board didn’t load.</p>'; }
    };
    load();
    if (!g.win) return;
    $('#weeklyName').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') $('#weeklyPost').click(); };
    $('#weeklyPost').onclick = async () => {
      const name = cleanName($('#weeklyName').value);
      if (!name) return toast('Pick a name of 2 to 16 letters.', 'warn');
      store.set('hamlet.dailyName', name);
      $('#weeklyPost').disabled = true;
      try { const d = await api('api/weekly', { method: 'POST', body: weeklyEntry(sim, g, name), auth: false }); toast(`Posted: #${d.ranks.fast ?? '–'} fastest, #${d.ranks.cheap ?? '–'} cheapest this week.`); load(); }
      catch (e) { toast(e.message, 'warn'); $('#weeklyPost').disabled = false; }
    };
  }

  // ---------- 8: replay links ----------
  function wireReplayButton(sim) {
    const b = $('#replayLinkBtn');
    b.hidden = !has('replays') || !!state.replay || !!state.spectator;
    b.disabled = false;
    b.textContent = 'Share replay link';
    b.onclick = async () => {
      b.disabled = true;
      try {
        const d = await api('api/replay', { method: 'POST', body: { save: sim.toSave() }, auth: false });
        const url = `${location.origin || ''}${location.pathname || ''}?replay=${d.code}`;
        try { await navigator.clipboard.writeText(url); toast(`Replay link copied. It lasts ${d.expiresDays} days.`); } catch { toast(url); }
        b.textContent = 'Link copied';
      } catch (e) { toast(e.message, 'warn'); b.disabled = false; }
    };
  }
  async function readReplayLink() {
    let code = null;
    try { code = new URLSearchParams(location.search || '').get('replay'); } catch { /* no URL */ }
    if (!code) return null;
    try { const d = await api(`api/replay/${encodeURIComponent(code)}`, { auth: false }); return d.save; }
    catch (e) { toast(e.message, 'warn'); return null; }
  }

  return { openAccount, cloudSave, renderWeekly, wireReplayButton, readReplayLink, signedIn: () => !!acct() };
}
