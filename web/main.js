// Hamlet in the browser: drawing, input and panels around the Sim.
import { Sim } from './core/sim.js';
import { W, H, TILE, T, BUILDINGS, PROPS, idx, DISTRICTS, SIGNPOSTS, decorFor, mapPlaces } from './core/world.js';
import { mapPins, drawTownMap, hitMap, edgeMarker, walkTargetOf, PIN_KINDS, boardNotes, voteDots, VOTE_COLORS, NO_VOTE } from './ui/townmap.js';
import { ERRANDS, projectTally, errandOptions } from './core/errands.js';
import { LiveProvider } from './core/providers.js';
import { DEFAULT_SETTINGS, DEMO_SEED } from './core/config.js';
import { createOps } from './ui/ops.js';
import { opinionWord, topSuspect } from './core/mind.js';
import { hashStr, makeRng } from './core/rng.js';
import { drawTimeline, hitTimeline } from './ui/timeline.js';
import { createWhatIf } from './ui/whatif.js';
import { wireRecap } from './ui/recap.js';
import { wireStick, wireInstall } from './ui/touch.js';
import { nexusReport, reportHtml, reasonCounts, downloadJson } from './ui/nexus.js';
import { store, drawWeb, hitWeb, villageTabHtml, journalHtml, openCastEditor, openScenarioEditor } from './ui/village.js';
import { bubbleRank, placeBoxes } from './ui/bubbles.js';
import { WEATHER, ENDINGS, dailyRound, hhmm, questFor, scenarioCode, parseScenarioCode } from './core/village.js';
import { scheduledPlace } from './core/villagers.js';
import { spriteCanvas, tileRects, buildingRects, treeRects, windowSpots, paintRects, facing, decorRects, decorGlow, SPRITE_W, SPRITE_H } from './ui/sprites.js';
import { portraitCanvas, expressionFor, EXPRESSION_WORD } from './ui/portraits.js';
import { createVoices, createSound, createListener, canListen, shouldSpeak, partOfDay } from './ui/audio.js';
import { loadPrefs, savePrefs, nextSpeed, pickPrefs, PREFS } from './core/prefs.js';
import { colors, setPalette, describeScene, keyAction, KEY_HELP, selectionOrder, TABS } from './ui/access.js';
import { createTutorial } from './ui/tutorial.js';
import { dailySpec, dailyScore, utcDate, cleanName, addLocal } from './core/daily.js';
import { readWatchParams, pickFocus, focusPoint, overlayData } from './ui/spectator.js';
import { t, applyStatic } from './core/i18n.js';
import { createAutosave, pickResume } from './core/recover.js';
import { createExtras } from './ui/prodextras.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const usd = (x) => (x < 0.01 ? '$' + x.toFixed(4) : '$' + x.toFixed(3));
const tps = (x) => (x ? Math.round(x) + ' tok/s' : '-');
const ms = (x) => (x >= 1000 ? (x / 1000).toFixed(1) + 's' : Math.round(x) + 'ms');
// Add-on 50: the player's language for the page.
const tr = (key, vars) => t(key, state.settings.lang || 'en', vars);
const INTENT_LABEL = { reflect: 'thinking about you', muse: 'thinking', small_talk: 'small talk', gossip: 'gossip', trade: 'trading', react_player: 'answering you', confront: 'confronting', plot: 'plot turn', vote: 'voting' };

const state = {
  sim: null,
  live: false,
  serverCaps: null,
  settings: { ...DEFAULT_SETTINGS, ...loadPrefs(store, { reducedMotionQuery: matchMedia('(prefers-reduced-motion: reduce)').matches }) },
  errand: 'watch',
  selected: null,
  tab: 'models',
  zoom: 'follow',
  keys: new Set(),
  sessionId: Math.random().toString(36).slice(2, 12),
  flashes: new Map(), // villager id -> { lane, until, latency }
  lastPanel: 0,
  faces: new Map(), // person id -> { dir, x, y } for sprite facing
};

// Add-ons 18-20: sound and voices. Nothing plays until the first tap.
const sound = createSound({ getVolumes: () => ({ music: +state.settings.music || 0, sfx: +state.settings.sfx || 0 }) });
const voices = createVoices({ getMode: () => state.settings.voices || 'off', getLang: () => (state.settings.lang === 'es' && state.sim?.useLive() ? 'es' : 'en') });
const unlockAudio = () => sound.unlock();
for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, unlockAudio, { passive: true });
let lastBlip = 0;

let town3d = null; // the 3D view in use this frame (null in pixel art), see setLook()
const looks3d = {}; // art -> { state: 'loading'|'ready'|'failed', view }

// Add-ons 43 and 44: apply the player's look settings to the page.
function applyLook() {
  const st = state.settings;
  const root = document.documentElement;
  root.style.setProperty('--fs', `${14 * (st.textSize || 1)}px`);
  const pal = setPalette(st.colors);
  for (const k of ['fast', 'strong', 'good', 'bad', 'warn']) root.style.setProperty(`--${k}`, pal[k]);
  document.body.classList.toggle('reduced', !!st.reducedMotion);
  document.body.classList.toggle('contrast', st.colors === 'contrast');
  applyStatic(document, st.lang || 'en');
  setLook();
}

// Add-on 44: a quiet line for screen readers, and the last thing said near you.
let lastHeard = '', lastSr = 0;
function announce(text, force = false) {
  const el = $('#sr');
  if (!el || (!force && performance.now() - lastSr < 1500)) return;
  lastSr = performance.now();
  el.textContent = text;
}

// ---------- boot ----------
async function boot() {
  try {
    const ctl = new AbortController();
    setTimeout(() => ctl.abort(), 1500);
    const r = await fetch('api/config', { signal: ctl.signal });
    if (r.ok) {
      const cfg = await r.json();
      state.live = !!cfg.live;
      state.serverCaps = cfg.caps;
      state.serverModels = cfg.models;
      state.features = cfg.features || null;
    }
  } catch { /* static host: demo only */ }
  applyLook();
  state.ops = createOps({ state, $, esc, toast });
  state.tutorial = createTutorial({ $, store, getLang: () => state.settings.lang || 'en', onChange: (step) => announce(step === 'done' ? 'Tutorial finished.' : `Tutorial: ${$('#tutText').textContent}`, true) });
  $('#feedbackBtn').onclick = () => state.ops.openFeedback();
  // Production add-on 5: a rolling copy of the game survives a refresh, a
  // dropped connection or a server restart.
  state.recovery = createAutosave({ store, getSim: () => state.sim, getSessionId: () => state.sessionId, skip: () => !!state.spectator });
  setInterval(() => state.recovery.tick(), 5000);
  addEventListener('pagehide', () => state.recovery.flush());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') state.recovery.flush(); });
  addEventListener('offline', () => { if (state.sim && !state.sim.gameOver) toast('Connection lost. Your game is kept, and villagers use simulated replies until it’s back.', 'warn'); });
  addEventListener('online', () => { if (state.sim && !state.sim.gameOver) toast('Back online.'); });
  state.code = () => state.sim ? scenarioCode({ seed: state.sim.seed, errand: state.sim.errand.custom ? 'custom' : state.sim.errand.id, effort: state.sim.settings.effort }) || '' : '';
  state.extras = createExtras({ state, $, esc, toast, usd, loadGame });
  // Production add-on 9: errands from content packs on the server.
  state.packErrands = {};
  if (state.features?.packs) {
    try {
      const r = await fetch('api/packs');
      if (r.ok) for (const pk of (await r.json()).packs || []) for (const e of pk.errands) state.packErrands[e.key] = { ...e, cast: pk.cast, pack: pk.title };
    } catch { /* no packs */ }
  }
  $('#accountBtn').hidden = !state.features?.accounts;
  $('#accountBtn').onclick = () => state.extras.openAccount();
  buildStart();
  readPlayCode();
  wireInput();
  state.whatIf = createWhatIf({ $, esc, usd, ms, intentLabel: INTENT_LABEL, getSim: () => state.sim });
  const openWhatIf = state.whatIf.open;
  state.whatIf.open = (id) => { state.tutorial.note('whatif'); return openWhatIf(id); };
  state.recap = wireRecap({ $, toast, getSim: () => state.sim });
  wireStick({ $, state });
  wireInstall({ $, toast });
  // Add-on 48: ?watch=1 plays by itself for a stream.
  try { state.spectator = readWatchParams(location.search || ''); } catch { state.spectator = null; }
  if (state.spectator) startSpectator();
  // Production add-on 8: ?replay=CODE opens a finished game.
  else { const rs = await state.extras.readReplayLink(); if (rs) openReplay(rs); }
  requestAnimationFrame(loop);
}

function openReplay(save) {
  try {
    const sim = Sim.fromSave(save, { provider: null, settings: { ...pickPrefs(state.settings), provider: 'demo', voices: 'off' } });
    if (!sim.gameOver) throw new Error('that game hadn’t finished');
    state.replay = true;
    begin(sim, { loaded: true });
    showEnd(sim.gameOver);
  } catch (err) { state.replay = false; toast(`That replay couldn’t be opened: ${err.message}`, 'warn'); }
}

function startSpectator() {
  const w = state.spectator;
  document.body.classList.add('spectator');
  document.body.classList.toggle('chroma', !!w.chroma);
  const errands = ['watch', 'peacemaker', 'kingmaker', 'schemer'];
  const seed = w.seed || 1 + Math.floor(Math.random() * 99999);
  // Spectator games always run in demo mode, so a stream left running never spends money.
  const settings = { ...state.settings, provider: 'demo', voices: 'off' };
  const sim = new Sim({ seed, errand: w.errand || errands[seed % errands.length], settings });
  state.zoom = 'follow';
  state.focus = null;
  begin(sim);
  $('#overlay').hidden = false;
}

// Faceted emblems for the four errands and the scenario editor.
const ERRAND_ART = {
  peacemaker: '<path fill="#8cc887" d="M17 32 6 26 3 15l11 6zm5-6 3-13 11-5-2 12zM17 19 9 10l2-9 9 9z"/><path fill="#487f5f" d="M17 32 3 15l11 6zm5-6L36 8l-2 12zM17 19 11 1l9 9z"/><path stroke="#d5e8a0" stroke-width="2" d="M18 38 26 6m-6 23-8-6m10-2 7-6"/>',
  kingmaker: '<path fill="#ffcf62" d="M6 29 2 9l10 8 8-13 8 13 10-8-4 20z"/><path fill="#d48139" d="m2 9 10 8 8 10zm18 18 8-10L38 9zM6 29h28v5H6z"/><path fill="#fff2af" d="m12 17 8-13v23zM6 29h28v2H6z"/><path fill="#b54536" d="m20 14 4 5-4 5-4-5z"/>',
  schemer: '<path fill="#b99bda" fill-rule="evenodd" d="M2 8 20 14 38 8 33 26 25 30 20 26 15 30 7 26zM8 16l4 6 5 1-3-5zm24 0-4 6-5 1 3-5z"/><path fill="#81669d" d="m2 8 6 8 9 7-2 7-8-4zm36 0-6 8-9 7 2 7 8-4z"/><path fill="#e8ceff" d="m2 8 18 6 18-6-18 11z"/>',
  watch: '<path fill="#92cce2" d="M4 8 20 2 36 8 33 26 20 37 7 26z"/><path fill="#5286a5" d="M20 2 36 8 33 26 20 37z"/><path fill="#24516a" d="m8 11 12-5 12 5-3 13-9 8-9-8z"/><path fill="#ffdc77" d="m20 9 3 7 6 2-6 3-3 7-3-7-6-3 6-2z"/><path fill="#fff8cf" d="m20 9 3 7 6 2h-9z"/>',
  custom: '<path fill="#f7d693" d="M5 4h30v28L5 36z"/><path fill="#99704c" d="M9 10h20v3H9zm0 6h17v3H9zm0 6h11v3H9z"/>',
};

function showStart(visible) {
  $('#startScreen').hidden = !visible;
  $('#hud').inert = $('#layout').inert = visible;
}

function buildStart() {
  showStart(true);
  const cards = $('#errandCards');
  cards.innerHTML = '';
  const custom = store.get('hamlet.scenario', null);
  const list = Object.values(ERRANDS);
  if (custom) list.push({ id: 'custom', title: `Yours: ${custom.title}`, blurb: custom.blurb || custom.motion });
  for (const [key, pe] of Object.entries(state.packErrands || {})) list.push({ id: key, title: pe.scenario.title, blurb: `${pe.pack}: ${pe.scenario.blurb || pe.scenario.motion}`, art: 'custom' });
  if (state.errand === 'custom' && !custom) state.errand = 'watch';
  if (String(state.errand).startsWith('pack:') && !state.packErrands?.[state.errand]) state.errand = 'watch';
  function choose(e) {
    state.errand = e.id;
    $('#errandBlurb').textContent = e.blurb;
    for (const card of cards.children) card.setAttribute('aria-pressed', String(card.dataset.id === e.id));
  }
  for (const e of list) {
    const b = document.createElement('button');
    b.dataset.id = e.id;
    b.innerHTML = `<svg aria-hidden="true" viewBox="0 0 40 40">${ERRAND_ART[e.art || e.id]}</svg><b>${esc(e.title)}</b>`;
    b.onclick = () => choose(e);
    cards.appendChild(b);
  }
  choose(list.find(e => e.id === state.errand));
  const sel = $('#startProvider');
  const live = state.live && sel.value !== 'demo';
  sel.innerHTML = '<option value="demo">Demo</option>' + (state.live ? '<option value="live">Live</option>' : '');
  sel.value = live ? 'live' : 'demo';
  const routing = $('#startRouting');
  const note = () => {
    const description = {
      auto: '',
      economy: 'Nemotron for small talk. Auto for big decisions and fallback. ',
      mixed: '12 Nemotron, 5 GLM, 3 DeepSeek. Auto for big decisions and fallback. ',
    };
    $('#modeNote').textContent = description[routing.value] + (sel.value === 'live'
      ? `$${state.serverCaps?.sessionUsd ?? 2} session limit. Replies switch to demo at the limit.`
      : 'Villagers reply locally. No API calls or charges.');
  };
  routing.onchange = sel.onchange = note;
  note();
  $('#startBtn').onclick = () => { state.daily = null; startGame(); };
  // Add-on 47: the same village for everyone today.
  const spec = dailySpec(utcDate());
  $('#dailyDate').textContent = spec.date;
  $('#dailyBtn').onclick = () => { state.daily = dailySpec(utcDate()); state.errand = state.daily.errand; $('#startSeed').value = String(state.daily.seed); $('#startEffort').value = state.daily.effort; startGame(); };
  // Add-on 49: two players on one keyboard.
  $('#startCoop').checked = !!state.coop;
  $('#startCoop').onchange = () => { state.coop = !!$('#startCoop').checked; $('#coopNote').hidden = !state.coop; };
  $('#coopNote').hidden = !state.coop;
  const resume = pickResume(store);
  $('#continueBtn').hidden = !resume;
  if (resume) $('#continueBtn').textContent = `${resume.kind === 'recover' ? 'Resume' : 'Continue'}: ${resume.label}`;
  $('#continueBtn').onclick = () => loadGame(null, resume);
  $('#castBtn').onclick = () => openCastEditor({ $, esc, toast });
  $('#scenarioBtn').onclick = () => openScenarioEditor({ $, esc, toast, onSaved: (sc) => { state.errand = sc ? 'custom' : 'watch'; buildStart(); } });
  $('#codeBtn').onclick = () => {
    const c = parseScenarioCode($('#codeInput').value);
    if (!c) return toast('That code didn’t work. It looks like HAM-XY-WN.', 'warn');
    applyCode(c);
    toast(`Code loaded: ${ERRANDS[c.errand].title}, seed ${c.seed}, effort ${c.effort}.`);
  };
  $('#saveCodeBtn').onclick = async () => { const save = await state.ops.loadFromCode($('#saveCodeInput').value); if (save) loadGame(save); };
  $('#saveCodeInput').onkeydown = (e) => { if (e.key === 'Enter') $('#saveCodeBtn').click(); };
  $('#againBtn').onclick = () => {
    if (state.replay) { state.replay = false; try { history.replaceState(null, '', location.pathname); } catch { /* no history */ } }
    $('#endScreen').hidden = true; showStart(true);
  };
  // Add-ons 42 and 43 from the start screen.
  $('#howBtn').onclick = () => { state.wantTutorial = true; startGame(); };
  $('#startSettingsBtn').onclick = () => openSettingsDialog();
}

