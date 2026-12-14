// node tools/sim-report.js --errand watch --seed 1214 --effort normal --routing auto
import { runHeadless } from './headless.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, arr) => (x.startsWith('--') ? [...a, [x.slice(2), arr[i + 1]]] : a), []));
const t0 = Date.now();
const { sim, errors, maxBubbles } = runHeadless({
  seed: args.seed ? +args.seed : undefined,
  errand: args.errand || 'peacemaker',
  settings: { effort: args.effort || 'normal', routing: args.routing || 'auto', thinkRate: args.rate || 'normal' },
  bot: args.bot !== 'off',
});
const s = sim.metrics.summary();
const usd = (x) => '$' + x.toFixed(4);
console.log(`Hamlet headless session: errand ${sim.errand.title}, seed ${sim.seed}, ran in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log(`Ended: Day ${sim.day()} ${sim.clockText()}, sim clock ${sim.clock.toFixed(0)}s, errors ${errors.length}${errors.length ? ': ' + errors[0].stack : ''}`);
console.log(`Result: ${sim.gameOver ? (sim.gameOver.win ? 'WIN' : 'LOSS') + ' - ' + sim.gameOver.reason : 'no result'}`);
console.log(`Calls ${s.calls} | fast ${s.fast} (${(s.fastShare * 100).toFixed(0)}%) | strong ${s.strong} | escalated ${s.escalated}`);
console.log(`Spend ${usd(s.cost)} | strong-only would be ${usd(s.strongOnlyCost)} | tokens ${s.tokens}`);
console.log(`Latency fast avg ${s.fastAvgMs.toFixed(0)}ms p95 ${s.fastP95Ms}ms | strong avg ${s.strongAvgMs.toFixed(0)}ms p95 ${s.strongP95Ms}ms`);
console.log(`Measures ${JSON.stringify(sim.measures())} | trades ${sim.trades} | rumors ${sim.rumors.size} | max bubbles ${maxBubbles}`);
const intents = {};
for (const c of sim.metrics.calls) intents[c.intent + ':' + c.lane] = (intents[c.intent + ':' + c.lane] || 0) + 1;
console.log('Intents', JSON.stringify(intents));
console.log('Chronicle (plot and beats):');
for (const e of sim.chronicleLog.filter((e) => e.kind !== 'trade').slice(-40)) console.log(`  ${e.at} [${e.kind}] ${e.text}`);
if (args.talk) for (const l of sim.talkLog.slice(-20)) console.log(`  ${l.at} ${l.who}${l.to ? ' → ' + l.to : ''}: ${l.text}`);
