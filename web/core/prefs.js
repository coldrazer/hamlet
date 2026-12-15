// Add-on 43: settings that belong to the player, not to one game, kept between visits.
// Each key lists the values it may take, so a stale or tampered store can't break the page.
export const PREFS = {
  speed: [0.5, 1, 2, 4],
  textSize: [1, 1.25, 1.5],
  reducedMotion: [false, true],
  showMarkers: [true, false],
  art: ['village', 'pixel', 'simple', '3d'],
  music: [0, 0.4, 0.8],
  sfx: [0, 0.5, 1],
  voices: ['off', 'talk', 'near'],
  colors: ['default', 'cb', 'contrast'],
  announce: ['near', 'talk', 'off'],
  lang: ['en', 'es'],
  shareStats: [true, false],
};

export function cleanPrefs(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, allowed] of Object.entries(PREFS)) if (k in raw && allowed.includes(raw[k])) out[k] = raw[k];
  return out;
}

export function pickPrefs(settings) {
  const out = {};
  for (const k of Object.keys(PREFS)) if (k in settings) out[k] = settings[k];
  return cleanPrefs(out);
}

// store: { get(key, fallback), set(key, value) } as in ui/village.js.
export function loadPrefs(store, { reducedMotionQuery = false } = {}) {
  const saved = cleanPrefs(store.get('hamlet.prefs', null));
  if (!('reducedMotion' in saved) && reducedMotionQuery) saved.reducedMotion = true;
  return saved;
}

export function savePrefs(store, settings) { return store.set('hamlet.prefs', pickPrefs(settings)); }

export function nextSpeed(s) { const L = PREFS.speed; const i = L.indexOf(s); return i < 0 ? 1 : L[(i + 1) % L.length]; }