function startGame() {
  const seed = parseInt($('#startSeed').value, 10) || DEMO_SEED;
  state.settings.provider = $('#startProvider').value;
  state.settings.routing = $('#startRouting').value;
  state.settings.effort = $('#startEffort').value;
  if (state.serverCaps) state.settings.sessionCapUsd = state.serverCaps.sessionUsd;
  const provider = state.live ? new LiveProvider({ sessionId: state.sessionId }) : null;
  const pack = state.packErrands?.[state.errand] || null;
  const scenario = pack ? pack.scenario : state.errand === 'custom' ? store.get('hamlet.scenario', null) : null;
  const castEdits = pack?.cast || store.get('hamlet.cast', null);
  const daily = state.daily && !scenario && state.daily.seed === seed ? state.daily : null;
  const sim = new Sim({ seed, errand: scenario ? undefined : state.errand, scenario, castEdits: daily ? null : castEdits, settings: state.settings, provider, coop: !!state.coop, config: state.serverModels ? { models: state.serverModels } : undefined });
  if (daily) sim.daily = { date: daily.date };
  if (pack) sim.packKey = pack.key;
  state.replay = false;
  begin(sim);
}

// Wire a new or loaded sim to the page.
function begin(sim, { loaded = false } = {}) {
  state.sim = sim;
  sim.gameId ||= Math.random().toString(36).slice(2, 12);
  sim.startedAtMs = performance.now();
  if (!state.replay) state.ops?.event(loaded ? 'load' : 'start');
  state.settings = sim.settings;
  state.selected = null;
  state.flashes.clear();
  $('#toasts').innerHTML = '';
  closeTalk();
  sim.on('thought', (e) => state.flashes.set(e.villager, { lane: e.lane, until: performance.now() + 700, latency: e.latencyMs }));
  sim.on('playerLearned', (r) => toast(tr('toast.learned', { claim: r.claim })));
  sim.on('notice', (n) => { toast(n, 'warn'); sound.play('warn'); });
  sim.on('offer', (o) => showOffer(o));
  sim.on('gameover', (g) => { state.ops?.event('end', { result: g.win ? 'win' : 'loss', ending: g.ending, calls: g.summary?.calls, spend: g.summary?.liveSpend }); setTimeout(() => (state.spectator ? startSpectator() : showEnd(g)), state.spectator ? 12000 : 1200); });
  sim.on('day', (d) => {
    toast(`${tr('toast.day', { day: d })} ${WEATHER[sim.weather]?.label || ''}.`);
    state.ops?.event('day');
    if (!state.spectator && store.set('hamlet.save', sim.toSave())) toast(tr('toast.saved'));
    if (!state.spectator) state.extras?.cloudSave(sim, { quiet: true });
  });
  sim.on('quest', (q) => toast(q.status === 'done' ? `Favour done for ${sim.byId[q.giver].first}.` : `${sim.byId[q.giver].first} asked a favour. It’s in your Journal.`));
  let lastFallbackToast = -99;
  sim.on('fallback', (f) => {
    if (sim.clock - lastFallbackToast < 20) return;
    lastFallbackToast = sim.clock;
    toast(f.replacementReason
      ? `${f.name} used a simulated reply (${f.replacementReason}).`
      : `${f.name} used ${f.to} via fallback (${ms(f.ms)}).`, 'warn');
  });
  sim.on('burst', (b) => {
    const note = `${b.liveReplies}/${b.total} live replies · ${b.simulatedReplies} simulated · ${b.fallbacks} fallbacks`
      + (b.maxMs ? ` · ${ms(b.maxMs)} in parallel vs ${ms(b.sumMs)} serial · ${b.tokens} tokens · ${Math.round(b.tokens * 1000 / b.maxMs)} tok/s · ${usd(b.cost)}${b.live ? '' : ' simulated'}` : '');
    if (document.querySelector('#burstNote')) $('#burstNote').textContent = note;
    toast(note);
  });
  sim.on('reflect', (r) => { if (state.selected?.first === r.who && state.tab === 'inspect') refreshPanel(true); });
  sim.on('meeting', () => { toast(tr('toast.meeting')); sound.play('bell'); });
  // Add-ons 18 and 20: voices and sounds for what happens near you.
  sim.on('say', (line) => {
    // Add-on 44: screen readers hear lines as the Screen reader setting says.
    if (line.whoId !== sim.player.id) {
      const mine = state.talkWith && (line.whoId === state.talkWith.id || line.toId === state.talkWith.id);
      if (line.nearPlayer || mine) lastHeard = `${line.who}: ${line.text}`;
      const mode = state.settings.announce || 'near';
      if (mode !== 'off' && (mine || (mode === 'near' && line.nearPlayer))) announce(`${line.who} says: ${line.text}`, mine);
    }
    if (shouldSpeak(line, { mode: state.settings.voices, talkWith: state.talkWith?.id, playerId: sim.player.id })) voices.speak(sim.byId[line.whoId] || { id: line.whoId }, line.text);
    if (line.nearPlayer && performance.now() - lastBlip > 400) { lastBlip = performance.now(); sound.play('talk'); }
  });
  sim.on('playerReply', () => { if (state.talkWith) refreshTalkFace(); });
  sim.on('vote', () => sound.play('vote'));
  sim.on('playerLearned', () => sound.play('learn'));
  sim.on('gameover', (g) => { sound.play(g.win ? 'win' : 'lose'); voices.stop(); state.recovery?.clear(); });
  sim.on('day', () => sound.play('rooster'));
  $('#errandName').textContent = `${sim.daily ? `Today’s village (${sim.daily.date}) · ` : ''}Errand: ${sim.errand.title}${sim.companion ? ' · two players' : ''}`;
  showStart(false);
  $('#endScreen').hidden = true;
  state.faces.clear();
  state.track = null;
  state.decor = decorFor(sim.world);
  if (state.mapOpen) closeEditor();
  sound.unlock();
  prerender(sim);
  renderSettings();
  setTab(state.tab);
  state.lastPos = { x: sim.player.x, y: sim.player.y };
  // Add-on 42: the tutorial runs on a player's first game, or when they ask for it.
  if (!state.spectator && (state.wantTutorial || (!loaded && state.tutorial.shouldOffer()))) state.tutorial.start();
  state.wantTutorial = false;
  state.recovery?.flush();
  announce(`${sim.errand.title}. ${describeScene(sim)} Press H for keys.`, true);
}

function loadGame(given = null, resume = null) {
  const pick = given ? { save: given } : resume || pickResume(store);
  const save = pick?.save;
  if (!save) return toast('No saved game in this browser.', 'warn');
  // A recovered game keeps its session, so the server's caps follow it.
  if (pick.sessionId) state.sessionId = pick.sessionId;
  try {
    const provider = state.live ? new LiveProvider({ sessionId: state.sessionId }) : null;
    const sim = Sim.fromSave(save, { provider, config: state.serverModels ? { models: state.serverModels } : undefined, settings: { ...pickPrefs(state.settings), provider: state.live ? save.sim.settings?.provider || 'demo' : 'demo' } });
    state.replay = false;
    begin(sim, { loaded: true });
    toast(`Loaded: ${save.label}.`);
  } catch (err) {
    toast(`That save couldn’t be loaded: ${err.message}`, 'warn');
  }
}

function applyCode(c) {
  state.errand = c.errand;
  $('#startSeed').value = String(c.seed);
  $('#startEffort').value = c.effort;
  buildStart();
}

// ?play=HAM-XXXX-WN fills in the start screen.
function readPlayCode() {
  try {
    const q = new URLSearchParams(location.search || '').get('play');
    const c = parseScenarioCode(q);
    if (c) { applyCode(c); $('#codeInput').value = q; $('#modeNote').textContent = `Playing code ${q}: ${ERRANDS[c.errand].title}, seed ${c.seed}. ` + $('#modeNote').textContent; }
  } catch { /* no location */ }
}

// ---------- drawing ----------
const canvas = $('#view');
const ctx = canvas.getContext('2d');
let ground = null;

// The 3D looks. three.js loads only when one is picked; until it is ready
// (or if WebGL is missing) the pixel map keeps drawing.
// 'village' is Chris's low-poly village (web/ui/village3d), the default look.
// '3d' is the lighter PR 9 town (web/ui/town3d.js), kept for slower devices.
const phoneSized = () => matchMedia('(max-width: 860px)').matches;
const LOOKS3D = {
  village: () => import('./ui/village3d/view.js').then((mod) => {
    const view = mod.createVillage3d({ canvas: document.querySelector('#village3d'), phone: phoneSized(), onLost: () => { if (state.sim) state.sim.paused = true; toast('The 3D view paused while the browser restores graphics.'); } });
    if (view) view.PERSON_H = mod.PERSON_H;
    return view;
  }),
  '3d': () => Promise.all([import('./vendor/three.module.min.js'), import('./ui/town3d.js')]).then(([THREE, mod]) => {
    const view = mod.createTown3d(THREE, { canvas: document.querySelector('#view3d'), phone: phoneSized() });
    if (view) view.PERSON_H = mod.PERSON_H;
    return view;
  }),
};
function active3d() {
  const l = looks3d[state.settings.art];
  return l && l.state === 'ready' ? l.view : null;
}
function lookClasses() {
  const v = active3d();
  document.body.classList.toggle('look3d', !!v);
  document.body.classList.toggle('lookVillage', !!v && state.settings.art === 'village');
}
function setLook() {
  const kind = state.settings.art;
  if (LOOKS3D[kind] && !looks3d[kind]) {
    const l = looks3d[kind] = { state: 'loading', view: null };
    LOOKS3D[kind]().then((view) => {
      if (!view) throw new Error('no WebGL');
      l.view = view;
      l.state = 'ready';
      state.town3d = view;
      lookClasses();
    }).catch((err) => {
      console.warn('3D look', err);
      l.state = 'failed';
      if (state.settings.art === kind) {
        state.settings.art = 'pixel';
        savePrefs(store, state.settings);
        if (state.sim) prerender(state.sim);
      }
      toast('3D isn’t available on this device, so the town stays in pixel art.');
      lookClasses();
    });
  }
  lookClasses();
}
const use3d = () => !!active3d();
function laneOf(p, now) {
  if (p.isPlayer || !state.settings.showMarkers) return null;
  const flash = state.flashes.get(p.id);
  return p.thinking || (flash && flash.until > now ? flash.lane : null);
}

function prerender(sim) {
  ground = document.createElement('canvas');
  ground.width = W * TILE;
  ground.height = H * TILE;
  const g = ground.getContext('2d');
  const rng = makeRng(sim.seed);
  const tiles = sim.world.tiles;
  if (state.settings.art !== 'simple') return prerenderPixel(g, sim, rng, tiles);
  const C = { [T.GRASS]: '#4f7a3a', [T.PATH]: '#b89a68', [T.WATER]: '#2f5f86', [T.BRIDGE]: '#8a6440', [T.WALL]: '#4f7a3a', [T.FIELD]: '#a99446', [T.TREE]: '#4f7a3a', [T.PLAZA]: '#a79c87', [T.DOCK]: '#7a5a3a', [T.PROP]: '#a79c87' };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = tiles[idx(x, y)];
    const px = x * TILE, py = y * TILE;
    g.fillStyle = C[t];
    g.fillRect(px, py, TILE, TILE);
    if (t === T.GRASS || t === T.TREE || t === T.WALL) {
      for (let i = 0; i < 4; i++) { g.fillStyle = rng.chance(0.5) ? '#5a8a42' : '#46703a'; g.fillRect(px + rng.int(0, 14), py + rng.int(0, 14), 2, 2); }
    } else if (t === T.PATH) {
      for (let i = 0; i < 3; i++) { g.fillStyle = '#a3865a'; g.fillRect(px + rng.int(0, 14), py + rng.int(0, 14), 2, 1); }
    } else if (t === T.PLAZA || t === T.PROP) {
      g.strokeStyle = '#938771'; g.lineWidth = 1;
      g.strokeRect(px + 0.5, py + 0.5, 8, 8); g.strokeRect(px + 8.5, py + 8.5, 8, 8);
    } else if (t === T.FIELD) {
      g.fillStyle = '#8e7b35'; for (let r = 2; r < 16; r += 5) g.fillRect(px, py + r, TILE, 2);
    } else if (t === T.BRIDGE || t === T.DOCK) {
      g.fillStyle = '#5e4128'; for (let r = 0; r < 16; r += 4) g.fillRect(px + (t === T.BRIDGE ? r : 0), py + (t === T.DOCK ? r : 0), t === T.BRIDGE ? 1 : 16, t === T.DOCK ? 1 : 16);
    }
  }
  // Trees.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (tiles[idx(x, y)] !== T.TREE) continue;
    const cx = x * TILE + 8, cy = y * TILE + 8;
    g.fillStyle = '#3a2a1a'; g.fillRect(cx - 1, cy + 3, 3, 5);
    g.fillStyle = '#1f3d22'; g.beginPath(); g.arc(cx, cy, 7, 0, 7); g.fill();
    g.fillStyle = '#2f5a2c'; g.beginPath(); g.arc(cx - 1, cy - 1, 5, 0, 7); g.fill();
  }
  // Buildings.
  for (const b of BUILDINGS) {
    const px = b.x * TILE, py = b.y * TILE, w = b.w * TILE, h = b.h * TILE;
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(px + 3, py + 4, w, h);
    g.fillStyle = '#d9c7a3'; g.fillRect(px, py + h * 0.45, w, h * 0.55);
    g.fillStyle = b.roof; g.fillRect(px - 1, py, w + 2, h * 0.55);
    g.fillStyle = 'rgba(255,255,255,0.12)'; for (let r = py + 3; r < py + h * 0.55; r += 4) g.fillRect(px - 1, r, w + 2, 1);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(px - 1, py + h * 0.55 - 2, w + 2, 2);
    const dx = b.door[0] * TILE, dy = (b.y + b.h) * TILE;
    g.fillStyle = '#5a3a22'; g.fillRect(dx + 5, dy - 9, 6, 9);
    g.fillStyle = '#8fb8d8'; g.fillRect(px + 4, py + h * 0.62, 4, 4); g.fillRect(px + w - 8, py + h * 0.62, 4, 4);
    if (b.id === 'chapel') { g.fillStyle = '#f1e6d2'; g.fillRect(px + w / 2 - 1, py - 8, 2, 9); g.fillRect(px + w / 2 - 4, py - 5, 8, 2); }
  }
  for (const p of PROPS) {
    const px = p.x * TILE, py = p.y * TILE;
    if (p.kind === 'well') { g.fillStyle = '#6d6a62'; g.beginPath(); g.arc(px + 8, py + 8, 6, 0, 7); g.fill(); g.fillStyle = '#1f3f5f'; g.beginPath(); g.arc(px + 8, py + 8, 3.5, 0, 7); g.fill(); }
    if (p.kind === 'stall') { g.fillStyle = '#7a4a2a'; g.fillRect(px + 1, py + 6, 14, 8); g.fillStyle = p.x % 2 ? '#c94f4f' : '#e8d8b0'; g.fillRect(px, py + 2, 16, 5); }
    if (p.kind === 'wheel') { g.strokeStyle = '#5e4128'; g.lineWidth = 2; g.beginPath(); g.arc(px + 8, py + 8, 7, 0, 7); g.stroke(); g.beginPath(); g.moveTo(px + 1, py + 8); g.lineTo(px + 15, py + 8); g.moveTo(px + 8, py + 1); g.lineTo(px + 8, py + 15); g.stroke(); }
  }
  paintDecor(g, sim);
}

