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

On a phone the map fills the screen. Tap a tab at the bottom to slide its panel up, and tap the same tab again to put it away. The top bar shows the vote and your purse; tap it for harmony, reputation and tension. When you talk to someone, the talk box opens along the bottom and the camera keeps you above it. On a computer, the Panel button hides the side panel for a full-width map.

## Run it

Needs Node 20 or later. No packages to install.

```
npm run demo      # demo mode: simulated models, no key, nothing billed
npm start         # live mode if FIREWORKS_API_KEY is set, demo otherwise
npm test          # unit and full-session tests
npm run sim:report -- --errand watch --seed 1214   # headless session report
```

Then open http://localhost:8787.

For live mode, copy `.env.example` to `.env` and set `FIREWORKS_API_KEY`. Optionally set `FIREWORKS_DIRECT_API_KEY` to a separate serverless key for named models. Auto and fallback requests use the original Nexus key. Both keys stay on the server; the browser only talks to `/api/think`. `ANTHROPIC_API_KEY` and `OPENAI_API_KEY`, if set, are passed to Nexus as bring-your-own-key headers.

## How routing works

Every thought gets an importance score from its intent (muse, small talk, gossip, trade, answering the player, confronting, plot, vote) plus modifiers (talking to the player, typed text, grudges, stakes). The effort setting sets the bar: `0.78 − 0.5 × effort`. Below the bar goes to the fast lane, at or above to the strong lane. Over the hourly budget, the bar rises. A fast reply that reaches for a plot action (accuse, forgive, ally, report) is asked again on the strong lane.

Routing modes in Settings:

- **Nexus Auto** (default): every call goes to model `auto`; the served model comes back in the response and is shown in the panel. Hamlet's lane decides the token limit, temperature and prompt. The default completion budgets are 512 tokens for fast and 1,024 for strong. Reasoning and the final JSON share that allowance.
- **Economy** requests Nemotron Lightning for routine thoughts.
- **Mixed village** assigns DeepSeek V4.1 Flash 1214 to Wren, Liesel and Corwin, GLM 5.3 Flash to Garrick, Mabel, Aldous, Elric and Hester, and Nemotron Lightning to the other twelve villagers. Both new modes use Auto on the strong lane, including votes. Choose a mode on the opening screen or change it in Settings during play.
- **Two lanes:** fast and strong models named in config.
- **Fast only / Strong only:** for comparison.

Nexus has no documented API field for effort (checked Dec 14). Hamlet applies effort in its own router; `sendReasoningEffort` in config sends `reasoning_effort` on strong-lane calls if Fireworks adds it.

## Spend caps

Enforced on the server: $2 per session, $3 per hour across all sessions, 240 calls a minute. `PUBLIC_DEMO=1` lowers the session cap to $1. Past a cap the village keeps running on simulated replies.

With `PUBLIC_DEMO=1` each visitor (a hashed address) also gets at most 90 live calls a minute, $1.50 an hour and 4 new games an hour. Requests in flight reserve an estimated cost. A temporary rate limit switches to simulated replies until the server's retry window opens. Session and hourly spending limits apply separately.

## Running it in public

```
npm run loadtest       # 100 players at once against a fake model: checks the caps hold
npm run deploy:check   # tests, no keys committed, host config filled in
npm run deploy         # the same checks, then `fly deploy` (Fly bills for this)
```

