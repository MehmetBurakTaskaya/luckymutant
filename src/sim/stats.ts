export function mean(values: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return values.length ? sum / values.length : NaN;
}

/** Sample variance, with n − 1 in the denominator. */
export function variance(values: ArrayLike<number>): number {
  const n = values.length;
  if (n < 2) return NaN;
  const centre = mean(values);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += (values[i] - centre) ** 2;
  return sum / (n - 1);
}

/** Variance-to-mean ratio: 1 for a Poisson distribution, whatever its mean. */
export function fano(values: ArrayLike<number>): number {
  const centre = mean(values);
  return centre > 0 ? variance(values) / centre : NaN;
}

export function quantile(values: ArrayLike<number>, q: number): number {
  const sorted = Array.from(values).sort((a, b) => a - b);
  if (sorted.length === 0) return NaN;
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  const high = Math.ceil(at);
  return sorted[low] + (sorted[high] - sorted[low]) * (at - low);
}

export const median = (values: ArrayLike<number>) => quantile(values, 0.5);

/** Smallest k with P(X ≤ k) ≥ level for a Poisson variable. */
export function poissonQuantile(rate: number, level: number): number {
  // Past this the starting term underflows; the normal approximation is then exact enough.
  if (rate > 500) return Math.ceil(rate + 3.0902 * Math.sqrt(rate));
  let k = 0;
  let term = Math.exp(-rate);
  let cumulative = term;
  while (cumulative < level && k < 1e7) {
    k += 1;
    term *= rate / k;
    cumulative += term;
    if (term === 0 && k > rate) break;
  }
  return k;
}

/**
 * The count above which a plate is called a jackpot here: ten times the median of its lane,
 * and never fewer than ten colonies. The median stands in for the typical culture because
 * the mean is itself made by the jackpots. It is a convention; the distribution has no gap.
 */
export function jackpotThreshold(counts: ArrayLike<number>): number {
  return Math.max(10, 10 * median(counts));
}
