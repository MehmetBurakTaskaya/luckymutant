import { divisions, type Params } from './experiment';
import { cloneSizes, compoundPoisson } from './theory';

/**
 * What an experimenter assumes when turning colony counts into a mutation rate: the classical
 * conditions (mutants grow like the wild type, no phenotypic lag, no induction), with the
 * culture sizes and the plated share known.
 */
export interface EstimatorModel {
  divisions: number;
  plated: number;
  /** Colonies per mutation under those assumptions, tabulated up to the censoring point. */
  q: Float64Array;
  /** Counts at or above this are only used as "at least this many". */
  cap: number;
}

export function estimatorModel(p: Params, cap = 512): EstimatorModel {
  const sizes = cloneSizes({ phi: p.n0 / p.nt, fitness: 1, upTo: 1, plated: p.plated }, cap);
  return { divisions: divisions(p), plated: p.plated, q: sizes.q, cap };
}

export interface RateEstimate {
  /** Estimated mutations per culture. */
  m: number;
  /** Estimated mutations per cell division. */
  mu: number;
}

export interface P0Estimate extends RateEstimate {
  zeros: number;
  p0: number;
}

/**
 * The p0 method of Luria and Delbrück. A culture has no colonies exactly when none of its
 * mutations reaches the plate, so p0 = exp(−m (1 − q0)), where q0 is the chance that a clone
 * is missed by plating (0 when everything is plated). Unusable when no plate or every plate
 * is empty.
 */
export function p0Estimate(counts: ArrayLike<number>, model: EstimatorModel): P0Estimate | null {
  let zeros = 0;
  for (let i = 0; i < counts.length; i++) if (counts[i] === 0) zeros += 1;
  if (zeros === 0 || zeros === counts.length) return null;
  const p0 = zeros / counts.length;
  const m = -Math.log(p0) / (1 - model.q[0]);
  return { zeros, p0, m, mu: m / model.divisions };
}

interface Tally {
  values: number[];
  times: number[];
  /** Cultures at or above the censoring point. */
  above: number;
  total: number;
}

function tally(counts: ArrayLike<number>, cap: number): Tally {
  const seen = new Map<number, number>();
  let above = 0;
  for (let i = 0; i < counts.length; i++) {
    const c = counts[i];
    if (c >= cap) above += 1;
    else seen.set(c, (seen.get(c) ?? 0) + 1);
  }
  return { values: [...seen.keys()], times: [...seen.values()], above, total: counts.length };
}

function uninformative(data: Tally): boolean {
  const allEmpty = data.above === 0 && data.values.length === 1 && data.values[0] === 0;
  return allEmpty || data.above > data.total / 2;
}

/** log P(n) for n < cap, and at index cap the log of P(n ≥ cap). */
function logTable(m: number, model: EstimatorModel): Float64Array {
  const { cap } = model;
  const pmf = compoundPoisson(m, model.q, cap - 1);
  const out = new Float64Array(cap + 1);
  let below = 0;
  for (let n = 0; n < cap; n++) {
    below += pmf[n];
    out[n] = Math.log(pmf[n]);
  }
  out[cap] = Math.log(Math.max(1e-300, 1 - below));
  return out;
}

function logLikelihood(table: Float64Array, data: Tally, cap: number): number {
  let sum = data.above > 0 ? data.above * table[cap] : 0;
  for (let i = 0; i < data.values.length; i++) sum += data.times[i] * table[data.values[i]];
  return sum;
}

const M_MIN = 1e-4;
const M_MAX = 1e4;

/**
 * Maximum-likelihood estimate of m under the Luria–Delbrück distribution (the "MSS" maximum
 * likelihood method, extended to partial plating and a finite inoculum through q). Counts at
 * or above the cap enter as right-censored observations, which keeps the likelihood exact
 * while bounding the cost of the recursion. Returns null when every plate is empty, and when
 * more than half of the counts are censored, which leaves too little to fit.
 */
export function mleEstimate(counts: ArrayLike<number>, model: EstimatorModel): RateEstimate | null {
  const data = tally(counts, model.cap);
  if (uninformative(data)) return null;
  const value = (t: number) => logLikelihood(logTable(Math.exp(t), model), data, model.cap);
  // A coarse scan brackets the maximum; golden-section search then narrows it.
  const steps = 32;
  const from = Math.log(M_MIN);
  const to = Math.log(M_MAX);
  let best = 0;
  let bestValue = -Infinity;
  for (let i = 0; i <= steps; i++) {
    const v = value(from + ((to - from) * i) / steps);
    if (v > bestValue) {
      bestValue = v;
      best = i;
    }
  }
  let a = from + ((to - from) * Math.max(0, best - 1)) / steps;
  let b = from + ((to - from) * Math.min(steps, best + 1)) / steps;
  const golden = (Math.sqrt(5) - 1) / 2;
  let c = b - golden * (b - a);
  let d = a + golden * (b - a);
  let fc = value(c);
  let fd = value(d);
  while (b - a > 1e-4) {
    if (fc > fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - golden * (b - a);
      fc = value(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + golden * (b - a);
      fd = value(d);
    }
  }
  const m = Math.exp((a + b) / 2);
  return { m, mu: m / model.divisions };
}

/**
 * The same likelihood on a fixed grid of m, for fitting thousands of experiments that share
 * one model. The tables are built once; a fit is a lookup per distinct count and a parabola
 * through the best grid point and its neighbours.
 */
export class LikelihoodGrid {
  private readonly logM: Float64Array;
  private readonly tables: Float64Array[];

  constructor(
    private readonly model: EstimatorModel,
    centre: number,
    factor = 40,
    points = 241,
  ) {
    const from = Math.log(Math.max(M_MIN, centre / factor));
    const to = Math.log(Math.min(M_MAX, centre * factor));
    this.logM = Float64Array.from(
      { length: points },
      (_, i) => from + ((to - from) * i) / (points - 1),
    );
    this.tables = Array.from(this.logM, (t) => logTable(Math.exp(t), model));
  }

  fit(counts: ArrayLike<number>): RateEstimate | null {
    const data = tally(counts, this.model.cap);
    if (uninformative(data)) return null;
    const n = this.logM.length;
    let best = 0;
    let bestValue = -Infinity;
    const values = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      values[i] = logLikelihood(this.tables[i], data, this.model.cap);
      if (values[i] > bestValue) {
        bestValue = values[i];
        best = i;
      }
    }
    // A maximum on the edge means the truth lies outside the grid.
    if (best === 0 || best === n - 1) return null;
    let t = this.logM[best];
    {
      const step = this.logM[1] - this.logM[0];
      const curve = values[best - 1] - 2 * values[best] + values[best + 1];
      if (curve < 0) t += (0.5 * step * (values[best - 1] - values[best + 1])) / curve;
    }
    const m = Math.exp(t);
    return { m, mu: m / this.model.divisions };
  }
}
