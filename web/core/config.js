// Defaults shared by the browser and the server. The server may override
// these from config/hamlet.config.json. Never put an API key here.
export const DEFAULT_CONFIG = {
  endpoint: 'https://api.fireworks.ai/inference/v1/chat/completions',
  models: {
    auto: 'auto',
    fast: 'accounts/fireworks/models/glm-5p3-flash',
    strong: 'accounts/fireworks/models/glm-5p3',
  },
  lanes: {
    fast: { maxTokens: 120, temperature: 0.8 },
    strong: { maxTokens: 360, temperature: 0.6 },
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
  },
  timeoutMs: 15000,
};

export const DEMO_SEED = 1214;

export const DEFAULT_SETTINGS = {
  provider: 'demo', // demo | live
  routing: 'auto', // auto | two-lane | fast-only | strong-only
  effort: 'normal', // low | normal | high | max
  thinkRate: 'normal', // calm | normal | lively
  speed: 1,
  sessionCapUsd: 2,
  budgetPerHourUsd: 3,
  showMarkers: true,
  reducedMotion: false,
  textSize: 1,
};
