import { describe, expect, it } from 'vitest';
import {
  binProbabilities,
  cloneSizes,
  compoundPoisson,
  laneTheory,
  logBins,
  maSandriSarkar,
  poissonBins,
  poissonPmf,
  runCounts,
  runExperiment,
  type Params,
} from '../src/sim';

const BASE: Params = {
  mu: 1e-8,
  n0: 100,
  nt: 1.5e8,
  cultures: 100000,
  plated: 1,
  fitness: 1,
  lag: 0,
  induction: 0,
  split: false,
};

/** Simulated frequencies of 0 … size − 1 colonies. */
function frequencies(p: Params, inducedShare: number, seed: number, size: number): number[] {
  const out = new Array<number>(size).fill(0);
  for (const c of runCounts(p, inducedShare, seed, 0)) if (c < size) out[c] += 1;
  return out.map((x) => x / p.cultures);
}

function expectWithinError(observed: number[], pmf: ArrayLike<number>, n: number) {
  for (let k = 0; k < observed.length; k++) {
    const se = Math.sqrt((pmf[k] * (1 - pmf[k])) / n);
    expect(Math.abs(observed[k] - pmf[k]), `P(${k})`).toBeLessThan(4.5 * se);
  }
}

describe('Ma–Sandri–Sarkar recursion', () => {
  it('gives the first terms that follow from the definition', () => {
    const m = 1.7;
    const p = maSandriSarkar(m, 3);
    const p0 = Math.exp(-m);
    const p1 = (m / 1) * (p0 / 2);
    const p2 = (m / 2) * (p0 / 3 + p1 / 2);
    const p3 = (m / 3) * (p0 / 4 + p1 / 3 + p2 / 2);
    expect(p[0]).toBeCloseTo(p0, 15);
    expect(p[1]).toBeCloseTo(p1, 15);
    expect(p[2]).toBeCloseTo(p2, 15);
    expect(p[3]).toBeCloseTo(p3, 15);
  });

  it('agrees with the closed forms for one and two mutants', () => {
    // From the generating function exp(m (1/z − 1) ln(1 − z)).
    for (const m of [0.2, 1, 5]) {
      const p = maSandriSarkar(m, 2);
      expect(p[1]).toBeCloseTo((m / 2) * Math.exp(-m), 14);
      expect(p[2]).toBeCloseTo((m / 6 + (m * m) / 8) * Math.exp(-m), 14);
    }
  });

  it('is the compound Poisson distribution of clones of size k with probability 1/(k(k+1))', () => {
    const nmax = 400;
    const q = new Float64Array(nmax + 1);
    for (let k = 1; k <= nmax; k++) q[k] = 1 / (k * (k + 1));
    for (const m of [0.3, 2, 12]) {
      const direct = maSandriSarkar(m, nmax);
      const general = compoundPoisson(m, q, nmax);
      for (let n = 0; n <= nmax; n++) expect(general[n]).toBeCloseTo(direct[n], 13);
    }
  });

  it('has the heavy tail P(X ≥ n) ≈ m / n and sums towards one', () => {
    const m = 1;
    const nmax = 4000;
    const p = maSandriSarkar(m, nmax);
    let below = 0;
    for (let n = 0; n <= nmax; n++) below += p[n];
    const tail = 1 - below;
    expect(tail).toBeGreaterThan(0);
    expect(tail * nmax).toBeGreaterThan(0.9 * m);
    expect(tail * nmax).toBeLessThan(1.15 * m);
  });
});

describe('compound Poisson recursion', () => {
  it('reduces to a Poisson distribution when every clone has one cell', () => {
    const q = Float64Array.from([0, 1]);
    const p = compoundPoisson(3.5, q, 30);
    const reference = poissonPmf(3.5, 30);
    for (let n = 0; n <= 30; n++) expect(p[n]).toBeCloseTo(reference[n], 13);
  });

  it('survives a p0 far below the smallest double', () => {
    const q = Float64Array.from([0, 1]);
    const rate = 2000;
    const p = compoundPoisson(rate, q, 4000);
    const reference = poissonPmf(rate, 4000);
    expect(p[0]).toBe(0);
    for (const n of [1900, 2000, 2100]) expect(p[n] / reference[n]).toBeCloseTo(1, 8);
    let sum = 0;
    for (let n = 0; n <= 4000; n++) sum += p[n];
    expect(sum).toBeCloseTo(1, 8);
  });
});

