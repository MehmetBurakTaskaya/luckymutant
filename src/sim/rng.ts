export interface Rng {
  /** Uniform on [0, 1) with 53 random bits. */
  next(): number;
}

function scramble(x: number): number {
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
  return (x ^ (x >>> 15)) >>> 0;
}

/**
 * sfc32, keyed by a seed and up to two indices. Every culture gets generators of its own
 * (one for growth, one for plating, one for induction), so the lanes can share the mutations
 * of a culture and a change in one lane never shifts the draws of another.
 */
export function createRng(seed: number, a = 0, b = 0): Rng {
  let s0 = scramble((seed >>> 0) ^ 0x9e3779b9);
  let s1 = scramble((a >>> 0) + Math.imul(s0, 0x85ebca6b) + 0x7f4a7c15);
  let s2 = scramble((b >>> 0) + Math.imul(s1, 0xc2b2ae35) + 0x165667b1);
  let counter = 1;
  const next32 = () => {
    const out = (((s0 + s1) | 0) + counter) | 0;
    counter = (counter + 1) | 0;
    s0 = s1 ^ (s1 >>> 9);
    s1 = (s2 + (s2 << 3)) | 0;
    s2 = (s2 << 21) | (s2 >>> 11);
    s2 = (s2 + out) | 0;
    return out >>> 0;
  };
  for (let i = 0; i < 15; i++) next32();
  return {
    // 53 bits from two outputs: the clone sizes take logarithms of these numbers, and 32 bits
    // would put a floor of 2^-32 under the rarest, largest clones.
    next: () => (next32() * 2097152 + (next32() >>> 11)) / 9007199254740992,
  };
}
