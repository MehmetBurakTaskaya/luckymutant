import { expressedUpTo, type Params } from './experiment';
import { logGamma } from './sampling';

/**
 * The Luria–Delbrück distribution in the Lea–Coulson formulation, by the recursion of Ma,
 * Sandri and Sarkar (1992):
 *
 *   p_0 = exp(−m),   p_n = (m / n) Σ_{i=0}^{n−1} p_i / (n − i + 1)
 *
 * m is the expected number of mutations per culture. Returns p_0 … p_nmax.
 */
export function maSandriSarkar(m: number, nmax: number): Float64Array {
  const p = new Float64Array(nmax + 1);
  p[0] = Math.exp(-m);
  for (let n = 1; n <= nmax; n++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += p[i] / (n - i + 1);
    p[n] = (m / n) * sum;
  }
  return p;
}

export function poissonPmf(rate: number, nmax: number): Float64Array {
  const p = new Float64Array(nmax + 1);
  if (!(rate > 0)) {
    p[0] = 1;
    return p;
  }
  const logRate = Math.log(rate);
  for (let n = 0; n <= nmax; n++) p[n] = Math.exp(-rate + n * logRate - logGamma(n + 1));
  return p;
}

const GAUSS_X = [0.1834346424956498, 0.525532409916329, 0.7966664774136267, 0.9602898564975363];
const GAUSS_W = [0.362683783378362, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];

export interface CloneSpec {
  /** n0 / nt: the population share at which the first division can mutate. */
  phi: number;
  fitness: number;
  /** Population share above which a mutation is too young to be expressed. */
  upTo: number;
  plated: number;
}

export interface CloneSizes {
  /** q[j]: probability that one mutation leaves j colonies on the plate, j = 0 … nmax. */
  q: Float64Array;
  /** Share of all divisions whose mutations are expressed by plating time. */
  span: number;
  /** P(a mutation leaves at least k colonies), for k ≥ 1. */
  tail(k: number): number;
}

/**
 * Colonies left by a single mutation. A mutation at population share x (uniform, because
 * every division is equally likely to be the one) founds a clone whose size is geometric
 * with success probability p = x^fitness; plating a share z of it thins the clone binomially,
 * which gives
 *
 *   P(0 | x) = p (1 − z) / c,   P(j | x) = (p z / c²) ρ^(j−1),   c = p + z − p z,   ρ = (1 − p) z / c
 *
 * These are averaged over x by Gauss–Legendre quadrature in ln x, where the integrand has a
 * width of about one for every j. With equal fitness, full plating and n0 → 0 the result is
 * the Lea–Coulson clone distribution 1 / (j (j + 1)).
 */
export function cloneSizes(spec: CloneSpec, nmax: number): CloneSizes {
  const low = spec.phi;
  const high = Math.min(1, spec.upTo);
  const q = new Float64Array(nmax + 1);
  if (!(high > low)) {
    q[0] = 1;
    return { q, span: 0, tail: () => 0 };
  }
  const z = spec.plated;
  const sFrom = -Math.log(high);
  const sTo = -Math.log(low);
  const panels = Math.max(8, Math.ceil((sTo - sFrom) / 0.2));
  const width = (sTo - sFrom) / panels;
  const count = panels * 8;
  const start = new Float64Array(count);
  const ratio = new Float64Array(count);
  const tailWeight = new Float64Array(count);
  let k = 0;
  for (let panel = 0; panel < panels; panel++) {
    const centre = sFrom + (panel + 0.5) * width;
    for (let g = 0; g < 8; g++) {
      const s = centre + (g < 4 ? -GAUSS_X[g] : GAUSS_X[g - 4]) * 0.5 * width;
      const weight = (GAUSS_W[g < 4 ? g : g - 4] * 0.5 * width * Math.exp(-s)) / (high - low);
      const p = Math.exp(-spec.fitness * s);
      const c = p + z - p * z;
      q[0] += (weight * p * (1 - z)) / c;
      start[k] = (weight * p * z) / (c * c);
      tailWeight[k] = (weight * z) / c;
      ratio[k] = ((1 - p) * z) / c;
      k += 1;
    }
  }
  const term = Float64Array.from(start);
  for (let j = 1; j <= nmax; j++) {
    let sum = 0;
    for (let i = 0; i < count; i++) {
      sum += term[i];
      term[i] *= ratio[i];
    }
    q[j] = sum;
  }
  const tail = (from: number) => {
    let sum = 0;
    for (let i = 0; i < count; i++) sum += tailWeight[i] * Math.pow(ratio[i], from - 1);
    return sum;
  };
  return { q, span: (high - low) / (1 - low), tail };
}

/**
 * Distribution of a Poisson number (mean `rate`) of independent clones with sizes drawn from
 * q, plus an independent Poisson count with mean `extra`. This is Panjer's recursion; with
 * q[j] = 1 / (j (j + 1)) it is the Ma–Sandri–Sarkar recursion term for term.
 *
 * The values are rescaled on the way so that a p_0 too small for a double does not stop the
 * recursion: probabilities that underflow are returned as 0 and the rest are exact.
 */