- **Deploy.** For a plain Linux server (the hamlet-demo EC2 box) follow `deploy/AWS.md`: a systemd service on port 8787 with public caps, checked by `npm run deploy:check:vps`, and `npm run live:check -- http://<address>:8787` proves live mode from outside. `Dockerfile` works on any host; `fly.toml` and `render.yaml` are ready for Fly.io and Render. Set `FIREWORKS_API_KEY` and `ADMIN_TOKEN` as the host's secrets, never in a file. The image runs with public caps and keeps logs and save codes on a `/data` volume.
- **Admin page.** Set `ADMIN_TOKEN` (16 characters or more) and open `/admin`: spend this hour against the cap, the biggest games, calls turned away and why, players, endings, where people stopped, feedback and errors. **Pause live calls** stops every live call at once; players carry on in demo mode until you resume.
- **Logs.** One JSON line per event in `logs/YYYY-MM-DD.jsonl`: server errors, browser errors (10 per page at most), feedback, play events and admin actions. Nothing a player types into the game or a model says is logged, and anything shaped like a key is scrubbed.
- **Load test.** At 1.5 live calls a second per player (a full game averages about 2), 100 players spend the $3 hourly cap in about a minute. After that the village runs on simulated replies, so a public live demo needs a bigger hourly cap or should start players in demo mode.

The browser sends nothing to a static host or when it's offline.

## Production add-ons

Ten add-ons for running Hamlet for the public, beyond the 50 above. They build on the server pieces already here (the guard, per-visitor limits, the admin page, save codes and the daily board), use only the Node server and local files in `DATA_DIR`, and need no paid service.

1. **Player text safety.** The browser already tidies what players type and screens what villagers say; now the server does both too, so a player who skips the game page and calls `/api/think` directly gets the same treatment. Slurs a player types are masked before any villager hears them. Orders to the model ("ignore your instructions", template tokens, "reveal your prompt") are cut from user messages; the game's own prompts never trip this (a test runs every errand to check). Replies have links, contact details and slurs masked, and a reply that steps out of character or repeats eight words of its own instructions is hidden, so the game swaps in a simulated line. On the public demo (`PUBLIC_DEMO=1`) the key only answers prompts for Hamlet's villagers, so the server can't be used as a free chatbot. All of it is pattern matching with no extra model call, so it costs nothing and adds no noticeable delay.
2. **Spend guard per player.** On top of the per-visitor limits (calls a minute, $1.50 an hour, 4 new games an hour), each visitor now has a daily limit ($4 by default, `caps.visitorDailyUsd`). With `DATA_DIR` the spend ledger and the salt behind visitor ids are kept on disk, so restarting the server no longer resets the hourly cap or anyone's limits; only sums and times are stored. When the last hour's spend passes 80% of the hourly cap (`alertAt`), and again if the cap is hit, an alert goes to the log and the admin page, once an hour each. Set `ALERT_WEBHOOK_URL` on the server and the alert is also posted there as JSON (`{"text": ...}`), for an email or chat service you already use. Alerts carry no player details.
3. **Admin page, more of it.** `/admin` now also shows games in progress (errand, day, demo or live, last heard from), live spend by game, latency by model (typical and slow, p50 and p95) with spend, spend by clock hour for the last day with the alert line marked, and what the safety checks caught and refused, next to the alerts.
4. **Shared small-talk cache.** Each villager already reused one of their own small-talk lines a day in the browser. Now the server also keeps small-talk replies for 30 minutes (1,000 at most, `smallTalkCache` in the config), keyed by the exact prompt with the clock's minutes left out, so when two games ask a villager the same everyday question only the first pays. Only fast-lane small talk that doesn't involve the player is shared, and only a clean, valid line is kept; a cached reply shows as cached in Router at no cost, and the admin page shows hits, the hit rate and what it saved.
5. **Session recovery.** The game keeps a rolling copy of itself in the browser every 20 seconds and whenever the tab is hidden or closed. After a refresh, a phone that lost its connection or a server restart, the start screen's button reads "Resume" and opens the game where it was, with the same session, so the server's spend caps carry on instead of starting over. Copies older than a day, and the copy of a finished game, are dropped. Losing the connection mid-game says so and the villagers carry on with simulated replies until it's back.
6. **Optional accounts with cloud saves.** "Cloud saves" on the start screen makes an account with no email, password or outside sign-in: the server gives this browser an id and a random key, and stores only a hash of the key. A name is optional and goes through the same filter as the boards. The account keeps its latest three saves (the day-start save and the Save button both go there once signed in), and "Link a device" shows a one-time code (ten minutes) that signs a phone or another computer in to the same account with its own key, up to five devices. Delete removes the account and its saves. Accounts live in `DATA_DIR/accounts/`; without `DATA_DIR` they last until the server restarts. Three new accounts a day per visitor.
7. **Weekly board.** The end screen of a win shows this week's fastest wins (real minutes played) and cheapest wins (cost of the game's model calls) for that errand, top ten each, one entry per player, best kept. Weeks run Monday to Sunday (ISO weeks, UTC) and each week is its own file in `DATA_DIR/weekly/`. Losses don't go on it, and pack and custom errands get their own boards. The browser reports the time and cost, so it is a friendly board rather than proof; demo-mode costs are estimates and marked "est.".
8. **Replay links.** "Share replay link" on the end screen keeps the finished game on the server under a four-word code (30 days, like save codes) and copies `?replay=CODE`. Opening it shows that game's end screen (result, vote map, recap card, Router log and stats) with the village frozen behind it. A replay never counts toward the viewer's endings or the game stats, and leaves their own saved game alone; "Play again" starts a fresh game. Ten links a day per visitor, and only finished games can be shared.
9. **Content packs.** A pack is one JSON file in `content/packs/` (or `PACKS_DIR`) with up to eight new errands and changes to the existing villagers (names, roles, voices, colours, traits). It goes through the same cleaning as the start-screen editors, so a pack can't do anything the editors can't; it can't add new villager bodies. Pack errands appear on the start screen with the pack's name, play like any other errand and have their own weekly boards. The server rereads the folder at most once a minute, so a new file shows up without a restart; broken files are skipped and listed on the admin page. `content/packs/harvest-week.json` is a small example with two errands.
10. **Flag a bad villager line.** Every finished line in the Router tab has a Flag button. The player picks what's wrong (rude, out of character, doesn't make sense, gets the village wrong, something else) and can add a note. The flag is saved with the line, the model that wrote it, the lane, timing and cost, and, unless the player unticks it, the prompt it answered. Flags go to `DATA_DIR/flags/` (one file a day, apart from the general log), 20 an hour per visitor, and show on the admin page with a count by model; `/api/admin/flags` returns them with prompts. Without a server the button copies the flag instead.