describe('colonies left by one mutation', () => {
  it('is 1/(k(k+1)) in the classical limit', () => {
    const sizes = cloneSizes({ phi: 1e-10, fitness: 1, upTo: 1, plated: 1 }, 2000);
    expect(sizes.q[0]).toBe(0);
    for (const k of [1, 2, 3, 10, 100, 1000, 2000]) {
      expect(sizes.q[k] * k * (k + 1)).toBeCloseTo(1, 5);
    }
    expect(sizes.tail(50) * 50).toBeCloseTo(1, 6);
  });

  it('matches the closed form for a finite inoculum', () => {
    const phi = 0.01;
    const sizes = cloneSizes({ phi, fitness: 1, upTo: 1, plated: 1 }, 600);
    for (const k of [1, 2, 7, 60, 300, 600]) {
      const exact = (Math.pow(1 - phi, k) / k - Math.pow(1 - phi, k + 1) / (k + 1)) / (1 - phi);
      expect(sizes.q[k] / exact).toBeCloseTo(1, 8);
    }
    let sum = 0;
    for (const x of sizes.q) sum += x;
    expect(sum + sizes.tail(601)).toBeCloseTo(1, 9);
  });

  it('matches the beta-function form when mutants grow at a different rate', () => {
    // n0 → 0: q_k = (1/w) B(1 + 1/w, k).
    const lnGamma = (x: number) => {
      let sum = 0;
      // Γ by recurrence down from a large argument, with Stirling's series there.
      let y = x;
      while (y < 30) {
        sum -= Math.log(y);
        y += 1;
      }
      return (
        sum +
        (y - 0.5) * Math.log(y) -
        y +
        0.5 * Math.log(2 * Math.PI) +
        1 / (12 * y) -
        1 / (360 * y ** 3)
      );
    };
    for (const w of [0.6, 1.4]) {
      const sizes = cloneSizes({ phi: 1e-12, fitness: w, upTo: 1, plated: 1 }, 50);
      for (const k of [1, 2, 5, 20, 50]) {
        const exact = Math.exp(lnGamma(1 + 1 / w) + lnGamma(k) - lnGamma(1 + 1 / w + k)) / w;
        expect(sizes.q[k] / exact).toBeCloseTo(1, 5);
      }
    }
  });

  it('loses clones to partial plating as −z ln z / (1 − z) predicts', () => {
    for (const z of [0.5, 0.1, 0.01]) {
      const sizes = cloneSizes({ phi: 1e-12, fitness: 1, upTo: 1, plated: z }, 10);
      expect(1 - sizes.q[0]).toBeCloseTo((-z * Math.log(z)) / (1 - z), 8);
    }
  });
});

describe('simulation against theory, spontaneous mutation', () => {
  it('has P(0) = exp(−m) and follows the recursion for small counts', () => {
    const m = BASE.mu * (BASE.nt - BASE.n0);
    const seen = frequencies(BASE, 0, 17, 8);
    const theory = maSandriSarkar(m, 7);
    expect(theory[0]).toBeCloseTo(Math.exp(-1.5), 6);
    expectWithinError(seen, theory, BASE.cultures);
  });

  it('follows it at other numbers of mutations per culture', () => {
    for (const [mu, seed] of [
      [2e-9, 5],
      [4e-8, 6],
    ]) {
      const p = { ...BASE, mu, cultures: 60000 };
      const seen = frequencies(p, 0, seed, 12);
      expectWithinError(seen, maSandriSarkar(mu * (p.nt - p.n0), 11), p.cultures);
    }
  });

  it('follows the general distribution with unequal fitness, lag, partial plating and a large inoculum', () => {
    const p: Params = {
      ...BASE,
      mu: 4e-6,
      n0: 2000,
      nt: 2e6,
      fitness: 0.7,
      lag: 2,
      plated: 0.3,
      cultures: 80000,
    };
    const seen = frequencies(p, 0, 23, 10);
    const theory = laneTheory(p, 0, 64);
    // Only mutations in the first quarter of the divisions are expressed.
    expect(theory.mutations).toBeCloseTo(p.mu * p.nt * (0.25 - 0.001), 9);
    expectWithinError(seen, theory.pmf, p.cultures);
  });

  it('matches the predicted mean and variance when the inoculum is large enough for both to settle', () => {
    const p: Params = { ...BASE, mu: 2e-4, n0: 1000, nt: 16000, cultures: 100000, plated: 0.5 };
    const counts = runCounts(p, 0, 31, 0);
    const theory = laneTheory(p, 0, 16);
    const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
    const variance = counts.reduce((a, b) => a + (b - mean) ** 2, 0) / (counts.length - 1);
    expect(mean / theory.mean).toBeCloseTo(1, 1);
    expect(Math.abs(mean - theory.mean)).toBeLessThan(
      4.5 * Math.sqrt(theory.variance / counts.length),
    );
    expect(variance / theory.variance).toBeGreaterThan(0.9);
    expect(variance / theory.variance).toBeLessThan(1.1);
    expect(theory.variance / theory.mean).toBeGreaterThan(5);
  });

  it('gives the same distribution when the clones are listed and plated one by one', () => {
    const p: Params = { ...BASE, plated: 0.2, cultures: 60000 };
    const theory = laneTheory(p, 0, 16);
    expectWithinError(frequencies(p, 0, 41, 8), theory.pmf, p.cultures);
    const listed = new Array<number>(8).fill(0);
    for (const c of runExperiment(p, 0, 43, 24).counts) if (c < 8) listed[c] += 1;
    expectWithinError(
      listed.map((x) => x / p.cultures),
      theory.pmf,
      p.cultures,
    );
  });
});

