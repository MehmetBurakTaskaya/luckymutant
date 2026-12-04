import './styles.css';
import {
  binProbabilities,
  divisions,
  estimatorModel,
  fano,
  generations,
  jackpotThreshold,
  laneTheory,
  logBins,
  mean,
  mleEstimate,
  p0Estimate,
  poissonBins,
  runExperiment,
  type Bin,
  type Experiment,
  type LaneTheory,
  type P0Estimate,
  type Params,
  type RateEstimate,
} from './sim';
import { buildControls } from './ui/controls';
import { amount, cells, int, list, percent, plural, sci, times } from './ui/format';
import { LaneView, type LaneData, type LaneKind } from './ui/laneview';
import {
  DEFAULT_STATE,
  DESIGNS,
  PRESETS,
  RATES,
  cloneState,
  decodeState,
  encodeState,
  paramsOf,
  type AppState,
} from './ui/state';
import { StudyView } from './ui/studyview';
import { initTheme, readPalette } from './ui/theme';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Clock units, in generations, that the counting of the plates takes after growth. */
const PLATING = 8;
/** Counts tabulated exactly before the theory curve switches to its tail. */
const TABLE = 2048;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

let state: AppState = decodeState(window.location.search);
let palette = readPalette();
let params: Params = paramsOf(state);
let lanes: LaneData[] = [];
let theories: Array<LaneTheory | null> = [];
let bins: Bin[] = [];
let ceiling = 1000;
let estimates: Array<{ p0: P0Estimate | null; mle: RateEstimate | null }> = [];
let clock = 0;
let playing = false;
let dirty = true;
let lastFrame = 0;
let verdictKey = '';

const playButton = $<HTMLButtonElement>('play');
const finishButton = $<HTMLButtonElement>('finish');
const seedInput = $<HTMLInputElement>('seed');
const rateOutput = $('rate');
const clockLine = $('clock');
const splitButton = $<HTMLButtonElement>('split-toggle');
const studyRuns = $<HTMLSelectElement>('study-runs');
const studyStatus = $('study-status');
const studySummary = $('study-summary');

const shares = () => [0, 1, state.share];
const kindOf = (share: number): LaneKind =>
  share === 0 ? 'spontaneous' : share === 1 ? 'induced' : 'mixed';
const end = () => generations(params) + PLATING;
const finished = () => clock >= end();

function pick(culture: number): void {
  state.pick = culture;
  dirty = true;
  verdictKey = '';
  scheduleUrl();
}

const laneViews = [0, 1, 2].map((i) => new LaneView(i, pick));
$('lanes').append(...laneViews.map((view) => view.root));

// The third lane carries its own slider, next to its name.
const mixLabel = document.createElement('label');
mixLabel.className = 'lane-mix';
mixLabel.htmlFor = 'lane-mix';
mixLabel.textContent = 'Share induced';
const mixInput = document.createElement('input');
mixInput.type = 'range';
mixInput.id = 'lane-mix';
mixInput.min = '0';
mixInput.max = '1';
mixInput.step = '0.05';
mixInput.addEventListener('input', () => {
  state.share = Number(mixInput.value);
  controls.sync();
  changed();
});
laneViews[2].slot.append(mixLabel, mixInput);

const studyView = new StudyView($('study-grid'), (done, total, complete) => {
  studyStatus.textContent = complete
    ? `${int(total / DESIGNS.length)} experiments per design, seed ${state.seed}.`
    : `${int(done)} of ${int(total)} experiments…`;
  studySummary.textContent = complete ? studyText() : '';
});
let studySeen = false;
let studyTimer = 0;

const controls = buildControls($<HTMLFormElement>('settings'), () => state, changed);

/** The culture under the lens: the reader's choice, or the fullest plate of the first lane. */
function picked(): number {
  if (state.pick >= 0 && state.pick < params.cultures) return state.pick;
  const counts = lanes[0].experiment.counts;
  return counts.indexOf(Math.max(...counts));
}

