/**
 * Prints the figures quoted in the README.
 * Usage: npm run measure -- [experiments per design]
 */
import {
  createStudy,
  divisions,
  estimatorModel,
  fano,
  laneTheory,
  maSandriSarkar,
  mean,
  median,
  mleEstimate,
  p0Estimate,
  quantile,
  runCounts,
  runExperiment,
  spontaneousMean,
  type Params,
} from '../src/sim';

const experiments = Number(process.argv[2] ?? 2000);
const SEED = 1943;

const BASE: Params = {
  mu: 1e-8,
  n0: 100,
  nt: 2e8,
  cultures: 40,
  plated: 1,
  fitness: 1,
  lag: 0,
  induction: 0,
  split: false,
};
// As on the page: the induced lane expects as many colonies as the spontaneous one.
BASE.induction = spontaneousMean(BASE) / (BASE.plated * BASE.nt);

const title = (text: string) => console.log(`\n${text}\n${'-'.repeat(text.length)}`);
const f = (x: number, digits = 2) => x.toFixed(digits);

title(`1. The default page (seed ${SEED}, ${BASE.cultures} cultures)`);
const m = BASE.mu * divisions(BASE);
console.log(`m = ${f(m, 4)} mutations per culture, expected colonies ${f(spontaneousMean(BASE))}`);
for (const [name, share] of [
  ['spontaneous', 0],
  ['induced', 1],
  ['50% induced', 0.5],
] as const) {
  const run = runExperiment(BASE, share, SEED);
  const theory = laneTheory(BASE, share, 64);
  const model = estimatorModel(BASE);
  const p0 = p0Estimate(run.counts, model);
  const mle = mleEstimate(run.counts, model);
  console.log(
    `${name.padEnd(12)} variance/mean ${f(fano(run.counts)).padStart(7)}  mean ${f(mean(run.counts), 1).padStart(5)}  median ${median(run.counts)}  max ${Math.max(...run.counts)}  empty ${run.counts.filter((c) => c === 0).length}` +
      `  | theory mean ${f(theory.mean, 1)}, variance/mean ${f(theory.variance / theory.mean, 0)}` +
      `  | p0 x${p0 ? f(p0.mu / BASE.mu) : ' n/a'}  mle x${mle ? f(mle.mu / BASE.mu) : ' n/a'}`,
  );
}

title('2. Simulated counts against the Ma-Sandri-Sarkar recursion (200,000 cultures)');
{
  const p = { ...BASE, cultures: 200000 };
  const counts = runCounts(p, 0, SEED, 0);
  const theory = maSandriSarkar(m, 5);
  console.log(`exp(-m) = ${f(Math.exp(-m), 5)}`);
  console.log('  n   simulated   recursion   standard error');
  for (let n = 0; n <= 5; n++) {
    const seen = counts.filter((c) => c === n).length / counts.length;
    const se = Math.sqrt((theory[n] * (1 - theory[n])) / counts.length);
    console.log(`  ${n}   ${f(seen, 5)}     ${f(theory[n], 5)}     ${f(se, 5)}`);
  }
  for (const n of [100, 1000]) {
    const seen = counts.filter((c) => c > n).length / counts.length;
    console.log(
      `  more than ${n}: ${f(seen * 100, 3)}% of cultures (m/n = ${f((m / n) * 100, 3)}%)`,
    );
  }
  const below = [];
  for (let e = 0; e < 5000; e++) {
    below.push(mean(runCounts(BASE, 0, SEED, 3 * (e + 1))) < spontaneousMean(BASE) ? 1 : 0);
  }
  console.log(
    `sample mean of 40 cultures below the expected ${f(spontaneousMean(BASE), 1)}: ${f(mean(below) * 100, 1)}% of 5,000 experiments`,
  );
}

title('3. Induced lane and split control: variance / mean');
{
  const induced = [];
  const split = [];
  const unsplit = [];
  for (let e = 0; e < 2000; e++) {
    induced.push(fano(runCounts(BASE, 1, SEED, 3 * (e + 1))));
    unsplit.push(fano(runCounts(BASE, 0, SEED, 3 * (e + 1))));
    const s = fano(runCounts({ ...BASE, split: true }, 0, SEED, 3 * (e + 1)));
    if (Number.isFinite(s)) split.push(s);
  }
  console.log(`induced, 2,000 experiments of 40: mean ratio ${f(mean(induced), 3)} (theory 1)`);
  console.log(
    `split control, spontaneous mutation: mean ratio ${f(mean(split), 3)} over ${split.length} experiments with colonies (theory 1)`,
  );
  console.log(
    `separate cultures, spontaneous: median ratio ${f(median(unsplit), 1)}, 2.5%-97.5% ${f(quantile(unsplit, 0.025), 1)}-${f(quantile(unsplit, 0.975), 0)}`,
  );
}

function study(label: string, params: Params) {
  const designs = [10, 20, 100];
  const s = createStudy({ params, designs, experiments, seed: SEED });
  console.log(label);
  designs.forEach((cultures, d) => {
    const slice = s.run(d, 0, experiments);
    const line = (values: Float32Array) => {
      const ok = Array.from(values).filter((v) => Number.isFinite(v));
      if (ok.length === 0) return 'no estimates';
      const low = quantile(ok, 0.025);
      const high = quantile(ok, 0.975);
      return `median x${f(quantile(ok, 0.5))}  95% x${f(low)}-x${f(high)} (${f(high / low)}-fold)  missing ${f((1 - ok.length / values.length) * 100, 1)}%`;
    };
    console.log(`  ${String(cultures).padStart(3)} cultures  p0:  ${line(slice.p0)}`);
    console.log(`                mle: ${line(slice.mle)}`);
    console.log(
      `                variance/mean: median ${f(median(Array.from(slice.fano).filter((v) => Number.isFinite(v))), 1)}`,
    );
  });
}

title(`4. Scatter of the estimates (${experiments} experiments per design)`);
study('default settings', BASE);
study('phenotypic lag of 3 generations', { ...BASE, lag: 3 });
study('mutant fitness 0.7', { ...BASE, fitness: 0.7 });
study('a tenth plated, mu = 5e-8', { ...BASE, plated: 0.1, mu: 5e-8 });
