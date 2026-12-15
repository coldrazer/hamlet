// Speech bubble layout for the town view (UI audit, PR 8).
// Kept apart from main.js so it can be tested without a page.

export function bubbleRank(b, sim, ctxInfo) {
  if (b.who === 'player' || b.who === 'companion') return 0;
  if (ctxInfo.talkWith && b.who === ctxInfo.talkWith) return 1;
  if (ctxInfo.selected && b.who === ctxInfo.selected) return 2;
  return 3 + (ctxInfo.dist?.(b) ?? 0) + (b.lane === 'strong' ? -0.5 : 0);
}
export function placeBoxes(boxes, { w, max }) {
  const kept = [];
  for (const box of boxes) {
    if (kept.length >= max) break;
    let tries = 0;
    for (;;) {
      const hit = kept.find((k) => box.x < k.x + k.w + 2 && k.x < box.x + box.w + 2 && box.y < k.y + k.h + 2 && k.y < box.y + box.h + 2);
      if (!hit) break;
      box.y = hit.y - box.h - 4;
      if (++tries > 4 || box.y < 4) { box.drop = true; break; }
    }
    if (!box.drop) { box.x = Math.max(4, Math.min(w - box.w - 4, box.x)); kept.push(box); }
  }
  return kept;
}
