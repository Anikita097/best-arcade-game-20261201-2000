// A small seeded random source (mulberry32) so a ?seed=N run plays the same every time:
// screenshots are reproducible, and a run can be replayed exactly from its seed.

export function createRandom(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  return function random() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A float in [min, max). */
export function range(random, min, max) {
  return min + random() * (max - min);
}

/** One of the array's entries, uniformly. */
export function pick(random, entries) {
  return entries[Math.floor(random() * entries.length)];
}