function compute(): void {
  params = paramsOf(state);
  const runs: Experiment[] = shares().map((share) => runExperiment(params, share, state.seed));
  const largest = Math.max(4, ...runs.map((run) => Math.max(...run.counts)));
  bins = logBins(largest);
  let clone = largest;
  for (const run of runs) {
    for (const culture of run.bulk ? [run.bulk] : run.cultures) {
      if (culture.clones.length > 0) clone = Math.max(clone, culture.clones[0].size);
    }
  }
  ceiling = Math.pow(10, Math.max(3, Math.ceil(Math.log10(clone * 1.5))));
  const model = params.split ? null : estimatorModel(params);
  theories = [];
  estimates = [];
  lanes = runs.map((experiment, i) => {
    const share = shares()[i];
    let curve: number[] | null = null;
    if (!params.split) {
      const theory = laneTheory(params, share, TABLE);
      theories.push(theory);
      const covered = theory.pmf.reduce((a, b) => a + b, 0);
      // Beyond the table the largest clone alone decides, unless most of the distribution
      // lies out there; in that case the curve is left to end where the table ends.
      const tail = covered > 0.7 ? theory.tail : undefined;
      curve = binProbabilities(bins, theory.pmf, tail).map((p, b) =>
        tail || bins[b].to <= TABLE ? p : NaN,
      );
    } else {
      theories.push(null);
    }
    estimates.push({
      p0: model ? p0Estimate(experiment.counts, model) : null,
      mle: model ? mleEstimate(experiment.counts, model) : null,
    });
    return {
      kind: kindOf(share),
      experiment,
      model: curve,
      poisson: poissonBins(bins, mean(experiment.counts)),
      jackpot: jackpotThreshold(experiment.counts),
    };
  });
  nameLanes();
  renderEstimates();
}

function nameLanes(): void {
  const samples = params.split ? ' One culture, divided.' : '';
  laneViews[0].setNames(
    'Spontaneous',
    `Mutations arise during growth, before the cells meet the selective agent.${samples}`,
  );
  laneViews[1].setNames(
    'Induced',
    `No mutants during growth. Every plated cell has the same small chance of turning resistant on the selective medium.${samples}`,
  );
  const share = state.share;
  laneViews[2].setNames(
    share === 0
      ? 'Yours: all spontaneous'
      : share === 1
        ? 'Yours: all induced'
        : `Yours: ${percent(share)} induced`,
    share === 0
      ? 'The same cultures as in the first lane.'
      : share === 1
        ? 'The same mechanism as in the second lane.'
        : `Both at once: ${percent(1 - share)} of the first lane’s mutations, and ${percent(share)} of the second lane’s chance of induction.`,
  );
  mixInput.value = String(share);
  mixInput.setAttribute('aria-valuetext', `${percent(share)} induced`);
}

function reset(restart: boolean): void {
  const wasDone = lanes.length > 0 && finished();
  compute();
  verdictKey = '';
  if (reducedMotion.matches || (wasDone && !restart)) {
    // Nothing starts moving by itself: a finished page stays finished under new settings.
    clock = end();
    playing = false;
  } else {
    clock = 0;
    playing = true;
  }
  dirty = true;
}

function changed(): void {
  reset(false);
  scheduleStudy();
  syncChrome();
  scheduleUrl();
}

let urlTimer = 0;
function scheduleUrl(): void {
  window.clearTimeout(urlTimer);
  urlTimer = window.setTimeout(() => {
    const query = encodeState(state);
    const fresh = query === encodeState(DEFAULT_STATE);
    history.replaceState(null, '', fresh ? window.location.pathname : `?${query}`);
  }, 200);
}