// PR 10: each district's furniture, baked into the ground layer in both 2D looks.
function paintDecor(g, sim) {
  const decor = state.decor || decorFor(sim.world);
  for (const d of [...decor].sort((a, b) => a.y - b.y)) paintRects(g, decorRects(d, TILE));
}

// Add-on 16: the same village as pixel art.
function prerenderPixel(g, sim, rng, tiles) {
  const KIND = { [T.GRASS]: 'grass', [T.WALL]: 'grass', [T.TREE]: 'grass', [T.PATH]: 'path', [T.WATER]: 'water', [T.BRIDGE]: 'bridge', [T.FIELD]: 'field', [T.PLAZA]: 'plaza', [T.PROP]: 'plaza', [T.DOCK]: 'dock' };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = tiles[idx(x, y)];
    const edge = t === T.WATER ? { left: x > 0 && tiles[idx(x - 1, y)] !== T.WATER && tiles[idx(x - 1, y)] !== T.BRIDGE, right: x < W - 1 && tiles[idx(x + 1, y)] !== T.WATER && tiles[idx(x + 1, y)] !== T.BRIDGE } : {};
    g.save(); g.translate(x * TILE, y * TILE);
    paintRects(g, tileRects(KIND[t] || 'grass', rng, edge));
    g.restore();
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (tiles[idx(x, y)] === T.TREE) paintRects(g, treeRects(x * TILE + 8, y * TILE + 8, rng));
  for (const b of BUILDINGS) paintRects(g, buildingRects(b, TILE));
  for (const p of PROPS) {
    const px = p.x * TILE, py = p.y * TILE;
    if (p.kind === 'well') paintRects(g, [[px + 2, py + 3, 12, 11, '#3a3530'], [px + 3, py + 4, 10, 9, '#8a857a'], [px + 5, py + 6, 6, 5, '#1f3f5f'], [px + 2, py, 1, 6, '#5e4128'], [px + 13, py, 1, 6, '#5e4128'], [px + 1, py - 1, 14, 2, '#8a4a2a']]);
    if (p.kind === 'stall') { const c = p.x % 2 ? '#c94f4f' : '#e8d8b0'; paintRects(g, [[px + 1, py + 7, 14, 7, '#7a4a2a'], [px + 1, py + 7, 14, 1, '#5a3418'], [px, py + 1, 16, 5, c], [px + 2, py + 1, 3, 5, '#f4efe4'], [px + 8, py + 1, 3, 5, '#f4efe4'], [px + 3, py + 9, 2, 2, '#e0a060'], [px + 9, py + 9, 2, 2, '#c84040']]); }
    if (p.kind === 'wheel') { g.strokeStyle = '#5e4128'; g.lineWidth = 2; g.beginPath(); g.arc(px + 8, py + 8, 7, 0, 7); g.stroke(); g.lineWidth = 1; for (let a = 0; a < 6; a++) { g.beginPath(); g.moveTo(px + 8, py + 8); g.lineTo(px + 8 + Math.cos(a) * 7, py + 8 + Math.sin(a) * 7); g.stroke(); } }
  }
  paintDecor(g, sim);
}

const SKIN = ['#f1c9a5', '#d9a77e', '#b47a52', '#8a5a3a', '#e8b896'];

function camera() {
  const r = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(r.width * dpr) || canvas.height !== Math.round(r.height * dpr)) {
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
  }
  town3d = active3d();
  if (town3d && town3d.size) {
    // Overlays (names, bubbles, ripples) are placed by projecting from the 3D camera.
    const v = town3d;
    const t = v.target || [state.sim.player.x + 0.5, state.sim.player.y + 0.5];
    const foot = v.project(t[0] - 0.5, t[1] - 0.5, 0), head = v.project(t[0] - 0.5, t[1] - 0.5, v.PERSON_H);
    return {
      three: true, village: !!v.village, dpr, w: r.width, h: r.height, ox: 0, oy: 0,
      scale: Math.max(0.5, (foot[1] - head[1]) / 16),
      project: (x, y, hh = 0) => v.project(x, y, hh),
      head: (x, y) => { const q = v.project(x, y, v.PERSON_H + 0.12); return [q[0], q[1]]; },
      unproject: (sx, sy) => v.unproject(sx, sy),
      pick: (sx, sy, people) => v.pick(sx, sy, people),
    };
  }
  const worldW = W * TILE, worldH = H * TILE;
  const fit = Math.min(r.width / worldW, r.height / worldH);
  let scale = fit, ox, oy;
  if (state.zoom === 'follow') {
    scale = Math.max(fit, Math.min(r.width, r.height) / (11 * TILE));
    const p = state.spectator ? focusPoint(state.sim, state.focus) : state.sim.player;
    const talkEl = document.querySelector('#talk');
    const cover = talkEl && !talkEl.hidden && r.width <= 860 ? Math.min(r.height * 0.6, talkEl.offsetHeight || 0) : 0;
    ox = r.width / 2 - (p.x * TILE + 8) * scale;
    oy = (r.height - cover) / 2 - (p.y * TILE + 8) * scale;
    ox = Math.min(0, Math.max(r.width - worldW * scale, ox));
    oy = Math.min(0, Math.max(r.height - cover - worldH * scale, oy));
    if (worldW * scale < r.width) ox = (r.width - worldW * scale) / 2;
    if (worldH * scale < r.height) oy = (r.height - worldH * scale) / 2;
  } else {
    ox = (r.width - worldW * scale) / 2;
    oy = (r.height - worldH * scale) / 2;
  }
  return { scale, ox, oy, dpr, w: r.width, h: r.height };
}

function toScreen(cam, x, y) { if (cam.three) { const q = cam.project(x, y); return [q[0], q[1]]; } return [cam.ox + (x * TILE + 8) * cam.scale, cam.oy + (y * TILE + 8) * cam.scale]; }

function draw(now) {
  const sim = state.sim;
  if (!sim || !ground) return;
  town3d = active3d();
  if (town3d) return draw3d(now);
  const cam = camera();
  ctx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
  ctx.fillStyle = '#0e0c09';
  ctx.fillRect(0, 0, cam.w, cam.h);
  ctx.imageSmoothingEnabled = false;
  ctx.setTransform(cam.dpr * cam.scale, 0, 0, cam.dpr * cam.scale, cam.dpr * cam.ox, cam.dpr * cam.oy);
  ctx.drawImage(ground, 0, 0);
  // Water shimmer.
  if (!state.settings.reducedMotion) {
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    const t = now / 600;
    for (let y = 0; y < H; y++) { const x = 36 + Math.round(1.2 * Math.sin(y / 3.5)); if (y === 15 || y === 24) continue; ctx.fillRect((x - 1) * TILE + ((t * 8 + y * 5) % 40), y * TILE + 6, 6, 1); }
  }
  drawRipples(sim, (x, y) => [x * TILE + 8, y * TILE + 4], 1);
  // People, sorted by y.
  const people = [...sim.villagers, ...(state.spectator ? [] : [sim.player]), ...(sim.companion ? [sim.companion] : [])].sort((a, b) => a.y - b.y);
  for (const p of people) drawPerson(p, now);
  drawWeather(sim, now);
  // Night and dusk.
  const h = sim.hour();
  let a = 0, col = '20,20,60';
  if (h >= 18) { a = Math.min(0.45, (h - 18) / 4 * 0.45); col = h < 20 ? '90,40,20' : '20,20,60'; }
  if (h < 7) { a = Math.max(0, (7 - h) / 1 * 0.3); }
  if (a > 0) { ctx.fillStyle = `rgba(${col},${a})`; ctx.fillRect(0, 0, W * TILE, H * TILE); }
  if (a > 0.12 && state.settings.art !== 'simple') {
    ctx.fillStyle = `rgba(255,200,110,${Math.min(0.9, a * 2)})`;
    for (const b of BUILDINGS) for (const [x, y, w, hh] of windowSpots(b, TILE)) ctx.fillRect(x, y, w, hh);
  }
  if (a > 0.12) {
    // Lamp heads glow, with a soft pool of light on the ground.
    for (const d of state.decor || []) for (const [x, y, w, hh] of decorGlow(d, TILE)) {
      ctx.fillStyle = `rgba(255,200,110,${Math.min(0.18, a * 0.4)})`; ctx.beginPath(); ctx.arc(x + w / 2, y + 12, 14, 0, 7); ctx.fill();
      ctx.fillStyle = `rgba(255,214,130,${Math.min(0.95, a * 2.2)})`; ctx.fillRect(x, y, w, hh);
    }
  }

  drawOverlays(sim, cam);
}

function draw3d(now) {
  const sim = state.sim;
  const r = canvas.getBoundingClientRect();
  const spot = state.spectator ? focusPoint(sim, state.focus) : null;
  town3d.render(sim, {
    settings: state.settings, zoom: state.zoom, selected: state.selected, spectator: state.spectator, talkWith: state.talkWith,
    focusPoint: spot ? [spot.x + 0.5, spot.y + 0.5] : null, laneOf, colors,
  }, now, { w: r.width, h: r.height });
  const cam = camera();
  ctx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
  ctx.clearRect(0, 0, cam.w, cam.h);
  drawRipples(sim, (x, y) => cam.project(x, y, 0.75).slice(0, 2), cam.scale);
  drawOverlays(sim, cam);
}

// Screen-space overlays: names and bubbles stay crisp (both looks).
function drawOverlays(sim, cam) {
  ctx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
  const fs = Math.round(11 * (state.settings.textSize || 1));
  ctx.font = `${fs}px ui-rounded, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  // Over the bright 3D ground, labels need a dark halo to stay readable.
  if (cam.three) { ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = 3; }
  drawDistrictLabels(sim, cam, fs);
  if (cam.scale >= 1.3) {
    ctx.fillStyle = 'rgba(241,230,210,0.55)';
    for (const b of BUILDINGS) { const [sx, sy] = toScreen(cam, b.x + b.w / 2 - 0.5, b.y + b.h - 0.2); if (b.id.startsWith('cott')) continue; ctx.fillText(b.name, sx, sy); }
  }
  const near = sim.nearestVillager(2.5);
  const allNames = cam.scale >= 2.2;
  for (const v of sim.villagers) {
    const lit = v === state.selected || v === near;
    if (!lit && !allNames) continue;
    const [sx, sy] = toScreen(cam, v.x, v.y);
    if (sx < -40 || sy < -20 || sx > cam.w + 40 || sy > cam.h + 20) continue;
    ctx.fillStyle = v === near ? '#f0b45a' : lit ? '#f1e6d2' : 'rgba(241,230,210,0.6)';
    ctx.fillText(v.first, sx, sy + 16 * cam.scale * 0.55 + fs);
  }
  drawSignposts(sim, cam, fs);
  drawNoticeBoard(sim, cam, fs);
  ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
  drawWayMarker(sim, cam, fs);
  if (cam.village) drawLaneMarks(sim, cam, performance.now());
  for (const box of layoutBubbles(cam, fs)) paintBubble(box);
}

// The village look draws its figures in 3D; which lane a villager is thinking
// in shows above their head: a circle for fast, a diamond for strong.
function drawLaneMarks(sim, cam, now) {
  const r = Math.max(3, Math.min(7, 3.2 * cam.scale));
  for (const p of [...sim.villagers, ...(sim.companion ? [sim.companion] : [])]) {
    const lane = laneOf(p, now);
    if (!lane) continue;
    const [x, y] = cam.head(p.x, p.y);
    if (x < -10 || y < -10 || x > cam.w + 10 || y > cam.h + 10) continue;
    const pulse = p.thinking && !state.settings.reducedMotion ? 0.6 + 0.4 * Math.sin(now / 110) : 1;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = lane === 'fast' ? colors.fast : colors.strong;
    ctx.strokeStyle = 'rgba(20,14,8,0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (lane === 'fast') ctx.arc(x, y - r - 2, r, 0, Math.PI * 2);
    else { ctx.moveTo(x, y - 2 * r - 2); ctx.lineTo(x + r, y - r - 2); ctx.lineTo(x, y - 2); ctx.lineTo(x - r, y - r - 2); ctx.closePath(); }
    ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

// PR 10: district names over the whole-town view, in both looks.
function districtName(id) { const d = DISTRICTS.find((x) => x.id === id); return d ? tr('district.' + id) || d.name : id; }
function drawDistrictLabels(sim, cam, fs) {
  if (state.zoom !== 'fit') return;
  ctx.save();
  ctx.font = `700 ${Math.round(fs * 1.2)}px ui-serif, Georgia, serif`;
  ctx.textAlign = 'center';
  if (!cam.three) { ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 4; }
  ctx.fillStyle = 'rgba(255,244,220,0.88)';
  for (const d of DISTRICTS) {
    const [sx, sy] = toScreen(cam, d.label[0], d.label[1]);
    if (sx < 0 || sy < 0 || sx > cam.w || sy > cam.h) continue;
    ctx.fillText(districtName(d.id).toUpperCase(), sx, sy);
  }
  ctx.restore();
}

// PR 10: a signpost's arms are read out when you stand next to it.
const ARROW = { left: '←', right: '→', up: '↑', down: '↓' };
function drawSignposts(sim, cam, fs) {
  if (state.zoom === 'fit' || cam.scale < 1.2 || state.spectator) return;
  const p = sim.player;
  for (const s of SIGNPOSTS) {
    if (Math.hypot(p.x - s.x, p.y - s.y) > 3.5) continue;
    const [sx, sy] = cam.three ? cam.head(s.x, s.y) : toScreen(cam, s.x, s.y - 0.9);
    ctx.save();
    ctx.font = `600 ${fs}px ui-rounded, system-ui, sans-serif`;
    const lines = s.arms.map(([id, dir]) => (dir === 'left' ? `${ARROW[dir]} ${districtName(id)}` : `${districtName(id)} ${ARROW[dir]}`));
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 12, lh = fs + 4;
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(122,90,54,0.92)';
    roundRect(sx - w / 2, sy - lh * lines.length - 4, w, lh * lines.length + 4, 4); ctx.fill();
    ctx.fillStyle = '#fff4dc'; ctx.textAlign = 'center';
    lines.forEach((l, i) => ctx.fillText(l, sx, sy - lh * (lines.length - i) + fs));
    ctx.restore();
  }
}

// PR 11: the notice board on the square. Stand next to it to read today's notes.
function noticeText(sim) { return boardNotes(sim).map((n) => tr(n.key, n.vars || {})); }
function drawNoticeBoard(sim, cam, fs) {
  if (state.zoom === 'fit' || cam.scale < 1.2 || state.spectator) return;
  const board = (state.decor || []).find((d) => d.kind === 'board');
  const p = sim.player;
  if (!board || Math.hypot(p.x - board.x, p.y - board.y) > 2.5) { state.boardRead = null; return; }
  const lines = noticeText(sim);
  const said = lines.join(' ');
  if (state.boardRead !== said) { state.boardRead = said; announce(`${tr('board.title')}: ${said}`); }
  const [sx, sy] = cam.three ? cam.head(board.x, board.y) : toScreen(cam, board.x, board.y - 1);
  ctx.save();
  ctx.font = `${fs}px ui-serif, Georgia, serif`;
  const head = tr('board.title');
  const w = Math.min(cam.w - 16, Math.max(ctx.measureText(head).width, ...lines.map((l) => ctx.measureText('• ' + l).width)) + 16);
  const lh = fs + 5, hgt = lh * (lines.length + 1) + 8;
  const x0 = Math.max(8, Math.min(cam.w - w - 8, sx - w / 2)), y0 = Math.max(8, sy - hgt - 4);
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(241,230,210,0.96)'; roundRect(x0, y0, w, hgt, 5); ctx.fill();
  ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#3a2614'; ctx.textAlign = 'left';
  ctx.font = `700 ${fs}px ui-serif, Georgia, serif`; ctx.fillText(head, x0 + 8, y0 + lh);
  ctx.font = `${fs}px ui-serif, Georgia, serif`;
  lines.forEach((l, i) => ctx.fillText('• ' + l, x0 + 8, y0 + lh * (i + 2)));
  ctx.restore();
}

// PR 11: how the village voted, as a small map. Each villager sits at their workplace in their vote's colour.
function paintVoteMap(sim) {
  const box = document.querySelector('#endMapBox');
  if (!box) return;
  const opts = (() => { try { return errandOptions(sim) || []; } catch { return []; } })();
  const voted = Object.keys(sim.meeting?.votes || {}).length;
  if (!voted) { box.hidden = true; return; }
  box.hidden = false;
  const dots = voteDots(sim, opts);
  const c = $('#endMap');
  const w = Math.max(240, Math.round(c.getBoundingClientRect?.().width || 560)), h = Math.round((w * H) / W);
  const dpr = window.devicePixelRatio || 1;
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const g = c.getContext('2d');
  if (g) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const names = Object.fromEntries(DISTRICTS.map((d) => [d.id, districtName(d.id)]));
    drawTownMap(g, { world: sim.world, villagers: dots }, w, h, { names, labels: false });
  }
  const tally = sim.meeting.tally || {};
  const keys = [...new Set([...opts, ...Object.keys(tally)])].filter((k) => tally[k]);
  const sw = (col) => `<i class="vote-dot" style="background:${col}"></i>`;
  const items = keys.map((k) => { const i = opts.indexOf(k); return `<span>${sw(VOTE_COLORS[(i < 0 ? opts.length : i) % VOTE_COLORS.length])}${esc(k)}: ${tally[k]}</span>`; });
  const none = dots.filter((d) => d.choice == null).length;
  if (none) items.push(`<span>${sw(NO_VOTE)}${esc(tr('endmap.none'))}: ${none}</span>`);
  $('#endMapLegend').innerHTML = items.join('');
  c.setAttribute?.('aria-label', tr('endmap.aria', { list: keys.map((k) => `${k} ${tally[k]}`).join(', ') }));
}

// PR 10: the way-marker. A ring where you're going, or an arrow at the edge when it's off screen.
function trackPoint(sim) {
  const t = state.track;
  if (!t) return null;
  const v = t.id && sim.byId[t.id];
  return v ? { x: v.x, y: v.y } : { x: t.x, y: t.y };
}
function drawWayMarker(sim, cam, fs) {
  const tp = trackPoint(sim);
  if (!tp || state.spectator) return;
  const [px, py] = cam.three ? cam.project(tp.x, tp.y, 0).slice(0, 2) : toScreen(cam, tp.x, tp.y);
  const talkEl = document.querySelector('#talk');
  const cover = talkEl && !talkEl.hidden && cam.w <= 860 ? Math.min(cam.h * 0.6, talkEl.offsetHeight || 0) : 0;
  const m = edgeMarker([px, py], { w: cam.w, h: cam.h - cover });
  const pulse = state.settings.reducedMotion ? 0 : (Math.sin(performance.now() / 260) + 1) * 2;
  ctx.save();
  ctx.lineWidth = 3; ctx.strokeStyle = '#f0b45a'; ctx.fillStyle = '#f0b45a';
  if (m.on) {
    const r = Math.max(8, 9 * cam.scale) + pulse;
    ctx.beginPath(); ctx.ellipse(m.x, m.y + 4 * cam.scale, r, r * 0.55, 0, 0, 7); ctx.stroke();
  } else {
    const d = Math.round(Math.hypot(tp.x - sim.player.x, tp.y - sim.player.y));
    ctx.translate(m.x, m.y); ctx.rotate(m.angle);
    ctx.beginPath(); ctx.moveTo(14 + pulse, 0); ctx.lineTo(-6, -9); ctx.lineTo(-6, 9); ctx.closePath();
    ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 4; ctx.fill();
    ctx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
    ctx.font = `600 ${fs}px ui-rounded, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    const lx = Math.max(50, Math.min(cam.w - 50, m.x - Math.cos(m.angle) * 34)), ly = Math.max(fs + 4, Math.min(cam.h - cover - 6, m.y - Math.sin(m.angle) * 22));
    ctx.fillStyle = '#fff4dc';
    ctx.fillText(tr('map.away', { place: state.track.label, n: d }), lx, ly);
  }
  ctx.restore();
}
function checkArrival(sim) {
  const tp = trackPoint(sim);
  if (!tp) return;
  if (Math.hypot(tp.x - sim.player.x, tp.y - sim.player.y) <= 1.6) {
    const label = state.track.label;
    state.track = null;
    toast(tr('map.arrived', { place: label }));
    announce(tr('map.arrived', { place: label }), true);
  }
}