## Features beyond the core game

- **Villagers remember you.** At nightfall every villager you dealt with that day thinks back on it (one cheap fast-lane call each) and keeps a short note. The note goes into their prompt the next day, and the Villager tab shows it under "Remembers about you".
- **Router timeline.** A strip under the map shows the last minute of thoughts: circles are fast lane, diamonds strong lane, height is the importance score, the dashed line is the bar for the strong lane, and gold rings mark escalations.
- **What-if replay.** Tap a dot on the timeline, or "What if?" in the Router tab, to ask the other lane the same question. You see both answers side by side with model, time and cost. The village keeps the original answer, and the replay's cost is counted in the session spend.
- **Phone controls and offline install.** On touch screens a thumb stick appears; tapping the map still walks. The page installs as an app (manifest + service worker) and plays offline in demo mode. Icons are drawn in code by `tools/make-icons.mjs`.
- **Recap card.** The end screen draws a 1200×630 card with the errand, the result, your key moves and the routing numbers, with Download, Share and Copy summary buttons.

- **Speed meter.** Every reply shows output tokens per second (over the whole call, waiting included), per villager, per lane and per served model.
- **Budget slider.** Drag the hourly budget in the Models tab and watch the router raise or lower the strong-lane bar as spend moves past it.
- **Visible fallback.** A direct model timeout, network failure, 5xx, 403 or 404 triggers one Nexus Auto fallback. The server remembers direct model denials for five minutes. Auto itself retries transient errors once. With an Auto-only key, both new modes can therefore run entirely on Auto. Check Router for the requested model and the model that replied. The switch shows as a toast, a red cross on the timeline and a tag in the Router tab. Demo mode simulates about 1 failure in 200 so you can see it (Settings, off switch).
- **Reply sources.** Models and the Nexus report separate live replies, simulated replies and cache hits. A response that runs out of tokens before producing usable JSON still counts toward live spend. Its replacement is marked simulated, with the reason in Router. The JSON export reports estimated live cost in `spendUsd` and simulated cost in `simulatedSpendUsd`. In mixed sessions, model speed and cost comparisons use live calls only.
- **Everyone think now.** One button asks all idle villagers at once and reports how long the whole village took against the time one-at-a-time would take. Up to 20 calls run in parallel (Settings). Replies aren't streamed yet.
- **Small-talk cache.** A villager may reuse one of their own small-talk lines once a day with no model call; the saving shows in the Models tab.
- **Leaderboard and model badges.** Cheapest, fastest and priciest villagers per thought; every line in the Talk tab carries the model that said it.
- **Nexus report.** The end screen lists every served model with calls, average time, tokens per second and cost, plus money and waiting saved by routing, with a JSON download.

