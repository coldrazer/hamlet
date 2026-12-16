// Shareable recap card: a 1200×630 picture of how the game went.
export function recapText(sim, g) {
  const s = g.summary;
  const moves = sim.playerMoves.filter((m) => m.kind !== 'note').slice(-4).map((m) => `- ${m.text}`).join('\n');
  return `Hamlet · ${sim.errand.title}: ${g.win ? 'done' : 'not this time'}\n${g.reason}\n${moves ? moves + '\n' : ''}${s.calls} villager thoughts, ${(s.fastShare * 100).toFixed(0)}% on the fast lane, ${s.escalated} escalated, ${s.liveReplies} live replies, ${s.simulatedReplies} simulated, ${s.hasLive ? 'live' : 'simulated'} spend ${s.spend.toFixed(3)} USD vs ${s.strongOnlyCost.toFixed(3)} all-strong.`;
}

function wrap(g, text, x, y, maxW, lh, maxLines) {
  const words = String(text).split(/\s+/);
  let line = '', n = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + ' ' + words[i] : words[i];
    if (g.measureText(test).width > maxW && line) {
      if (n === maxLines - 1) { g.fillText(line + '…', x, y + n * lh); return n + 1; }
      g.fillText(line, x, y + n * lh); n++; line = words[i];
    } else line = test;
  }
  if (line) { g.fillText(line, x, y + n * lh); n++; }
  return n;
}

export function drawRecap(canvas, sim, g) {
  canvas.width = 1200; canvas.height = 630;
  const c = canvas.getContext('2d');
  const s = g.summary;
  c.fillStyle = '#17140f'; c.fillRect(0, 0, 1200, 630);
  // a little village skyline along the bottom, drawn in code
  c.fillStyle = '#2b241c';
  for (let i = 0; i < 14; i++) {
    const x = i * 90 + 10, hh = 50 + ((i * 37) % 60);
    c.fillRect(x, 630 - hh, 70, hh);
    c.beginPath(); c.moveTo(x - 8, 630 - hh); c.lineTo(x + 35, 630 - hh - 34); c.lineTo(x + 78, 630 - hh); c.fill();
  }
  c.fillStyle = '#f0b45a'; c.font = '800 54px system-ui, sans-serif'; c.textBaseline = 'top';
  c.fillText('Hamlet', 60, 48);
  c.fillStyle = g.win ? '#7fd27a' : '#ff7a6b'; c.font = '700 34px system-ui, sans-serif';
  c.fillText(`${sim.errand.title}: ${g.win ? 'done' : 'not this time'}`, 60, 120);
  c.fillStyle = '#f1e6d2'; c.font = '24px system-ui, sans-serif';
  const used = wrap(c, g.reason, 60, 172, 640, 32, 3);
  let y = 180 + used * 32;
  c.fillStyle = '#a8977d'; c.font = '600 20px system-ui, sans-serif'; c.fillText('Key moves', 60, y); y += 30;
  c.fillStyle = '#f1e6d2'; c.font = '20px system-ui, sans-serif';
  const moves = sim.playerMoves.filter((m) => m.kind !== 'note').slice(-4);
  if (!moves.length) { c.fillStyle = '#a8977d'; c.fillText('You mostly watched the village.', 60, y); }
  for (const m of moves) {
    c.fillStyle = m.kind === 'win' ? '#7fd27a' : m.kind === 'loss' ? '#ff7a6b' : '#f1e6d2';
    wrap(c, `• ${m.text}`, 60, y, 640, 26, 1); y += 30;
  }
  // stats column
  const stat = (k, v, yy, color = '#f1e6d2') => { c.fillStyle = '#a8977d'; c.font = '18px system-ui, sans-serif'; c.fillText(k, 780, yy); c.fillStyle = color; c.font = '700 32px system-ui, sans-serif'; c.fillText(v, 780, yy + 22); };
  stat('Villager thoughts', String(s.calls), 60);
  stat('On the fast lane', `${(s.fastShare * 100).toFixed(0)}%`, 130, '#3fd0ff');
  stat('Escalated to strong', String(s.escalated), 200, '#ff5ad9');
  stat(s.hasLive ? 'Estimated live spend' : 'Model spend (simulated)', `$${s.spend.toFixed(3)}`, 270);
  stat('If every thought went strong', `$${s.strongOnlyCost.toFixed(3)}`, 340, '#a8977d');
  c.fillStyle = '#a8977d'; c.font = '16px system-ui, sans-serif';
  c.fillText(`${s.liveReplies} live · ${s.simulatedReplies} simulated · ${s.cached} cached`, 780, 420);
  // lane bar
  c.fillStyle = '#ff5ad9'; c.fillRect(780, 450, 360, 12);
  c.fillStyle = '#3fd0ff'; c.fillRect(780, 450, 360 * s.fastShare, 12);
}

export function wireRecap({ $, toast, getSim }) {
  const canvas = $('#recapCanvas');
  let last = null;
  function show(g) { last = g; drawRecap(canvas, getSim(), g); $('#recapImg').src = canvas.toDataURL('image/png'); }
  function blob() { return new Promise((res) => canvas.toBlob(res, 'image/png')); }
  $('#recapDownload').onclick = async () => {
    const b = await blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = 'hamlet-recap.png'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  $('#recapShare').onclick = async () => {
    const text = recapText(getSim(), last);
    try {
      const file = new File([await blob()], 'hamlet-recap.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], text, title: 'Hamlet' });
      else if (navigator.share) await navigator.share({ text, title: 'Hamlet' });
      else { await navigator.clipboard.writeText(text); toast('Sharing isn’t available here, so the summary is on your clipboard.'); }
    } catch (err) { if (err?.name !== 'AbortError') toast('Couldn’t share from this browser. Try Download.', 'warn'); }
  };
  $('#recapCopy').onclick = async () => {
    try { await navigator.clipboard.writeText(recapText(getSim(), last)); toast('Summary copied.'); } catch { toast('Couldn’t reach the clipboard here.', 'warn'); }
  };
  return { show };
}