// Gossip ripples: an arc from teller to listener that fades in 2.5 s.
function drawRipples(sim, pt, k) {
  if (!state.settings.showMarkers) return;
  for (const r of sim.ripples) {
    const age = sim.clock - r.t;
    if (age > 2.5 || age < 0) continue;
    const a = 1 - age / 2.5;
    const [x1, y1] = pt(r.fx, r.fy), [x2, y2] = pt(r.tx, r.ty);
    const mx = (x1 + x2) / 2, my = Math.min(y1, y2) - 12 * k - Math.hypot(x2 - x1, y2 - y1) * 0.25;
    ctx.strokeStyle = r.theft ? `rgba(255,90,90,${a})` : r.s < 0 ? `rgba(240,140,80,${a})` : r.s > 0 ? `rgba(140,220,140,${a})` : `rgba(241,230,210,${a * 0.8})`;
    ctx.lineWidth = 1.2 * Math.max(1, k * 0.6);
    ctx.setLineDash([3 * k, 2 * k]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(mx, my, x2, y2); ctx.stroke();
    ctx.setLineDash([]);
    const t = Math.min(1, age / 0.8);
    const px = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * mx + t * t * x2, py = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * my + t * t * y2;
    ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(px, py, 1.8 * Math.max(1, k * 0.6), 0, 7); ctx.fill();
  }
}

function drawWeather(sim, now) {
  const w = sim.weather;
  if (w === 'rain') {
    ctx.fillStyle = 'rgba(30,40,70,0.18)'; ctx.fillRect(0, 0, W * TILE, H * TILE);
    if (state.settings.reducedMotion) return;
    ctx.strokeStyle = 'rgba(180,200,230,0.35)'; ctx.lineWidth = 0.8;
    ctx.beginPath();
    const t = now / 1000;
    for (let i = 0; i < 260; i++) {
      const x = ((i * 97.3) % (W * TILE)) + ((t * 40) % 16);
      const y = ((i * 53.7 + t * 260) % (H * TILE));
      ctx.moveTo(x, y); ctx.lineTo(x - 2, y + 7);
    }
    ctx.stroke();
  } else if (w === 'fog') {
    const t = state.settings.reducedMotion ? 0 : now / 4000;
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = 'rgba(220,220,215,0.10)';
      const y = ((i * 97 + t * 30) % (H * TILE + 80)) - 40;
      ctx.fillRect(0, y, W * TILE, 60);
    }
    ctx.fillStyle = 'rgba(210,210,205,0.12)'; ctx.fillRect(0, 0, W * TILE, H * TILE);
  } else if (w === 'festival') {
    // Bunting across the plaza.
    const cols = ['#e05a5a', '#f0c050', '#5ab0e0', '#80c060'];
    for (let i = 0; i < 18; i++) { ctx.fillStyle = cols[i % 4]; const x = (14 + i) * TILE, y = 11 * TILE + Math.sin(i / 2) * 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 8, y); ctx.lineTo(x + 4, y + 7); ctx.fill(); }
  }
}

function drawPerson(p, now) {
  const sim = state.sim;
  const cx = p.x * TILE + 8, cy = p.y * TILE + 8;
  const moving = p.path && p.path.length;
  const bob = moving && !state.settings.reducedMotion ? Math.sin(now / 90 + hashStr(p.id) % 7) * 0.8 : 0;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 6, 5, 2, 0, 0, 7); ctx.fill();
  if (p === state.selected) { ctx.strokeStyle = '#f0b45a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(cx, cy + 6, 7, 3, 0, 0, 7); ctx.stroke(); }
  if (state.settings.art !== 'simple') {
    const f = state.faces.get(p.id) || { dir: 'down', x: p.x, y: p.y };
    f.dir = facing(p.x - f.x, p.y - f.y, f.dir); f.x = p.x; f.y = p.y;
    state.faces.set(p.id, f);
    const step = moving && !state.settings.reducedMotion ? Math.floor(now / 160 + hashStr(p.id) % 3) % 2 : 0;
    ctx.drawImage(spriteCanvas(p, p.asleep ? 'down' : f.dir, step), Math.round(cx - SPRITE_W / 2), Math.round(cy + 7 - SPRITE_H));
  } else {
  const body = p.isCompanion ? '#5ab0f0' : p.isPlayer ? '#f0b45a' : p.color;
  ctx.fillStyle = '#2a1e14'; ctx.fillRect(cx - 4.5, cy - 3.5 + bob, 9, 9);
  ctx.fillStyle = body; ctx.fillRect(cx - 4, cy - 3 + bob, 8, 8);
  ctx.fillStyle = p.isPlayer ? '#e8b896' : SKIN[hashStr(p.id) % SKIN.length];
  ctx.beginPath(); ctx.arc(cx, cy - 6 + bob, 3.6, 0, 7); ctx.fill();
  if (p.isPlayer) { ctx.fillStyle = '#6a3a1a'; ctx.fillRect(cx - 4, cy - 10 + bob, 8, 2); ctx.fillRect(cx - 2, cy - 12 + bob, 4, 2); }
  }
  if (p.asleep) { ctx.fillStyle = '#f1e6d2'; ctx.font = '6px sans-serif'; ctx.fillText('z', cx + 5, cy - 9); }
  if (p.isPlayer || !state.settings.showMarkers) return;
  const flash = state.flashes.get(p.id);
  const lane = p.thinking || (flash && flash.until > now ? flash.lane : null);
  if (!lane) return;
  const pulse = p.thinking && !state.settings.reducedMotion ? 0.55 + 0.45 * Math.sin(now / 110) : 1;
  const my = cy - (state.settings.art !== 'simple' ? 15 : 14) + bob;
  ctx.globalAlpha = pulse;
  if (lane === 'fast') { ctx.fillStyle = colors.fast; ctx.beginPath(); ctx.arc(cx, my, 2.4, 0, 7); ctx.fill(); }
  else { ctx.fillStyle = colors.strong; ctx.beginPath(); ctx.moveTo(cx, my - 3.4); ctx.lineTo(cx + 3.4, my); ctx.lineTo(cx, my + 3.4); ctx.lineTo(cx - 3.4, my); ctx.closePath(); ctx.fill(); }
  ctx.globalAlpha = 1;
}

// Speech bubbles: measure them all, keep the ones that matter most, and nudge
// overlapping ones apart so two conversations never print on top of each other.
function layoutBubbles(cam, fs) {
  const sim = state.sim;
  const lh = fs + 3;
  const maxW = Math.min(220, cam.w * 0.6);
  const p = sim.player;
  const info = { talkWith: state.talkWith?.id, selected: state.selected?.id, dist: (b) => { const v = sim.byId[b.who]; return v ? Math.hypot(v.x - p.x, v.y - p.y) / 10 : 9; } };
  const boxes = [];
  for (const b of sim.bubbles) {
    const who = b.who === 'player' ? sim.player : b.who === 'companion' ? sim.companion : sim.byId[b.who];
    if (!who) continue;
    const [sx, sy0] = toScreen(cam, who.x, who.y);
    if (sx < -60 || sx > cam.w + 60 || sy0 < -20 || sy0 > cam.h + 60) continue;
    const words = b.text.split(' ');
    const lines = [];
    let line = '';
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW - 14 && line) { lines.push(line); line = w; } else line = t;
      if (lines.length >= 3) break;
    }
    if (line && lines.length < 3) lines.push(line);
    const bw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 14;
    const bh = lines.length * lh + 8;
    const sy = cam.three ? cam.head(who.x, who.y)[1] - 6 : sy0 - 16 * cam.scale - 6;
    boxes.push({ b, sx, lines, lh, w: bw, h: bh, x: sx - bw / 2, y: Math.max(4, sy - bh), rank: bubbleRank(b, sim, info) });
  }
  boxes.sort((a, z) => a.rank - z.rank);
  return placeBoxes(boxes, { w: cam.w, max: cam.w < 500 ? 3 : 6 });
}
function paintBubble({ b, sx, lines, lh, x: bx, y: by, w: bw, h: bh }) {
  const sim = state.sim;
  const age = sim.clock - b.at;
  ctx.globalAlpha = Math.max(0, Math.min(1, (b.until - sim.clock) / 0.6, age / 0.15));
  ctx.fillStyle = b.who === 'player' ? '#f0b45a' : '#f6efe2';
  roundRect(bx, by, bw, bh, 7); ctx.fill();
  ctx.beginPath(); ctx.moveTo(Math.min(Math.max(sx - 4, bx + 6), bx + bw - 10), by + bh); ctx.lineTo(Math.min(Math.max(sx, bx + 10), bx + bw - 6), by + bh + 5); ctx.lineTo(Math.min(Math.max(sx + 4, bx + 14), bx + bw - 2), by + bh); ctx.fill();
  if (b.lane && b.who !== 'player') { ctx.fillStyle = b.lane === 'fast' ? colors.fast : colors.strong; ctx.fillRect(bx, by + 4, 3, bh - 8); }
  ctx.fillStyle = '#2a2016';
  ctx.textAlign = 'left';
  lines.forEach((l, i) => ctx.fillText(l, bx + 8, by + 4 + (i + 1) * lh - 3));
  ctx.textAlign = 'center';
  ctx.globalAlpha = 1;
}

function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// ---------- loop ----------
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const sim = state.sim;
  if (sim && !sim.gameOver) {
    const k = state.keys;
    const st = state.stick || { x: 0, y: 0 };
    sim.player.input.x = Math.max(-1, Math.min(1, (k.has('right') ? 1 : 0) - (k.has('left') ? 1 : 0) + st.x));
    sim.player.input.y = Math.max(-1, Math.min(1, (k.has('down') ? 1 : 0) - (k.has('up') ? 1 : 0) + st.y));
    const turn = active3d()?.village ? active3d().yaw : 0;
    if (turn) {
      const { x, y } = sim.player.input, c = Math.cos(turn), s = Math.sin(turn);
      sim.player.input.x = x * c + y * s; sim.player.input.y = y * c - x * s;
    }
    if (sim.companion) {
      const k2 = state.keys2 || new Set();
      sim.companion.input.x = (k2.has('right') ? 1 : 0) - (k2.has('left') ? 1 : 0);
      sim.companion.input.y = (k2.has('down') ? 1 : 0) - (k2.has('up') ? 1 : 0);
      if (turn) {
        const { x, y } = sim.companion.input, c = Math.cos(turn), s = Math.sin(turn);
        sim.companion.input.x = x * c + y * s; sim.companion.input.y = y * c - x * s;
      }
    }
    if (!sim.paused) sim.playedMs = (sim.playedMs || 0) + dt * 1000; // real time played, for the weekly board
    sim.step(dt / 2); sim.step(dt / 2);
    const talkV = state.talkWith;
    if (talkV && sim.distTo(talkV, talkBody()) > 4) closeTalk();
    if (state.spectator) state.focus = pickFocus(sim, state.focus);
    else checkArrival(sim);
    const lp = state.lastPos;
    if (lp) { const d = Math.hypot(sim.player.x - lp.x, sim.player.y - lp.y); if (d > 0.01) { state.tutorial.note('moved', d); lp.x = sim.player.x; lp.y = sim.player.y; } }
  }
  // Add-on 44: the map's text stand-in for screen readers, refreshed every few seconds.
  if (sim && now - (state.lastAria || 0) > 5000) { state.lastAria = now; canvas.setAttribute?.('aria-label', `Village map. ${describeScene(sim)}`); }
  draw(now);
  if (state.mapOpen && !document.querySelector('#mapCanvas')) { state.mapOpen = false; $('#editor').classList.remove('map-open'); }
    if (sim && state.mapOpen && now - (state.lastMap || 0) > 200) { state.lastMap = now; drawMapScreen(); }
  if (sim) drawTimeline($('#timeline'), sim);
  if (sim && state.spectator && now - (state.lastOverlay || 0) > 500) { state.lastOverlay = now; renderOverlay(sim); }
  if (sim && now - state.lastPanel > 250) { state.lastPanel = now; refreshHud(); refreshPanel(); sound.setPart(partOfDay(sim.hour(), { meeting: sim.meeting.phase !== 'none', over: !!sim.gameOver })); }
  requestAnimationFrame(loop);
}

