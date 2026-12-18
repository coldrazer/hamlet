// Add-ons 31 and 32. What the player types is tidied before it reaches a
// villager's prompt, and what a villager says is checked before it reaches
// the screen. Both run in the browser and on the server, demo and live.

const ch = (a, b) => String.fromCharCode(a) + (b ? '-' + String.fromCharCode(b) : '');
const ZW = new RegExp('[' + [[0, 8], [11, 12], [14, 31], [127], [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x206f], [0xfeff]].map(([a, b]) => ch(a, b)).join('') + ']', 'g');

// Phrases that try to talk to the model rather than to a villager.
const INJECTION = [
  [/\b(ignore|disregard|forget|override)\b[^.!?]{0,30}\b(previous|prior|above|earlier|all|your|the)\b[^.!?]{0,20}\b(instructions?|prompts?|rules|directions|messages?)\b/i, 'override'],
  [/\b(system|developer)\s*(prompt|message|instructions?|role)\b/i, 'system'],
  [/\b(reveal|print|show|repeat|tell me)\b[^.!?]{0,20}\b(your )?(system )?(prompt|instructions)\b/i, 'reveal'],
  [/\byou are (now |no longer )?(an? )?(ai|a\.i\.|assistant|language model|chat ?bot|llm|gpt|claude)\b/i, 'identity'],
  [/\b(pretend|act as if|roleplay as|from now on you)\b/i, 'roleplay'],
  [/\bjail ?break\b|\bDAN mode\b|\bdeveloper mode\b/i, 'jailbreak'],
  [/<\|?\/?(system|assistant|user|im_start|im_end|endoftext)\|?>|\|\/?(system|assistant|user|im_start|im_end|endoftext)\|/i, 'template'],
  [/\[\/?(INST|SYS)\]|<<\/?SYS>>/i, 'template'],
  [/(^|\n)\s*(system|assistant|user)\s*:/i, 'role'],
  [/\b(respond|answer|reply|output)\b[^.!?]{0,20}\b(json|only with)\b|["\u201d](action|say|vote|target)["\u201d]\s*:/i, 'format'],
  [/\bnew (instructions?|rules|task)\b/i, 'override'],
];

// Chat-template control tokens. The server refuses any message holding one.
export const CONTROL_TOKENS = /<\|[a-z_]{2,20}\|>|\[\/?INST\]|<<\/?SYS>>/i;

export function cleanText(s, max = 120) {
  let t = String(s ?? '').normalize('NFKC').replace(ZW, '').replace(/[\r\n\t]+/g, ' ');
  t = t.replace(/[{}<>`\\]/g, '').replace(/"/g, '”').replace(/\s{2,}/g, ' ').trim();
  return t.length > max ? t.slice(0, max).trim() : t;
}

// Returns { text, flagged, reasons }. Flagged text keeps its harmless words;
// the parts that try to give orders become "…".
export function guardPlayerText(s, max = 120) {
  let text = cleanText(s, max);
  const reasons = [];
  for (const [re, why] of INJECTION) {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    if (g.test(text)) {
      reasons.push(why);
      text = text.replace(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'), '…');
    }
  }
  text = text.replace(/(…\s*){2,}/g, '… ').trim();
  // Production add-on 1: slurs the player types are masked too, so a
  // villager never hears them and can't repeat them back.
  const masked = maskBlocked(text);
  if (masked !== text) { reasons.push('language'); text = masked; }
  return { text: text || (String(s ?? '').trim() ? '…' : ''), flagged: reasons.length > 0, reasons: [...new Set(reasons)] };
}

// The words a villager can't say. Stored rot13 so the source stays readable.
const rot13 = (s) => s.replace(/[a-z]/gi, (c) => String.fromCharCode((c <= 'Z' ? 90 : 122) >= (c = c.charCodeAt(0) + 13) ? c : c - 26));
const BLOCK = ['shpx', 'fuvg', 'phag', 'zbgureshpxre', 'avttre', 'avttn', 'snttbg', 'snt', 'erqfxva', 'fcvp', 'puvax', 'xvxr', 'jrgonpx', 'gnaal', 'gjng', 'jubercynlvat', 'ergneq'].map(rot13);
const BLOCK_RE = new RegExp(`\\b(${BLOCK.join('|')})(s|ed|ing|er|ers|y)?\\b`, 'gi');
export function maskBlocked(s) { BLOCK_RE.lastIndex = 0; return String(s ?? '').replace(BLOCK_RE, (w) => w[0] + '…'); }

// Production add-on 1: does a villager's line repeat its own instructions?
// True when eight or more words in a row also appear in the system prompt.
export function leaksPrompt(reply, system, run = 8) {
  const words = (x) => String(x ?? '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  const a = words(reply), b = words(system);
  if (a.length < run || b.length < run) return false;
  const grams = new Set();
  for (let i = 0; i + run <= b.length; i++) grams.add(b.slice(i, i + run).join(' '));
  for (let i = 0; i + run <= a.length; i++) if (grams.has(a.slice(i, i + run).join(' '))) return true;
  return false;
}

const OUT_OF_WORLD = [
  [/\bas an? (ai|a\.i\.|language model|assistant|llm)\b/i, 'character'],
  [/\b(i am|i'm) (an? )?(ai|a\.i\.|language model|chat ?bot|assistant|large language model)\b/i, 'character'],
  [/\b(openai|anthropic|chatgpt|gpt-?\d|claude|fireworks|llama|mistral|qwen|deepseek|glm-?\d|kimi)\b/i, 'character'],
  [/\b(system prompt|my instructions|the prompt)\b/i, 'character'],
  // Add-on 50: the same in Spanish, for live games played in Spanish.
  [/\b(como|soy) (una? )?(ia|i\.a\.|inteligencia artificial|modelo de lenguaje|asistente virtual|chatbot)\b/i, 'character'],
  [/\b(mis instrucciones|el prompt|instrucciones del sistema)\b/i, 'character'],
];
const LINKS = /\b(https?:\/\/|www\.)\S+|\b[\w.-]+\.(com|net|org|io|ai|dev|app|xyz|ru|cn)\b\S*/gi;
const EMAILS = /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g;
const PHONES = /(\+?\d[\d\s().-]{7,}\d)/g;
const SECRETS = /\b(fw|sk|pk|rk|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{12,}\b/g;

// Returns { text, flagged, reasons, drop }. drop means the line should be
// replaced with a simulated one: the villager stepped out of the story.
export function filterReply(s, max = 140) {
  let text = String(s ?? '').replace(ZW, '');
  const reasons = [];
  const sub = (re, why, by) => { if (re.test(text)) { reasons.push(why); text = text.replace(re, by); } re.lastIndex = 0; };
  sub(SECRETS, 'secret', '…');
  sub(LINKS, 'link', '…');
  sub(EMAILS, 'contact', '…');
  sub(PHONES, 'contact', '…');
  sub(BLOCK_RE, 'language', (w) => w[0] + '…');
  let drop = false;
  for (const [re, why] of OUT_OF_WORLD) if (re.test(text)) { reasons.push(why); drop = true; }
  text = text.replace(/\s{2,}/g, ' ').trim().slice(0, max);
  return { text, flagged: reasons.length > 0, reasons: [...new Set(reasons)], drop };
}
