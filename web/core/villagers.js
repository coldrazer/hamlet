// The cast of twenty, the goods they trade, and their daily rounds.
// All characters are original to Hamlet.

export const GOODS = { bread: 3, tools: 12, ale: 2, flour: 4, grain: 2, wool: 5, cloth: 9, fish: 3, herbs: 4, timber: 6, candles: 2 };

// traits are 0..1: greed, gossip, temper, piety, kindness, suspicion
export const CAST = [
  { id: 'odile', name: 'Odile Brannock', role: 'baker', home: 'cottA', work: 'bakery', makes: 'bread', needs: ['flour'], color: '#e0a060',
    traits: { greed: 0.3, gossip: 0.7, temper: 0.3, piety: 0.5, kindness: 0.7, suspicion: 0.4 }, voice: 'warm, quick, flour on everything' },
  { id: 'nils', name: 'Nils Brannock', role: 'brewer', home: 'cottA', work: 'tavern', makes: 'ale', needs: ['grain'], color: '#c08040',
    traits: { greed: 0.4, gossip: 0.5, temper: 0.2, piety: 0.3, kindness: 0.6, suspicion: 0.3 }, voice: 'jolly, slow to anger, fond of a pun' },
  { id: 'garrick', name: 'Garrick Thorne', role: 'smith', home: 'cottB', work: 'smithy', makes: 'tools', needs: ['timber'], color: '#7a7a88',
    traits: { greed: 0.4, gossip: 0.3, temper: 0.85, piety: 0.3, kindness: 0.4, suspicion: 0.6 }, voice: 'blunt, proud, short sentences' },
  { id: 'mabel', name: 'Mabel Crouch', role: 'miller', home: 'mill', work: 'mill', makes: 'flour', needs: ['grain'], color: '#d8c070',
    traits: { greed: 0.85, gossip: 0.4, temper: 0.5, piety: 0.3, kindness: 0.3, suspicion: 0.5 }, voice: 'sharp, counts every coin, defensive' },
  { id: 'juniper', name: 'Juniper Lake', role: 'mill apprentice', home: 'mill', work: 'mill', makes: 'flour', needs: ['bread'], color: '#a0d070',
    traits: { greed: 0.2, gossip: 0.6, temper: 0.2, piety: 0.4, kindness: 0.7, suspicion: 0.3 }, voice: 'young, earnest, nervous around Mabel' },
  { id: 'tobin', name: 'Tobin Ashgrove', role: 'farmer', home: 'cottC', work: 'fields', makes: 'grain', needs: ['tools'], color: '#8a9a40',
    traits: { greed: 0.4, gossip: 0.4, temper: 0.6, piety: 0.5, kindness: 0.5, suspicion: 0.5 }, voice: 'weathered, plain-spoken, grumbles about the weather' },
  { id: 'pip', name: 'Pip Ashgrove', role: 'farmer', home: 'cottC', work: 'fields', makes: 'grain', needs: ['bread'], color: '#b0c050',
    traits: { greed: 0.2, gossip: 0.8, temper: 0.3, piety: 0.4, kindness: 0.6, suspicion: 0.3 }, voice: 'chatty, up before dawn, loves news' },
  { id: 'maud', name: 'Maud Tillery', role: 'shepherd', home: 'farm', work: 'fields', makes: 'wool', needs: ['bread'], color: '#e8e8d8',
    traits: { greed: 0.3, gossip: 0.3, temper: 0.3, piety: 0.6, kindness: 0.6, suspicion: 0.4 }, voice: 'quiet, dry humour, talks about her sheep' },
  { id: 'wren', name: 'Wren Halloway', role: 'innkeeper', home: 'tavern', work: 'tavern', makes: 'ale', needs: ['bread', 'fish'], color: '#e07070',
    traits: { greed: 0.4, gossip: 0.6, temper: 0.3, piety: 0.4, kindness: 0.7, suspicion: 0.4 }, voice: 'welcoming, shrewd, hears everything' },
  { id: 'aldous', name: 'Father Aldous Penn', role: 'priest', home: 'chapel', work: 'chapel', makes: 'candles', needs: ['bread'], color: '#f0f0f0',
    traits: { greed: 0.1, gossip: 0.3, temper: 0.2, piety: 0.95, kindness: 0.8, suspicion: 0.3 }, voice: 'gentle, scriptural, urges forgiveness' },
  { id: 'elric', name: 'Elric Sorrow', role: 'scribe', home: 'quill', work: 'quill', makes: 'candles', needs: ['bread'], color: '#6080c0',
    traits: { greed: 0.3, gossip: 0.3, temper: 0.3, piety: 0.4, kindness: 0.5, suspicion: 0.6 }, voice: 'formal, wary, new to the village' },
  { id: 'rook', name: 'Rook', role: 'orphan', home: 'dockhut', work: 'stalls', makes: null, needs: ['bread'], color: '#504040',
    traits: { greed: 0.6, gossip: 0.5, temper: 0.5, piety: 0.1, kindness: 0.4, suspicion: 0.7 }, voice: 'cheeky, hungry, quick to dodge blame' },
  { id: 'hester', name: 'Dame Hester Quill', role: 'retired magistrate', home: 'cottD', work: 'plaza', makes: null, needs: ['bread', 'candles'], color: '#9070a0',
    traits: { greed: 0.3, gossip: 0.5, temper: 0.6, piety: 0.6, kindness: 0.4, suspicion: 0.8 }, voice: 'stern, precise, cites old judgements' },
  { id: 'corwin', name: 'Corwin Dusk', role: 'watchman', home: 'cottG', work: 'plaza', makes: null, needs: ['ale'], color: '#405070',
    traits: { greed: 0.3, gossip: 0.4, temper: 0.6, piety: 0.4, kindness: 0.4, suspicion: 0.85 }, voice: 'gruff, dutiful, eyes on strangers' },
  { id: 'sela', name: 'Sela Marchbank', role: 'weaver', home: 'cottF', work: 'weaver', makes: 'cloth', needs: ['wool'], color: '#c070c0',
    traits: { greed: 0.5, gossip: 0.6, temper: 0.6, piety: 0.4, kindness: 0.5, suspicion: 0.5 }, voice: 'proud of her craft, bristles at competition' },
  { id: 'liesel', name: 'Liesel Vonn', role: 'merchant', home: 'tavern', work: 'stallsSouth', makes: 'cloth', needs: ['fish', 'herbs'], color: '#e0b030',
    traits: { greed: 0.75, gossip: 0.5, temper: 0.3, piety: 0.2, kindness: 0.4, suspicion: 0.4 }, voice: 'silver-tongued, always has a deal' },
  { id: 'hugo', name: 'Hugo Pell', role: 'fisher', home: 'cottE', work: 'dock', makes: 'fish', needs: ['bread', 'timber'], color: '#4090a0',
    traits: { greed: 0.3, gossip: 0.4, temper: 0.4, piety: 0.4, kindness: 0.6, suspicion: 0.4 }, voice: 'easygoing, tall tales about the river' },
  { id: 'agnes', name: 'Agnes Pell', role: 'seamstress', home: 'cottE', work: 'weaver', makes: 'cloth', needs: ['bread'], color: '#70b0b0',
    traits: { greed: 0.3, gossip: 0.7, temper: 0.3, piety: 0.5, kindness: 0.7, suspicion: 0.3 }, voice: 'kind, nosy, mends everyone\'s business' },
  { id: 'ines', name: 'Ines Corlett', role: 'herbalist', home: 'herbs', work: 'herbs', makes: 'herbs', needs: ['bread'], color: '#50a060',
    traits: { greed: 0.2, gossip: 0.4, temper: 0.2, piety: 0.5, kindness: 0.8, suspicion: 0.4 }, voice: 'calm, observant, early riser' },
  { id: 'bram', name: 'Bram Fairweather', role: 'carpenter', home: 'carpenter', work: 'carpenter', makes: 'timber', needs: ['tools', 'ale'], color: '#a06830',
    traits: { greed: 0.3, gossip: 0.4, temper: 0.3, piety: 0.4, kindness: 0.6, suspicion: 0.3 }, voice: 'steady, practical, measures twice' },
];