function syncChrome(): void {
  const done = finished();
  playButton.textContent = done ? 'Replay' : playing ? 'Pause' : 'Play';
  finishButton.disabled = done;
  rateOutput.textContent = `${state.rate}/s`;
  $<HTMLButtonElement>('slower').disabled = state.rate === RATES[0];
  $<HTMLButtonElement>('faster').disabled = state.rate === RATES[RATES.length - 1];
  splitButton.setAttribute('aria-pressed', String(state.split));
  if (document.activeElement !== seedInput) seedInput.value = String(state.seed);
  studyRuns.value = String(state.runs);
}

const laneNames = () => [
  'spontaneous mutation',
  'induced mutation',
  state.share === 0
    ? 'the third lane (all spontaneous)'
    : state.share === 1
      ? 'the third lane (all induced)'
      : `the ${percent(state.share)}-induced mixture`,
];

function updateVerdict(): void {
  const G = generations(params);
  const done = finished();
  const growing = clock < G;
  clockLine.innerHTML = growing
    ? `Generation <b>${clock.toFixed(1)}</b> of ${G.toFixed(1)} · ${cells(Math.min(params.nt, params.n0 * 2 ** clock))} cells per culture`
    : done
      ? `<b>${int(params.cultures)}</b> ${params.split ? 'samples of one culture' : 'cultures'}, ${sci(params.nt)} cells each, plated on selective medium · seed ${state.seed}`
      : `Plating on selective medium and counting the resistant colonies…`;

  const key = `${done}/${playing}/${picked()}/${encodeState(state)}`;
  if (key === verdictKey) return;
  verdictKey = key;
  const line = $('verdict-line');
  const detail = $('verdict-detail');
  if (!done) {
    line.textContent = growing
      ? 'The cultures are growing. Nothing has selected for resistance yet.'
      : 'Counting the plates…';
    detail.textContent = growing
      ? 'In the first lane, every line that leaves the bottom of the chart is a mutation; how high it climbs before plating depends almost entirely on how early it started.'
      : '';
    return;
  }

  const ratios = lanes.map((lane) => fano(lane.experiment.counts));
  const names = laneNames();
  if (ratios.every((r) => !Number.isFinite(r))) {
    line.textContent = 'Not one resistant colony on any plate.';
    detail.textContent = `With these settings a culture expects ${amount(params.mu * divisions(params))} mutations. Raise the mutation rate or the number of cells.`;
    return;
  }
  line.textContent = `Variance-to-mean ratio of the colony counts: ${list(
    ratios.map(
      (r, i) => `${Number.isFinite(r) ? amount(r) : 'undefined (no colonies)'} with ${names[i]}`,
    ),
  )}.`;

  const sentences: string[] = [];
  if (params.split) {
    sentences.push(
      `This is the control: in each lane one culture of ${int(params.cultures)} times the volume was grown and divided into ${int(params.cultures)} samples. Whatever happened during growth, the samples differ only by sampling error, and the ratio is 1 on average in every lane. The fluctuation belongs to separate cultures, not to plating.`,
    );
  } else {
    const expected = theories.map((t) => t!.mean);
    const same = Math.max(...expected) / Math.min(...expected) < 1.02;
    sentences.push(
      same
        ? `All three lanes expect the same ${amount(expected[0])} colonies per plate; they differ in when the mutations happen.`
        : `The lanes expect ${list(expected.map((x) => amount(x)))} colonies per plate.`,
    );
    sentences.push(
      'A Poisson distribution has a ratio of 1. Induction on the plate gives that; mutation during growth does not, because an early mutant has founded a whole clone by the time of plating.',
    );
    const lane = lanes[0].experiment;
    const at = picked();
    const culture = lane.cultures[at];
    const lead = culture.clones.find((clone) => clone.expressed && clone.plated > 0);
    if (lead && culture.colonies > lanes[0].jackpot) {
      sentences.push(
        `Culture ${at + 1} of the first lane has ${plural(culture.colonies, 'colony', 'colonies')}, ${int(lead.plated)} of them from a single mutation in generation ${lead.generation.toFixed(1)} of ${G.toFixed(1)}.`,
      );
    }
    const theory = theories[0]!;
    if (theory.variance / theory.mean > 3 * ratios[0] && Number.isFinite(ratios[0])) {
      sentences.push(
        `The ratio the first lane would reach with endless cultures is ${amount(theory.variance / theory.mean)}: it is made by jackpots too rare to turn up among ${int(params.cultures)}.`,
      );
    }
  }
  detail.textContent = sentences.join(' ');
}