// ---------- HUD and panels ----------
function refreshHud() {
  const sim = state.sim;
  $('#clock').textContent = `${tr('hud.clock', { day: sim.day(), time: sim.clockText() })} · ${WEATHER[sim.weather]?.label || ''}`;
  $('#meters').innerHTML = metersHtml(sim);
  const s = sim.metrics.summary();
  const liveNow = sim.useLive();
  const status = liveNow ? (s.mode === 'mixed' ? 'Mixed' : tr('hud.live'))
    : sim.settings.provider === 'live' ? 'Simulated (' + sim.liveBlock() + ')' : tr('hud.demo');
  $('#spend').innerHTML = `<span class="${liveNow ? 'live' : 'sim'}">${esc(status)}</span> · ${s.hasLive && !liveNow ? 'live ' : ''}${usd(s.spend)} · ${esc(tr('hud.fast', { pct: (s.fastShare * 100).toFixed(0) }))}`;
  $('#panelBtn')?.setAttribute?.('aria-pressed', String(!document.body.classList.contains('panel-off')));
  $('#pauseBtn').textContent = sim.paused ? tr('hud.resume') : tr('hud.pause');
  $('#speedBtn').textContent = `${sim.settings.speed}×`;
  $('#zoomBtn').textContent = state.zoom === 'fit' ? tr('hud.zoomIn') : tr('hud.whole');
  const near = sim.nearestVillager(2.5);
  $('#talkHint').hidden = !near || !$('#talk').hidden || !!sim.gameOver;
  if (near) $('#talkHint').textContent = tr('hud.talkTo', { name: near.first });
  refreshMeeting();
}

// The vote and the purse lead; the three village measures sit quieter beside them
// (on phones they fold away until you tap the meters).
function metersHtml(sim) {
  const m = sim.measures();
  const tone = (v, good) => (good ? (v >= 50 ? 'var(--good)' : 'var(--warn)') : v > 55 ? 'var(--bad)' : 'var(--ink)');
  const vote = Math.max(0, Math.min(100, m.standing));
  return `<span class="meter main vote" title="${esc(tr('hud.voteTip'))}">${esc(tr('hud.vote'))} <b style="color:${tone(m.standing, true)}">${m.standing}%</b><i class="mini"><i style="width:${vote}%;background:${tone(m.standing, true)}"></i></i></span>` +
    `<span class="meter main" title="${esc(tr('hud.coinsTip'))}">${esc(tr('hud.coins'))} <b style="color:var(--accent)">${sim.player.coins}</b></span>` +
    [['harmony', m.harmony, 'var(--ink)'], ['reputation', m.reputation, m.reputation < -15 ? 'var(--bad)' : 'var(--ink)'], ['tension', m.tension, tone(m.tension, false)]]
      .map(([k, v, c]) => `<span class="meter minor" title="${esc(tr('hud.' + k + 'Tip'))}">${esc(tr('hud.' + k))} <b style="color:${c}">${v}</b></span>`).join('');
}

function refreshMeeting() {
  const sim = state.sim;
  const mt = sim.meeting;
  const bar = $('#meetingBar');
  if (mt.phase !== 'voting' && mt.phase !== 'done') { bar.hidden = true; return; }
  bar.hidden = false;
  const tally = {};
  for (const { choice } of Object.values(mt.votes)) tally[choice] = (tally[choice] || 0) + 1;
  const opts = errandOptions(sim);
  const n = Object.keys(mt.votes).length;
  bar.innerHTML = `<b>${esc(sim.errand.motion)}</b><div class="muted small">${n} of 20 have voted</div>` +
    opts.map((o) => `<div class="row"><span style="width:64px">${esc(o)}</span><div class="fill" style="width:${(tally[o] || 0) * 9}px"></div><span>${tally[o] || 0}</span></div>`).join('');
}

const isPhone = () => matchMedia('(max-width: 860px)').matches;
function setTab(t, user) {
  if (user && isPhone()) {
    const open = document.body.classList.contains('sheet');
    document.body.classList.toggle('sheet', !(open && state.tab === t));
  }
  state.tab = t;
  document.querySelectorAll('#tabs button').forEach((b) => { b.classList.toggle('on', b.dataset.tab === t); b.setAttribute?.('aria-selected', String(b.dataset.tab === t)); });
  document.querySelectorAll('.tab').forEach((d) => d.classList.toggle('on', d.id === 'tab-' + t));
  if (t === 'settings') renderSettings();
  if (state.sim) refreshPanel(true);
}

function refreshPanel(force) {
  const sim = state.sim;
  const t = state.tab;
  if (t === 'models') renderModels(sim);
  else if (t === 'router') renderRouter(sim);
  else if (t === 'chronicle') renderList('#tab-chronicle', sim.chronicleLog.slice(-80).reverse().map((e) => `<li class="${e.kind}"><span class="at">${e.at}</span>${esc(e.text)}</li>`));
  else if (t === 'talklog') renderList('#tab-talklog', sim.talkLog.slice(-80).reverse().map((l) => `<li><span class="at">${l.at}</span>${l.lane ? `<span class="lane ${l.lane}"></span> ` : ''}<b>${esc(l.who)}</b>${l.to ? ' → ' + esc(l.to) : ''}: ${esc(l.text)}${l.model && l.model !== '-' ? ` <span class="badge ${l.lane || ''}">${esc(l.model)}</span>` : ''}</li>`));
  else if (t === 'inspect') renderInspect(sim);
  else if (t === 'village') renderVillage(sim, force);
  else if (t === 'journal') renderJournal(sim, force);
}

function renderVillage(sim, force) {
  const tab = $('#tab-village');
  // Rebuild the text once a second; the web redraws every refresh.
  if (force || !state.villageAt || performance.now() - state.villageAt > 1000 || state.villageFor !== sim) {
    state.villageAt = performance.now();
    state.villageFor = sim;
    tab.innerHTML = `<button id="villageMapBtn" class="village-map-btn">${esc(tr('village.openMap'))}</button>` + villageTabHtml(sim, { esc });
    $('#villageMapBtn').onclick = () => openMap();
    const c = $('#webCanvas');
    c.onpointerdown = (e) => { const v = hitWeb(c, e.clientX, e.clientY); if (v) { state.selected = v; renderVillage(sim, true); } };
    const big = document.querySelector('#webBigBtn');
    if (big) big.onclick = () => openBigWeb(sim);
  }
  drawWeb($('#webCanvas'), sim, state.selected?.id);
  if (state.webBig) drawWeb(document.querySelector('#webCanvasBig'), sim, state.selected?.id);
}

function openBigWeb(sim) {
  $('#editorTitle').textContent = tr('village.webTitle');
  $('#editorBody').innerHTML = `<canvas id="webCanvasBig" class="web-big" aria-label="Relationship web, large"></canvas><div class="small muted">${esc(tr('village.webHint'))}</div>`;
  $('#editorActions').innerHTML = '<button id="webBigDone" class="primary">Done</button>';
  $('#editor').hidden = false;
  state.webBig = true;
  const c = document.querySelector('#webCanvasBig');
  c.onpointerdown = (e) => { const v = hitWeb(c, e.clientX, e.clientY); if (v) { state.selected = v; drawWeb(c, sim, v.id); } };
  drawWeb(c, sim, state.selected?.id);
  $('#webBigDone').onclick = closeEditor;
  $('#editorClose').onclick = closeEditor;
}

function renderJournal(sim, force) {
  const tab = $('#tab-journal');
  const notes = document.querySelector('#journalNotes');
  // Don't rebuild under someone typing.
  if (!force && notes && document.activeElement === notes) return;
  const key = `${sim.quests.length}:${sim.quests.filter((q) => q.status === 'done').length}:${sim.player.rumors.size}:${sim.playerClaims.length}:${sim.liesCaught}:${sim.nightLog.length}`;
  if (!force && state.journalKey === key && state.journalFor === sim) return;
  state.journalKey = key;
  state.journalFor = sim;
  tab.innerHTML = journalHtml(sim, { esc });
  $('#journalNotes').oninput = (e) => { sim.notes = e.target.value.slice(0, 2000); };
  $('#journalNotes').onkeydown = (e) => e.stopPropagation();
}

function renderList(sel, items) { $(sel).innerHTML = `<ul class="log">${items.join('') || '<li class="muted">Nothing yet.</li>'}</ul>`; }

function modelsShell(sim) {
  const tab = $('#tab-models');
  if (state.modelsShellFor === sim) return;
  state.modelsShellFor = sim;
  tab.innerHTML = `
    <div class="budget">
      <label for="budgetRange"><b>Budget</b> <span id="budgetVal"></span> an hour</label>
      <input type="range" id="budgetRange" min="0.25" max="10" step="0.25">
      <div class="small muted" id="budgetNote"></div>
    </div>
    <div class="row burst-row"><button id="burstBtn" title="Every villager thinks at the same moment">Everyone think now</button><span class="small muted" id="burstNote">Twenty calls at once: see how long the whole village takes.</span></div>
    <div id="modelsBody"></div>`;
  const range = $('#budgetRange');
  range.value = sim.settings.budgetPerHourUsd;
  range.oninput = () => { sim.settings.budgetPerHourUsd = +range.value; state.settings.budgetPerHourUsd = +range.value; refreshBudget(sim); };
  $('#burstBtn').onclick = () => {
    const b = sim.burst();
    $('#burstNote').textContent = b ? `${b.total} villagers asked at once…` : 'Everyone is already thinking. Try again in a moment.';
  };
}

function refreshBudget(sim) {
  const perHour = sim.metrics.perHour(sim.clock);
  const last = sim.routerLog[sim.routerLog.length - 1];
  $('#budgetVal').textContent = '$' + (+sim.settings.budgetPerHourUsd).toFixed(2);
  const bump = last?.bump || 0;
  $('#budgetNote').textContent = `Spending at $${perHour.toFixed(2)}/h right now${sim.metrics.hasLive() ? ' (live)' : ' (simulated)'}. ${bump > 0 ? `Over budget, so the router raised the strong-lane bar by +${bump.toFixed(2)}.` : 'The last routing decision used the standard threshold.'}`;
}

function renderModels(sim) {
  modelsShell(sim);
  refreshBudget(sim);
  const s = sim.metrics.summary();
  const saved = s.strongOnlyCost > 0 ? 1 - s.cost / s.strongOnlyCost : 0;
  const spendFor = (v) => s.hasLive ? v.stats.cost : v.stats.simCost || 0;
  const rows = sim.villagers.map((v) => {
    const lane = v.thinking ? `<span class="lane ${v.thinking} busy"></span>` : v.stats.lastLane ? `<span class="lane ${v.stats.lastLane}"></span>` : '<span class="lane idle"></span>';
    return `<tr data-id="${v.id}" class="${v === state.selected ? 'sel' : ''}"><td>${lane}</td><td>${esc(v.first)}</td><td>${INTENT_LABEL[v.stats.lastIntent] || '-'}</td><td>${esc(v.stats.lastReplyLabel || v.stats.lastModel)}</td><td class="num">${v.stats.lastLatency ? ms(v.stats.lastLatency) : '-'}</td><td class="num">${v.stats.lastTps ? Math.round(v.stats.lastTps) : '-'}</td><td class="num">${usd(spendFor(v))}</td></tr>`;
  }).join('');
  const callsFor = (v) => s.hasLive ? v.stats.modelCalls : v.stats.simCalls;
  const people = sim.villagers.filter((v) => callsFor(v) > 2);
  const per = (v) => spendFor(v) / callsFor(v);
  const avgMs = (v) => (s.hasLive ? v.stats.msSum : v.stats.simMs) / callsFor(v);
  const cheap = people.slice().sort((a, b) => per(a) - per(b)).slice(0, 3);
  const quick = people.slice().sort((a, b) => avgMs(a) - avgMs(b)).slice(0, 3);
  const dear = people.slice().sort((a, b) => per(b) - per(a)).slice(0, 3);
  const board = people.length ? `<h3>Leaderboard</h3><div class="board">
      <div><div class="k">Cheapest per thought</div>${cheap.map((v) => `<div>${esc(v.first)} <span class="muted">${usd(per(v))}</span></div>`).join('')}</div>
      <div><div class="k">Fastest on average</div>${quick.map((v) => `<div>${esc(v.first)} <span class="muted">${ms(avgMs(v))}</span></div>`).join('')}</div>
      <div><div class="k">Priciest per thought</div>${dear.map((v) => `<div>${esc(v.first)} <span class="muted">${usd(per(v))}</span></div>`).join('')}</div></div>` : '';
  $('#modelsBody').innerHTML = `
    <p class="small"><b>${s.liveReplies} live replies</b> · ${s.simulatedReplies} simulated · ${s.cached} cached</p>
    ${s.fallbacks ? `<p class="small">${s.modelRetries} routing fallbacks · ${s.replacements} live responses replaced<br>${esc(reasonCounts(s.fallbackReasons))}</p>` : ''}
    <div class="stats">
      <div class="stat"><div class="k">Thoughts</div><div class="v">${s.calls}</div></div>
      <div class="stat"><div class="k">Spend${sim.metrics.hasLive() ? ' (live)' : ' (simulated)'}</div><div class="v">${usd(s.spend)}</div></div>
      <div class="stat"><div class="k">All on strong would be</div><div class="v">${usd(s.strongOnlyCost)}</div></div>
      <div class="stat"><div class="k"><span class="lane fast"></span> Fast avg</div><div class="v">${ms(s.fastAvgMs)}</div></div>
      <div class="stat"><div class="k"><span class="lane strong"></span> Strong avg</div><div class="v">${ms(s.strongAvgMs)}</div></div>
      <div class="stat"><div class="k">Escalated</div><div class="v">${s.escalated}</div></div>
      <div class="stat"><div class="k">Fast speed</div><div class="v">${tps(s.fastTps)}</div></div>
      <div class="stat"><div class="k">Strong speed</div><div class="v">${tps(s.strongTps)}</div></div>
      <div class="stat"><div class="k">Cache · fallbacks</div><div class="v">${s.cached} · ${s.fallbacks}</div></div>
    </div>
    <div class="small muted">${s.fast} fast · ${s.strong} strong · ${saved >= 0 ? 'routing saved' : 'routing cost an extra'} ${Math.abs(saved * 100).toFixed(0)}% · cache saved ${usd(s.cacheSaved)} · effort ${sim.settings.effort} · ${routingLabel(sim.settings.routing)}. Speed is output tokens over the whole call, waiting included.</div>
    <div class="bar"><i style="width:${(s.fastShare * 100).toFixed(1)}%"></i></div>
    <table><thead><tr><th></th><th>Villager</th><th>Doing</th><th>Model</th><th class="num">Took</th><th class="num">tok/s</th><th class="num">Cost</th></tr></thead><tbody>${rows}</tbody></table>
    ${board}`;
  $('#modelsBody').querySelectorAll('tbody tr').forEach((tr) => tr.onclick = () => { state.selected = sim.byId[tr.dataset.id]; setTab('inspect'); });
}

function routingLabel(r) { return { auto: 'Nexus Auto', economy: 'Economy', mixed: 'Mixed village', 'two-lane': 'two lanes', 'fast-only': 'fast only', 'strong-only': 'strong only' }[r] || r; }