export const PEDDLER = {
  id: 'tamsin', name: 'Tamsin Vale', role: 'travelling peddler', home: 'plaza', work: 'stalls', makes: 'candles', needs: ['bread'], color: '#ff9050', visitor: true,
  traits: { greed: 0.6, gossip: 0.9, temper: 0.2, piety: 0.2, kindness: 0.5, suspicion: 0.3 }, voice: 'theatrical, full of news from other towns',
};

export const BONDS = [
  ['odile', 'nils', 60], ['hugo', 'agnes', 60], ['tobin', 'pip', 50], ['mabel', 'juniper', 10],
  ['wren', 'nils', 30], ['aldous', 'rook', 25], ['ines', 'agnes', 25], ['bram', 'garrick', 25],
  ['hester', 'corwin', 30], ['liesel', 'wren', 20], ['maud', 'tobin', 20],
];

export const GRUDGES = [
  { from: 'garrick', to: 'mabel', reason: 'never paid for the millstone irons', weight: 0.75 },
  { from: 'tobin', to: 'mabel', reason: 'short-weighted his flour', weight: 0.5 },
  { from: 'hester', to: 'rook', reason: 'stole apples from her tree', weight: 0.4 },
  { from: 'sela', to: 'liesel', reason: 'undercut her cloth at market', weight: 0.5 },
  { from: 'corwin', to: 'elric', reason: 'turned up with no letter and no past', weight: 0.4 },
];

