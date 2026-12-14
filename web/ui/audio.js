// Add-ons 18-20: villager voices, talking out loud, and music and sound effects.
// All three use what the browser already has (speech synthesis, speech recognition,
// Web Audio), so they cost nothing and send nothing to Fireworks. Paid voice or
// music generation would need a yes from the owner first; none is used here.
// The planning functions are pure so tests can check them without a browser.
import { hashStr, makeRng } from '../core/rng.js';

// ---------- 18: voices ----------
// A voice for each villager: pitch and speed from who they are, plus which of the
// browser's voices to use, picked the same way every time.
export function voiceParams(v, voices = [], lang = 'en') {
  const h = hashStr(v.id || 'x') >>> 0;
  const t = v.traits || {};
  const pitch = clamp(0.75 + ((h % 50) / 100) + (v.role === 'orphan' ? 0.35 : 0) - (v.role === 'retired magistrate' ? 0.15 : 0), 0.5, 1.6);
  const rate = clamp(0.92 + (t.temper || 0) * 0.15 + (t.gossip || 0) * 0.1 - (t.piety || 0) * 0.08 + (v.visitor ? 0.08 : 0), 0.75, 1.25);
  // Add-on 50: a voice in the language the line is in, when the browser has one.
  const want = new RegExp('^' + (lang === 'es' ? 'es' : 'en'), 'i');
  const same = voices.filter((x) => want.test(x.lang || ''));
  const pool = same.length ? same : voices;
  const voice = pool.length ? pool[(h >>> 4) % pool.length].name : null;
  return { pitch: round2(pitch), rate: round2(rate), voice };
}

// Which spoken lines to read aloud. mode: off | talk (only who you're talking to) | near.
export function shouldSpeak(line, { mode, talkWith, playerId }) {
  if (!line || mode === 'off' || !mode) return false;
  if (line.whoId === playerId || line.who === 'you') return false;
  if (mode === 'talk') return !!talkWith && line.whoId === talkWith;
  return !!line.nearPlayer || (!!talkWith && line.whoId === talkWith);
}

