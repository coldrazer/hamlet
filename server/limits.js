// Small sliding-window counters for per-visitor limits (add-on 33).
export function createLimiter({ now = () => Date.now() } = {}) {
  const hits = new Map(); // key -> [t]
  let sweep = 0;
  return {
    // True if this hit is allowed (and counts it), false if over the limit.
    hit(key, max, windowMs) {
      const t = now();
      if (t - sweep > 60_000) {
        sweep = t;
        for (const [k, arr] of hits) if (!arr.length || t - arr[arr.length - 1] > 86_400_000) hits.delete(k);
      }
      const arr = (hits.get(key) || []).filter((x) => t - x < windowMs);
      if (arr.length >= max) { hits.set(key, arr); return false; }
      arr.push(t);
      hits.set(key, arr);
      return true;
    },
    size: () => hits.size,
  };
}
