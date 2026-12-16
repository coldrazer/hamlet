// Router timeline: the last minute of thoughts as dots. Height is the importance
import { colors } from './access.js';
// score, color is the lane, the dashed line is the current bar for the strong lane.
const WINDOW = 60; // game seconds shown

export function drawTimeline(canvas, sim, opts = {}) {
  const dpr = globalThis.devicePixelRatio || 1;
  const w = canvas.clientWidth || 300, h = canvas.clientHeight || 54;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(23,20,15,0.82)';
  g.fillRect(0, 0, w, h);
  const pad = 6, top = 14, bot = h - 6;
  const yOf = (score) => bot - Math.max(0, Math.min(1.3, score)) / 1.3 * (bot - top);
  const t0 = sim.clock - WINDOW;
  const xOf = (t) => pad + ((t - t0) / WINDOW) * (w - pad * 2);
  // threshold line from the newest entry (it carries any budget bump)
  const lastE = sim.routerLog[sim.routerLog.length - 1];
  if (lastE) {
    g.strokeStyle = 'rgba(240,180,90,0.7)'; g.setLineDash([4, 4]); g.lineWidth = 1;
    g.beginPath(); g.moveTo(pad, yOf(lastE.threshold)); g.lineTo(w - pad, yOf(lastE.threshold)); g.stroke(); g.setLineDash([]);
  }
  g.fillStyle = '#a8977d'; g.font = '10px system-ui, sans-serif'; g.textBaseline = 'top';
  g.fillText('Router, last minute · tap a dot to replay it on the other lane', pad, 2);
  const dots = [];
  for (const e of sim.routerLog) {
    if (e.t == null || e.t < t0) continue;
    const x = xOf(e.t), y = yOf(e.score);
    const fast = e.lane === 'fast';
    g.globalAlpha = e.done ? 1 : 0.45;
    g.fillStyle = fast ? colors.fast : colors.strong;
    if (fast) { g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill(); }
    else { g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-3.2, -3.2, 6.4, 6.4); g.restore(); }
    if (e.fallback || e.fallbackFrom) { g.strokeStyle = colors.bad; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); g.stroke(); }
    if (e.cached) { g.strokeStyle = '#a8977d'; g.lineWidth = 1; g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.stroke(); }
    if (e.escalated || e.escalatedTo) { g.strokeStyle = '#f5c451'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.stroke(); }
    if (opts.selectedId === e.id) { g.strokeStyle = '#f1e6d2'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.stroke(); }
    dots.push({ id: e.id, x, y, done: !!e.done && !e.cached });
  }
  g.globalAlpha = 1;
  canvas._dots = dots;
}

export function hitTimeline(canvas, clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  const x = clientX - r.left, y = clientY - r.top;
  let best = null, bd = 14;
  for (const d of canvas._dots || []) {
    if (!d.done) continue;
    const dd = Math.hypot(d.x - x, d.y - y);
    if (dd < bd) { bd = dd; best = d; }
  }
  return best ? best.id : null;
}
