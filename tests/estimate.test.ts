import { describe, expect, it } from 'vitest';
import {
  createStudy,
  estimatorModel,
  LikelihoodGrid,
  mleEstimate,
  p0Estimate,
  quantile,
  runCounts,
  type Params,
} from '../src/sim';

const BASE: Params = {
  mu: 1e-8,
  n0: 100,
  nt: 1e8,
  cultures: 20000,
  plated: 1,
  fitness: 1,
  lag: 0,
  induction: 0,
  split: false,
};

/** Standard error of ln(−ln p0) for n cultures, by the delta method. */
const p0Error = (m: number, n: number) => Math.sqrt((Math.exp(m) - 1) / n) / m;

describe('p0 method', () => {
  it('recovers the mutation rate from the share of empty plates', () => {
    for (const mu of [3e-9, 1e-8, 2.5e-8]) {
      const p = { ...BASE, mu };
      const estimate = p0Estimate(runCounts(p, 0, 61, 0), estimatorModel(p))!;
      const m = mu * (p.nt - p.n0);
      expect(estimate.p0).toBeCloseTo(Math.exp(-m), 1);
      expect(Math.abs(Math.log(estimate.mu / mu))).toBeLessThan(4.5 * p0Error(m, p.cultures));
    }
  });

  it('still recovers it when a tenth of each culture is plated', () => {
    const p = { ...BASE, mu: 3e-8, plated: 0.1 };
    const model = estimatorModel(p);
    // The correction factor (z − 1) / (z ln z) of the literature, for a negligible inoculum.
    expect(1 / (1 - model.q[0])).toBeCloseTo((0.1 - 1) / (0.1 * Math.log(0.1)), 4);
    const estimate = p0Estimate(runCounts(p, 0, 62, 0), model)!;
    expect(estimate.mu / p.mu).toBeGreaterThan(0.93);
    expect(estimate.mu / p.mu).toBeLessThan(1.07);
  });

  it('gives no estimate without empty plates or with nothing but empty plates', () => {
    const model = estimatorModel(BASE);
    expect(p0Estimate([3, 1, 12, 5], model)).toBeNull();
    expect(p0Estimate([0, 0, 0, 0], model)).toBeNull();
    expect(p0Estimate([0, 0, 4, 1], model)!.m).toBeCloseTo(Math.LN2, 6);
  });

  it('underestimates by 2^lag when the phenotypic lag is ignored', () => {
    const p = { ...BASE, mu: 4e-8, lag: 2 };
    const estimate = p0Estimate(runCounts(p, 0, 63, 0), estimatorModel(p))!;
    expect(estimate.mu / p.mu).toBeGreaterThan(0.25 * 0.93);
    expect(estimate.mu / p.mu).toBeLessThan(0.25 * 1.07);
  });
});

describe('maximum likelihood', () => {
  it('recovers the mutation rate from a large experiment', () => {
    for (const [mu, plated] of [
      [1e-8, 1],
      [6e-8, 1],
      [5e-8, 0.1],
    ]) {
      const p = { ...BASE, mu, plated, cultures: 4000 };
      const estimate = mleEstimate(runCounts(p, 0, 71, 0), estimatorModel(p))!;
      expect(estimate.mu / mu).toBeGreaterThan(0.92);
      expect(estimate.mu / mu).toBeLessThan(1.08);
    }
  });

  it('does not depend on where the large counts are censored', () => {
    const p = { ...BASE, mu: 2e-8, cultures: 300 };
    const counts = runCounts(p, 0, 72, 0);
    const wide = mleEstimate(counts, estimatorModel(p, 1024))!;
    const narrow = mleEstimate(counts, estimatorModel(p, 128))!;
    expect(narrow.m / wide.m).toBeGreaterThan(0.97);
    expect(narrow.m / wide.m).toBeLessThan(1.03);
  });

  it('is centred on the truth across many small experiments and beats the p0 method', () => {
    const p = { ...BASE, mu: 1e-8, cultures: 30 };
    const model = estimatorModel(p, 256);
    const grid = new LikelihoodGrid(model, 1);
    const mle: number[] = [];
    const p0: number[] = [];
    for (let e = 0; e < 1500; e++) {
      const counts = runCounts(p, 0, 73, 3 * (e + 1));
      const likely = grid.fit(counts);
      const zero = p0Estimate(counts, model);
      if (likely) mle.push(likely.mu / p.mu);
      if (zero) p0.push(zero.mu / p.mu);
    }
    expect(mle.length).toBe(1500);
    expect(quantile(mle, 0.5)).toBeGreaterThan(0.94);
    expect(quantile(mle, 0.5)).toBeLessThan(1.06);
    const spread = (x: number[]) => quantile(x, 0.975) / quantile(x, 0.025);
    expect(spread(mle)).toBeLessThan(spread(p0));
  });

  it('gives the same answer on the grid as by direct search', () => {
    const p = { ...BASE, mu: 2e-8, cultures: 25 };
    const model = estimatorModel(p, 256);
    const grid = new LikelihoodGrid(model, 2);
    for (let e = 0; e < 12; e++) {
      const counts = runCounts(p, 0, 74, 3 * (e + 1));
      const direct = mleEstimate(counts, model)!;
      const fitted = grid.fit(counts)!;
      expect(fitted.m / direct.m).toBeCloseTo(1, 3);
    }
  });

  it('gives no estimate when most counts are beyond the censoring point', () => {
    const model = estimatorModel(BASE, 64);
    expect(mleEstimate([70, 500, 64, 3], model)).toBeNull();
    expect(mleEstimate([70, 500, 6, 3], model)).not.toBeNull();
    expect(new LikelihoodGrid(model, 1).fit([70, 500, 64, 3])).toBeNull();
  });

  it('gives no estimate when every plate is empty', () => {
    const model = estimatorModel(BASE);
    expect(mleEstimate([0, 0, 0], model)).toBeNull();
    expect(new LikelihoodGrid(model, 1).fit([0, 0, 0])).toBeNull();
  });
});

describe('estimator study', () => {
  it('is reproducible and narrows with more cultures', () => {
    const setup = {
      params: { ...BASE, cultures: 20 },
      designs: [10, 100],
      experiments: 300,
      seed: 5,
    };
    const study = createStudy(setup);
    const few = study.run(0, 0, 300);
    const many = study.run(1, 0, 300);
    expect(createStudy(setup).run(0, 0, 300).mle).toEqual(few.mle);
    // Slices of one design continue each other.
    expect(Array.from(study.run(0, 100, 110).mle)).toEqual(Array.from(few.mle.slice(100, 110)));
    const spread = (x: Float32Array) => {
      const ok = Array.from(x).filter((v) => Number.isFinite(v));
      return quantile(ok, 0.975) / quantile(ok, 0.025);
    };
    expect(spread(many.mle)).toBeLessThan(spread(few.mle));
    expect(quantile(Array.from(many.mle), 0.5)).toBeGreaterThan(0.9);
    expect(quantile(Array.from(many.mle), 0.5)).toBeLessThan(1.1);
  });
});