function renderEstimates(): void {
  const body = $('estimates-body');
  body.textContent = '';
  const m = params.mu * divisions(params);
  $('estimates-truth').textContent = params.split
    ? 'In the split control the plates are samples of one culture, so neither method applies: they need independent cultures.'
    : `Set above: μ = ${sci(params.mu)} per division, which makes m = ${amount(m)} mutations per culture. Both methods assume what the first lane does with the default settings: every mutation arises during growth, mutants grow like the wild type and are resistant at once.`;
  if (params.split) return;
  lanes.forEach((lane, i) => {
    const share = shares()[i];
    const truth = params.mu * (1 - share);
    const row = document.createElement('div');
    row.className = 'estimate-row';
    const cell = (label: string, value: string, extra = '') => {
      const wrap = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value;
      if (extra) {
        const small = document.createElement('small');
        small.textContent = extra;
        dd.append(small);
      }
      wrap.append(dt, dd);
      return wrap;
    };
    const name = document.createElement('h3');
    name.textContent = ['Spontaneous', 'Induced', `Yours, ${percent(share)} induced`][i];
    const counts = lane.experiment.counts;
    const zeros = counts.filter((c) => c === 0).length;
    const { p0, mle } = estimates[i];
    const against = (mu: number) => (truth > 0 ? times(mu / truth) + ' the true rate' : '');
    const list = document.createElement('dl');
    list.append(
      cell(
        'Plates without colonies',
        `${zeros} of ${counts.length}`,
        `p₀ = ${(zeros / counts.length).toFixed(3)}`,
      ),
      cell(
        'p₀ method',
        p0 ? sci(p0.mu, 3) : 'no estimate',
        p0
          ? against(p0.mu)
          : zeros === 0
            ? 'needs at least one empty plate'
            : 'every plate is empty',
      ),
      cell(
        'Maximum likelihood',
        mle ? sci(mle.mu, 3) : 'no estimate',
        mle
          ? against(mle.mu)
          : zeros === counts.length
            ? 'every plate is empty'
            : 'most plates have 512 colonies or more, where counts are only used as “at least 512”',
      ),
      cell(
        'True rate during growth',
        truth > 0 ? sci(truth, 3) : '0',
        truth > 0 ? '' : 'nothing to estimate: no mutation arises before plating',
      ),
    );
    row.append(name, list);
    body.append(row);
  });
}

function draw(): void {
  const frame = {
    clock,
    generations: generations(params),
    plating: PLATING,
    n0: params.split ? params.n0 * params.cultures : params.n0,
    nt: params.nt,
    lag: params.lag,
    bins,
    picked: picked(),
    split: params.split,
    ceiling,
  };
  lanes.forEach((lane, i) => laneViews[i].draw(lane, frame, palette));
  updateVerdict();
}

function frame(now: number): void {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (playing) {
    clock = Math.min(end(), clock + dt * state.rate);
    dirty = true;
    if (finished()) {
      playing = false;
      syncChrome();
    }
  }
  if (dirty) {
    dirty = false;
    draw();
  }
  requestAnimationFrame(frame);
}

// Estimator study

function studyRunsNow(): number {
  // Very mutable settings make each experiment expensive; the study then runs fewer of them.
  const m = params.mu * divisions(params);
  const cultures = DESIGNS.reduce((a, b) => a + b, 0);
  return Math.max(50, Math.min(state.runs, Math.floor(1.5e8 / (cultures * (m + 1)))));
}

function startStudy(): void {
  window.clearTimeout(studyTimer);
  studyView.start(
    { params, designs: DESIGNS, experiments: studyRunsNow(), seed: state.seed },
    palette,
  );
}

