import { describe, expect, it } from 'vitest';
import {
  fano,
  generations,
  jackpotThreshold,
  mean,
  median,
  runCounts,
  runExperiment,
  spontaneousMean,
  variance,
  type Params,
} from '../src/sim';

const BASE: Params = {
  mu: 1e-8,
  n0: 100,
  nt: 2e8,
  cultures: 40,
  plated: 1,
  fitness: 1,
  lag: 0,
  induction: 1.5e-7,
  split: false,
};

describe('determinism', () => {
  it('gives the same experiment for the same seed', () => {
    for (const share of [0, 0.5, 1]) {
      const a = runExperiment(BASE, share, 1943);
      const b = runExperiment(BASE, share, 1943);
      expect(b).toEqual(a);
    }
    for (const p of [BASE, { ...BASE, split: true }, { ...BASE, plated: 0.1, lag: 2 }]) {
      expect(runExperiment(p, 0.3, 5).counts).toEqual(runExperiment(p, 0.3, 5).counts);
    }
  });

  it('gives a different experiment for a different seed', () => {
    expect(runExperiment(BASE, 0, 1).counts).not.toEqual(runExperiment(BASE, 0, 2).counts);
  });

  it('does not depend on how many cultures run beside a culture', () => {
    const few = runExperiment({ ...BASE, cultures: 10 }, 0, 8);
    const many = runExperiment({ ...BASE, cultures: 100 }, 0, 8);
    expect(many.counts.slice(0, 10)).toEqual(few.counts);
  });

  it('gives the same counts with and without the list of clones when everything is plated', () => {
    expect(runCounts(BASE, 0, 77, 0)).toEqual(runExperiment(BASE, 0, 77).counts);
  });
});

describe('lanes share their mutations', () => {
  it('thins the mixed lane from the mutations of the spontaneous lane', () => {
    const p = { ...BASE, cultures: 200 };
    const all = runExperiment(p, 0, 12, 1000);
    const part = runExperiment(p, 0.5, 12, 1000);
    let kept = 0;
    let total = 0;
    for (let i = 0; i < p.cultures; i++) {
      const known = new Set(all.cultures[i].clones.map((c) => `${c.cellsThen}/${c.size}`));
      for (const clone of part.cultures[i].clones) {
        expect(known.has(`${clone.cellsThen}/${clone.size}`)).toBe(true);
      }
      kept += part.cultures[i].mutations;
      total += all.cultures[i].mutations;
      expect(part.cultures[i].fromGrowth).toBeLessThanOrEqual(all.cultures[i].fromGrowth);
    }
    expect(kept / total).toBeGreaterThan(0.4);
    expect(kept / total).toBeLessThan(0.6);
  });

  it('has no mutations during growth when every mutation is induced', () => {
    const run = runExperiment(BASE, 1, 4);
    for (const culture of run.cultures) {
      expect(culture.mutations).toBe(0);
      expect(culture.fromGrowth).toBe(0);
      expect(culture.colonies).toBe(culture.fromExposure);
    }
  });
});

describe('variance against mean', () => {
  it('is Poisson when mutations are induced on the plate', () => {
    const p = { ...BASE, cultures: 20000 };
    const counts = runCounts(p, 1, 21, 0);
    expect(mean(counts)).toBeCloseTo(30, 0);
    // The ratio of a Poisson sample of size n has standard error √(2/n) = 0.01.
    expect(Math.abs(fano(counts) - 1)).toBeLessThan(0.045);
  });

  it('is far above one when mutations arise during growth', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const counts = runCounts({ ...BASE, cultures: 100 }, 0, seed, 0);
      expect(fano(counts)).toBeGreaterThan(5);
      expect(mean(counts)).toBeGreaterThan(median(counts));
    }
  });

  it('is Poisson again when one culture is split into samples', () => {
    // Samples of one culture are a multinomial draw. Their negative covariance makes up for
    // the missing binomial variance, so the sample variance has exactly the mean as its
    // expectation, whatever share is plated.
    for (const plated of [1, 0.2]) {
      const ratios: number[] = [];
      for (let seed = 0; seed < 600; seed++) {
        const p = { ...BASE, mu: 1e-7, cultures: 50, plated, split: true };
        const counts = runCounts(p, 0, seed, 0);
        if (mean(counts) > 0) ratios.push(fano(counts));
      }
      expect(ratios.length).toBeGreaterThan(550);
      // Each ratio has standard error √(2/49) = 0.2; the mean of 600 has 0.008.
      expect(Math.abs(mean(ratios) - 1)).toBeLessThan(0.037);
    }
  });

  it('splits a culture without creating or losing colonies', () => {
    const p = { ...BASE, mu: 1e-7, cultures: 10, split: true };
    const run = runExperiment(p, 0, 3);
    expect(run.bulk).not.toBeNull();
    expect(run.counts.reduce((a, b) => a + b, 0)).toBe(run.bulk!.resistant);
    const tenth = runExperiment({ ...p, plated: 0.1 }, 0, 3);
    expect(tenth.counts.reduce((a, b) => a + b, 0)).toBeLessThan(run.bulk!.resistant);
  });
});

