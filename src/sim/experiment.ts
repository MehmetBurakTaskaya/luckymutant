import { createRng } from './rng';
import { binomial, geometricFrom, poisson } from './sampling';

export interface Params {
  /** Probability that a cell division produces one resistant daughter. */
  mu: number;
  /** Cells inoculated into each culture. */
  n0: number;
  /** Cells in each culture when it is plated. */
  nt: number;
  /** Parallel cultures, or samples of the one large culture in the split control. */
  cultures: number;
  /** Share of a culture that ends up as countable cells on the plate. */
  plated: number;
  /** Growth rate of mutants before selection, relative to the wild type. */
  fitness: number;
  /** Wild-type generations a mutant clone needs before it is phenotypically resistant. */
  lag: number;
  /** Probability that a sensitive cell turns resistant on contact with the selective agent. */
  induction: number;
  /** One culture divided into samples, instead of independent cultures. */
  split: boolean;
}

export interface Clone {
  /** Size of the culture at the division that produced the mutant. */
  cellsThen: number;
  /** The same moment in wild-type generations since inoculation. */
  generation: number;
  /** Cells in the clone at plating. */
  size: number;
  /** False while the clone is younger than the phenotypic lag. */
  expressed: boolean;
  /** Colonies it leaves on this plate. */
  plated: number;
}

export interface Culture {
  /** Resistant colonies counted on the plate. */
  colonies: number;
  fromGrowth: number;
  fromExposure: number;
  /** Mutations that occurred during growth, expressed or not. */
  mutations: number;
  /** Phenotypically resistant cells in the culture just before plating. */
  resistant: number;
  /** The largest clones, largest first. */
  clones: Clone[];
}

export interface Experiment {
  cultures: Culture[];
  counts: number[];
  /** The single culture behind the samples of a split control. */
  bulk: Culture | null;
}

export const divisions = (p: Params) => p.nt - p.n0;
export const generations = (p: Params) => Math.log2(p.nt / p.n0);

/** Largest population share at which a mutation is still old enough to be expressed. */
export const expressedUpTo = (p: Params) => Math.min(1, Math.pow(2, -p.lag));

const GROWTH = 0;
const PLATING = 1;
const EXPOSURE = 2;

interface Grown {
  mutations: number;
  resistant: number;
  clones: Clone[];
  /** Expressed cells in clones that are not listed individually. */
  rest: number;
}

/**
 * Growth of one culture in the Lea–Coulson formulation. The wild type grows deterministically
 * from n0 to nt, which takes nt − n0 divisions. Each division mutates with probability mu, so
 * the number of mutations is Poisson with mean mu (nt − n0) and each one falls on a uniformly
 * chosen division, that is, at a culture size uniform between n0 and nt. From there the clone
 * is a pure birth process for the time the wild type needs to go from that size to nt, which
 * makes its final size geometric with success probability (size then / nt)^fitness. No cell
 * is ever tracked, so 10^10 cells cost the same as 10^5.
 *
 * `inducedShare` is the part of the mutation supply that the lane assigns to induction; the
 * remaining mutations are thinned from the same draws, so lanes with the same seed share them.
 */
function grow(
  p: Params,
  inducedShare: number,
  seed: number,
  index: number,
  key: number,
  keep: number,
): Grown {
  const rng = createRng(seed, index, key + GROWTH);
  const span = divisions(p);
  const events = poisson(rng, p.mu * span);
  const limit = expressedUpTo(p);
  const listed: Clone[] = [];
  let mutations = 0;
  let resistant = 0;
  for (let i = 0; i < events; i++) {
    const position = rng.next();
    const growth = rng.next();
    const kept = rng.next() >= inducedShare;
    if (!kept) continue;
    mutations += 1;
    const cellsThen = p.n0 + position * span;
    const share = cellsThen / p.nt;
    const expressed = share <= limit;
    if (!expressed && keep === 0) continue;
    const size = geometricFrom(growth, Math.pow(share, p.fitness));
    if (expressed) resistant += size;
    if (keep > 0) {
      listed.push({
        cellsThen,
        generation: Math.log2(cellsThen / p.n0),
        size,
        expressed,
        plated: 0,
      });
    }
  }
  listed.sort((x, y) => y.size - x.size || x.cellsThen - y.cellsThen);
  const clones = listed.slice(0, keep);
  let rest = resistant;
  for (const clone of clones) if (clone.expressed) rest -= clone.size;
  return { mutations, resistant, clones, rest };
}

function exposed(
  p: Params,
  inducedShare: number,
  seed: number,
  index: number,
  key: number,
  cells: number,
): number {
  const chance = inducedShare * p.induction;
  if (!(chance > 0)) return 0;
  return binomial(createRng(seed, index, key + EXPOSURE), Math.round(cells), chance);
}

