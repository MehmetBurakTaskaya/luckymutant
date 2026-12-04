import type { Rng } from './rng';

const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
  1.5056327351493116e-7,
];

/** ln Γ(x) for x > 0. */
export function logGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const y = x - 1;
  let sum = LANCZOS[0];
  for (let i = 1; i < 9; i++) sum += LANCZOS[i] / (y + i);
  const t = y + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(sum);
}

const STIRLING_TAIL = [
  0.0810614667953272, 0.0413406959554092, 0.0276779256849983, 0.020790672103765, 0.0166446911898211,
  0.0138761288230707, 0.0118967099458917, 0.010411265261972, 0.00925546218271273,
  0.00833056343336287,
];

/** ln k! minus its Stirling approximation; what is left of a ratio of large factorials. */
function stirlingTail(k: number): number {
  if (k <= 9) return STIRLING_TAIL[k];
  const k1 = k + 1;
  const k2 = k1 * k1;
  return (1 / 12 - (1 / 360 - 1 / 1260 / k2) / k2) / k1;
}

/** Poisson variate, exact for every mean: inversion below 10, transformed rejection above. */
export function poisson(rng: Rng, mean: number): number {
  if (!(mean > 0)) return 0;
  if (mean < 10) {
    let k = 0;
    let p = Math.exp(-mean);
    let u = rng.next();
    while (u > p) {
      u -= p;
      k += 1;
      p *= mean / k;
      // Rounding can leave a sliver of u after the whole distribution has been subtracted.
      if (p < 1e-300) break;
    }
    return k;
  }
  const root = Math.sqrt(mean);
  const logMean = Math.log(mean);
  const b = 0.931 + 2.53 * root;
  const a = -0.059 + 0.02483 * b;
  const invAlpha = 1.1239 + 1.1328 / (b - 3.4);
  const vr = 0.9277 - 3.6224 / (b - 2);
  for (;;) {
    const u = rng.next() - 0.5;
    const v = rng.next();
    const us = 0.5 - Math.abs(u);
    const k = Math.floor(((2 * a) / us + b) * u + mean + 0.43);
    if (us >= 0.07 && v <= vr) return k;
    if (k < 0 || (us < 0.013 && v > us)) continue;
    if (
      Math.log(v) + Math.log(invAlpha) - Math.log(a / (us * us) + b) <=
      -mean + k * logMean - logGamma(k + 1)
    ) {
      return k;
    }
  }
}

/**
 * Binomial variate, exact for every n and p: inversion while the mean is below 10 and
 * transformed rejection (BTRS) above. n may be far beyond 2^32, as long as it is an integer
 * a double can hold.
 */
export function binomial(rng: Rng, n: number, p: number): number {
  if (!(n > 0) || !(p > 0)) return 0;
  if (p >= 1) return n;
  if (p > 0.5) return n - binomial(rng, n, 1 - p);
  const q = 1 - p;
  const mean = n * p;
  if (mean < 10) {
    const start = Math.exp(n * Math.log1p(-p));
    const bound = Math.min(n, mean + 10 * Math.sqrt(mean * q + 1));
    let k = 0;
    let px = start;
    let u = rng.next();
    while (u > px) {
      k += 1;
      if (k > bound) {
        k = 0;
        px = start;
        u = rng.next();
      } else {
        u -= px;
        px = ((n - k + 1) * p * px) / (k * q);
      }
    }
    return k;
  }
  const spq = Math.sqrt(mean * q);
  const b = 1.15 + 2.53 * spq;
  const a = -0.0873 + 0.0248 * b + 0.01 * p;
  const c = mean + 0.5;
  const vr = 0.92 - 4.2 / b;
  const alpha = (2.83 + 5.1 / b) * spq;
  const odds = p / q;
  const mode = Math.floor((n + 1) * p);
  for (;;) {
    const u = rng.next() - 0.5;
    let v = rng.next();
    const us = 0.5 - Math.abs(u);
    const k = Math.floor(((2 * a) / us + b) * u + c);
    if (us >= 0.07 && v <= vr) return k;
    if (k < 0 || k > n) continue;
    v = Math.log((v * alpha) / (a / (us * us) + b));
    const bound =
      (mode + 0.5) * Math.log((mode + 1) / (odds * (n - mode + 1))) +
      (n + 1) * Math.log((n - mode + 1) / (n - k + 1)) +
      (k + 0.5) * Math.log((odds * (n - k + 1)) / (k + 1)) +
      stirlingTail(mode) +
      stirlingTail(n - mode) -
      stirlingTail(k) -
      stirlingTail(n - k);
    if (v <= bound) return k;
  }
}

/**
 * Geometric variate on 1, 2, 3, … with success probability p, P(k) = p (1 − p)^(k−1),
 * by inversion of a uniform number u from [0, 1).
 */
export function geometricFrom(u: number, p: number): number {
  if (p >= 1) return 1;
  // 1 − u lies in (0, 1], so the logarithm is finite.
  return 1 + Math.floor(Math.log(1 - u) / Math.log1p(-p));
}

export function geometric(rng: Rng, p: number): number {
  return geometricFrom(rng.next(), p);
}
