import { quantile, type StudySetup } from '../sim';
import type { StudyJob, StudyProgress } from '../worker/study.worker';
import { amount, int, percent } from './format';
import { fitCanvas, withAlpha, type Palette } from './theme';

/** Estimates are drawn as multiples of the true rate, from a tenth to ten times. */
const DECADES = 1;
const BINS = 48;

export interface DesignSummary {
  cultures: number;
  done: number;
  p0: MethodSummary;
  mle: MethodSummary;
  medianFano: number;
}

export interface MethodSummary {
  /** Share of experiments in which the method gave no estimate. */
  missing: number;
  median: number;
  low: number;
  high: number;
}

interface Design {
  cultures: number;
  done: number;
  p0: Float32Array;
  mle: Float32Array;
  fano: Float32Array;
  canvas: HTMLCanvasElement;
  rows: Record<string, HTMLElement>;
}

function summarise(values: Float32Array, done: number): MethodSummary {
  const usable: number[] = [];
  for (let i = 0; i < done; i++) if (Number.isFinite(values[i])) usable.push(values[i]);
  return {
    missing: done ? 1 - usable.length / done : 0,
    median: quantile(usable, 0.5),
    low: quantile(usable, 0.025),
    high: quantile(usable, 0.975),
  };
}

export class StudyView {
  private worker: Worker | null = null;
  private job = 0;
  private designs: Design[] = [];
  private total = 0;
  private palette: Palette | null = null;
  private pending = false;

  constructor(
    private readonly grid: HTMLElement,
    private readonly onProgress: (done: number, total: number, finished: boolean) => void,
  ) {}

  start(setup: StudySetup, palette: Palette): void {
    this.stop();
    this.palette = palette;
    this.total = setup.experiments * setup.designs.length;
    this.grid.textContent = '';
    this.designs = setup.designs.map((cultures) => this.build(cultures, setup.experiments));
    this.worker = new Worker(new URL('../worker/study.worker.ts', import.meta.url), {
      type: 'module',
    });
    const id = ++this.job;
    this.worker.onmessage = (event: MessageEvent<StudyProgress>) => {
      if (event.data.id !== id) return;
      const { slice, finished } = event.data;
      const design = this.designs[slice.design];
      design.p0.set(slice.p0, slice.from);
      design.mle.set(slice.mle, slice.from);
      design.fano.set(slice.fano, slice.from);
      design.done = slice.from + slice.p0.length;
      this.schedule();
      const done = this.designs.reduce((sum, d) => sum + d.done, 0);
      this.onProgress(done, this.total, finished);
      if (finished) {
        this.redraw(palette);
        this.stop();
      }
    };
    this.onProgress(0, this.total, false);
    this.worker.postMessage({ id, setup } satisfies StudyJob);
    this.redraw(palette);
  }

  stop(): void {
    this.worker?.terminate();
    this.worker = null;
  }

  summary(): DesignSummary[] {
    return this.designs.map((d) => {
      const ratios: number[] = [];
      for (let i = 0; i < d.done; i++) if (Number.isFinite(d.fano[i])) ratios.push(d.fano[i]);
      return {
        cultures: d.cultures,
        done: d.done,
        p0: summarise(d.p0, d.done),
        mle: summarise(d.mle, d.done),
        medianFano: quantile(ratios, 0.5),
      };
    });
  }

  redraw(palette: Palette): void {
    this.palette = palette;
    this.pending = false;
    const summaries = this.summary();
    this.designs.forEach((design, i) => this.draw(design, summaries[i], palette));
  }

  /** Several slices can arrive within one frame; they are drawn together. */
  private schedule(): void {
    if (this.pending || !this.palette) return;
    this.pending = true;
    requestAnimationFrame(() => {
      if (this.pending && this.palette) this.redraw(this.palette);
    });
  }