- **Relationship web.** The Village tab draws every villager in a ring by group, with green and red lines for who likes or distrusts whom and dashed lines to you. Tap a node to open that villager.
- **Gossip you can see.** When a rumor passes from one villager to another, a fading dashed arc shows it on the map.
- **Daily rounds.** The Villager tab lists each villager's day by the hour, and "Walk to" takes you to where they are now.
- **Favours.** Chatting can get you a small favour: fetch a good someone needs, or pass a word to a friend. Done favours lift their opinion and their vote; open ones lapse after a day.
- **Group standing.** Farmers and fishers, the river folk, the hall and the craftsfolk each show how they see you.
- **Lies get caught.** Spread opposite stories about the same person, or blame two different people, to someone who heard both, and they call you out; nearby villagers cool on you too.
- **Weather.** Day 1 is sunny, Day 2 rolls sun, rain or fog from the seed, Day 3 is a festival if the village is happy. Rain sends outdoor villagers to the tavern; each villager's prompt gets a weather line.
- **Night events.** Between days something happens in the dark (a secret meeting, a fight, a lost purse) and goes in the chronicle.
- **Eight endings.** Beloved, landslide, carried, by a whisker, caught lying, so close, outvoted and sent away. The end screen says which you got and the Village tab counts the ones you've found.
- **Journal.** Favours, chapel-box clues, news, every claim you made, lies caught, what happened by night, and a notes box of your own.
- **Save and load.** The game saves itself at nightfall (Settings also has Save now and Load last save), and Continue on the start screen picks it up.
- **Village codes.** Every game has a code such as `HAM-XQ-WH` (seed, errand, effort). The end screen copies a `?play=` link that starts the same village for a friend.
- **Villager editor.** Rename nine of the villagers and change their colour and traits; kept in the browser.
- **Errand editor.** Write your own yes/no motion, two- or three-way choice, or thief to catch, with up to three starting rumors, and share it as a `HAMS1.` code.

- **Typing guard.** What the player types (and editor text) is tidied before any villager hears it: lines that read like orders to a machine ("ignore your instructions", role tags, JSON) are cut, and every prompt says the stranger's words are only speech. The server refuses chat-template control tokens.
- **Reply filter.** Links, emails, phone numbers, key-like strings and slurs are masked in what villagers say. A line where a villager steps out of the story ("as an AI…") is swapped for a simulated one.
- **Per-visitor limits, spend dashboard and kill switch, logs, load test, deploy:** see Running it in public.
- **Play stats.** With the Hamlet server: game started, each new day, the ending, or the hour a player left. A random game id and a hashed visitor, no names, nothing typed. Settings has an off switch, and browsers that ask sites not to track send nothing.
- **Feedback.** A Feedback button sends a rating and a note (with the day, errand and village code if you tick the box). With no server it copies the note instead.
- **Save codes.** Instead of a sign-in: Settings > Save to a code stores your game on the server under a code like `oak-river-lamp-wren-42`. Type it on the start screen of any device to carry on. Codes last 30 days; anyone with the code can load the game.
- **Tests on every push.** `.github/workflows/test.yml` runs the tests on Node 20 and 22, a whole headless game, a small load test and a scan for committed keys.

