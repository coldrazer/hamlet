// Phone controls: a thumb stick for walking. Tapping the map still walks too.
export function wireStick({ $, state }) {
  const stick = $('#stick');
  const knob = $('#stickKnob');
  const coarse = matchMedia('(pointer: coarse)').matches;
  state.stick = { x: 0, y: 0 };
  if (!coarse) return;
  stick.hidden = false;
  let id = null;
  const set = (e) => {
    const r = stick.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width / 2;
    let dx = (e.clientX - cx) / R, dy = (e.clientY - cy) / R;
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    knob.style.transform = `translate(${dx * R * 0.6}px, ${dy * R * 0.6}px)`;
    const dead = 0.3;
    state.stick.x = Math.abs(dx) > dead ? Math.sign(dx) : 0;
    state.stick.y = Math.abs(dy) > dead ? Math.sign(dy) : 0;
  };
  const end = () => { id = null; state.stick.x = 0; state.stick.y = 0; knob.style.transform = ''; };
  stick.addEventListener('pointerdown', (e) => { id = e.pointerId; stick.setPointerCapture?.(e.pointerId); set(e); e.preventDefault(); e.stopPropagation(); });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(e); });
  stick.addEventListener('pointerup', end);
  stick.addEventListener('pointercancel', end);
}

// Offline install: service worker plus the browser's install prompt where offered.
export function wireInstall({ $, toast }) {
  try {
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  } catch { /* some hosts don't allow service workers; the game still runs */ }
  let deferred = null;
  const btn = $('#installBtn');
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; btn.hidden = false; });
  btn.onclick = async () => {
    if (!deferred) return;
    deferred.prompt();
    const r = await deferred.userChoice.catch(() => null);
    if (r?.outcome === 'accepted') toast('Hamlet is installed and plays offline in demo mode.');
    deferred = null; btn.hidden = true;
  };
}