describe('growth', () => {
  it('has mu (nt − n0) mutations per culture on average', () => {
    const p = { ...BASE, cultures: 20000 };
    const run = runExperiment(p, 0, 6, 1);
    const perCulture = mean(run.cultures.map((c) => c.mutations));
    // Poisson with mean 2: standard error 0.01.
    expect(Math.abs(perCulture - p.mu * (p.nt - p.n0))).toBeLessThan(0.045);
  });

  it('accumulates mutants as mu · nt · generations · ln 2', () => {
    // The mutant share of a culture rises by mu ln 2 per generation. A large inoculum and a
    // short run keep the largest possible clone small, so the sample mean settles.
    const n0 = 2000;
    const mu = 1e-5;
    const cultures = 40000;
    let previous = 0;
    for (const g of [3, 5, 7, 9]) {
      const p: Params = { ...BASE, mu, n0, nt: n0 * 2 ** g, cultures, induction: 0 };
      expect(generations(p)).toBeCloseTo(g, 12);
      const counts = runCounts(p, 0, 50 + g, 0);
      const expected = mu * p.nt * g * Math.LN2;
      expect(spontaneousMean(p)).toBeCloseTo(expected, 8);
      const se = Math.sqrt(variance(counts) / cultures);
      expect(Math.abs(mean(counts) - expected)).toBeLessThan(4.5 * se);
      expect(mean(counts) / expected).toBeGreaterThan(0.95);
      expect(mean(counts) / expected).toBeLessThan(1.05);
      expect(mean(counts)).toBeGreaterThan(previous);
      previous = mean(counts);
    }
  });

  it('dates every clone between inoculation and plating', () => {
    const run = runExperiment({ ...BASE, lag: 3 }, 0, 9);
    const g = generations(BASE);
    for (const culture of run.cultures) {
      let sum = 0;
      for (const clone of culture.clones) {
        expect(clone.generation).toBeGreaterThanOrEqual(0);
        expect(clone.generation).toBeLessThanOrEqual(g);
        expect(clone.size).toBeGreaterThanOrEqual(1);
        // A clone younger than the lag is not yet resistant and leaves no colony.
        expect(clone.expressed).toBe(clone.generation <= g - 3);
        if (!clone.expressed) expect(clone.plated).toBe(0);
        else sum += clone.size;
      }
      expect(culture.resistant).toBe(sum);
      expect(culture.colonies).toBe(sum);
    }
  });

  it('gives slow-growing mutants smaller clones', () => {
    const p = { ...BASE, cultures: 4000 };
    const equal = median(runCounts(p, 0, 14, 0));
    const slow = median(runCounts({ ...p, fitness: 0.6 }, 0, 14, 0));
    expect(slow).toBeLessThan(equal);
  });
});

describe('jackpots', () => {
  it('are flagged where growth made the mutants and not where exposure did', () => {
    const p = { ...BASE, cultures: 2000 };
    const spontaneous = runCounts(p, 0, 2, 0);
    const induced = runCounts(p, 1, 2, 0);
    const over = (counts: number[]) => {
      const limit = jackpotThreshold(counts);
      return counts.filter((c) => c > limit).length / counts.length;
    };
    expect(over(spontaneous)).toBeGreaterThan(0.02);
    expect(over(induced)).toBeLessThan(0.005);
  });
});
