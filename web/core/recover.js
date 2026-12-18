// Production add-on 5: session recovery. The game keeps a rolling copy of
// itself in this browser, so a refresh, a phone that drops its connection or
// a server restart lands the player back where they were. The copy carries
// the game's session id, so the server's spend caps follow the same game
// instead of starting over.
export const RECOVER_KEY = 'hamlet.recover';
export const RECOVER_MAX_AGE_MS = 24 * 3600_000;

export function recoveryOf(sim, sessionId, now = Date.now()) {
  const save = sim.toSave();
  save.savedAt = now;
  return { v: 1, at: now, sessionId: String(sessionId || ''), gameId: sim.gameId || null, save };
}

// What the start screen's Continue button should open: a recovery copy newer
// than the day-start save, or the save itself.
export function pickResume(store, now = Date.now()) {
  const save = store.get('hamlet.save', null);
  const rec = store.get(RECOVER_KEY, null);
  const fresh = rec && rec.v === 1 && rec.save?.sim && now - (rec.at || 0) < RECOVER_MAX_AGE_MS;
  if (fresh && (!save || (rec.save.savedAt || 0) > (save.savedAt || 0))) {
    return { kind: 'recover', save: rec.save, sessionId: rec.sessionId || null, label: rec.save.label };
  }
  if (rec && !fresh) store.del(RECOVER_KEY);
  return save ? { kind: 'save', save, sessionId: null, label: save.label } : null;
}

// Keeps the copy current. tick() is cheap and may run often; it writes at
// most once per everyMs. flush() writes now (page hidden or closing).
export function createAutosave({ store, getSim, getSessionId, everyMs = 20_000, now = () => Date.now(), skip = () => false }) {
  let last = 0;
  const usable = () => { const sim = getSim(); return sim && !sim.gameOver && !skip() ? sim : null; };
  function write() {
    const sim = usable();
    if (!sim) return false;
    last = now();
    return store.set(RECOVER_KEY, recoveryOf(sim, getSessionId(), last));
  }
  return {
    tick() { return now() - last >= everyMs ? write() : false; },
    flush: write,
    clear() { store.del(RECOVER_KEY); last = now(); },
  };
}