describe('simulation against theory, induced and mixed mutation', () => {
  it('is Poisson when every mutation is induced', () => {
    const p: Params = { ...BASE, induction: 3e-8, cultures: 60000 };
    const seen = frequencies(p, 1, 3, 14);
    const theory = laneTheory(p, 1, 20);
    const reference = poissonPmf(4.5, 20);
    for (let n = 0; n <= 20; n++) expect(theory.pmf[n]).toBeCloseTo(reference[n], 12);
    expect(theory.variance / theory.mean).toBeCloseTo(1, 12);
    expectWithinError(seen, theory.pmf, p.cultures);
  });

  it('is the convolution of the two when both mechanisms act', () => {
    const p: Params = { ...BASE, induction: 2e-8, cultures: 60000 };
    const share = 0.4;
    const seen = frequencies(p, share, 9, 12);
    const theory = laneTheory(p, share, 32);
    const ld = maSandriSarkar((1 - share) * p.mu * (p.nt - p.n0), 11);
    const po = poissonPmf(share * p.induction * p.nt, 11);
    for (let n = 0; n < 12; n++) {
      let sum = 0;
      for (let i = 0; i <= n; i++) sum += ld[i] * po[n - i];
      expect(theory.pmf[n]).toBeCloseTo(sum, 6);
    }
    expectWithinError(seen, theory.pmf, p.cultures);
  });
});

describe('logarithmic bins', () => {
  it('cover every count once', () => {
    const bins = logBins(1000);
    expect(bins.map((b) => b.from).slice(0, 6)).toEqual([0, 1, 2, 3, 5, 9]);
    expect(bins[bins.length - 1].to).toBe(1024);
    for (let i = 1; i < bins.length; i++) expect(bins[i].from).toBe(bins[i - 1].to + 1);
  });

  it('add up to one with the tail included', () => {
    const p: Params = { ...BASE };
    const theory = laneTheory(p, 0, 512);
    const bins = logBins(1 << 20);
    const shares = binProbabilities(bins, theory.pmf, theory.tail);
    const total = shares.reduce((a, b) => a + b, 0) + theory.tail((1 << 20) + 1);
    // Beyond the table the tail is the largest-clone approximation, good to about a percent.
    expect(total).toBeGreaterThan(0.999);
    expect(total).toBeLessThan(1.001);
  });

  it('give Poisson shares by the exact sum and by the normal approximation alike', () => {
    const bins = logBins(4096);
    for (const rate of [0.5, 30, 1900]) {
      const shares = poissonBins(bins, rate);
      expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    }
    const exact = binProbabilities(bins, poissonPmf(2100, 4096));
    const normal = poissonBins(bins, 2100);
    for (let b = 0; b < bins.length; b++) expect(normal[b]).toBeCloseTo(exact[b], 2);
  });
});