export function makeVillager(def, rng) {
  const inv = {};
  if (def.makes) inv[def.makes] = rng.int(4, 9);
  for (const g of def.needs || []) inv[g] = rng.int(0, 1);
  return {
    ...def,
    first: def.name.replace('Father ', '').replace('Dame ', '').split(' ')[0],
    x: 0, y: 0, path: [], goal: null, goalKey: null,
    mood: rng.range(-0.1, 0.3),
    coins: def.id === 'liesel' ? 40 : def.id === 'rook' ? 2 : rng.int(10, 25),
    inventory: inv,
    opinions: {},
    grudges: [],
    memory: [],
    rumors: new Set(),
    playerToday: [], // what the stranger did with this villager today
    playerMemory: [], // [{ day, text }]: end-of-day notes on the stranger, carried forward
    lean: 0, // -1..1 toward the meeting's motion, moved mostly by the player
    suspects: {}, // id -> suspicion about the chapel box
    stats: { calls: 0, cost: 0, lastModel: '-', lastLatency: 0, lastLane: null, lastIntent: '-', tokens: 0 },
    busy: false, thinking: null, nextThink: 0, lastIntent: null, lastPlotAt: -1e9,
    bubble: null, talkingTo: null, pauseUntil: 0,
  };
}

// Where a villager wants to be at a given hour (0..24).
export function scheduledPlace(v, hour) {
  if (v.visitor) return hour < 21 ? v.work : 'tavern';
  if (hour < 7 || hour >= 21) return v.home;
  if (hour < 8.5) return v.id === 'aldous' || v.traits.piety > 0.7 ? 'chapel' : v.home;
  if (hour < 12) return v.work;
  if (hour < 13) return v.traits.gossip > 0.55 ? 'plaza' : v.id === 'nils' || v.id === 'wren' ? 'tavern' : 'well';
  if (hour < 17) return v.work;
  if (hour < 20) {
    if (v.traits.piety > 0.75) return 'chapel';
    if (v.traits.gossip > 0.55 || v.role === 'innkeeper' || v.role === 'brewer') return 'tavern';
    return 'plaza';
  }
  return v.home;
}