function renderRouter(sim) {
  const items = sim.routerLog.slice(-60).reverse().map((e) => {
    const verdict = `${e.score.toFixed(2)} ${e.score >= e.threshold ? '≥' : '<'} ${e.threshold.toFixed(2)}`;
    const after = e.done ? ` · ${esc(String(e.served || '').split('/').pop())} · ${ms(e.latencyMs)}${e.tps ? ' · ' + tps(e.tps) : ''} · ${usd(e.cost)}${e.liveRequest ? ' live request' : e.cached ? '' : ' simulated'}` : ' · thinking…';
    return `<li><span class="at">${e.at}</span><b>${esc(e.name)}</b> ${INTENT_LABEL[e.intent] || e.intent} <span class="tag ${e.lane}">${e.lane}</span>${e.escalated ? '<span class="tag esc">escalated</span>' : ''}${e.escalatedTo ? '<span class="tag esc">asked for more</span>' : ''}${e.cached ? '<span class="tag">cache</span>' : ''}${e.replacementReason ? `<span class="tag bad">Simulated · ${esc(e.replacementReason)}</span>` : ''}${e.fallbackFrom ? `<span class="tag bad">Auto fallback · ${esc(String(e.fallbackFrom).split('/').pop())} · ${esc(e.fallbackReason || '')}</span>` : ''}${e.done && !e.cached ? `<button class="wi" data-wi="${e.id}">What if?</button>` : ''}${e.done && e.say ? `<button class="wi" data-flag="${e.id}" title="Flag this line"${e.flagged ? ' disabled' : ''}>${e.flagged ? 'Flagged' : 'Flag'}</button>` : ''}<div class="parts">${verdict}${e.bump ? ` (budget +${e.bump})` : ''} · ${e.parts.map(([k, v]) => `${esc(k)} ${v > 0 ? '+' : ''}${v}`).join(', ')}${after}</div></li>`;
  });
  $('#tab-router').innerHTML = `<p class="small muted">Each thought gets an importance score. At effort ${sim.settings.effort} the bar is ${(0.78 - 0.5 * { low: 0.1, normal: 0.45, high: 0.75, max: 1 }[sim.settings.effort]).toFixed(2)}: below it goes fast, at or above goes strong. Fast replies that reach for a plot action get asked again on the strong lane. Tap What if? to hear the other lane answer the same moment, or Flag to report a line that went wrong.</p><ul class="log">${items.join('')}</ul>`;
  $('#tab-router').querySelectorAll('[data-wi]').forEach((b) => b.onclick = () => state.whatIf.open(+b.dataset.wi));
  $('#tab-router').querySelectorAll('[data-flag]').forEach((b) => b.onclick = () => state.ops.openFlag(+b.dataset.flag));
}

function renderInspect(sim) {
  const v = state.selected;
  if (!v) { $('#tab-inspect').innerHTML = '<p class="muted">Tap a villager to see what they think.</p>'; return; }
  const ops = Object.entries(v.opinions).filter(([id]) => sim.byId[id]).map(([id, o]) => [sim.byId[id], o]).sort((a, b) => b[1] - a[1]);
  const fmt = ([o, n]) => `<div class="opinion-row"><span>${esc(o.first)}</span><span style="color:${n >= 0 ? 'var(--good)' : 'var(--bad)'}">${n > 0 ? '+' : ''}${Math.round(n)}</span></div>`;
  const rumors = [...v.rumors].map((id) => sim.rumors.get(id)).filter(Boolean);
  const [sus, lvl] = topSuspect(v);
  const inv = Object.entries(v.inventory).filter(([, n]) => n > 0).map(([g, n]) => `${n} ${g}`).join(', ') || 'nothing';
  $('#tab-inspect').innerHTML = `
    <div class="inspect-head"><span id="inspectFace"></span><h3 style="margin:0">${esc(v.name)}</h3></div>
    <dl class="kv"><dt>Role</dt><dd>${esc(v.role)}</dd><dt>Mood</dt><dd>${v.mood > 0.3 ? 'cheerful' : v.mood < -0.3 ? 'sour' : 'steady'}</dd>
    <dt>Thinks of you</dt><dd>${opinionWord(sim.opinion(v, sim.player))} (${Math.round(sim.opinion(v, sim.player))})</dd>
    <dt>Leaning</dt><dd>${v.lean > 0.25 ? 'your way' : v.lean > 0.05 ? 'warming to you' : 'undecided'}</dd>
    <dt>Purse</dt><dd>${v.coins} coins · ${esc(inv)}</dd>
    ${sim.theft && sus ? `<dt>Suspects</dt><dd>${esc(sim.byId[sus]?.first)} (${lvl.toFixed(2)})</dd>` : ''}
    <dt>Models</dt><dd>${v.stats.calls} thoughts · ${usd(sim.metrics.hasLive() ? v.stats.cost : v.stats.simCost || 0)} · last ${esc(v.stats.lastReplyLabel || v.stats.lastModel)}</dd></dl>
    ${v.grudges.filter((g) => g.weight > 0.05).length ? `<h3>Grudges</h3>${v.grudges.filter((g) => g.weight > 0.05).map((g) => `<div class="small">${esc(sim.byId[g.to].first)}: ${esc(g.reason)} (${g.weight.toFixed(2)})</div>`).join('')}` : ''}
    <h3>Likes most</h3>${ops.slice(0, 3).map(fmt).join('')}
    <h3>Likes least</h3>${ops.slice(-3).reverse().map(fmt).join('')}
    <h3>Has heard</h3>${rumors.length ? rumors.slice(-6).map((r) => `<div class="small">“${esc(r.claim)}”</div>`).join('') : '<div class="small muted">No news.</div>'}
    <h3>Remembers about you</h3>${(v.playerMemory || []).length ? v.playerMemory.slice().reverse().map((m) => `<div class="small">Day ${m.day}: ${esc(m.text)}</div>`).join('') : '<div class="small muted">Nothing yet. Villagers think back on you at nightfall.</div>'}
    <h3>Daily round</h3><div class="small round">${dailyRound(v, scheduledPlace, (k) => sim.placeName(k)).map((r) => `<span>${hhmm(r.from)} ${esc(r.name)}</span>`).join(' → ')}</div>
    <div class="small muted">${sim.weather === 'rain' ? 'Rain today: people who’d stand outside go to the tavern. ' : ''}Now at ${esc(sim.placeName(sim.whereIs(v)))}.</div>
    <button id="findBtn">Walk to ${esc(v.first)}</button>
    <h3>Remembers</h3>${v.memory.slice(-6).reverse().map((m) => `<div class="small">${esc(m)}</div>`).join('') || '<div class="small muted">Nothing yet.</div>'}`;
  const expr = expressionFor(sim, v);
  $('#inspectFace').replaceChildren(portraitCanvas(v, expr, 3));
  $('#inspectFace').title = `${v.first} looks ${EXPRESSION_WORD[expr]}`;
  $('#findBtn').onclick = () => { if (!sim.walkPlayerTo(Math.round(v.x), Math.round(v.y) + 1)) sim.walkPlayerTo(Math.round(v.x), Math.round(v.y)); };
}

// Add-on 43: one settings list, shown in the side tab during a game and from the start screen.
function renderSettings(target = $('#tab-settings'), { dialog = false } = {}) {
  const st = state.settings;
  const sim = state.sim;
  const inGame = !!sim && !dialog;
  const seg = (key, opts, label, note = '') => `<div class="setting" role="group" aria-label="${esc(label)}"><span class="label">${label}</span><div class="seg" data-key="${key}">${opts.map(([v, l, dis]) => `<button data-v="${v}" aria-pressed="${String(st[key]) === String(v)}" class="${String(st[key]) === String(v) ? 'on' : ''}" ${dis ? 'disabled' : ''}>${l}</button>`).join('')}</div>${note ? `<div class="small muted">${note}</div>` : ''}</div>`;
  const head = (t) => `<h3 class="set-head">${t}</h3>`;
  target.innerHTML =
    head(tr('set.playing')) +
    seg('lang', [['en', 'English'], ['es', 'Español']], tr('set.lang'), tr('set.langNote')) +
    seg('speed', [[0.5, '½×'], [1, '1×'], [2, '2×'], [4, '4×']], tr('set.speed'), 'Also - and = on the keyboard.') +
    seg('textSize', [[1, 'Normal'], [1.25, 'Large'], [1.5, 'Largest']], tr('set.textSize')) +
    seg('music', [[0, 'Off'], [0.4, 'Quiet'], [0.8, 'Normal']], tr('set.music'), 'Changes with the time of day and during the meeting.') +
    seg('sfx', [[0, 'Off'], [0.5, 'Quiet'], [1, 'Normal']], tr('set.sfx')) +
    seg('voices', [['off', 'Off'], ['talk', 'Who you’re talking to'], ['near', 'Everyone near you']], tr('set.voices'), voices.available ? 'Read aloud by your browser’s own voices, each villager pitched their own way. Free and on your device.' : 'This browser has no built-in voices.') +
    head(tr('set.seeing')) +
    seg('art', [['village', 'Village 3D'], ['pixel', 'Pixel art'], ['simple', 'Simple shapes'], ['3d', 'Light 3D']], tr('set.art'), 'All drawn by code, no image or model files. Village 3D is the full town; Light 3D is lighter for older phones. Both need WebGL and fall back to pixel art without it.') +
    seg('colors', [['default', 'Standard'], ['cb', 'Colour-blind safe'], ['contrast', 'High contrast']], tr('set.colors'), 'Lanes also differ by shape: circle for fast, diamond for strong.') +
    seg('reducedMotion', [[false, 'Normal motion'], [true, 'Reduced motion']], tr('set.motion')) +
    seg('showMarkers', [[true, 'Show lane markers'], [false, 'Hide']], tr('set.markers'), 'Circle = fast lane, diamond = strong lane.') +
    seg('announce', [['near', 'Lines near you'], ['talk', 'Only who you’re talking to'], ['off', 'Off']], tr('set.announce'), 'What a screen reader reads out as villagers speak. L reads where you are; H lists every key.') +
    (inGame ? head(tr('set.models')) +
    seg('provider', [['demo', 'Demo (simulated)'], ['live', 'Live Fireworks', !state.live]], 'Models', state.live ? 'Live calls go through the Hamlet server, which holds your key.' : 'Live needs the Hamlet server running with FIREWORKS_API_KEY.') +
    seg('routing', [['auto', 'Nexus Auto'], ['economy', 'Economy'], ['mixed', 'Mixed village'], ['two-lane', 'Two lanes'], ['fast-only', 'Fast only'], ['strong-only', 'Strong only']], 'Routing', 'Economy requests Nemotron. Mixed village assigns 12 Nemotron, 5 GLM and 3 DeepSeek. Both use Nexus Auto for important decisions and unavailable models.') +
    seg('effort', [['low', 'Low'], ['normal', 'Normal'], ['high', 'High'], ['max', 'Max']], 'Effort', 'Higher effort lowers the bar for the strong lane. Nexus has no documented API field for effort yet, so Hamlet’s own router applies it.') +
    seg('thinkRate', [['calm', 'Calm'], ['normal', 'Normal'], ['lively', 'Lively']], 'How often villagers think') +
    seg('budgetPerHourUsd', [[1, '$1/h'], [3, '$3/h'], [10, '$10/h']], 'Budget per hour', 'Above budget, the router raises the bar so fewer thoughts go strong.') +
    seg('sessionCapUsd', [[0.5, '$0.50'], [1, '$1'], [2, '$2']], 'Session spend cap', 'Live calls stop here; the server enforces its own cap too.') +
    seg('smallTalkCache', [[true, 'On'], [false, 'Off']], 'Small-talk cache', 'A villager may repeat a line of their own small talk once a day without a model call.') +
    seg('parallel', [['all', 'All 20 at once'], ['limited', 'Up to 12']], 'Thinking in parallel') +
    (state.live ? '' : seg('demoFailures', [[true, 'Show now and then'], [false, 'Never']], 'Simulated failures', 'Demo only: about 1 call in 200 fails and the fallback model answers, so you can see the switch.')) : '') +
    (state.features?.analytics ? seg('shareStats', [[true, 'Share'], [false, 'Don’t share']], 'Anonymous play stats', 'How long games last, which endings people reach and where they stop. No names, nothing you type. Off if your browser asks sites not to track.') : '') +
    `<div class="setting"><div class="row"><button id="resetPrefsBtn">${esc(tr('set.reset'))}</button><button id="keysBtn">${esc(tr('set.keys'))}</button><button id="tutBtn">${esc(tr('set.tutorial'))}</button><button id="setFeedbackBtn">${esc(tr('set.feedback'))}</button></div><div class="small muted">Your settings are kept in this browser for next time.</div></div>` +
    (inGame ? `<div class="setting"><span class="label">Your game</span><div class="row"><button id="saveBtn">Save now</button><button id="loadBtn">Load last save</button><button id="newGameBtn">New game</button>${state.features?.cloudSave ? '<button id="codeSaveBtn">Save to a code</button>' : ''}<button id="fbBtn2">Send feedback</button></div><div class="small muted">Hamlet also saves on its own at the start of each day, in this browser only. Live calls in flight are dropped when you load.</div></div>` : '');
  target.querySelectorAll('.seg').forEach((g) => g.querySelectorAll('button').forEach((b) => b.onclick = () => {
    const key = g.dataset.key;
    let v = b.dataset.v;
    if (v === 'true' || v === 'false') v = v === 'true';
    else if (!isNaN(+v) && key !== 'effort') v = +v;
    st[key] = v;
    if (sim) { sim.settings[key] = v; if (key === 'provider') sim.capReached = false; }
    if (key in PREFS) savePrefs(store, st);
    applyLook();
    if (key === 'art' && sim) prerender(sim);
    if (key === 'art') setLook();
    if (key === 'music' || key === 'sfx') { sound.unlock(); sound.apply(); if (key === 'sfx') sound.play('blip'); }
    if (key === 'voices' && v === 'off') voices.stop();
    renderSettings(target, { dialog });
    target.querySelector(`.seg[data-key="${key}"] button.on`)?.focus?.();
  }));
  // The side tab comes first on the page, so $() finds its buttons; the dialog looks inside itself.
  const on = (id, f) => { const b = dialog ? target.querySelector('#' + id) : $('#' + id); if (b) b.onclick = f; };
  on('resetPrefsBtn', () => {
    for (const k of Object.keys(PREFS)) if (k in DEFAULT_SETTINGS && k !== 'lang') { st[k] = DEFAULT_SETTINGS[k]; if (sim) sim.settings[k] = DEFAULT_SETTINGS[k]; }
    savePrefs(store, st); applyLook(); if (sim) prerender(sim); sound.apply();
    renderSettings(target, { dialog });
    toast('Settings are back to how they started.');
  });
  on('keysBtn', () => showKeys());
  on('setFeedbackBtn', () => { closeEditor(); state.ops.openFeedback(); });
  on('tutBtn', () => { closeEditor(); if (state.sim && !state.sim.gameOver) state.tutorial.start(); else { state.wantTutorial = true; toast('The tutorial starts when you enter the village.'); } });
  if (!inGame) return;
  on('newGameBtn', () => { state.sim = null; state.keys.clear(); state.keys2?.clear(); buildStart(); });
  on('saveBtn', async () => {
    if (!state.sim || state.replay) return;
    const here = store.set('hamlet.save', state.sim.toSave());
    if (here && state.extras?.signedIn() && await state.extras.cloudSave(state.sim)) return;
    toast(here ? 'Game saved in this browser.' : 'This browser won’t let Hamlet save.', '');
  });
  on('loadBtn', () => loadGame());
  if (state.features?.cloudSave) on('codeSaveBtn', () => state.ops.saveToCode());
  on('fbBtn2', () => state.ops.openFeedback());
}

function openSettingsDialog() {
  $('#editorTitle').textContent = 'Settings';
  $('#editorActions').innerHTML = '<button id="setDone" class="primary">Done</button>';
  $('#editor').hidden = false;
  renderSettings($('#editorBody'), { dialog: true });
  $('#setDone').onclick = closeEditor;
  $('#editorClose').onclick = closeEditor;
}
function closeEditor() { $('#editor').hidden = true; state.webBig = false; if (state.mapOpen) { state.mapOpen = false; $('#editor').classList.remove('map-open'); } }