export function speakable(text) {
  return String(text || '').replace(/[*_~`#<>{}\[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
}

export function createVoices({ getMode, getLang = () => 'en' }) {
  const synth = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
  let voices = synth ? synth.getVoices() : [];
  if (synth) synth.onvoiceschanged = () => { voices = synth.getVoices(); };
  return {
    available: !!synth,
    speak(v, text) {
      if (!synth || getMode() === 'off') return;
      const words = speakable(text);
      if (!words) return;
      if (synth.pending || synth.speaking) synth.cancel(); // newest line wins, so voices never pile up
      const lang = getLang();
      const p = voiceParams(v, voices, lang);
      const u = new SpeechSynthesisUtterance(words);
      u.lang = lang === 'es' ? 'es-ES' : 'en-US';
      u.pitch = p.pitch; u.rate = p.rate;
      const match = voices.find((x) => x.name === p.voice);
      if (match) u.voice = match;
      synth.speak(u);
    },
    stop() { synth?.cancel(); },
  };
}

// ---------- 19: talk out loud ----------
export function canListen(win = globalThis) {
  return !!(win.SpeechRecognition || win.webkitSpeechRecognition);
}

// One phrase at a time. onText gets the final words; the caller puts them in the
// Say box, where the usual guard tidies them before anything is sent.
export function createListener({ lang = 'en-US', onText, onState, win = globalThis }) {
  const R = win.SpeechRecognition || win.webkitSpeechRecognition;
  if (!R) return null;
  let rec = null;
  return {
    lang,
    start() {
      if (rec) return;
      rec = new R();
      rec.lang = lang; rec.interimResults = true; rec.maxAlternatives = 1; rec.continuous = false;
      rec.onresult = (e) => {
        let text = '', final = false;
        for (let i = e.resultIndex; i < e.results.length; i++) { text += e.results[i][0].transcript; if (e.results[i].isFinal) final = true; }
        onText(text.trim(), final);
      };
      rec.onerror = (e) => onState?.('error', e.error);
      rec.onend = () => { rec = null; onState?.('idle'); };
      onState?.('listening');
      try { rec.start(); } catch { rec = null; onState?.('error', 'start'); }
    },
    stop() { rec?.stop(); },
    get on() { return !!rec; },
  };
}

// ---------- 20: music and sound ----------
export function partOfDay(hour, { meeting = false, over = false } = {}) {
  if (over) return 'end';
  if (meeting) return 'meeting';
  if (hour >= 5 && hour < 9) return 'dawn';
  if (hour >= 9 && hour < 17) return 'day';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

const A4 = 440;
export const midiHz = (n) => A4 * 2 ** ((n - 69) / 12);

// Scale steps, root note, tempo and feel for each part of the day.
export const MOODS = {
  dawn: { root: 62, scale: [0, 2, 4, 7, 9], bpm: 76, density: 0.45, lead: 'triangle', pad: true, octave: 12 },
  day: { root: 65, scale: [0, 2, 4, 6, 7, 9, 11], bpm: 104, density: 0.7, lead: 'square', pad: false, octave: 12, bass: true },
  evening: { root: 62, scale: [0, 2, 3, 5, 7, 9, 10], bpm: 84, density: 0.5, lead: 'triangle', pad: true, octave: 12, bass: true },
  night: { root: 57, scale: [0, 3, 5, 7, 10], bpm: 60, density: 0.25, lead: 'sine', pad: true, octave: 12 },
  meeting: { root: 57, scale: [0, 1, 3, 5, 7, 8, 10], bpm: 96, density: 0.55, lead: 'sawtooth', pad: true, octave: 0, bass: true, drum: true },
  end: { root: 60, scale: [0, 4, 7, 12], bpm: 70, density: 0.35, lead: 'triangle', pad: true, octave: 12 },
};

// Notes for one bar (4 beats) as { beat, midi, len, vel, part }. Same part, bar and seed
// give the same notes, so the music is steady but never quite loops.
export function musicBar(part, bar, seed = 1) {
  const m = MOODS[part] || MOODS.day;
  const rng = makeRng((seed * 7919 + bar * 104729 + hashStr(part)) >>> 0);
  const notes = [];
  const chordRoots = [0, 3, 4, 0, 5, 3, 4, 4];
  const deg = chordRoots[bar % chordRoots.length] % m.scale.length;
  const pick = (d) => m.root + m.scale[((d % m.scale.length) + m.scale.length) % m.scale.length] + 12 * Math.floor(d / m.scale.length);
  if (m.pad) for (const k of [0, 2, 4]) notes.push({ beat: 0, midi: pick(deg + k) - 12, len: 4, vel: 0.12, part: 'pad' });
  if (m.bass) for (let b = 0; b < 4; b += 2) notes.push({ beat: b, midi: pick(deg) - 24, len: 1.5, vel: 0.3, part: 'bass' });
  let d = deg + rng.int(0, 4);
  for (let s = 0; s < 8; s++) {
    if (!rng.chance(m.density)) continue;
    d += rng.pick([-2, -1, -1, 1, 1, 2, 0]);
    d = Math.max(-2, Math.min(9, d));
    notes.push({ beat: s / 2, midi: pick(d) + m.octave, len: rng.chance(0.3) ? 1 : 0.5, vel: 0.16 + rng.next() * 0.08, part: 'lead' });
  }
  if (m.drum) for (let b = 0; b < 4; b++) notes.push({ beat: b, midi: 0, len: 0.1, vel: b % 2 ? 0.12 : 0.22, part: 'drum' });
  return notes;
}

// Sound effects as small recipes: wave, start and end pitch, length, loudness.
export const SFX = {
  blip: [{ wave: 'square', f0: 660, f1: 720, dur: 0.05, vel: 0.08 }],
  talk: [{ wave: 'triangle', f0: 520, f1: 600, dur: 0.07, vel: 0.12 }],
  coin: [{ wave: 'square', f0: 988, f1: 988, dur: 0.07, vel: 0.12 }, { wave: 'square', f0: 1319, f1: 1319, dur: 0.18, vel: 0.12, at: 0.07 }],
  learn: [{ wave: 'triangle', f0: 784, f1: 1175, dur: 0.25, vel: 0.14 }],
  bell: [{ wave: 'sine', f0: 523, f1: 520, dur: 1.4, vel: 0.22 }, { wave: 'sine', f0: 1046, f1: 1040, dur: 1.0, vel: 0.08 }],
  vote: [{ wave: 'triangle', f0: 392, f1: 392, dur: 0.12, vel: 0.14 }],
  rooster: [{ wave: 'sawtooth', f0: 600, f1: 900, dur: 0.18, vel: 0.06 }, { wave: 'sawtooth', f0: 900, f1: 500, dur: 0.4, vel: 0.06, at: 0.2 }],
  warn: [{ wave: 'square', f0: 220, f1: 180, dur: 0.2, vel: 0.1 }],
  win: [{ wave: 'triangle', f0: 523, f1: 523, dur: 0.18, vel: 0.16 }, { wave: 'triangle', f0: 659, f1: 659, dur: 0.18, vel: 0.16, at: 0.18 }, { wave: 'triangle', f0: 784, f1: 784, dur: 0.5, vel: 0.16, at: 0.36 }],
  lose: [{ wave: 'triangle', f0: 392, f1: 392, dur: 0.25, vel: 0.14 }, { wave: 'triangle', f0: 311, f1: 300, dur: 0.6, vel: 0.14, at: 0.25 }],
};

// The browser side: one AudioContext, created on the first tap so browsers allow it.
export function createSound({ getVolumes, seed = 1 }) {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  let ac = null, musicGain = null, sfxGain = null, timer = null;
  let part = null, bar = 0, nextBarAt = 0;
  const ensure = () => {
    if (ac || !AC) return ac;
    ac = new AC();
    musicGain = ac.createGain(); sfxGain = ac.createGain();
    musicGain.connect(ac.destination); sfxGain.connect(ac.destination);
    apply();
    return ac;
  };
  const apply = () => {
    if (!ac) return;
    const v = getVolumes();
    musicGain.gain.setTargetAtTime(v.music * 0.6, ac.currentTime, 0.2);
    sfxGain.gain.setTargetAtTime(v.sfx, ac.currentTime, 0.05);
  };
  const tone = (out, wave, f0, f1, t, dur, vel) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = wave; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + Math.min(0.02, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.05);
  };
  const noise = (t, dur, vel) => {
    const buf = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = ac.createBufferSource(), g = ac.createGain();
    s.buffer = buf; g.gain.value = vel; s.connect(g); g.connect(musicGain); s.start(t);
  };
  const schedule = () => {
    if (!ac || !part || getVolumes().music <= 0) return;
    const m = MOODS[part];
    const beat = 60 / m.bpm;
    while (nextBarAt < ac.currentTime + 1.5) {
      if (nextBarAt < ac.currentTime) nextBarAt = ac.currentTime + 0.05;
      for (const n of musicBar(part, bar, seed)) {
        const t = nextBarAt + n.beat * beat, len = n.len * beat;
        if (n.part === 'drum') noise(t, 0.08, n.vel);
        else tone(musicGain, n.part === 'pad' ? 'sine' : n.part === 'bass' ? 'triangle' : m.lead, midiHz(n.midi), midiHz(n.midi), t, len, n.vel * (m.lead === 'sawtooth' || m.lead === 'square' ? 0.5 : 1));
      }
      nextBarAt += 4 * beat;
      bar++;
    }
  };
  return {
    get available() { return !!AC; },
    unlock() { if (ensure() && ac.state === 'suspended') ac.resume(); if (!timer && ac) { timer = setInterval(schedule, 200); timer.unref?.(); } },
    setPart(p) { if (p === part) return; part = p; bar = 0; if (ac) nextBarAt = ac.currentTime + 0.3; },
    get part() { return part; },
    play(name) {
      if (!ac || getVolumes().sfx <= 0) return;
      const t = ac.currentTime + 0.01;
      for (const s of SFX[name] || []) tone(sfxGain, s.wave, s.f0, s.f1, t + (s.at || 0), s.dur, s.vel);
    },
    apply,
    stop() { if (timer) clearInterval(timer); timer = null; ac?.suspend?.(); },
  };
}

function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
function round2(x) { return Math.round(x * 100) / 100; }