  private build(cultures: number, experiments: number): Design {
    const section = document.createElement('section');
    section.className = 'study-design';
    const title = document.createElement('h3');
    title.textContent = `${cultures} cultures per experiment`;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    const stats = document.createElement('dl');
    stats.className = 'study-stats';
    const rows: Record<string, HTMLElement> = {};
    for (const [key, name] of [
      ['p0', 'p₀ method'],
      ['mle', 'Maximum likelihood'],
      ['fano', 'Variance / mean'],
    ]) {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = name;
      const dd = document.createElement('dd');
      row.append(dt, dd);
      stats.append(row);
      rows[key] = dd;
    }
    section.append(title, canvas, stats);
    this.grid.append(section);
    return {
      cultures,
      done: 0,
      p0: new Float32Array(experiments),
      mle: new Float32Array(experiments),
      fano: new Float32Array(experiments),
      canvas,
      rows,
    };
  }

  private draw(design: Design, summary: DesignSummary, palette: Palette): void {
    const width = design.canvas.clientWidth;
    if (width === 0) return;
    const height = 210;
    const ctx = fitCanvas(design.canvas, width, height);
    ctx.clearRect(0, 0, width, height);
    ctx.font = `500 11px ${palette.fontSans}`;
    const left = 8;
    const right = width - 8;
    const xOf = (ratio: number) =>
      left + ((right - left) * (Math.log10(ratio) + DECADES)) / (2 * DECADES);
    const binOf = (ratio: number) =>
      Math.min(
        BINS - 1,
        Math.max(0, Math.floor(((Math.log10(ratio) + DECADES) / (2 * DECADES)) * BINS)),
      );

    const band = (
      values: Float32Array,
      top: number,
      bottom: number,
      colour: string,
      label: string,
      s: MethodSummary,
    ) => {
      const counts = new Array<number>(BINS).fill(0);
      for (let i = 0; i < design.done; i++) {
        if (Number.isFinite(values[i]) && values[i] > 0) counts[binOf(values[i])] += 1;
      }
      const peak = Math.max(1, ...counts);
      const barWidth = (right - left) / BINS;
      ctx.fillStyle = colour;
      counts.forEach((count, b) => {
        const h = ((bottom - top - 16) * count) / peak;
        ctx.fillRect(left + b * barWidth + 0.5, bottom - h, barWidth - 1, h);
      });
      ctx.fillStyle = palette.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(label, left, top);
      if (Number.isFinite(s.median)) {
        // The middle 95% of the estimates, with the median marked.
        const clampX = (r: number) => Math.min(right, Math.max(left, xOf(r)));
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(clampX(s.low), bottom + 5);
        ctx.lineTo(clampX(s.high), bottom + 5);
        ctx.stroke();
        ctx.fillStyle = palette.ink;
        ctx.beginPath();
        ctx.arc(clampX(s.median), bottom + 5, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    band(design.p0, 0, 78, withAlpha(palette.muted, 0.75), 'p₀ method', summary.p0);
    band(design.mle, 92, 170, palette.accent, 'maximum likelihood', summary.mle);

    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(Math.round(xOf(1)) + 0.5, 0);
    ctx.lineTo(Math.round(xOf(1)) + 0.5, 180);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = palette.muted;
    ctx.textBaseline = 'top';
    for (const tick of [0.1, 0.2, 0.5, 1, 2, 5, 10]) {
      ctx.textAlign = tick === 0.1 ? 'left' : tick === 10 ? 'right' : 'center';
      ctx.fillText(tick === 1 ? 'true rate' : `× ${tick}`, xOf(tick), 186);
    }

    const method = (s: MethodSummary) =>
      Number.isFinite(s.median)
        ? `median × ${s.median.toFixed(2)}, 95% between × ${s.low.toFixed(2)} and × ${s.high.toFixed(2)}` +
          (s.missing > 0 ? `; no estimate in ${percent(s.missing, s.missing < 0.1 ? 1 : 0)}` : '')
        : design.done > 0
          ? 'no estimate in any experiment'
          : '…';
    design.rows.p0.textContent = method(summary.p0);
    design.rows.mle.textContent = method(summary.mle);
    design.rows.fano.textContent = Number.isFinite(summary.medianFano)
      ? `median ${amount(summary.medianFano)}`
      : '…';
    design.canvas.setAttribute(
      'aria-label',
      `Estimates from ${int(design.done)} experiments of ${design.cultures} cultures, as multiples of the true mutation rate. p0 method: ${method(summary.p0)}. Maximum likelihood: ${method(summary.mle)}.`,
    );
  }
}
