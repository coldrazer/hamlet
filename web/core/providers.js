// Providers turn a request into model text. Demo simulates Nexus Auto with
// no key and no network; Live calls this project's own server, which holds
// the Fireworks key.
import { makeRng } from './rng.js';

const fill = (s, c) => s.replace(/\{(\w+)\}/g, (_, k) => (c[k] ?? ''));

const SMALL = [
  'Morning, {t}. The river’s running high today.', 'Have you tried the rye at the bakery this week, {t}?', 'Busy day, {t}. Yours?',
  'Smells like rain, {t}. My knees never lie.', 'You look tired, {t}. Sleep at all?', 'Did you hear the mill wheel groaning last night?',
  'Fine weather for it, isn’t it, {t}?', 'The tavern was loud past midnight again.', 'Mind the mud on the bridge, {t}.', 'Crows on the chapel roof again. Bad sign, my gran said.',
];
const ROLE = {
  smith: ['Hammer’s been ringing since dawn.', 'Bring me that hinge, {t}, I’ll mend it.'], baker: ['Fresh loaves at the bakery, {t}.', 'Flour’s dear this month. Bread too, then.'],
  brewer: ['New barrel’s nearly ready. Hoppy one.', 'Ale’s the cure for most things, {t}.'], miller: ['Flour’s dear this season, {t}. Not my doing.', 'The wheel needs new irons. Again.'],
  'mill apprentice': ['Mabel has me hauling sacks again.', 'I’d rather be fishing, honestly.'], farmer: ['Barley’s coming in thin this year.', 'The north field floods every spring.'],
  shepherd: ['Two ewes lambed early. Odd season.', 'My sheep have more sense than half this village.'], innkeeper: ['Table’s free tonight, {t}.', 'I hear everything over that bar, {t}. Everything.'],
  priest: ['Bless you, {t}. Come by the chapel.', 'Patience, {t}. It mends more than anger.'], scribe: ['Ink’s scarce, {t}. Letters are dear.', 'I keep the village ledger now. Interesting reading.'],
  orphan: ['Got a crust to spare, {t}?', 'Wasn’t me. Whatever it was.'], 'retired magistrate': ['In my day, {t}, people paid their debts.', 'Order, {t}. That’s what this village lacks.'],
  watchman: ['Keep your eyes open, {t}.', 'Too many strangers lately.'], weaver: ['Look at this weave, {t}. Tight as a drum.', 'Good cloth takes time. Cheap cloth takes customers.'],
  merchant: ['I’ve blue cloth that would suit you, {t}.', 'Everything has a price, {t}. Even good will.'], fisher: ['Pike this long, {t}. I swear it.', 'River gives, river takes.'],
  seamstress: ['Your hem’s torn, {t}. Bring it by.', 'I hear things, sewing by the window.'], herbalist: ['Chamomile for that cough, {t}.', 'Up at dawn for the dew herbs. You see things then.'],
  carpenter: ['Measure twice, cut once, {t}.', 'The bridge rail’s rotten. Someone will fall.'], 'travelling peddler': ['Candles, ribbons, news from three towns!', 'Your village is the talk of the road, {t}.'],
};
const MUSE = ['Another day at the {work}.', 'I should mend that fence.', 'Wonder what’s for supper.', 'Quiet today. Too quiet.', 'Time I headed to the {place}.', 'I need more {needs}.'];
const GOSSIP = ['Did you hear, {t}? {claim}', 'Keep this quiet, {t}: {claim}', 'Word is {claim}', '{t}, you won’t believe it. {claim}'];
const TRADE = ['Fresh {good}, {t}. {price} coins and it’s yours.', '{t}, I’ve {good} to spare. {price} coins?', 'Need {good}? {price} coins, today only.'];
const PLAYER = {
  warm: ['Good to see you, stranger.', 'You’re all right, for an outsider.', 'Sit a moment, traveller.'],
  cool: ['I’m busy, stranger.', 'Outsiders ask a lot of questions.', 'Hm. What do you want?'],
  nonews: ['Nothing worth telling, stranger.', 'I keep my head down. Ask Pip, she knows everything.'],
  believe: ['Is that so? I’ll remember that.', 'That fits what I’ve seen.', 'Well. That changes things.'],
  doubt: ['I don’t believe a word of it.', 'Careful, stranger. Talk like that gets around.'],
  pleadYes: ['You make a fair point. I’ll think on it.', 'Aye, you’ve convinced me.', 'For you, stranger, I might.'],
  pleadNo: ['Not a chance.', 'Who asked you, outsider?', 'I’ll vote my own mind, thanks.'],
  gift: ['That’s kind of you. Truly.', 'Well! I won’t say no.'],
  sell: ['{good}? {price} coins.', 'For you, {price} coins a {good}.'],
  insulted: ['Mind your tongue, stranger.', 'Say that again and see.'],
  caught: ['That’s not what you told me before, stranger.', 'Yesterday it was the other way round. Which is it?', 'You said different last time. I remember.'],
  thanks: ['You remembered! Thank you.', 'Just what I needed. You’re a good sort.', 'Well, I owe you one, stranger.'],
  message: ['Did they now? That’s good to hear.', 'Thank you for bringing that.', 'Tell them I said the same.'],
  question: ['Couldn’t tell you, stranger.', 'Ask at the tavern. Wren knows.', 'Depends who’s asking.'],
};
const CONFRONT = {
  accuse: ['You still owe me, {t}. Everyone should know it.', 'Pay what you owe, {t}, or I’ll say it louder.', 'You {reason}, {t}. I haven’t forgotten.'],
  insult: ['I’ve nothing to say to you, {t}.', 'Out of my way, {t}.'],
  forgive: ['Let’s be done with it, {t}. Pay what you can.', 'I’m tired of this, {t}. It’s forgiven.'],
  none: ['…', 'Not today, {t}.'],
};
const VOTE = {
  yes: ['Aye. Enough of this.', 'Yes. It’s time.', 'I say yes, and I’ll stand by it.'],
  no: ['No. Some things shouldn’t be let go.', 'Nay. Not like this.', 'I vote no.'],
  name: ['{claim}. I’d stake my name on it.', 'I say {claim}.', '{claim}, and you all know it.'],
};

