// Production add-on 1: player text safety on the server. The browser already
// tidies what the player types and screens what villagers say (add-ons 31
// and 32), but anyone can call /api/think without the game. So the server
// checks both directions too. It is plain pattern matching: no extra model
// call, so it costs nothing and adds well under a millisecond.
import { guardPlayerText, filterReply, maskBlocked, leaksPrompt } from '../web/core/guard.js';
import { extractJson } from '../web/core/mind.js';

// Patterns that only make sense as orders to a model. The game's own prompts
// never use them, so they are safe to cut from any user message.
const STRONG = new Set(['override', 'reveal', 'jailbreak', 'template', 'identity', 'roleplay', 'system']);

// Returns { messages, reasons }. User messages lose slurs and orders to the
// model; the system message (the game's own) is left alone.
export function screenInput(messages) {
  const reasons = new Set();
  const out = messages.map((m) => {
    if (m.role !== 'user') return m;
    let content = m.content;
    const masked = maskBlocked(content);
    if (masked !== content) { reasons.add('language'); content = masked; }
    // Check line by line so one bad line doesn't blank the whole prompt.
    content = content.split('\n').map((line) => {
      const g = guardPlayerText(line, 6000);
      const hits = g.reasons.filter((r) => STRONG.has(r));
      if (!hits.length) return line;
      hits.forEach((r) => reasons.add(r));
      return g.text;
    }).join('\n');
    return content === m.content ? m : { ...m, content };
  });
  return { messages: out, reasons: [...reasons] };
}

// Returns { text, reasons, drop }. JSON replies keep their shape: only the
// spoken fields are screened. drop means the line should not be shown.
export function screenOutput(text, system = '') {
  const reasons = new Set();
  let drop = false;
  const check = (s, max) => {
    const f = filterReply(s, max);
    f.reasons.forEach((r) => reasons.add(r));
    if (f.drop) drop = true;
    if (system && leaksPrompt(s, system)) { reasons.add('prompt'); drop = true; }
    return f.text;
  };
  const obj = extractJson(text);
  if (obj && typeof obj === 'object') {
    let changed = false;
    for (const k of ['say', 'claim']) {
      if (typeof obj[k] !== 'string') continue;
      const before = obj[k];
      const after = check(before, 400);
      if (after !== before) { obj[k] = after; changed = true; }
    }
    if (drop) return { text: '', reasons: [...reasons], drop };
    return { text: changed ? JSON.stringify(obj) : text, reasons: [...reasons], drop: false };
  }
  const plain = check(text, 2000);
  return drop ? { text: '', reasons: [...reasons], drop } : { text: reasons.size ? plain : text, reasons: [...reasons], drop: false };
}

// On the public demo, the key only answers Hamlet's villagers. This stops the
// server being used as a free general chatbot.
export function isHamletPrompt(messages) {
  const sys = messages.find((m) => m.role === 'system');
  return !!sys && /\bHamlet\b/.test(sys.content) && /\bYou are\b/i.test(sys.content);
}
