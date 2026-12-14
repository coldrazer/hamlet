# Hamlet

A village where 20 AI villagers think in real time. Small talk goes to a fast model and plot-changing decisions go to a stronger one, routed through Fireworks Nexus Auto. An on-screen panel shows each villager's last model, how long it took and the running cost.

Built for the Fireworks Ultra-fast Buildathon (build week Dec 14 to 20).

## Play

You arrive on Day 1 at 11:15 with one errand. On Day 3 at 19:00 the village meets and every villager votes. Win the vote.

- **Peacemaker:** end Garrick's feud with Mabel.
- **Kingmaker:** get Wren chosen as reeve.
- **Schemer:** get Liesel's stall closed.
- **Watch:** name whoever emptied the chapel box.

Walk with the arrow keys or WASD, or tap the map. Press E (or tap a nearby villager) to talk: chat, ask for news, pass on or invent rumors, ask for support, give coins, buy goods, or type your own line. A session is three in-game days, about 18 minutes at 1×.

Lane markers over villagers show who is thinking: a blue circle is the fast lane, a pink diamond is the strong lane.

## Run it

Needs Node 20 or later. No packages to install.

```
npm run demo      # demo mode: simulated models, no key, nothing billed
npm start         # live mode if FIREWORKS_API_KEY is set, demo otherwise
npm test          # unit and full-session tests
npm run sim:report -- --errand watch --seed 1214   # headless session report
```

Then open http://localhost:8787.

For live mode, copy `.env.example` to `.env` and set `FIREWORKS_API_KEY`. The key stays on the server; the browser only talks to `/api/think`. `ANTHROPIC_API_KEY` and `OPENAI_API_KEY`, if set, are passed to Nexus as bring-your-own-key headers.

## How routing works

Every thought gets an importance score from its intent (muse, small talk, gossip, trade, answering the player, confronting, plot, vote) plus modifiers (talking to the player, typed text, grudges, stakes). The effort setting sets the bar: `0.78 − 0.5 × effort`. Below the bar goes to the fast lane, at or above to the strong lane. Over the hourly budget, the bar rises. A fast reply that reaches for a plot action (accuse, forgive, ally, report) is asked again on the strong lane.

Routing modes in Settings:

- **Nexus Auto** (default): every call goes to model `auto`; the served model comes back in the response and is shown in the panel. Hamlet's lane decides the token limit, temperature and prompt.
- **Two lanes:** fast and strong models named in config.
- **Fast only / Strong only:** for comparison.

Nexus has no documented API field for effort (checked Dec 14). Hamlet applies effort in its own router; `sendReasoningEffort` in config sends `reasoning_effort` on strong-lane calls if Fireworks adds it.

## Spend caps

Enforced on the server: $2 per session, $3 per hour across all sessions, 240 calls a minute. `PUBLIC_DEMO=1` lowers the session cap to $1. Past a cap the village keeps running on simulated replies.

## Layout

```
web/            the game (static, ES modules, no build step)
  core/         simulation, router, villagers, errands, providers, metrics
  main.js       drawing, input and panels
server/         static server and the /api/think proxy to Fireworks
tools/          headless runner and session report
test/           node:test suites
config/         optional overrides (copy hamlet.config.example.json)
```

Demo seed 1214 always picks the same chapel-box thief, so the demo replays.

All characters, places and art are original and drawn in code.

## License

Apache 2.0. See LICENSE.