const POSITIVE = /\b(thank|thanks|kind|friend|help|please|sorry|love|good|great|well done|honest|fair|beautiful|lovely)/i;
const NEGATIVE = /\b(idiot|fool|stupid|liar|ugly|hate|shut up|thief|cheat|crook|useless)/i;

// Simulated models, picked the way Nexus Auto might pick them.
const SIM_MODELS = {
  fast: [['glm-5p3-flash', 0.7, [160, 380]], ['nemotron-lightning-3p5-30b-a3b', 0.3, [110, 260]]],
  strongNormal: [['glm-5p3', 0.7, [900, 2100]], ['deepseek-v4p1-flash', 0.3, [380, 800]]],
  strongHigh: [['kimi-k3p1-pro', 0.5, [1300, 2500]], ['glm-5p3', 0.5, [900, 2100]]],
};
const LATENCY = { 'glm-5p3-flash': [160, 380], 'nemotron-lightning-3p5-30b-a3b': [110, 260], 'glm-5p3': [900, 2100], 'deepseek-v4p1-flash': [380, 800], 'kimi-k3p1-pro': [1300, 2500] };

// A villager's private note on the stranger at the end of a day.
function reflectLine(c, r) {
  const log = [...new Set((c.playerLog || []).map((x) => x.replace(/: .*$/, '').replace(/ ".*"$/, ' something')))];
  const did = log.length ? log.slice(0, 2).join(' and ') : 'kept to themselves';
  const feel = c.playerOpinion;
  const verdict = feel === 'close friend' || feel === 'friendly'
    ? r.pick(['I think I trust them.', 'Decent sort, for an outsider.', 'I’d stand by them.'])
    : feel === 'neutral' ? r.pick(['I haven’t made up my mind.', 'Can’t read them yet.', 'Time will tell.'])
    : r.pick(['I don’t trust them.', 'They want something from us.', 'I’ll keep an eye on them.']);
  return `The stranger ${did}. ${verdict}`;
}

export class DemoProvider {
  constructor(seed = 1) {
    this.rng = makeRng(seed ^ 0xdeadbeef);
    this.sync = true;
    this.name = 'demo';
  }

  pickModel(route) {
    const r = this.rng;
    const slug = (m) => String(m || '').split('/').pop();
    if (route.model && route.model !== 'auto') return slug(route.model);
    let table = SIM_MODELS.fast;
    if (route.lane === 'strong') table = route.effort === 'high' || route.effort === 'max' ? SIM_MODELS.strongHigh : SIM_MODELS.strongNormal;
    let x = r.next();
    for (const [m, p] of table) { if ((x -= p) <= 0) return m; }
    return table[0][0];
  }

  completeSync(req, route) {
    const r = this.rng;
    const model = this.pickModel(route);
    const reply = this.compose(req, route);
    let text = JSON.stringify(reply);
    const wrap = r.next();
    if (wrap < 0.08) text = '```json\n' + text + '\n```';
    else if (wrap < 0.12) text = 'Here is my reply: ' + text;
    const completion = Math.round(route.lane === 'strong' ? r.range(140, 320) : r.range(30, 70));
    const [lo, hi] = LATENCY[model] || (route.lane === 'strong' ? [900, 2100] : [160, 380]);
    const latencyMs = Math.round(r.range(lo, hi));
    const cached = route.lane === 'fast' ? Math.floor(req.promptTokens * 0.4) : Math.floor(req.promptTokens * 0.3);
    return {
      text,
      servedModel: route.model === 'auto' || !route.model ? model : route.model,
      latencyMs,
      usage: { prompt_tokens: req.promptTokens, completion_tokens: completion, cached_tokens: cached },
      simulated: true,
    };
  }