function scheduleStudy(): void {
  if (!studySeen) return;
  studyView.stop();
  studyStatus.textContent = 'Waiting for the settings to settle…';
  studySummary.textContent = '';
  window.clearTimeout(studyTimer);
  studyTimer = window.setTimeout(startStudy, 400);
}

function studyText(): string {
  const all = studyView.summary();
  const few = all[0];
  const many = all[all.length - 1];
  const starved = (d: (typeof all)[number]) =>
    !Number.isFinite(d.mle.median) || d.mle.missing > 0.5;
  if (starved(few) || starved(many)) {
    return 'With these settings neither method has anything to work with in most experiments: the plates are nearly all empty, or all so full that the counts lie beyond the 256 colonies up to which the study’s likelihood is tabulated.';
  }
  const fold = (s: { low: number; high: number }) => amount(s.high / s.low);
  const out: string[] = [];
  out.push(
    `With ${few.cultures} cultures, 95% of the maximum-likelihood estimates span a ${fold(few.mle)}-fold range around the true rate; with ${many.cultures} cultures a ${fold(many.mle)}-fold range.`,
  );
  const describeP0 = (d: (typeof all)[number]) =>
    Number.isFinite(d.p0.median)
      ? (d.p0.missing > 0
          ? `no estimate in ${percent(d.p0.missing, 1)} of the ${d.cultures}-culture experiments and a ${fold(d.p0)}-fold range in the rest`
          : `a ${fold(d.p0)}-fold range with ${d.cultures} cultures`) +
        ` (median × ${d.p0.median.toFixed(2)})`
      : `no estimate in any of the ${d.cultures}-culture experiments`;
  out.push(
    `The p₀ method only asks whether a plate is empty, and needs some plates of each kind: ${describeP0(few)}; ${describeP0(many)}.`,
  );
  const bias = many.mle.median;
  if (bias < 0.85 || bias > 1.18) {
    out.push(
      `Even with ${many.cultures} cultures the estimates centre on × ${bias.toFixed(2)}, not on the true rate: the methods assume no phenotypic lag and equal growth, and the settings above break that.`,
    );
  }
  out.push(
    `The variance-to-mean ratio itself is not a stable number: its median is ${amount(few.medianFano)} with ${few.cultures} cultures and ${amount(many.medianFano)} with ${many.cultures}, because more cultures give rarer jackpots a chance to appear.`,
  );
  return out.join(' ');
}

// Wiring

function togglePlay(): void {
  if (finished()) {
    clock = 0;
    playing = true;
  } else {
    playing = !playing;
  }
  verdictKey = '';
  dirty = true;
  syncChrome();
}

function restart(): void {
  reset(true);
  syncChrome();
}

function finish(): void {
  clock = end();
  playing = false;
  dirty = true;
  syncChrome();
}

function stepOnce(): void {
  playing = false;
  clock = Math.min(end(), Math.floor(clock + 1 + 1e-9));
  verdictKey = '';
  dirty = true;
  syncChrome();
}

function changeRate(direction: number): void {
  const index = RATES.indexOf(state.rate as (typeof RATES)[number]);
  state.rate = RATES[Math.min(RATES.length - 1, Math.max(0, index + direction))];
  syncChrome();
  scheduleUrl();
}

function newSeed(): void {
  state.seed = Math.floor(Math.random() * 1000000);
  state.pick = -1;
  changed();
}

function toggleSplit(): void {
  state.split = !state.split;
  controls.sync();
  changed();
}

function movePick(direction: number): void {
  pick((picked() + direction + params.cultures) % params.cultures);
}

function runStudyNow(): void {
  studySeen = true;
  startStudy();
}

