// Run a whole session with no screen. Used by tests and sim-report.
import { Sim } from '../web/core/sim.js';

export function runHeadless({ seed, errand = 'peacemaker', settings = {}, bot = true, dt = 0.1, maxSec = 1500 } = {}) {
  const sim = new Sim({ seed, errand, settings });
  const errors = [];
  let lastBot = 0;
  let maxBubbles = 0;
  while (!sim.gameOver && sim.clock < maxSec) {
    try {
      sim.step(dt);
    } catch (e) {
      errors.push(e);
      break;
    }
    maxBubbles = Math.max(maxBubbles, sim.bubbles.length);
    if (bot && sim.clock - lastBot > 8) {
      lastBot = sim.clock;
      playerBot(sim);
    }
  }
  return { sim, errors, maxBubbles };
}

// A simple player: walks up to someone and works the errand.
function playerBot(sim) {
  if (sim.meeting.phase === 'voting') return;
  const pool = sim.villagers.filter((v) => !v.busy);
  if (!pool.length) return;
  const v = sim.rng.pick(pool);
  sim.player.x = v.x + 0.5;
  sim.player.y = v.y;
  const e = sim.errand.id;
  const r = sim.rng.next();
  if (r < 0.45) sim.playerAction('plead', { villagerId: v.id });
  else if (r < 0.6) sim.playerAction('ask_news', { villagerId: v.id });
  else if (r < 0.75) {
    const known = [...sim.player.rumors].map((id) => sim.rumors.get(id)).find((x) => x && x.truth && x.about);
    if (known) sim.playerAction('spread', { villagerId: v.id, rumorId: known.id });
    else if (e === 'kingmaker') sim.playerAction('spread', { villagerId: v.id, aboutId: 'wren', tone: 'praise' });
    else if (e === 'schemer') sim.playerAction('spread', { villagerId: v.id, aboutId: 'liesel', tone: 'smear' });
    else sim.playerAction('chat', { villagerId: v.id });
  } else if (r < 0.85) sim.playerAction('gift', { villagerId: v.id });
  else if (r < 0.92) sim.playerAction('say', { villagerId: v.id, text: 'Thank you for the help, friend.' });
  else sim.playerAction('buy', { villagerId: v.id });
  if (sim.playerOffer) sim.acceptOffer();
}