  complete(req, route) {
    return Promise.resolve(this.completeSync(req, route));
  }

  compose(req, route) {
    const r = this.rng;
    const c = req.ctx;
    const t = c.targetFirst || 'friend';
    const base = { say: '', action: 'none', target: c.targetFirst || '', about: c.aboutFirst || '', claim: '', good: '', qty: 1, price: 0, mood: 0 };
    const strong = route.lane === 'strong';
    switch (req.intent) {
      case 'muse': {
        const place = r.pick(['tavern', 'well', 'plaza', 'chapel', 'dock']);
        const go = r.chance(0.25);
        return { ...base, say: fill(r.pick(MUSE), { work: c.workName.toLowerCase(), place, needs: c.needs || 'bread' }), action: go ? 'move_to' : 'none', target: go ? place : '' };
      }
      case 'small_talk': {
        // Now and then a fast reply overreaches; the router escalates it.
        if (!strong && c.opinionOfTarget < -25 && r.chance(0.35)) return { ...base, say: `I know what you did, ${t}.`, action: 'accuse', mood: -0.3 };
        const pool = SMALL.concat(ROLE[c.role] || []);
        const act = c.opinionOfTarget > 20 ? 'warm' : c.opinionOfTarget < -20 ? 'cool' : 'none';
        return { ...base, say: fill(r.pick(pool), { t }), action: r.chance(0.6) ? act : 'none', mood: r.range(-0.1, 0.3) };
      }
      case 'gossip':
        return { ...base, say: fill(r.pick(GOSSIP), { t, claim: c.rumorClaim }), action: 'share_rumor', claim: c.rumorClaim, mood: 0.1 };
      case 'trade': {
        const mark = 1 + c.greed * r.range(0.1, 0.7);
        const qty = r.chance(0.3) ? 2 : 1;
        const price = Math.max(1, Math.round(c.fair * qty * mark));
        return { ...base, say: fill(r.pick(TRADE), { t, good: c.good, price }), action: 'trade_offer', good: c.good, qty, price };
      }
      case 'react_player':
        return this.reactPlayer(req, base, strong);
      case 'reflect':
        return { ...base, say: reflectLine(c, r), action: 'none' };
      case 'confront': {
        let act;
        const fc = c.forgiveChance ?? 0.2;
        if (r.chance(fc * (strong ? 1.2 : 0.8))) act = 'forgive';
        else if (r.chance(c.temper * 0.8)) act = 'accuse';
        else act = r.chance(0.5) ? 'insult' : 'none';
        return { ...base, say: fill(r.pick(CONFRONT[act]), { t, reason: c.grudgeReason }), action: act, mood: act === 'forgive' ? 0.3 : -0.3 };
      }
      case 'plot':
        return this.plot(req, base, strong);
      case 'vote': {
        const choice = c.demoVote;
        const line = choice === 'yes' ? r.pick(VOTE.yes) : choice === 'no' ? r.pick(VOTE.no) : fill(r.pick(VOTE.name), { claim: choice });
        return { ...base, say: line, action: 'vote', claim: choice };
      }
      default:
        return { ...base, say: '…' };
    }
  }

