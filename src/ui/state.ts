import { spontaneousMean, type Params } from '../sim';

export interface AppState {
  mu: number;
  n0: number;
  nt: number;
  cultures: number;
  plated: number;
  fitness: number;
  lag: number;
  /** Induction probability per plated cell, used when it is not matched to the mean. */
  induction: number;
  /** Set the induction probability so that all lanes expect the same number of colonies. */
  matched: boolean;
  /** Share of the mutation supply that the third lane assigns to induction. */
  share: number;
  split: boolean;
  seed: number;
  /** Generations per second. */
  rate: number;
  /** Culture picked for a closer look; −1 follows the largest count of the first lane. */
  pick: number;
  /** Experiments per design in the estimator study. */
  runs: number;
}

export const RATES = [1, 2, 4, 8, 16] as const;
export const RUNS = [500, 2000, 5000] as const;
export const DESIGNS = [10, 20, 100];

const oneTwoFive = (fromExp: number, toExp: number) => {
  const out: number[] = [];
  for (let e = fromExp; e <= toExp; e++) {
    for (const lead of [1, 2, 5]) {
      if (e === toExp && lead > 1) break;
      out.push(Number(`${lead}e${e}`));
    }
  }
  return out;
};

/** Slider stops for quantities that span orders of magnitude. */
export const STOPS = {
  mu: oneTwoFive(-10, -6),
  n0: [1, 10, 100, 1000, 10000],
  nt: oneTwoFive(5, 10),
  cultures: [10, 20, 30, 40, 50, 100, 200],
  plated: [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1],
  induction: oneTwoFive(-10, -5),
};

export const LIMITS = {
  fitness: [0.5, 1.5],
  lag: [0, 6],
  share: [0, 1],
  seed: [0, 999999],
} as const;

export const DEFAULT_STATE: AppState = {
  mu: 1e-8,
  n0: 100,
  nt: 2e8,
  cultures: 40,
  plated: 1,
  fitness: 1,
  lag: 0,
  induction: 1e-7,
  matched: true,
  share: 0.5,
  split: false,
  // The year of Luria and Delbrück's paper.
  seed: 1943,
  rate: 4,
  pick: -1,
  runs: 2000,
};

export const cloneState = (state: AppState): AppState => ({ ...state });

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function nearest(stops: readonly number[], value: number): number {
  return stops.reduce((best, x) =>
    Math.abs(Math.log(x / value)) < Math.abs(Math.log(best / value)) ? x : best,
  );
}

const trim = (value: number) => String(Number(value.toPrecision(6)));

export function encodeState(state: AppState): string {
  return new URLSearchParams({
    mu: trim(state.mu),
    n0: String(state.n0),
    nt: trim(state.nt),
    c: String(state.cultures),
    z: trim(state.plated),
    w: trim(state.fitness),
    lag: trim(state.lag),
    pi: trim(state.induction),
    match: state.matched ? '1' : '0',
    mix: trim(state.share),
    split: state.split ? '1' : '0',
    seed: String(state.seed),
    rate: String(state.rate),
    pick: String(state.pick),
    runs: String(state.runs),
  }).toString();
}

export function decodeState(query: string): AppState {
  const params = new URLSearchParams(query);
  const d = DEFAULT_STATE;
  const read = (key: string) => {
    const raw = params.get(key);
    if (raw === null || raw.trim() === '') return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  };
  const stop = (key: string, fallback: number, stops: readonly number[]) => {
    const value = read(key);
    return value === null || value <= 0 ? fallback : nearest(stops, value);
  };
  const range = (key: string, fallback: number, [min, max]: readonly [number, number]) => {
    const value = read(key);
    return value === null ? fallback : clamp(value, min, max);
  };
  const flag = (key: string, fallback: boolean) =>
    params.get(key) === null ? fallback : params.get(key) === '1';

  const cultures = stop('c', d.cultures, STOPS.cultures);
  return {
    mu: stop('mu', d.mu, STOPS.mu),
    n0: stop('n0', d.n0, STOPS.n0),
    nt: stop('nt', d.nt, STOPS.nt),
    cultures,
    plated: stop('z', d.plated, STOPS.plated),
    fitness: Math.round(range('w', d.fitness, LIMITS.fitness) * 20) / 20,
    lag: Math.round(range('lag', d.lag, LIMITS.lag) * 2) / 2,
    induction: stop('pi', d.induction, STOPS.induction),
    matched: flag('match', d.matched),
    share: Math.round(range('mix', d.share, LIMITS.share) * 20) / 20,
    split: flag('split', d.split),
    seed: Math.round(range('seed', d.seed, LIMITS.seed)),
    rate: nearest(RATES, range('rate', d.rate, [RATES[0], RATES[RATES.length - 1]])),
    pick: Math.round(range('pick', d.pick, [-1, cultures - 1])),
    runs: nearest(RUNS, range('runs', d.runs, [RUNS[0], RUNS[RUNS.length - 1]])),
  };
}

/** The model parameters, with the induction probability resolved. */
export function paramsOf(state: AppState): Params {
  const p: Params = {
    mu: state.mu,
    n0: state.n0,
    nt: state.nt,
    cultures: state.cultures,
    plated: state.plated,
    fitness: state.fitness,
    lag: state.lag,
    induction: state.induction,
    split: state.split,
  };
  // Matched: a fully induced lane expects exactly as many colonies as a fully spontaneous one.
  if (state.matched) p.induction = Math.min(1, spontaneousMean(p) / (p.plated * p.nt));
  return p;
}

export const PRESETS: Record<string, (state: AppState) => void> = {
  default: () => {},
  control: (state) => {
    state.split = true;
  },
  hundred: (state) => {
    state.cultures = 100;
  },
  empty: (state) => {
    state.mu = 2e-9;
    state.cultures = 50;
  },
  lag: (state) => {
    state.lag = 3;
  },
  slow: (state) => {
    state.fitness = 0.7;
  },
  tenth: (state) => {
    state.plated = 0.1;
    state.mu = 5e-8;
  },
  induced: (state) => {
    state.share = 0.9;
  },
};