/**
 * One culture from inoculation to the colony count. `key` separates repeated experiments
 * that share a seed; `keep` is how many clones to list individually (0 for counts only).
 */
export function runCulture(
  p: Params,
  inducedShare: number,
  seed: number,
  index: number,
  keep = 24,
  key = 0,
): Culture {
  const grown = grow(p, inducedShare, seed, index, key, keep);
  let fromGrowth = 0;
  if (grown.resistant > 0) {
    const rng = createRng(seed, index, key + PLATING);
    for (const clone of grown.clones) {
      if (!clone.expressed) continue;
      clone.plated = binomial(rng, clone.size, p.plated);
      fromGrowth += clone.plated;
    }
    fromGrowth += binomial(rng, grown.rest, p.plated);
  }
  const fromExposure = exposed(p, inducedShare, seed, index, key, p.plated * p.nt);
  return {
    colonies: fromGrowth + fromExposure,
    fromGrowth,
    fromExposure,
    mutations: grown.mutations,
    resistant: grown.resistant,
    clones: grown.clones,
  };
}

/** Deals the cells of one clone onto the plates; every cell lands on plate j with chance `each`. */
function deal(
  rng: ReturnType<typeof createRng>,
  cells: number,
  plates: number,
  each: number,
): number[] {
  const out = new Array<number>(plates).fill(0);
  let left = cells;
  for (let j = 0; j < plates && left > 0; j++) {
    const taken = binomial(rng, left, Math.min(1, each / (1 - j * each)));
    out[j] = taken;
    left -= taken;
  }
  return out;
}

/**
 * The control of the original paper: samples of one culture, plated separately. The culture
 * has the volume of all the parallel cultures together, inoculated and grown to the same
 * densities, so each sample holds as many cells as one of them. Whatever the history of the
 * culture, its samples differ only by sampling error.
 */
function runSplit(
  p: Params,
  inducedShare: number,
  seed: number,
  keep: number,
  key: number,
): Experiment {
  const whole = { ...p, n0: p.n0 * p.cultures, nt: p.nt * p.cultures };
  const grown = grow(whole, inducedShare, seed, 0, key, keep);
  const each = p.plated / p.cultures;
  const rng = createRng(seed, 0, key + PLATING);
  const shares = grown.clones.map((clone) =>
    clone.expressed ? deal(rng, clone.size, p.cultures, each) : null,
  );
  const restShares = deal(rng, grown.rest, p.cultures, each);
  const cultures: Culture[] = [];
  for (let j = 0; j < p.cultures; j++) {
    const clones = grown.clones.map((clone, c) => ({ ...clone, plated: shares[c]?.[j] ?? 0 }));
    const fromGrowth = clones.reduce((sum, clone) => sum + clone.plated, 0) + restShares[j];
    const fromExposure = exposed(p, inducedShare, seed, j, key, p.plated * p.nt);
    cultures.push({
      colonies: fromGrowth + fromExposure,
      fromGrowth,
      fromExposure,
      mutations: grown.mutations,
      resistant: grown.resistant,
      clones,
    });
  }
  const bulk: Culture = {
    colonies: cultures.reduce((sum, c) => sum + c.colonies, 0),
    fromGrowth: cultures.reduce((sum, c) => sum + c.fromGrowth, 0),
    fromExposure: cultures.reduce((sum, c) => sum + c.fromExposure, 0),
    mutations: grown.mutations,
    resistant: grown.resistant,
    clones: grown.clones,
  };
  return { cultures, counts: cultures.map((c) => c.colonies), bulk };
}

/**
 * A whole fluctuation experiment for one lane. `inducedShare` runs from 0 (every mutation
 * arises during growth) to 1 (every mutation is induced on the plate).
 */
export function runExperiment(
  p: Params,
  inducedShare: number,
  seed: number,
  keep = 24,
  key = 0,
): Experiment {
  if (p.split) return runSplit(p, inducedShare, seed, keep, key);
  const cultures: Culture[] = [];
  for (let i = 0; i < p.cultures; i++) {
    cultures.push(runCulture(p, inducedShare, seed, i, keep, key));
  }
  return { cultures, counts: cultures.map((c) => c.colonies), bulk: null };
}

/** Colony counts only, for the repeated experiments of the estimator study. */
export function runCounts(p: Params, inducedShare: number, seed: number, key: number): number[] {
  if (p.split) return runSplit(p, inducedShare, seed, 0, key).counts;
  const counts = new Array<number>(p.cultures);
  for (let i = 0; i < p.cultures; i++) {
    counts[i] = runCulture(p, inducedShare, seed, i, 0, key).colonies;
  }
  return counts;
}