  reactPlayer(req, base, strong) {
    const r = this.rng;
    const c = req.ctx;
    const fond = c.playerOpinion === 'friendly' || c.playerOpinion === 'close friend';
    const cold = c.playerOpinion === 'dislike' || c.playerOpinion === 'can\'t stand';
    const p = { ...base, target: 'stranger' };
    switch (req.act) {
      case 'chat':
        return { ...p, say: r.pick(cold ? PLAYER.cool : PLAYER.warm), action: cold ? 'cool' : r.chance(0.5) ? 'warm' : 'none' };
      case 'ask_news': {
        const n = c.newsToShare;
        if (!n || (cold && r.chance(0.6))) return { ...p, say: r.pick(PLAYER.nonews), action: 'none' };
        return { ...p, say: `Since you ask: ${n.claim}.`, action: 'share_rumor', about: n.aboutFirst, claim: n.claim };
      }
      case 'spread': {
        if (c.caughtLie) return { ...p, say: r.pick(PLAYER.caught), action: 'cool', mood: -0.2 };
        const believe = r.chance(0.35 + (fond ? 0.3 : 0) - (cold ? 0.25 : 0) + c.kindness * 0.1);
        return { ...p, say: r.pick(believe ? PLAYER.believe : PLAYER.doubt), action: believe ? 'warm' : 'cool' };
      }
      case 'plead': {
        const yes = r.chance(0.3 + (fond ? 0.35 : 0) - (cold ? 0.25 : 0) + (strong ? 0.05 : 0));
        return { ...p, say: r.pick(yes ? PLAYER.pleadYes : PLAYER.pleadNo), action: yes ? 'ally' : 'refuse' };
      }
      case 'gift':
        return { ...p, say: r.pick(PLAYER.gift), action: 'warm', mood: 0.3 };
      case 'buy': {
        const price = Math.max(1, Math.round(c.fair * (1 + c.greed * r.range(0, 0.5))));
        return { ...p, say: fill(r.pick(PLAYER.sell), { good: c.good, price }), action: 'trade_offer', good: c.good, qty: 1, price };
      }
      case 'give':
        return { ...p, say: r.pick(PLAYER.thanks), action: 'warm', mood: 0.3 };
      case 'deliver':
        return { ...p, say: r.pick(PLAYER.message), action: 'warm', mood: 0.2 };
      case 'say': {
        const txt = req.playerText || '';
        if (NEGATIVE.test(txt)) return { ...p, say: r.pick(PLAYER.insulted), action: 'cool', mood: -0.3 };
        if (POSITIVE.test(txt)) return { ...p, say: r.pick(PLAYER.warm), action: 'warm', mood: 0.2 };
        if (/\?$/.test(txt.trim())) return { ...p, say: r.pick(PLAYER.question), action: 'none' };
        return { ...p, say: r.pick(fond ? PLAYER.believe : PLAYER.cool), action: fond ? 'warm' : 'none' };
      }
      default:
        return { ...p, say: '…' };
    }
  }

  plot(req, base, strong) {
    const r = this.rng;
    const c = req.ctx;
    const t = c.targetFirst;
    const a = c.aboutFirst;
    if (req.kind === 'accuse_theft') {
      if (r.chance(strong ? 0.75 : 0.6)) return { ...base, say: `It was you, ${a}. You emptied the chapel box.`, action: 'accuse', target: a, about: a, claim: `${a} emptied the chapel box` };
      return { ...base, say: `I’ve my eye on you, ${a}.`, action: 'none' };
    }
    if (req.kind === 'report') return { ...base, say: `Corwin, a word. I think ${a} took the chapel money.`, action: 'report', target: 'Corwin', about: a };
    if (req.kind === 'counsel') return { ...base, say: `${t}, carrying a grudge is carrying a stone. Set it down.`, action: 'counsel', target: t };
    if (req.kind === 'beat') return { ...base, ...(c.beatReply || {}) };
    if (req.kind === 'escalated') {
      // The strong lane thinks twice: sometimes it goes ahead, often it softens.
      if (c.proposed === 'accuse' && r.chance(c.temper * 0.7)) return { ...base, say: `Everyone should hear this. ${t} can’t be trusted.`, action: 'accuse', target: t };
      return { ...base, say: r.pick([`Not worth a quarrel, ${t}.`, `Let it lie, ${t}. For now.`, `We’ll speak of it another day, ${t}.`]), action: 'none', mood: -0.1 };
    }
    return { ...base, say: '…' };
  }
}

export class LiveProvider {
  constructor({ sessionId, endpoint = '/api/think', fetchImpl } = {}) {
    this.sessionId = sessionId;
    this.endpoint = endpoint;
    this.fetch = fetchImpl || ((...a) => fetch(...a));
    this.sync = false;
    this.name = 'live';
  }

  async complete(req, route) {
    const started = Date.now();
    const res = await this.fetch(this.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: this.sessionId, lane: route.lane, model: route.model, effort: route.effort, messages: req.messages, ...(req.cacheKey ? { cacheable: true } : {}) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `HTTP ${res.status}`);
      err.code = data.code || res.status;
      err.retryAfterMs = data.retryAfterMs;
      err.fallbackFrom = data.fallbackFrom;
      err.fallbackReason = data.fallbackReason;
      err.latencyMs = data.latencyMs ?? Date.now() - started;
      throw err;
    }
    return {
      text: data.text,
      finishReason: data.finishReason ?? null,
      servedModel: data.servedModel || route.model,
      latencyMs: data.latencyMs ?? Date.now() - started,
      usage: data.usage || {},
      costUsd: data.costUsd,
      spend: data.spend,
      fallbackFrom: data.fallbackFrom || null,
      fallbackReason: data.fallbackReason || null,
      // Production add-on 1: the server hid a line that stepped out of the story.
      replacementReason: data.replacementReason || null,
      // Production add-on 4: a line from the server's shared small-talk cache
      // counts like one from the game's own cache: no spend, original model kept.
      cached: !!data.cached,
      wouldCost: data.wouldCost,
      simulated: false,
    };
  }
}