- **Pixel-art village.** Grass with flowers, cobbles, shingled roofs, stone and timber walls, chimneys, trees, stalls and the well, plus a sprite for every villager with their trade's clothes (the baker's cap and apron, the priest's robe, the farmer's straw hat), four facing directions and a walking step. Windows light up at night. Settings > Look switches back to simple shapes.
- **Portraits with expressions.** The talk box and the Villager tab show a face for each villager: pleased, steady, worried, cross, calculating or asleep, from their mood and what they think of you, so it changes as you talk. Faces never give away the thief.
- **Villager voices.** Your browser's own speech reads villagers' lines aloud, each with their own pitch and pace. Settings: off, only who you're talking to (default), or everyone near you. Free and on your device; no voice service is called.
- **Talk out loud.** In "Say…", Speak listens through the browser's speech recognition and puts your words in the box for you to check before sending. The usual typing guard applies. The button hides where the browser can't listen (Chrome, Edge and Safari can).
- **Music and sound.** Music made in the browser with Web Audio changes with dawn, day, evening, night and the meeting, and never quite loops. Sounds for talk nearby, coins, news learned, votes, the meeting bell, a new day and the ending. Settings has volume for each, and nothing plays until your first tap.

- **Tutorial.** Your first game opens a six-step guide: walk, talk, ask for news, read the Models tab, try a what-if on the timeline, then your errand. Each step waits for you to do it, and Skip ends it. "How to play" on the start screen and in Settings runs it again.
- **Settings kept between visits.** Game speed (½× to 4×), text size, music, sound, voices, look, colours, motion, markers and screen reader lines live in the browser and come back next time, and Settings is on the start screen too. Model and spend settings stay with each game. Reset puts them back. The system's reduced-motion wish is the starting point.
- **Accessibility.** The whole game plays from the keyboard: 1 to 9 pick what to say, 1 to 8 open tabs, [ and ] step through villagers nearest first, G walks there, L (or V) reads where you are and who's near, R repeats the last line said near you, H lists the keys. Screen readers hear the lines near you (or only who you're talking to, or none), the map has a text description that updates, and there's a skip link and visible focus. A colour-blind safe palette (Okabe-Ito) and a high-contrast one; lanes also differ by shape.
- **Daily village.** "Today's village" on the start screen gives everyone the same seed and errand for the day (UTC), with cast edits off. The end screen scores the game (a win is worth 1000, then standing, reputation and favours, less lies caught) and you can post it under a name you pick. With the Hamlet server running, scores go on that server's board for today (one entry per visitor per day, their best; names pass the same guard as typed lines). Without one, the board stays in the browser. The score is worked out in the browser, so the board is for fun among friends, not proof.
- **Spectator mode.** Open the page with `?watch=1` and the village plays by itself: the camera follows whoever is talking, prefers strong-lane thoughts, holds a few seconds on each, and goes to the plaza for the meeting. An overlay shows the day, the model numbers (calls, fast-lane share, average times, peak tokens per second, spend) and the last few lines with their model. `&seed=` and `&errand=` pick the game, `&chroma=1` puts the overlay on green for a stream. Spectator games always run in demo mode with voices off, so a stream left running spends nothing, and a new game starts 12 seconds after each ending.
- **Two players on one keyboard.** Tick "Two players" on the start screen and a friend joins in blue: they walk with I J K L and talk with O, from the same talk box. You share one purse and one reputation, and the villagers see you as one party. A rival mode, where each player has their own standing, would need separate opinions in the simulation and isn't built. The phone stick drives the first player only.
- **Spanish.** Settings > Language switches the screens, buttons, talk box, tutorial and end screen to Spanish. In live games the villagers are asked to answer in Spanish (the game keeps the JSON keys, names and vote options as they are, so routing and votes still work), and voices pick a Spanish browser voice. Demo-mode lines, villager trades and errand titles stay in English. The out-of-character guard knows Spanish too.

