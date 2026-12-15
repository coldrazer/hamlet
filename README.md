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

## Features beyond the core game

- **Villagers remember you.** At nightfall every villager you dealt with that day thinks back on it (one cheap fast-lane call each) and keeps a short note. The note goes into their prompt the next day, and the Villager tab shows it under "Remembers about you".
- **Router timeline.** A strip under the map shows the last minute of thoughts: circles are fast lane, diamonds strong lane, height is the importance score, the dashed line is the bar for the strong lane, and gold rings mark escalations.
- **What-if replay.** Tap a dot on the timeline, or "What if?" in the Router tab, to ask the other lane the same question. You see both answers side by side with model, time and cost. The village keeps the original answer, and the replay's cost is counted in the session spend.
- **Phone controls and offline install.** On touch screens a thumb stick appears; tapping the map still walks. The page installs as an app (manifest + service worker) and plays offline in demo mode. Icons are drawn in code by `tools/make-icons.mjs`.
- **Recap card.** The end screen draws a 1200×630 card with the errand, the result, your key moves and the routing numbers, with Download, Share and Copy summary buttons.

- **Speed meter.** Every reply shows output tokens per second (over the whole call, waiting included), per villager, per lane and per served model.
- **Budget slider.** Drag the hourly budget in the Models tab and watch the router raise or lower the strong-lane bar as spend moves past it.
- **Visible fallback.** If a model times out or returns a 5xx, the server asks the fallback model (`models.fallback`) once and says so. The switch shows as a toast, a red cross on the timeline and a tag in the Router tab. Demo mode simulates about 1 failure in 200 so you can see it (Settings, off switch).
- **Everyone think now.** One button asks all idle villagers at once and reports how long the whole village took against the time one-at-a-time would take. Up to 20 calls run in parallel (Settings). Replies aren't streamed yet.
- **Small-talk cache.** A villager may reuse one of their own small-talk lines once a day with no model call; the saving shows in the Models tab.
- **Leaderboard and model badges.** Cheapest, fastest and priciest villagers per thought; every line in the Talk tab carries the model that said it.
- **Nexus report.** The end screen lists every served model with calls, average time, tokens per second and cost, plus money and waiting saved by routing, with a JSON download.

## Layout

```
web/            the game (static, ES modules, no build step)
  core/         simulation, router, villagers, errands, providers, metrics
  main.js       drawing, input and panels
  ui/           router timeline, what-if replay, recap card, phone stick, install
  sw.js         offline cache for demo mode
server/         static server and the /api/think proxy to Fireworks
tools/          headless runner, session report, icon maker
test/           node:test suites
config/         optional overrides (copy hamlet.config.example.json)
```

Demo seed 1214 always picks the same chapel-box thief, so the demo replays.

All characters, places and art are original and drawn in code.

## License

Apache 2.0. See LICENSE.
