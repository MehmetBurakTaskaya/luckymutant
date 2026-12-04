import { describe, expect, it } from 'vitest';
import { binomial, createRng, geometric, logGamma, poisson, poissonPmf } from '../src/sim';

/** Largest gap between observed and expected frequencies, in standard errors. */
function worstGap(observed: number[], pmf: (k: number) => number, draws: number): number {
  let worst = 0;
  for (let k = 0; k < observed.length; k++) {
    const p = pmf(k);
    if (p * draws < 20) continue;
    const se = Math.sqrt((p * (1 - p)) / draws);
    worst = Math.max(worst, Math.abs(observed[k] / draws - p) / se);
  }
  return worst;
}

function histogram(draw: () => number, draws: number, size: number): number[] {
  const out = new Array<number>(size).fill(0);
  for (let i = 0; i < draws; i++) {
    const k = draw();
    if (k < size) out[k] += 1;
  }
  return out;
}

const binomialPmf = (n: number, p: number) => (k: number) =>
  Math.exp(
    logGamma(n + 1) -
      logGamma(k + 1) -
      logGamma(n - k + 1) +
      k * Math.log(p) +
      (n - k) * Math.log1p(-p),
  );

describe('random number streams', () => {
  it('repeat for the same keys and differ for different ones', () => {
    const a = createRng(7, 3, 1);
    const b = createRng(7, 3, 1);
    const c = createRng(7, 3, 2);
    const first = [a.next(), a.next(), a.next()];
    expect([b.next(), b.next(), b.next()]).toEqual(first);
    expect([c.next(), c.next(), c.next()]).not.toEqual(first);
  });

  it('are uniform on [0, 1)', () => {
    const rng = createRng(11);
    let sum = 0;
    let squares = 0;
    const n = 200000;
    for (let i = 0; i < n; i++) {
      const u = rng.next();
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);
      sum += u;
      squares += u * u;
    }
    expect(sum / n).toBeCloseTo(0.5, 2);
    expect(squares / n).toBeCloseTo(1 / 3, 2);
  });
});

describe('log gamma', () => {
  it('matches factorials', () => {
    expect(logGamma(1)).toBeCloseTo(0, 12);
    expect(logGamma(6)).toBeCloseTo(Math.log(120), 10);
    expect(logGamma(171)).toBeCloseTo(706.5730622457874, 8);
  });
});

describe('Poisson sampler', () => {
  for (const rate of [0.3, 4, 9.9, 10.1, 37, 400]) {
    it(`follows the Poisson distribution at mean ${rate}`, () => {
      const rng = createRng(101, Math.round(rate * 10));
      const draws = 200000;
      const size = Math.ceil(rate + 12 * Math.sqrt(rate) + 12);
      const seen = histogram(() => poisson(rng, rate), draws, size);
      const pmf = poissonPmf(rate, size);
      expect(worstGap(seen, (k) => pmf[k], draws)).toBeLessThan(4.5);
    });
  }
});

describe('binomial sampler', () => {
  const cases: Array<[number, number]> = [
    [20, 0.2],
    [50, 0.19],
    [50, 0.21],
    [400, 0.4],
    [1000, 0.93],
    [3, 0.999],
  ];
  for (const [n, p] of cases) {
    it(`follows the binomial distribution for n = ${n}, p = ${p}`, () => {
      const rng = createRng(202, n);
      const draws = 200000;
      const seen = histogram(() => binomial(rng, n, p), draws, n + 1);
      expect(worstGap(seen, binomialPmf(n, p), draws)).toBeLessThan(4.5);
    });
  }

  it('handles the cell numbers of a real culture', () => {
    // 10^10 cells with a chance of 3 in 10^9 each: Poisson with mean 30 to nine digits.
    const rng = createRng(203);
    const draws = 200000;
    const seen = histogram(() => binomial(rng, 1e10, 3e-9), draws, 90);
    const pmf = poissonPmf(30, 90);
    expect(worstGap(seen, (k) => pmf[k], draws)).toBeLessThan(4.5);
  });

  it('thins a large clone without bias', () => {
    const rng = createRng(204);
    let sum = 0;
    const draws = 50000;
    for (let i = 0; i < draws; i++) sum += binomial(rng, 3e7, 0.1);
    // Mean 3e6, standard deviation about 1643 per draw.
    expect(Math.abs(sum / draws - 3e6)).toBeLessThan((4.5 * 1643) / Math.sqrt(draws));
  });

  it('returns the trivial cases without drawing', () => {
    const rng = createRng(1);
    expect(binomial(rng, 0, 0.5)).toBe(0);
    expect(binomial(rng, 12, 0)).toBe(0);
    expect(binomial(rng, 12, 1)).toBe(12);
  });
});

describe('geometric sampler', () => {
  it('has P(k) = p (1 − p)^(k − 1)', () => {
    const rng = createRng(305);
    const draws = 200000;
    const p = 0.3;
    const seen = histogram(() => geometric(rng, p), draws, 40);
    expect(seen[0]).toBe(0);
    expect(worstGap(seen, (k) => (k === 0 ? 0 : p * Math.pow(1 - p, k - 1)), draws)).toBeLessThan(
      4.5,
    );
    expect(geometric(rng, 1)).toBe(1);
  });
});
