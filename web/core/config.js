// Defaults shared by the browser and the server. The server may override
// these from config/hamlet.config.json. Never put an API key here.
export const DEFAULT_CONFIG = {
  endpoint: 'https://api.fireworks.ai/inference/v1/chat/completions',
  models: {
    auto: 'auto',
    fast: 'accounts/fireworks/models/glm-5p3-flash',
    strong: 'accounts/fireworks/models/glm-5p3',
    economy: 'accounts/fireworks/models/nemotron-lightning-3p5-30b-a3b',
    glm: 'accounts/fireworks/models/glm-5p3-flash',
    deepseek: 'accounts/fireworks/models/deepseek-v4p1-flash-1214',
    fallback: 'auto',
  },
  lanes: {
    // Reasoning and the final JSON share the completion budget.
    fast: { maxTokens: 512, temperature: 0.8 },
    strong: { maxTokens: 1024, temperature: 0.6 },
  },
  // Nexus docs (checked Dec 14) name no API field for effort. Off until tested.
  sendReasoningEffort: false,
  jsonMode: false,
  caps: {
    sessionUsd: 2,
    hourlyUsd: 3,
    publicSessionUsd: 1,
    callsPerMinute: 240,
    sessionCallsPerMinute: 120,
    // Public demo only (PUBLIC_DEMO=1), per visitor: add-on 33.
    visitorCallsPerMinute: 90,
    visitorHourlyUsd: 1.5,
    visitorGamesPerHour: 4,
    visitorDailyUsd: 4, // production add-on 2
  },
  // Production add-on 2: warn the host when the last hour's spend passes this
  // share of the hourly cap (in the log, the admin page and ALERT_WEBHOOK_URL).
  alertAt: 0.8,
  timeoutMs: 15000,
};

export const DEMO_SEED = 1214;

export const DEFAULT_SETTINGS = {
  provider: 'demo', // demo | live
  routing: 'auto', // auto | economy | mixed | two-lane | fast-only | strong-only
  effort: 'normal', // low | normal | high | max
  thinkRate: 'normal', // calm | normal | lively
  speed: 1,
  sessionCapUsd: 2,
  budgetPerHourUsd: 3,
  showMarkers: true,
  reducedMotion: false,
  textSize: 1,
  smallTalkCache: true, // a villager may reuse one of their own small-talk lines once a day, at no cost
  parallel: 'all', // 'all': up to 20 villagers think at once; 'limited': 12
  demoFailures: true,
  art: 'village', // village (Chris's 3D town, default) | pixel | simple (add-on 16) | 3d (PR 9 light 3D); 3D looks fall back to pixel without WebGL
  music: 0.4, // add-on 20: 0 off, 0.4 quiet, 0.8 normal
  sfx: 0.5,
  voices: 'talk', // add-on 18: off | talk (who you're talking to) | near
  colors: 'default', // add-on 44: default | cb (colour-blind safe) | contrast
  announce: 'near', // add-on 44: what screen readers hear: near | talk | off
  lang: 'en', // add-on 50: en | es
  shareStats: true, // add-on 36: anonymous play stats to the Hamlet server, if it collects them // demo only: about 1 call in 200 fails and falls back, so you can see it
};