export function compoundPoisson(
  rate: number,
  q: Float64Array,
  nmax: number,
  extra = 0,
): Float64Array {
  const top = Math.min(nmax, q.length - 1);
  const weight = new Float64Array(top + 1);
  for (let j = 1; j <= top; j++) weight[j] = j * rate * q[j];
  if (top >= 1) weight[1] += extra;
  const p = new Float64Array(nmax + 1);
  let logScale = -rate * (1 - q[0]) - extra;
  p[0] = 1;
  for (let n = 1; n <= nmax; n++) {
    let sum = 0;
    const reach = Math.min(n, top);
    for (let j = 1; j <= reach; j++) sum += weight[j] * p[n - j];
    const value = sum / n;
    p[n] = value;
    if (value > 1e200) {
      for (let i = 0; i <= n; i++) p[i] *= 1e-200;
      logScale += Math.log(1e200);
    }
  }
  const scale = Math.exp(logScale);
  if (scale > 0) {
    for (let n = 0; n <= nmax; n++) p[n] *= scale;
  } else {
    for (let n = 0; n <= nmax; n++) p[n] = p[n] > 0 ? Math.exp(Math.log(p[n]) + logScale) : 0;
  }
  return p;
}

/** ∫ x^(−power) dx from low to high. */
function powerIntegral(low: number, high: number, power: number): number {
  if (!(high > low)) return 0;
  if (Math.abs(power - 1) < 1e-12) return Math.log(high / low);
  return (Math.pow(high, 1 - power) - Math.pow(low, 1 - power)) / (1 - power);
}

export interface LaneTheory {
  /** P(n colonies) for n = 0 … nmax. */
  pmf: Float64Array;
  /** Expected number of expressed mutations per culture that arise during growth. */
  mutations: number;
  /** Expected colonies from induction on the plate. */
  induced: number;
  mean: number;
  variance: number;
  /** P(at least k colonies) for k beyond the table, from the largest clone alone. */
  tail(k: number): number;
}

export const cloneSpec = (p: Params): CloneSpec => ({
  phi: p.n0 / p.nt,
  fitness: p.fitness,
  upTo: expressedUpTo(p),
  plated: p.plated,
});

/**
 * What the model predicts for the colony counts of independent cultures in one lane.
 * It does not apply to the split control, whose plates all come from the same culture.
 */
export function laneTheory(p: Params, inducedShare: number, nmax: number): LaneTheory {
  const spec = cloneSpec(p);
  const sizes = cloneSizes(spec, nmax);
  const low = spec.phi;
  const high = Math.min(1, spec.upTo);
  const supply = (1 - inducedShare) * p.mu * p.nt;
  const mutations = supply * Math.max(0, high - low);
  const induced = inducedShare * p.induction * p.plated * p.nt;
  const z = p.plated;
  const w = p.fitness;
  // E[colonies] and E[colonies²] of one clone, integrated over the mutation's position:
  // a geometric clone has mean 1/p and second moment (2 − p)/p², thinned by z.
  const first = supply * z * powerIntegral(low, high, w);
  const second =
    supply *
    (z * (1 - z) * powerIntegral(low, high, w) +
      z * z * (2 * powerIntegral(low, high, 2 * w) - powerIntegral(low, high, w)));
  return {
    pmf: compoundPoisson(mutations, sizes.q, nmax, induced),
    mutations,
    induced,
    mean: first + induced,
    variance: second + induced,
    tail: (k) => mutations * sizes.tail(k),
  };
}

/** Expected colonies per culture when every mutation arises during growth. */
export function spontaneousMean(p: Params): number {
  const spec = cloneSpec(p);
  return p.mu * p.nt * p.plated * powerIntegral(spec.phi, Math.min(1, spec.upTo), p.fitness);
}

export interface Bin {
  from: number;
  to: number;
}

/** Bins for counts that span orders of magnitude: 0, 1, 2, 3–4, 5–8, 9–16, … */
export function logBins(max: number): Bin[] {
  const bins: Bin[] = [
    { from: 0, to: 0 },
    { from: 1, to: 1 },
    { from: 2, to: 2 },
  ];
  let to = 2;
  while (to < max) {
    const from = to + 1;
    to *= 2;
    bins.push({ from, to });
  }
  return bins;
}

export function binOf(bins: Bin[], count: number): number {
  for (let i = 0; i < bins.length; i++) if (count <= bins[i].to) return i;
  return bins.length - 1;
}

/** Probability of each bin under a tabulated distribution, with a tail for what lies beyond. */
export function binProbabilities(
  bins: Bin[],
  pmf: Float64Array,
  tail?: (k: number) => number,
): number[] {
  const last = pmf.length - 1;
  return bins.map(({ from, to }) => {
    let sum = 0;
    for (let n = from; n <= Math.min(to, last); n++) sum += pmf[n];
    if (to > last && tail) sum += tail(Math.max(from, last + 1)) - tail(to + 1);
    return sum;
  });
}

/** The standard normal distribution function, to about seven digits. */
function normalCdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const poly =
    t *
    (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const upper = Math.exp(-0.5 * x * x) * 0.3989422804014327 * poly;
  return x >= 0 ? 1 - upper : upper;
}

/** Bin probabilities of a Poisson distribution; exact up to a mean of 2,000, normal beyond. */
export function poissonBins(bins: Bin[], rate: number): number[] {
  if (rate <= 2000) {
    const reach = Math.ceil(rate + 12 * Math.sqrt(rate) + 12);
    return binProbabilities(bins, poissonPmf(rate, reach));
  }
  const cdf = (k: number) => normalCdf((k + 0.5 - rate) / Math.sqrt(rate));
  return bins.map(({ from, to }) => cdf(to) - cdf(from - 1));
}