- **Village 3D (the default look).** Chris's own low-poly village: timber cottages, the clock-tower chapel, the river with its wooden bridge, the windmill and wheat field, market stalls, signposts and the notice board, chimney smoke and birds, and every villager as a jointed figure who walks, gestures while talking and takes short walks around their workplace during the day. Drag to move the camera, right-drag or Shift-drag (or twist two fingers) to turn it, scroll or pinch to zoom; F follows you again, N faces north, Q turns the view. Tap a roof to walk to its door. Everything else in the game (talk panel, map screen, router panel, add-ons) works the same on top of it. It uses the same vendored three.js and loads only when shown; without WebGL the game falls back to pixel art.
- **Light 3D town.** Settings > Look > Light 3D draws the same village in 3D: timber houses with gabled roofs, the chapel spire, a turning water wheel and mill sails, trees, wheat, a moving river, and each villager as a small figure in their own colours. The sun crosses the sky, windows and plaza lamps light up after dark, rain falls, and festival bunting goes up. The camera follows you from above and behind; Zoom shows the whole village. Tap a villager or the ground as before. three.js (MIT, in `web/vendor/`) loads only when you pick this look; without WebGL the game stays in pixel art. Shadows are on for computers and off for phones.
- **Town map and wayfinding.** The village is split into seven named districts (Chapel Hill, Craft Row, Market Square, Tavern Row, Cottage Lane, Riverside, Millfields), with signposts at the crossroads, street lamps that glow at night, a notice board, benches, graves, haystacks, sheep, a boat and more, all drawn from code in both looks. Press M or tap Map for the town map: pins show you, your friend, the people your errand needs, an open favour and, from Day 3, the meeting. Tap a place, pin or villager (or use the arrow keys and Enter) to walk there; a marker then shows the way, as an arrow at the screen edge when it is off screen. When watching, the map is view-only. The decor never changes the tiles, so villager routes and the demo replay are the same as before. Stand by the notice board on the square to read the day's notes (the meeting time, the market, the theft on the Watch errand, then the result). The Village tab has an Open the town map button, the start screen pans slowly over the town (still when reduced motion is on), and the end screen shows how the village voted on a small map, each villager at their workplace in their vote's colour.

All of these are made in code: no image, audio or voice files, and no paid generation. AI-made art or voices (for example a hosted image or voice model) would cost credits, so they wait for the owner's yes.

## Layout

```
web/            the game (static, ES modules, no build step)
  core/         simulation, router, villagers, errands, providers, metrics,
                village life (weather, favours, lies, endings, codes, editors),
                daily village, translations (i18n)
  main.js       drawing, input and panels
  ui/           router timeline, what-if replay, recap card, phone stick, install,
                relationship web, journal, villager and errand editors,
                pixel sprites, portraits, voices, mic and music,
                tutorial and accessibility (keys, scene text, palettes),
                spectator camera and overlay, speech bubble layout,
                light 3D town (town3d.js), town map screen (townmap.js),
                village3d/ (the default Village 3D look: craft, town, landscape, people, view)
  vendor/       three.js r160 (MIT), loaded only for the 3D looks
  sw.js         offline cache for demo mode
server/         game server, /api/think proxy, admin page, logs, play stats, save codes,
                daily leaderboard
tools/          headless runner, session report, icon maker, load test, deploy, sw list
test/           node:test suites
config/         optional overrides (copy hamlet.config.example.json)
```

Demo seed 1214 always picks the same chapel-box thief, so the demo replays.

All characters, places and art are original and drawn in code.

## License

Apache 2.0. See LICENSE. `web/vendor/three.module.min.js` is three.js, MIT licensed (see `web/vendor/three.LICENSE`).