// ---------- PR 10: the town map screen ----------
function mapPlaceList(sim) {
  // Buildings and landmarks by district, in district order, for keys and screen readers.
  const places = mapPlaces(sim.world);
  const order = DISTRICTS.map((d) => d.id);
  return places.sort((a, b) => order.indexOf(a.district) - order.indexOf(b.district) || a.name.localeCompare(b.name));
}
function openMap() {
  const sim = state.sim;
  if (!sim) return;
  closeTalk();
  const list = mapPlaceList(sim);
  state.mapOpen = true;
  state.mapFocus = state.mapFocus && list.some((p) => p.key === state.mapFocus) ? state.mapFocus : null;
  $('#editor').classList.add('map-open');
  $('#editorTitle').textContent = tr('map.title');
  const legend = PIN_KINDS.filter((k) => k !== 'track' && (k !== 'you' || !state.spectator) && (k !== 'friend' || sim.companion))
    .map((k) => `<span class="pin-key"><i class="pin ${k}"></i>${esc(tr('map.pin.' + k))}</span>`).join('');
  const groups = DISTRICTS.map((d) => {
    const items = list.filter((p) => p.district === d.id);
    if (!items.length) return '';
    return `<div class="map-group"><b>${esc(districtName(d.id))}</b>${items.map((p) => `<button class="link map-place" data-key="${esc(p.key)}">${esc(p.name)}</button>`).join('')}</div>`;
  }).join('');
  $('#editorBody').innerHTML = `<canvas id="mapCanvas" class="town-map" aria-label="${esc(tr('map.aria'))}"></canvas>` +
    `<div class="map-legend small">${legend}</div>` +
    `<p class="small muted">${esc(tr(state.spectator ? 'map.hintWatch' : 'map.hint'))}</p>` +
    `<details class="map-places"><summary>${esc(tr('map.places'))}</summary><div class="map-groups">${groups}</div></details>`;
  $('#editorActions').innerHTML = `${state.track ? `<button id="mapClear">${esc(tr('map.clear'))}</button>` : ''}<button id="mapDone" class="primary">${esc(tr('map.close'))}</button>`;
  $('#editor').hidden = false;
  const c = $('#mapCanvas');
  c.onpointerdown = (e) => {
    const r = c.getBoundingClientRect();
    const hit = hitMap(state.mapRegions || [], e.clientX - r.left, e.clientY - r.top);
    if (!hit) return;
    if (hit.kind === 'villager') state.selected = sim.byId[hit.villager] || state.selected;
    goTo(hit);
  };
  for (const b of $('#editorBody').querySelectorAll('.map-place')) {
    b.onclick = () => { const p = list.find((x) => x.key === b.dataset.key); if (p) goTo({ kind: 'place', key: p.key, label: p.name, x: p.x, y: p.y }); };
    b.onfocus = () => { state.mapFocus = b.dataset.key; drawMapScreen(); };
  }
  $('#mapDone').onclick = closeEditor;
  $('#editorClose').onclick = closeEditor;
  const clr = document.querySelector('#mapClear');
  if (clr) clr.onclick = () => { state.track = null; openMap(); };
  drawMapScreen();
  state.tutorial?.note?.('map', true);
  announce(tr('map.opened'), true);
}
function drawMapScreen() {
  const sim = state.sim, c = document.querySelector('#mapCanvas');
  if (!sim || !c) return;
  const r = c.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(200, Math.round(r.width || 600)), h = Math.max(140, Math.round(r.height || (w * H) / W));
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const names = Object.fromEntries(DISTRICTS.map((d) => [d.id, districtName(d.id)]));
  const out = drawTownMap(g, sim, w, h, { pins: mapPins(sim, { track: state.track, spectator: state.spectator }), names, focusKey: state.mapFocus, selectedId: state.selected?.id });
  state.mapRegions = out.regions;
}
// Walk to a place, pin or villager picked on the map, and set the way-marker.
function goTo(item) {
  const sim = state.sim;
  if (!sim) return;
  if (state.spectator) { state.mapFocus = item.key || null; return drawMapScreen(); }
  const label = item.label || item.key;
  state.track = item.villager ? { id: item.villager, label } : { x: item.x, y: item.y, label, key: item.key };
  const to = walkTargetOf(sim, item);
  const ok = sim.walkPlayerTo(to.x, to.y) || sim.walkPlayerTo(to.x, to.y + 1) || sim.walkPlayerTo(to.x, to.y - 1) || sim.walkPlayerTo(to.x + 1, to.y) || sim.walkPlayerTo(to.x - 1, to.y);
  closeEditor();
  toast(tr(ok ? 'map.walking' : 'map.marked', { place: label }));
  announce(tr(ok ? 'map.walking' : 'map.marked', { place: label }), true);
}
// Arrow keys move the focus ring between places; Enter walks there.
function mapKey(e) {
  const list = mapPlaceList(state.sim);
  const btns = [...document.querySelectorAll('#editorBody .map-place')];
  if (e.code === 'Escape' || e.code === 'KeyM') { closeEditor(); return true; }
  if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.code)) {
    const i = Math.max(-1, list.findIndex((p) => p.key === state.mapFocus));
    const step = e.code === 'ArrowRight' || e.code === 'ArrowDown' ? 1 : -1;
    const p = list[(i + step + list.length) % list.length];
    state.mapFocus = p.key;
    announce(`${p.name}, ${districtName(p.district)}.`, true);
    drawMapScreen();
    return true;
  }
  if (e.code === 'Enter' && state.mapFocus && !(e.target && e.target.tagName === 'BUTTON')) {
    const p = list.find((x) => x.key === state.mapFocus);
    if (p) goTo({ kind: 'place', key: p.key, label: p.name, x: p.x, y: p.y });
    return true;
  }
  return !!btns.length && false;
}

function showKeys() {
  $('#editorTitle').textContent = 'Keyboard keys';
  const coopKeys = state.sim?.companion ? [['I J K L', 'second player walks (read the scene with V instead of L)'], ['O', 'second player talks to whoever is nearest']] : [];
  const villageKeys = active3d()?.village ? [['Drag', 'move the camera'], ['Right-drag or Shift-drag', 'turn the camera'], ['Wheel or pinch', 'zoom the camera'], ['F', 'follow yourself again'], ['N', 'face north'], ['Q (Shift+Q)', 'turn the view']] : [];
  $('#editorBody').innerHTML = `<dl class="keys">${[...KEY_HELP, ...coopKeys, ...villageKeys].map(([k, d]) => `<dt><kbd>${esc(k)}</kbd></dt><dd>${esc(d)}</dd>`).join('')}</dl>`;
  $('#editorActions').innerHTML = '<button id="keysDone" class="primary">Done</button>';
  $('#editor').hidden = false;
  $('#keysDone').onclick = closeEditor;
  $('#editorClose').onclick = closeEditor;
  $('#keysDone').focus?.();
}

// ---------- talking ----------
function openTalk(v, by = 'player') {
  const sim = state.sim;
  state.talkWith = v;
  state.talkBy = by === 'companion' && sim.companion ? 'companion' : 'player';
  state.selected = v;
  $('#talkName').textContent = v.name;
  $('#talkRole').textContent = v.role;
  refreshTalkFace();
  const quest = [];
  const word = questFor(sim, v, 'word');
  if (word) quest.push(['deliver', tr('act.deliver', { name: sim.byId[word.giver].first })]);
  const fq = questFor(sim, v, 'fetch');
  if (fq) quest.push(['give', tr('act.give', { good: fq.good })]);
  const groups = talkGroups(quest, v.makes ? tr('act.buy', { good: v.makes }) : null);
  if (state.talkBy === 'companion') $('#talkRole').textContent = tr('talk.friend', { role: v.role });
  let n = 0;
  $('#talkActions').innerHTML = groups.map((g) => `<div class="act-group${g.key === 'quest' ? ' quest' : ''}"><span class="act-label">${esc(tr(g.label))}</span>${g.acts.map(([a, l]) => { const i = n++; return `<button data-act="${a}"${i < 9 ? ` aria-keyshortcuts="${i + 1}"` : ''}>${i < 9 ? `<span class="kn" aria-hidden="true">${i + 1}</span>` : ''}${esc(l)}</button>`; }).join('')}</div>`).join('');
  const acts = groups.flatMap((g) => g.acts);
  $('#talkActions').querySelectorAll('button[data-act]').forEach((b) => b.onclick = () => talkAct(b.dataset.act));
  $('#talkSub').hidden = true;
  $('#talk').hidden = false;
  document.body.classList.toggle('talking', true);
  state.tutorial.note('talk');
  announce(`Talking to ${v.name}, ${v.role}. Press 1 to ${Math.min(9, acts.length)} to pick what to say, Esc to leave.`, true);
  $('#talkActions').querySelector('button')?.focus?.({ preventScroll: true });
}
// Talk actions in groups: the errand first, then talking, swaying, and trading.
function talkGroups(quest, buyLabel) {
  return [
    { key: 'quest', label: 'talk.grpQuest', acts: quest },
    { key: 'talk', label: 'talk.grpTalk', acts: [['chat', tr('act.chat')], ['ask_news', tr('act.ask_news')], ['say', tr('act.say')]] },
    { key: 'sway', label: 'talk.grpSway', acts: [['plead', tr('act.plead')], ['spread', tr('act.spread')]] },
    { key: 'trade', label: 'talk.grpTrade', acts: [['gift', tr('act.gift')], ...(buyLabel ? [['buy', buyLabel]] : [])] },
  ].filter((g) => g.acts.length);
}
function talkBody() { const sim = state.sim; return state.talkBy === 'companion' && sim?.companion ? sim.companion : sim?.player; }
function closeTalk() { state.talkWith = null; state.talkBy = 'player'; $('#talk').hidden = true; document.body.classList.toggle('talking', false); listener?.stop(); }

// Add-on 17: the face of whoever you're talking to, updated after each reply.
function refreshTalkFace() {
  const sim = state.sim, v = state.talkWith;
  if (!v || !sim) return;
  const expr = expressionFor(sim, v);
  const box = $('#talkFace');
  if (box && box.dataset.k !== v.id + expr) {
    box.dataset.k = v.id + expr;
    box.replaceChildren(portraitCanvas(v, expr, 3));
    box.title = `${v.first} looks ${EXPRESSION_WORD[expr]}`;
  }
  $('#talkFeel').textContent = `Looks ${EXPRESSION_WORD[expr]} · thinks you’re ${opinionWord(sim.opinion(v, sim.player))}`;
}

// Add-on 19: say your line out loud. The words land in the Say box for you to check.
let listener = null;
function wireMic() {
  const btn = $('#micBtn');
  if (!btn) return;
  if (!canListen(window)) { btn.hidden = true; return; }
  const lang = state.settings.lang === 'es' ? 'es-ES' : 'en-US';
  if (listener && listener.lang !== lang) { listener.stop(); listener = null; }
  listener ||= createListener({
    lang,
    onText: (text, final) => { const box = $('#sayText'); if (box) { box.value = text.slice(0, 120); if (final) box.focus(); } },
    onState: (s, why) => {
      const b = $('#micBtn');
      if (b) { b.classList.toggle('on', s === 'listening'); b.textContent = s === 'listening' ? tr('talk.listening') : tr('talk.speak'); }
      if (s === 'error' && why === 'not-allowed') toast('Hamlet can’t hear you: the browser blocked the microphone.', 'warn');
    },
  });
  btn.onclick = () => (listener.on ? listener.stop() : listener.start());
}

function talkAct(act) {
  const sim = state.sim;
  const v = state.talkWith;
  if (!v) return;
  const sub = $('#talkSub');
  if (act === 'spread') {
    const known = [...sim.player.rumors].map((id) => sim.rumors.get(id)).filter((r) => r && r.source !== 'player');
    const people = sim.villagers.filter((o) => o !== v && !o.visitor);
    sub.innerHTML = (known.length ? known.slice(-5).map((r) => `<button class="claim" data-r="${r.id}">Pass on: “${esc(r.claim)}”</button>`).join('') : '<span class="muted small">You haven’t heard any news yet. Ask around.</span>') +
      `<div style="width:100%;display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:6px"><span class="small muted">Or make something up about</span><select id="spreadWho">${people.map((o) => `<option value="${o.id}">${esc(o.first)}</option>`).join('')}</select>
      <button data-tone="praise">Praise</button><button data-tone="smear">Smear</button>${sim.theft ? '<button data-tone="blame">Blame for the chapel box</button>' : ''}</div>`;
    sub.hidden = false;
    sub.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => doAct('spread', { rumorId: b.dataset.r }));
    sub.querySelectorAll('[data-tone]').forEach((b) => b.onclick = () => doAct('spread', { aboutId: $('#spreadWho').value, tone: b.dataset.tone }));
    return;
  }
  if (act === 'say') {
    sub.innerHTML = `<input id="sayText" maxlength="120" placeholder="${esc(tr('talk.placeholder', { name: v.first }))}" autocomplete="off"><button id="micBtn" title="Speak instead of typing">${esc(tr('talk.speak'))}</button><button id="sayBtn" class="primary">${esc(tr('talk.say'))}</button>`;
    sub.hidden = false;
    wireMic();
    const go = () => { const t = $('#sayText').value.trim(); if (t) doAct('say', { text: t }); };
    $('#sayBtn').onclick = go;
    $('#sayText').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') go(); };
    $('#sayText').focus();
    return;
  }
  doAct(act, {});
}

function doAct(act, payload) {
  const sim = state.sim;
  const v = state.talkWith;
  const r = sim.playerAction(act, { villagerId: v.id, by: state.talkBy, ...payload });
  if (!r.ok) { toast(r.why, 'warn'); announce(r.why, true); }
  else { sound.play(act === 'gift' || act === 'buy' ? 'coin' : 'blip'); state.tutorial.note('act', act); }
  $('#talkSub').hidden = true;
}

function showOffer(o) {
  document.querySelectorAll('.toast.offer').forEach((t) => t.remove());
  if (!o) return;
  const sim = state.sim;
  const v = sim.byId[o.from];
  const el = toast(`${v.first} offers ${o.qty} ${o.good} for ${o.price} coins${o.price > o.fair * 1.3 ? ' (steep)' : ''}.`, 'offer', 20000);
  el.innerHTML += `<div class="row"><button class="primary">Buy</button><button>No thanks</button></div>`;
  const [buy, no] = el.querySelectorAll('button');
  buy.onclick = () => { const r = sim.acceptOffer(); if (!r.ok && r.why) toast(r.why, 'warn'); el.remove(); };
  no.onclick = () => { sim.declineOffer(); el.remove(); };
}

function toast(text, kind = '', ttl = 6000) {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = text;
  $('#toasts').prepend(el);
  while ($('#toasts').children.length > 4) $('#toasts').lastChild.remove();
  setTimeout(() => el.remove(), ttl);
  return el;
}

