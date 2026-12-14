// Deterministic seeded RNG (mulberry32). Every random decision in the game —
// hit rolls, damage variance, enemy tie-breaks, decorative speckles — draws
// from an instance of this, so a seed fully determines a battle.
export function makeRng(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return {
    next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    // integer in [lo, hi] inclusive
    int(lo, hi) {
      return lo + Math.floor(this.next() * (hi - lo + 1));
    },
    pick(arr) {
      return arr[Math.floor(this.next() * arr.length)];
    },
    chance(pct) {
      return this.next() * 100 < pct;
    },
  };
}

// A separate stream for pure decoration, so drawing the map never perturbs
// the battle rolls.
export function decorRng(seed, salt) {
  return makeRng((seed ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0);
}
