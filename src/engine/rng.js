/** Deterministic, compact 32-bit PRNG. State is part of every checkpoint. */
export class Rng {
  constructor(seed = 1) { this.state = seed >>> 0; }
  u32() {
    let t = (this.state + 0x6D2B79F5) >>> 0;
    this.state = t;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }
  float() { return this.u32() / 4294967296; }
  range(max) {
    if (!Number.isSafeInteger(max) || max <= 0) throw new RangeError('Invalid RNG range');
    return this.u32() % max;
  }
  signed() { return this.float() * 2 - 1; }
}
