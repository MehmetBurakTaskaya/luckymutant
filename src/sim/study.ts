import { estimatorModel, LikelihoodGrid, p0Estimate } from './estimate';
import { divisions, runCounts, type Params } from './experiment';
import { fano } from './stats';

export interface StudySetup {
  params: Params;
  /** Numbers of parallel cultures to compare, e.g. 10, 20 and 100. */
  designs: number[];
  /** Fluctuation experiments per design. */
  experiments: number;
  seed: number;
}

export interface StudySlice {
  design: number;
  from: number;
  /** Estimate divided by the true rate; NaN where the method gave no estimate. */
  p0: Float32Array;
  mle: Float32Array;
  /** Variance-to-mean ratio of each experiment's counts. */
  fano: Float32Array;
}

/**
 * Repeats the whole fluctuation experiment, always with spontaneous mutation at the set
 * rate, and records how far each estimator lands from that rate.
 */
export function createStudy(setup: StudySetup) {
  const { params, designs, seed } = setup;
  const model = estimatorModel(params, 256);
  const truth = params.mu * divisions(params);
  const grid = new LikelihoodGrid(model, truth);
  return {
    run(design: number, from: number, to: number): StudySlice {
      const p = { ...params, cultures: designs[design], split: false };
      const size = to - from;
      const slice: StudySlice = {
        design,
        from,
        p0: new Float32Array(size),
        mle: new Float32Array(size),
        fano: new Float32Array(size),
      };
      for (let e = from; e < to; e++) {
        // Keys are spaced by 3 because each culture uses three generators per experiment.
        const counts = runCounts(p, 0, seed, 3 * (1 + e + design * 1_000_000));
        const zero = p0Estimate(counts, model);
        const likely = grid.fit(counts);
        slice.p0[e - from] = zero ? zero.mu / params.mu : NaN;
        slice.mle[e - from] = likely ? likely.mu / params.mu : NaN;
        slice.fano[e - from] = fano(counts);
      }
      return slice;
    },
  };
}
