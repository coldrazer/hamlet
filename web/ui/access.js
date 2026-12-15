// Add-on 44: playing without a mouse, with a screen reader, or with colors that are hard to tell apart.
// Pure helpers here; main.js wires them to the page.

// Colors for the two lanes and for good, bad and warning. 'cb' is the Okabe-Ito set, which
// stays apart for the common kinds of color blindness; 'contrast' is brighter on the dark panel.
export const PALETTES = {
  default: { fast: '#3fd0ff', strong: '#ff5ad9', good: '#7fd27a', bad: '#ff7a6b', warn: '#f5c451' },
  cb: { fast: '#56b4e9', strong: '#e69f00', good: '#56b4e9', bad: '#e69f00', warn: '#f0e442' },
  contrast: { fast: '#7fe8ff', strong: '#ff9cf0', good: '#a8ffa0', bad: '#ffb0a6', warn: '#ffe680' },
};

// The colors in use now. Drawing code reads from here, so a change shows on the next frame.
export const colors = { ...PALETTES.default };
export function setPalette(name) { Object.assign(colors, PALETTES[name] || PALETTES.default); return colors; }

export function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
export function contrast(a, b) { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }

// Words for where something is from you.
export function direction(dx, dy) {
  const d = Math.hypot(dx, dy);
  if (d < 0.75) return 'right here';
  const ang = Math.atan2(dy, dx) * 180 / Math.PI; // y grows southward
  const names = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  const name = names[((Math.round(ang / 45) % 8) + 8) % 8];
  const steps = Math.round(d);
  return `${steps} step${steps === 1 ? '' : 's'} ${name}`;
}

// One short paragraph a screen reader can read: time, place, who's near, how it's going.
export function describeScene(sim, { max = 4 } = {}) {
  const p = sim.player;
  const key = sim.whereIs(p);
  const near = sim.villagers
    .map((v) => ({ v, d: Math.hypot(v.x - p.x, v.y - p.y) }))
    .filter((x) => x.d <= 7)
    .sort((a, b) => a.d - b.d)
    .slice(0, max)
    .map(({ v }) => `${v.first} the ${v.role}${v.asleep ? ', asleep' : ''}, ${direction(v.x - p.x, v.y - p.y)}`);
  const m = sim.measures();
  return [
    `Day ${sim.day()}, ${sim.clockText()}.`,
    `You are ${key ? `at ${sim.placeName(key)}` : 'on the road'}.`,
    near.length ? `Near you: ${near.join('; ')}.` : 'Nobody is near you.',
    `Standing ${m.standing}%, reputation ${m.reputation}.`,
  ].join(' ');
}

// Keys beyond walking. talkOpen: digits pick talk actions; otherwise digits pick tabs.
export const TABS = ['models', 'router', 'chronicle', 'talklog', 'inspect', 'village', 'journal', 'settings'];
export function keyAction(code, { talkOpen = false, shift = false } = {}) {
  const digit = /^Digit([1-9])$/.exec(code);
  if (digit) return talkOpen ? { type: 'talkAction', index: +digit[1] - 1 } : +digit[1] <= TABS.length ? { type: 'tab', tab: TABS[+digit[1] - 1] } : null;
  const map = {
    BracketRight: { type: 'select', step: 1 }, BracketLeft: { type: 'select', step: -1 },
    Period: { type: 'select', step: 1 }, Comma: { type: 'select', step: -1 },
    KeyG: { type: 'walkToSelected' },
    KeyL: { type: 'describe' }, KeyV: { type: 'describe' },
    KeyZ: { type: 'zoom' },
    KeyM: { type: 'map' },
    KeyR: { type: 'replay' },
    Slash: { type: 'help' },
    KeyH: { type: 'help' },
    Equal: { type: 'speed', step: 1 }, Minus: { type: 'speed', step: -1 },
  };
  return map[code] || null;
}

export const KEY_HELP = [
  ['Arrows or WASD', 'walk'],
  ['E or Space', 'talk to who’s nearest'],
  ['1 to 9 while talking', 'pick what to say'],
  ['1 to 8 otherwise', 'open a side tab'],
  ['[ and ] (or , and .)', 'pick the previous or next villager'],
  ['G', 'walk to the picked villager'],
  ['L or V', 'hear where you are and who’s near'],
  ['R', 'hear the last thing said near you'],
  ['P', 'pause'],
  ['- and =', 'slower or faster'],
  ['Z', 'zoom'],
  ['M', 'town map: pick a place to walk there'],
  ['Esc', 'close'],
  ['H or ?', 'this list'],
];

// Villagers in an order that's easy to step through: nearest first.
export function selectionOrder(sim) {
  const p = sim.player;
  return sim.villagers.slice().sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
}