playButton.addEventListener('click', togglePlay);
$('restart').addEventListener('click', restart);
finishButton.addEventListener('click', finish);
$('slower').addEventListener('click', () => changeRate(-1));
$('faster').addEventListener('click', () => changeRate(1));
splitButton.addEventListener('click', toggleSplit);
$('reseed').addEventListener('click', newSeed);
$('study-run').addEventListener('click', runStudyNow);

seedInput.addEventListener('change', () => {
  const value = Math.round(Number(seedInput.value));
  if (Number.isFinite(value)) {
    state.seed = Math.min(999999, Math.max(0, value));
    state.pick = -1;
    changed();
  }
});

studyRuns.addEventListener('change', () => {
  state.runs = Number(studyRuns.value);
  syncChrome();
  scheduleUrl();
  runStudyNow();
});

document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((button) => {
  button.addEventListener('click', () => {
    const next = cloneState(DEFAULT_STATE);
    next.rate = state.rate;
    next.runs = state.runs;
    next.seed = state.seed;
    PRESETS[button.dataset.preset!]?.(next);
    state = next;
    controls.sync();
    changed();
  });
});

$('reset').addEventListener('click', () => {
  state = cloneState(DEFAULT_STATE);
  controls.sync();
  changed();
});

const copyButton = $<HTMLButtonElement>('copy-link');
copyButton.addEventListener('click', async () => {
  const query = encodeState(state);
  const url = `${window.location.origin}${window.location.pathname}?${query}`;
  try {
    await navigator.clipboard.writeText(url);
    copyButton.textContent = 'Link copied';
  } catch {
    // Without clipboard access the link is still in the address bar.
    history.replaceState(null, '', `?${query}`);
    copyButton.textContent = 'Link is in the address bar';
  }
  window.setTimeout(() => (copyButton.textContent = 'Copy link to this setup'), 1800);
});

const shortcuts = $<HTMLDialogElement>('shortcuts');
$('shortcuts-open').addEventListener('click', () => shortcuts.showModal());

const toggleTheme = initTheme(() => {
  palette = readPalette();
  $('theme-label').textContent =
    document.documentElement.dataset.theme === 'dark' ? 'Light' : 'Dark';
  dirty = true;
  if (lanes.length > 0) studyView.redraw(palette);
});
$('theme-toggle').addEventListener('click', toggleTheme);

document.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || shortcuts.open) return;
  const target = event.target as HTMLElement;
  if (target.closest('input, select, textarea')) return;
  // A focused button already acts on Space.
  if (event.key === ' ' && target.closest('button, summary, a')) return;
  const actions: Record<string, () => void> = {
    ' ': togglePlay,
    '[': () => changeRate(-1),
    ']': () => changeRate(1),
    '.': stepOnce,
    r: restart,
    s: finish,
    n: newSeed,
    c: toggleSplit,
    j: () => pick(-1),
    ArrowLeft: () => movePick(-1),
    ArrowRight: () => movePick(1),
    m: runStudyNow,
    t: toggleTheme,
    '?': () => shortcuts.showModal(),
  };
  const action = actions[event.key.length === 1 ? event.key.toLowerCase() : event.key];
  if (!action) return;
  event.preventDefault();
  action();
});

// The settings are a rail on wide screens and a folded section on narrow ones.
const wide = window.matchMedia('(min-width: 62rem)');
const details = $<HTMLDetailsElement>('settings-details');
details.open = wide.matches;
wide.addEventListener('change', (event) => (details.open = event.matches));

reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches && playing) finish();
});

new ResizeObserver(() => {
  dirty = true;
  studyView.redraw(palette);
}).observe($('lanes'));

// The study repeats the experiment thousands of times; it waits until someone looks.
new IntersectionObserver(
  (entries, observer) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      observer.disconnect();
      if (!studySeen) runStudyNow();
    }
  },
  { rootMargin: '0px 0px -15% 0px' },
).observe($('study-grid'));

reset(true);
syncChrome();
document.fonts.ready.then(() => {
  dirty = true;
  studyView.redraw(palette);
});
lastFrame = performance.now();
requestAnimationFrame(frame);