function showEnd(g) {
  const sim = state.sim;
  const s = g.summary;
  $('#endTitle').textContent = tr(g.win ? 'end.win' : 'end.lose', { errand: sim.errand.title });
  $('#endReason').textContent = g.reason;
  const found = store.get('hamlet.endings', {});
  const fresh = g.ending && !found[g.ending];
  if (g.ending && !state.replay) { found[g.ending] = (found[g.ending] || 0) + 1; store.set('hamlet.endings', found); }
  $('#replayNote').hidden = !state.replay;
  if (state.replay) $('#replayNote').textContent = `You’re looking at someone’s finished game: ${sim.errand.title}, seed ${sim.seed}. The village behind this card is as they left it.`;
  const code = scenarioCode({ seed: sim.seed, errand: sim.errand.custom ? 'custom' : sim.errand.id, effort: sim.settings.effort });
  $('#endEnding').innerHTML = g.ending ? `<b>${esc(g.endingTitle)}</b>${fresh ? ' <span class="tag">new ending</span>' : ''} <span class="muted">${esc(g.endingLine)} Endings found: ${Object.keys(found).length} of ${Object.keys(ENDINGS).length}.</span>${g.favours ? ` <span class="muted">Favours done: ${g.favours}.</span>` : ''}` : '';
  $('#endCode').innerHTML = code ? `Replay this village with code <b>${code}</b> <button id="copyCode">Copy link</button>` : 'Share your errand from the start screen with its HAMS1 code.';
  if (code) $('#copyCode').onclick = async () => {
    const url = `${location.origin || ''}${location.pathname || ''}?play=${code}`;
    try { await navigator.clipboard.writeText(url); toast('Link copied.'); } catch { toast(url); }
  };
  if (!state.replay && store.get('hamlet.save', null)?.sim?.seed === sim.seed) store.del('hamlet.save');
  $('#endStats').innerHTML = `<div class="stats">
    <div class="stat"><div class="k">Thoughts</div><div class="v">${s.calls}</div></div>
    <div class="stat"><div class="k">Fast lane</div><div class="v">${(s.fastShare * 100).toFixed(0)}%</div></div>
    <div class="stat"><div class="k">Escalated</div><div class="v">${s.escalated}</div></div>
    <div class="stat"><div class="k">${s.hasLive ? 'Live spend' : 'Simulated'}</div><div class="v">${usd(s.spend)}</div></div>
    <div class="stat"><div class="k">All strong</div><div class="v">${usd(s.strongOnlyCost)}</div></div>
    <div class="stat"><div class="k">Fast / strong avg</div><div class="v">${ms(s.fastAvgMs)} / ${ms(s.strongAvgMs)}</div></div></div>
    <p class="small muted">${s.liveReplies} live replies · ${s.simulatedReplies} simulated · ${s.cached} cached · ${s.fallbacks} fallbacks</p>`;
  const rep = nexusReport(sim);
  $('#endReport').innerHTML = reportHtml(rep, { esc, usd });
  $('#reportDownload').onclick = () => downloadJson(rep, `hamlet-nexus-report-${rep.seed}.json`);
  try { state.recap.show(g); } catch (err) { console.warn('recap card', err); }
  if (state.replay) $('#dailyBox').hidden = true; else renderDaily(sim, g).catch((err) => console.warn('daily', err));
  state.extras?.renderWeekly(sim, g).catch((err) => console.warn('weekly', err));
  state.extras?.wireReplayButton(sim);
  try { paintVoteMap(sim); } catch (err) { console.warn('vote map', err); }
  $('#endScreen').hidden = false;
}

// ---------- input ----------
function wireInput() {
  const keyMap = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
  // Add-on 49: the second player walks with I J K L.
  const keyMap2 = { KeyI: 'up', KeyK: 'down', KeyJ: 'left', KeyL: 'right' };
  addEventListener('keydown', (e) => {
    if (!$('#startScreen').hidden) return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const sim = state.sim;
    if (!sim) return;
    if (state.whatIf?.isOpen()) { if (e.code === 'Escape') state.whatIf.close(); return; }
    if (state.mapOpen) { if (mapKey(e)) e.preventDefault(); return; }
    if (e.target.tagName === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter')) return; // let the focused button take it
    if (sim.companion && keyMap2[e.code]) { (state.keys2 ||= new Set()).add(keyMap2[e.code]); e.preventDefault(); return; }
    if (sim.companion && e.code === 'KeyO') { const v = sim.nearestVillager(2.5, sim.companion); if (v) openTalk(v, 'companion'); e.preventDefault(); return; }
    if (keyMap[e.code]) { state.keys.add(keyMap[e.code]); e.preventDefault(); }
    if (state.spectator) { if (e.code === 'KeyM') { openMap(); e.preventDefault(); } return; } // watching: the map is view-only
    if (e.code === 'KeyE' || e.code === 'Space') { const v = sim.nearestVillager(2.5); if (v) openTalk(v); e.preventDefault(); }
    if (e.code === 'Escape') { if (!$('#editor').hidden) closeEditor(); else closeTalk(); }
    if (e.code === 'KeyP') sim.paused = !sim.paused;
    const vl = village();
    if (vl && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.code === 'KeyF') { vl.focus(); state.zoom = 'follow'; e.preventDefault(); return; }
      if (e.code === 'KeyN') { vl.reset(); e.preventDefault(); return; }
      if (e.code === 'KeyQ') { vl.rotate(e.shiftKey ? -40 : 40, 0); e.preventDefault(); return; }
    }
    if (e.ctrlKey || e.metaKey || e.altKey || !$('#editor').hidden) return;
    const a = keyAction(e.code, { talkOpen: !$('#talk').hidden });
    if (a) { doKey(a); e.preventDefault(); }
  });
  addEventListener('keyup', (e) => { if (keyMap[e.code]) state.keys.delete(keyMap[e.code]); if (keyMap2[e.code]) state.keys2?.delete(keyMap2[e.code]); });
  addEventListener('blur', () => { state.keys.clear(); state.keys2?.clear(); });
  // A tap on the town: talk to or walk to a villager, or walk to the spot
  // (or, in the village look, to the door of the building tapped).
  function tapAt(clientX, clientY) {
    const sim = state.sim;
    if (!sim) return;
    const cam = camera();
    const r = canvas.getBoundingClientRect();
    const sx = clientX - r.left, sy = clientY - r.top;
    let wx, wy, hit = null, hd = 1.1;
    const soft = () => { if (cam.village) town3d.focusSoft(); };
    if (cam.three) {
      const g = cam.unproject(sx, sy);
      if (!g) return;
      [wx, wy] = g;
      hit = cam.pick(sx, sy, sim.villagers);
    } else {
      wx = ((sx - cam.ox) / cam.scale - 8) / TILE;
      wy = ((sy - cam.oy) / cam.scale - 8) / TILE;
      for (const v of sim.villagers) { const d = Math.hypot(v.x - wx, v.y - wy + 0.3); if (d < hd) { hd = d; hit = v; } }
    }
    if (hit) {
      state.selected = hit;
      if (sim.distTo(hit, sim.player) <= 3) openTalk(hit);
      else { sim.walkPlayerTo(Math.round(hit.x), Math.round(hit.y) + 1) || sim.walkPlayerTo(Math.round(hit.x), Math.round(hit.y)); if (state.tab !== 'settings') setTab('inspect'); }
      soft();
      return;
    }
    const b = cam.village ? town3d.building(sx, sy) : null;
    if (b && sim.walkPlayerTo(b.door[0], b.door[1])) return soft();
    const tx = Math.round(wx), ty = Math.round(wy);
    if (sim.walkPlayerTo(tx, ty)) return soft();
    if (cam.village) for (const [a, c] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) if (sim.walkPlayerTo(tx + a, ty + c)) return soft();
  }
  // The village look also takes drag to pan, right- or Shift-drag to turn,
  // the wheel or a pinch to zoom, and a two-finger twist to turn (Chris's build).
  const points = new Map();
  let drag = null, pinch = 0, twist = 0;
  const village = () => { const v = active3d(); return v && v.village ? v : null; };
  const gap = () => { const [a, b] = [...points.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const heading = () => { const [a, b] = [...points.values()]; return Math.atan2(a.y - b.y, a.x - b.x); };
  canvas.addEventListener('contextmenu', (e) => { if (village()) e.preventDefault(); });
  canvas.addEventListener('wheel', (e) => {
    const v = village();
    if (!v) return;
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    v.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(Math.max(-0.3, Math.min(0.3, e.deltaY * 0.00165))));
  }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => {
    if (!state.sim) return;
    if (!village()) { tapAt(e.clientX, e.clientY); return; }
    canvas.setPointerCapture?.(e.pointerId);
    points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (points.size === 2) { pinch = gap(); twist = heading(); drag = null; return; }
    drag = { x: e.clientX, y: e.clientY, rot: e.button !== 0 || e.shiftKey, moved: false };
  });
  canvas.addEventListener('pointermove', (e) => {
    const v = village();
    if (!v || !points.has(e.pointerId)) return;
    points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (points.size === 2) {
      const d = gap();
      if (d && pinch) v.scale(pinch / d);
      const a = heading();
      v.rotate(-Math.atan2(Math.sin(a - twist), Math.cos(a - twist)) / 0.006, 0);
      twist = a; pinch = d;
      return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    if (drag.rot) v.rotate(dx, dy); else v.pan(dx, dy);
    drag.x = e.clientX; drag.y = e.clientY;
  });
  const endPointer = (e, tap) => {
    points.delete(e.pointerId);
    if (tap && drag && !drag.moved && !drag.rot) tapAt(e.clientX, e.clientY);
    drag = null;
  };
  canvas.addEventListener('pointerup', (e) => endPointer(e, true));
  canvas.addEventListener('pointercancel', (e) => endPointer(e, false));
  $('#timeline').addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (!state.sim) return;
    const id = hitTimeline($('#timeline'), e.clientX, e.clientY);
    if (id != null) state.whatIf.open(id);
  });
  $('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && b.dataset.tab) { setTab(b.dataset.tab, true); state.tutorial.note('tab', b.dataset.tab); } });
  $('#pauseBtn').onclick = () => { if (state.sim) state.sim.paused = !state.sim.paused; };
  $('#speedBtn').onclick = () => { if (state.sim) setSpeed(nextSpeed(state.sim.settings.speed)); };
  const panelBtn = document.querySelector('#panelBtn');
  if (panelBtn) panelBtn.onclick = () => { document.body.classList.toggle('panel-off', !document.body.classList.contains('panel-off')); };
  const metersEl = document.querySelector('#meters');
  if (metersEl) metersEl.onclick = () => { const hud = document.querySelector('#hud'); hud?.classList.toggle('more', !hud.classList.contains('more')); };
  $('#zoomBtn').onclick = () => { state.zoom = state.zoom === 'fit' ? 'follow' : 'fit'; };
  const mapBtn = document.querySelector('#mapBtn');
  if (mapBtn) mapBtn.onclick = () => openMap();
  $('#talkClose').onclick = closeTalk;
  $('#talkHint').onclick = () => { const v = state.sim?.nearestVillager(2.5); if (v) openTalk(v); };
}

// Add-on 48: the stream strip along the bottom of the map.
function renderOverlay(sim) {
  const d = overlayData(sim);
  const f = state.focus;
  const who = f?.kind === 'villager' ? sim.byId[f.id] : null;
  $('#overlay').innerHTML = `<div class="ov-top"><b>${esc(d.title)}</b><span class="ov-mode">${esc(d.mode === 'mixed' ? 'Mixed' : tr(d.mode === 'live' ? 'ov.live' : 'ov.demo'))}</span>${who ? `<span class="ov-focus">${esc(tr('ov.watching', { name: who.first, why: tr('ov.why.' + (f.reason || 'about')) }))}</span>` : f ? `<span class="ov-focus">${esc(tr('ov.watchingPlace', { why: tr('ov.why.' + (f.reason || 'meeting')) }))}</span>` : ''}</div>` +
    `<div class="ov-stats">${d.stats.map(([k, v]) => `<span><i>${esc(k)}</i> ${esc(v)}</span>`).join('')}</div>` +
    `<ul class="ov-talk">${d.talk.map((l) => `<li><span class="lane ${l.lane}"></span><b>${esc(l.who)}</b>${l.to ? ' → ' + esc(l.to) : ''}: ${esc(l.text)}${l.model ? ` <span class="badge ${l.lane}">${esc(l.model)}</span>` : ''}</li>`).join('')}</ul>`;
}

// Add-on 47: the daily village's score and leaderboard on the end screen.
async function renderDaily(sim, g) {
  const box = $('#dailyBox');
  if (!sim.daily) { box.hidden = true; return; }
  const date = sim.daily.date;
  const score = dailyScore(g);
  box.hidden = false;
  const server = !!state.features?.daily;
  const board = (list) => list.length ? `<ol class="daily-board">${list.map((e) => `<li><b>${esc(e.name)}</b> <span>${e.score}</span>${e.win ? ' <span class="tag">won</span>' : ''}</li>`).join('')}</ol>` : `<p class="muted small">${esc(tr('daily.none'))}</p>`;
  const local = () => store.get('hamlet.daily', {})[date] || [];
  box.innerHTML = `<h3>${esc(tr('daily.title', { date }))}</h3><p><b>${esc(tr('daily.score', { score }))}</b> <span class="muted small">${esc(tr('daily.how'))}</span></p>` +
    `<div class="row"><input id="dailyName" maxlength="16" placeholder="${esc(tr('daily.name'))}" value="${esc(store.get('hamlet.dailyName', ''))}" autocomplete="nickname"><button id="dailyPost" class="primary">${esc(tr('daily.post'))}</button></div>` +
    `<p class="muted small">${esc(tr(server ? 'daily.server' : 'daily.local'))}</p>` +
    `<h4>${esc(tr('daily.board'))}</h4><div id="dailyBoard">${server ? `<p class="muted small">${esc(tr('daily.loading'))}</p>` : board(local())}</div>`;
  const load = async () => {
    try { const r = await fetch(`api/daily?date=${encodeURIComponent(date)}`); if (r.ok) $('#dailyBoard').innerHTML = board((await r.json()).top || []); } catch { $('#dailyBoard').innerHTML = board(local()); }
  };
  if (server) load();
  $('#dailyName').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') $('#dailyPost').click(); };
  $('#dailyPost').onclick = async () => {
    const name = cleanName($('#dailyName').value);
    if (!name) return toast(tr('daily.badName'), 'warn');
    store.set('hamlet.dailyName', name);
    const entry = { date, name, score, win: !!g.win, ending: g.ending || '' };
    $('#dailyPost').disabled = true;
    if (server) {
      try {
        const r = await fetch('api/daily', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(entry) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { toast(j.error || tr('daily.refused'), 'warn'); $('#dailyPost').disabled = false; return; }
        toast(j.kept ? tr('daily.kept') : j.rank ? tr('daily.rank', { rank: j.rank }) : tr('daily.posted'));
        return load();
      } catch { /* fall through to local */ }
    }
    store.set('hamlet.daily', addLocal(store.get('hamlet.daily', {}), date, { name, score, win: !!g.win, ending: g.ending || '' }));
    $('#dailyBoard').innerHTML = board(local());
    toast(tr('daily.savedLocal'));
  };
}

function setSpeed(v) {
  const st = state.settings;
  st.speed = v;
  if (state.sim) state.sim.settings.speed = v;
  savePrefs(store, st);
  announce(`Speed ${v} times.`, true);
}

// Add-on 44: what each key in access.js asks for.
function doKey(a) {
  const sim = state.sim;
  if (a.type === 'talkAction') { const b = $('#talkActions').querySelectorAll('button[data-act]')[a.index]; b?.click(); }
  else if (a.type === 'tab') { setTab(a.tab); state.tutorial.note('tab', a.tab); announce(`${a.tab} tab.`, true); }
  else if (a.type === 'select') {
    const order = selectionOrder(sim);
    const i = order.indexOf(state.selected);
    const v = order[((i < 0 ? (a.step > 0 ? -1 : 0) : i) + a.step + order.length) % order.length];
    state.selected = v;
    if (state.tab === 'inspect') refreshPanel(true);
    const d = Math.round(Math.hypot(v.x - sim.player.x, v.y - sim.player.y));
    announce(`${v.name}, ${v.role}, ${d} step${d === 1 ? "" : "s"} away. G to walk there.`, true);
  } else if (a.type === 'walkToSelected') {
    const v = state.selected;
    if (!v) return announce('Pick a villager first with [ or ].', true);
    sim.walkPlayerTo(Math.round(v.x), Math.round(v.y) + 1) || sim.walkPlayerTo(Math.round(v.x), Math.round(v.y));
    announce(`Walking to ${v.first}.`, true);
  } else if (a.type === 'describe') announce(describeScene(sim), true);
  else if (a.type === 'replay') announce(lastHeard || 'Nobody has spoken near you yet.', true);
  else if (a.type === 'zoom') state.zoom = state.zoom === 'fit' ? 'follow' : 'fit';
  else if (a.type === 'map') openMap();
  else if (a.type === 'help') showKeys();
  else if (a.type === 'speed') {
    const L = PREFS.speed, i = Math.max(0, L.indexOf(sim.settings.speed));
    setSpeed(L[Math.max(0, Math.min(L.length - 1, i + a.step))]);
  }
}

globalThis.__hamlet = state; // handy in the browser console
boot();
