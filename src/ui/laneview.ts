import type { Bin, Culture, Experiment } from '../sim';
import { amount, cells, int, plural } from './format';
import { fitCanvas, withAlpha, type Palette } from './theme';

export type LaneKind = 'spontaneous' | 'induced' | 'mixed';

export interface LaneData {
  kind: LaneKind;
  experiment: Experiment;
  /** Expected share of cultures per bin under the lane's own model; null in the split control. */
  model: number[] | null;
  /** The same for a Poisson distribution with the mean of this lane's counts. */
  poisson: number[];
  /** Counts above this are drawn as jackpots. */
  jackpot: number;
}

export interface Frame {
  /** Wild-type generations since inoculation, running past `generations` while plating. */
  clock: number;
  generations: number;
  /** Clock units the plating takes after growth has ended. */
  plating: number;
  n0: number;
  nt: number;
  lag: number;
  bins: Bin[];
  picked: number;
  split: boolean;
  /** Top of the growth chart, in cells: a power of ten above the largest clone of any lane. */
  ceiling: number;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const MAX_DOTS = 160;

/** Cheap repeatable noise for laying out colonies; nothing in the model depends on it. */
function scatter(a: number, b: number): number {
  let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export class LaneView {
  readonly root = document.createElement('section');
  readonly slot = document.createElement('div');
  private readonly title = document.createElement('h3');
  private readonly subtitle = document.createElement('p');
  private readonly headline = document.createElement('strong');
  private readonly detail = document.createElement('span');
  private readonly canvas = document.createElement('canvas');
  private readonly note = document.createElement('p');
  private plates: Array<{ x: number; y: number }> = [];
  private plateRadius = 0;
  private shown = '';

  constructor(index: number, onPick: (culture: number) => void) {
    this.root.className = 'lane';
    this.root.setAttribute('aria-labelledby', `lane-title-${index}`);
    const head = document.createElement('div');
    head.className = 'lane-head';
    const names = document.createElement('div');
    names.className = 'lane-names';
    this.title.id = `lane-title-${index}`;
    this.subtitle.className = 'lane-sub';
    this.slot.className = 'lane-slot';
    names.append(this.title, this.subtitle, this.slot);
    const result = document.createElement('p');
    result.className = 'lane-result';
    result.append(this.headline, this.detail);
    head.append(names, result);
    this.canvas.className = 'lane-canvas';
    this.canvas.setAttribute('role', 'img');
    this.note.className = 'lane-note';
    this.root.append(head, this.canvas, this.note);

    const plateAt = (event: PointerEvent | MouseEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const reach = Math.max(this.plateRadius, 9) ** 2;
      return this.plates.findIndex((p) => (p.x - x) ** 2 + (p.y - y) ** 2 <= reach);
    };
    this.canvas.addEventListener('click', (event) => {
      const hit = plateAt(event);
      if (hit >= 0) onPick(hit);
    });
    this.canvas.addEventListener('pointermove', (event) => {
      this.canvas.style.cursor = plateAt(event) >= 0 ? 'pointer' : '';
    });
  }

  setNames(title: string, subtitle: string): void {
    this.title.textContent = title;
    this.subtitle.textContent = subtitle;
  }

  draw(data: LaneData, frame: Frame, palette: Palette): void {
    const width = this.canvas.clientWidth;
    if (width === 0) return;
    const wide = width >= 700;
    const total = data.experiment.cultures.length;
    const plateRows = wide ? 0 : Math.ceil(total / Math.max(5, Math.floor(width / 34)));
    const plateHeight = wide ? 0 : Math.min(260, Math.max(90, plateRows * 34));
    const height = wide ? 264 : 190 + plateHeight + 190;
    const ctx = fitCanvas(this.canvas, width, height);
    ctx.clearRect(0, 0, width, height);
    ctx.font = `500 11px ${palette.fontSans}`;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const growth: Box = wide
      ? { x: 0, y: 0, w: Math.round(width * 0.36), h: height }
      : { x: 0, y: 0, w: width, h: 190 };
    const dishes: Box = wide
      ? { x: growth.w, y: 0, w: Math.round(width * 0.3), h: height }
      : { x: 0, y: 190, w: width, h: plateHeight };
    const chart: Box = wide
      ? { x: growth.w + dishes.w, y: 0, w: width - growth.w - dishes.w, h: height }
      : { x: 0, y: 190 + plateHeight, w: width, h: 190 };

    const done = frame.clock >= frame.generations + frame.plating;
    const progress = Math.max(0, (frame.clock - frame.generations) / frame.plating);
    const revealed = done ? total : Math.min(total, Math.floor(progress * total));
    const colour = palette[data.kind];

    this.drawGrowth(ctx, growth, data, frame, palette, colour, revealed);
    this.drawPlates(ctx, dishes, data, frame, palette, revealed);
    this.drawHistogram(ctx, chart, data, frame, palette, colour, revealed);
    this.describe(data, frame, revealed);
  }

  private drawGrowth(
    ctx: CanvasRenderingContext2D,
    box: Box,
    data: LaneData,
    frame: Frame,
    palette: Palette,
    colour: string,
    revealed: number,
  ): void {
    const strip = 30;
    const left = box.x + 36;
    const right = box.x + box.w - strip - 12;
    const top = box.y + 22;
    const bottom = box.y + box.h - 30;
    const G = frame.generations;
    const top10 = Math.log10(frame.ceiling);
    // Below one cell there is a row for "none", so a plate without colonies has a place.
    const zeroRow = bottom;
    const base = bottom - 14;
    const xOf = (g: number) => left + ((right - left) * g) / G;
    const yOf = (n: number) => base - ((base - top) * Math.log10(Math.max(1, n))) / top10;
    const now = Math.min(frame.clock, G);

    ctx.fillStyle = palette.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('resistant cells', box.x, box.y + 11);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    const stepY = top10 > 8 ? 4 : top10 > 4 ? 2 : 1;
    for (let e = 0; e <= top10 + 1e-9; e += stepY) {
      const y = Math.round(yOf(10 ** e)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      ctx.fillText(e === 0 ? '1' : `10${superscript(e)}`, left - 5, y);
    }
    ctx.fillText('0', left - 5, zeroRow);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const stepX = G > 24 ? 10 : G > 12 ? 5 : 2;
    for (let g = 0; g <= G; g += stepX) ctx.fillText(String(g), xOf(g), bottom + 6);
    ctx.textAlign = 'right';
    ctx.fillText('generation', right, bottom + 18);
    ctx.textAlign = 'center';
    ctx.fillText('plate', right + 12 + strip / 2, bottom + 6);

    if (frame.lag > 0 && frame.lag < G) {
      ctx.fillStyle = withAlpha(palette.muted, 0.13);
      ctx.fillRect(xOf(G - frame.lag), top, right - xOf(G - frame.lag), base - top);
    }

    // The whole culture: a straight line on a logarithmic axis, which leaves the top of the
    // chart long before plating. Mutants are a vanishing share of it.
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top - 1, right - left, base - top + 2);
    ctx.clip();
    ctx.strokeStyle = palette.muted;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xOf(0), base - ((base - top) * Math.log10(frame.n0)) / top10);
    ctx.lineTo(xOf(now), base - ((base - top) * Math.log10(frame.n0 * 2 ** now)) / top10);
    ctx.stroke();
    ctx.restore();
    if (frame.n0 < frame.ceiling) {
      const exit = Math.min(G, Math.log2(frame.ceiling / frame.n0));
      ctx.fillStyle = palette.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('all cells', Math.min(xOf(exit) + 6, right - 44), top + 2);
    }

    const cultures = data.experiment.bulk ? [data.experiment.bulk] : data.experiment.cultures;
    const picked = data.experiment.bulk ? 0 : frame.picked;
    const line = (clone: Culture['clones'][number]) => {
      if (clone.generation > now) return false;
      const span = G - clone.generation;
      const reached = span > 0 ? (now - clone.generation) / span : 1;
      ctx.beginPath();
      ctx.moveTo(xOf(clone.generation), yOf(1));
      ctx.lineTo(xOf(now), yOf(Math.pow(clone.size, reached)));
      ctx.stroke();
      return true;
    };
    ctx.lineWidth = 1;
    cultures.forEach((culture, i) => {
      if (i === picked) return;
      const jackpot = !data.experiment.bulk && culture.colonies > data.jackpot;
      culture.clones.forEach((clone, rank) => {
        const lead = jackpot && rank === 0 && clone.expressed;
        ctx.strokeStyle = !clone.expressed
          ? withAlpha(palette.muted, 0.35)
          : lead
            ? withAlpha(palette.accent, 0.85)
            : withAlpha(colour, 0.3);
        ctx.lineWidth = lead ? 1.5 : 1;
        line(clone);
      });
    });
    const chosen = cultures[picked];
    if (chosen) {
      chosen.clones.forEach((clone) => {
        ctx.strokeStyle = clone.expressed ? palette.ink : withAlpha(palette.ink, 0.4);
        ctx.lineWidth = 2;
        if (line(clone)) {
          ctx.fillStyle = clone.expressed ? palette.ink : palette.muted;
          ctx.beginPath();
          ctx.arc(xOf(clone.generation), yOf(1), 3, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    }

    // One mark per plate at its colony count, as the plates are counted.
    const stripX = right + 12;
    data.experiment.cultures.forEach((culture, i) => {
      if (i >= revealed) return;
      const y = culture.colonies === 0 ? zeroRow : yOf(culture.colonies);
      const x = stripX + 4 + scatter(i, 7) * (strip - 8);
      const jackpot = culture.colonies > data.jackpot;
      ctx.fillStyle = i === frame.picked ? palette.ink : jackpot ? palette.accent : colour;
      ctx.globalAlpha = i === frame.picked || jackpot ? 1 : 0.7;
      ctx.beginPath();
      ctx.arc(x, y, i === frame.picked ? 3.5 : 2.5, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(right + 6) + 0.5, top);
    ctx.lineTo(Math.round(right + 6) + 0.5, bottom + 4);
    ctx.stroke();
  }

  private drawPlates(
    ctx: CanvasRenderingContext2D,
    box: Box,
    data: LaneData,
    frame: Frame,
    palette: Palette,
    revealed: number,
  ): void {
    const cultures = data.experiment.cultures;
    const total = cultures.length;
    const padX = 10;
    const padY = 8;
    const w = box.w - 2 * padX;
    const h = box.h - 2 * padY;
    let columns = 1;
    let cell = 0;
    for (let c = 1; c <= total; c++) {
      const size = Math.min(w / c, h / Math.ceil(total / c));
      if (size > cell) {
        cell = size;
        columns = c;
      }
    }
    const rows = Math.ceil(total / columns);
    const labelled = cell >= 30;
    const radius = Math.max(3, cell / 2 - (labelled ? 7 : 1.5));
    const offsetX = box.x + padX + (w - columns * cell) / 2;
    const offsetY = box.y + padY + (h - rows * cell) / 2;
    this.plateRadius = radius;
    this.plates = [];
    const growing = frame.clock < frame.generations;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    cultures.forEach((culture, i) => {
      const cx = offsetX + (i % columns) * cell + cell / 2;
      const cy = offsetY + Math.floor(i / columns) * cell + cell / 2 - (labelled ? 5 : 0);
      this.plates.push({ x: cx, y: cy });
      const shown = i < revealed;
      const jackpot = shown && culture.colonies > data.jackpot;

      ctx.globalAlpha = growing ? 0.45 : 1;
      ctx.fillStyle = palette.agar;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      if (shown && culture.colonies > 0) {
        const dots = Math.min(culture.colonies, MAX_DOTS);
        const exposureDots = Math.round((dots * culture.fromExposure) / culture.colonies);
        if (culture.colonies > MAX_DOTS) {
          // Too many to draw one by one: the plate is shown overgrown.
          ctx.fillStyle = withAlpha(palette.accent, 0.28);
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.fill();
        }
        const dot = Math.min(radius * 0.16, Math.max(0.7, (radius * 0.55) / Math.sqrt(dots)));
        for (let k = 0; k < dots; k++) {
          const r = (radius - dot - 0.5) * Math.sqrt(scatter(i * 4099 + k, 1));
          const angle = 2 * Math.PI * scatter(i * 4099 + k, 2);
          ctx.fillStyle =
            k < exposureDots ? palette.induced : jackpot ? palette.accent : palette.spontaneous;
          ctx.beginPath();
          ctx.arc(cx + r * Math.cos(angle), cy + r * Math.sin(angle), dot, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const isPicked = i === frame.picked;
      ctx.strokeStyle = isPicked ? palette.ink : jackpot ? palette.accent : palette.line;
      ctx.lineWidth = isPicked ? 2.25 : jackpot ? 1.75 : 1;
      ctx.beginPath();
      ctx.arc(cx, cy, radius + (isPicked ? 1.5 : 0), 0, Math.PI * 2);
      ctx.stroke();

      if (labelled && shown) {
        ctx.fillStyle = jackpot ? palette.accent : isPicked ? palette.ink : palette.muted;
        ctx.font = `${jackpot || isPicked ? 700 : 500} 10px ${palette.fontSans}`;
        ctx.fillText(int(culture.colonies), cx, cy + radius + 11);
      }
    });
    ctx.font = `500 11px ${palette.fontSans}`;
  }

  private drawHistogram(
    ctx: CanvasRenderingContext2D,
    box: Box,
    data: LaneData,
    frame: Frame,
    palette: Palette,
    colour: string,
    revealed: number,
  ): void {
    const bins = frame.bins;
    const cultures = data.experiment.cultures;
    const total = cultures.length;
    const left = box.x + 34;
    const right = box.x + box.w - 6;
    const top = box.y + 22;
    const bottom = box.y + box.h - 30;
    const slot = (right - left) / bins.length;

    const plain = new Array<number>(bins.length).fill(0);
    const jackpots = new Array<number>(bins.length).fill(0);
    const whole = new Array<number>(bins.length).fill(0);
    const binOf = (count: number) => {
      const at = bins.findIndex((bin) => count <= bin.to);
      return at < 0 ? bins.length - 1 : at;
    };
    cultures.forEach((culture, i) => {
      const at = binOf(culture.colonies);
      whole[at] += 1;
      if (i >= revealed) return;
      if (culture.colonies > data.jackpot) jackpots[at] += 1;
      else plain[at] += 1;
    });
    // The scale is fixed by the finished run, so the bars do not rescale while plates come in.
    let peak = Math.max(...whole);
    // The model's curve sets the scale with the bars. The Poisson curve does not: where it
    // is wrong it is a spike several times taller than any bar, and is cut off at the top.
    for (const share of data.model ?? []) {
      if (Number.isFinite(share)) peak = Math.max(peak, share * total);
    }
    const ticks = niceStep(peak);
    const max = Math.ceil(peak / ticks) * ticks;
    const yOf = (n: number) => bottom - ((bottom - top) * n) / max;

    ctx.fillStyle = palette.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(frame.split ? 'samples' : 'cultures', box.x + 4, box.y + 11);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    for (let n = 0; n <= max; n += ticks) {
      const y = Math.round(yOf(n)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      ctx.fillText(String(n), left - 5, y);
    }

    const gap = Math.min(3, slot * 0.14);
    bins.forEach((_, b) => {
      const x = left + b * slot + gap;
      const w = slot - 2 * gap;
      const yPlain = yOf(plain[b]);
      ctx.fillStyle = colour;
      ctx.fillRect(x, yPlain, w, bottom - yPlain);
      if (jackpots[b] > 0) {
        const yJack = yOf(plain[b] + jackpots[b]);
        ctx.fillStyle = palette.accent;
        ctx.fillRect(x, yJack, w, yPlain - yJack);
      }
    });

    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top - 6, right - left, bottom - top + 12);
    ctx.clip();
    const curve = (shares: number[], dashed: boolean) => {
      ctx.strokeStyle = dashed ? palette.muted : palette.ink;
      ctx.fillStyle = dashed ? palette.muted : palette.ink;
      ctx.lineWidth = 1.5;
      ctx.setLineDash(dashed ? [4, 3] : []);
      ctx.beginPath();
      let open = false;
      shares.forEach((share, b) => {
        if (!Number.isFinite(share)) {
          open = false;
          return;
        }
        const x = left + (b + 0.5) * slot;
        const y = yOf(share * total);
        if (open) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        open = true;
      });
      ctx.stroke();
      ctx.setLineDash([]);
      if (dashed) return;
      shares.forEach((share, b) => {
        if (!Number.isFinite(share)) return;
        ctx.beginPath();
        ctx.arc(left + (b + 0.5) * slot, yOf(share * total), 2.25, 0, Math.PI * 2);
        ctx.fill();
      });
    };
    curve(data.poisson, true);
    if (data.model) curve(data.model, false);
    ctx.restore();

    const chosen = cultures[frame.picked];
    if (chosen && frame.picked < revealed) {
      const x = left + (binOf(chosen.colonies) + 0.5) * slot;
      ctx.fillStyle = palette.ink;
      ctx.beginPath();
      ctx.moveTo(x - 4, bottom + 2);
      ctx.lineTo(x + 4, bottom + 2);
      ctx.lineTo(x, bottom - 4);
      ctx.fill();
    }

    ctx.fillStyle = palette.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const every = Math.ceil(26 / slot);
    bins.forEach((bin, b) => {
      if (b > 2 && (b - 2) % every !== 0) return;
      ctx.fillText(compact(bin.to), left + (b + 0.5) * slot, bottom + 6);
    });
    ctx.textAlign = 'right';
    ctx.fillText('colonies per plate, up to', right, bottom + 18);
  }

  private describe(data: LaneData, frame: Frame, revealed: number): void {
    const cultures = data.experiment.cultures;
    const counted = cultures.slice(0, revealed).map((c) => c.colonies);
    const key = `${revealed}/${frame.picked}/${cultures.length}/${counted[revealed - 1]}/${data.jackpot}/${frame.split}`;
    if (key !== this.shown || revealed === 0) {
      this.shown = key;
      const unit = frame.split ? 'sample' : 'plate';
      if (revealed < 2) {
        this.headline.textContent = 'variance / mean …';
        this.headline.dataset.state = 'waiting';
        this.detail.textContent =
          frame.clock < frame.generations ? 'growing' : `${revealed} of ${cultures.length} counted`;
      } else {
        const mean = counted.reduce((a, b) => a + b, 0) / revealed;
        const variance = counted.reduce((a, b) => a + (b - mean) ** 2, 0) / (revealed - 1);
        const sorted = [...counted].sort((a, b) => a - b);
        const median =
          (sorted[Math.floor((revealed - 1) / 2)] + sorted[Math.ceil((revealed - 1) / 2)]) / 2;
        const empty = counted.filter((c) => c === 0).length;
        const ratio = mean > 0 ? variance / mean : NaN;
        this.headline.textContent = `variance / mean = ${amount(ratio)}`;
        this.headline.dataset.state = ratio > 2 ? 'over' : 'poisson';
        const jackpots = counted.filter((c) => c > data.jackpot).length;
        this.detail.textContent =
          `mean ${amount(mean)} · median ${Number.isInteger(median) ? int(median) : median.toFixed(1)} · ` +
          `${empty} of ${revealed} ${unit}s empty` +
          (jackpots > 0 ? ` · ${plural(jackpots, 'jackpot')}` : '') +
          (revealed < cultures.length ? ' so far' : '');
      }
    }

    const picked = cultures[frame.picked];
    const done = revealed >= cultures.length;
    let text = '';
    if (picked && done) {
      const name = `${frame.split ? 'Sample' : 'Culture'} ${frame.picked + 1}`;
      const parts: string[] = [`${name}: ${plural(picked.colonies, 'colony', 'colonies')}.`];
      const lead = picked.clones.find((clone) => clone.expressed);
      if (frame.split && data.experiment.bulk) {
        const bulk = data.experiment.bulk;
        parts.push(
          `The culture it was taken from had ${plural(bulk.resistant, 'resistant cell')} from ${plural(bulk.mutations, 'mutation')}.`,
        );
      } else if (lead && lead.plated > 0) {
        parts.push(
          `${lead.plated === picked.colonies ? 'All' : int(lead.plated)} from one mutation in generation ${lead.generation.toFixed(1)} of ${frame.generations.toFixed(1)}, when the culture had ${cells(lead.cellsThen)} cells` +
            (picked.mutations > 1
              ? `; ${plural(picked.mutations, 'mutation')} during growth in all.`
              : '.'),
        );
      } else if (picked.mutations > 0 && picked.fromGrowth === 0) {
        parts.push(
          `${plural(picked.mutations, 'mutation')} during growth, none of which left a colony.`,
        );
      } else if (picked.mutations === 0 && data.kind !== 'induced') {
        parts.push('No mutation during growth.');
      }
      if (picked.fromExposure > 0) {
        parts.push(
          `${picked.fromExposure === picked.colonies ? 'All' : int(picked.fromExposure)} induced on the plate.`,
        );
      }
      text = parts.join(' ');
    }
    if (this.note.textContent !== text) this.note.textContent = text;
    if (done) {
      const label = `${this.title.textContent}: ${this.headline.textContent}, ${this.detail.textContent}.`;
      if (this.canvas.getAttribute('aria-label') !== label) {
        this.canvas.setAttribute('aria-label', label);
      }
    }
  }
}

const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const superscript = (n: number) => [...String(n)].map((c) => SUPER[Number(c)]).join('');

function compact(n: number): string {
  if (n >= 1e6) return `${Number((n / 1e6).toPrecision(2))}M`;
  if (n >= 1e3) return `${Number((n / 1e3).toPrecision(2))}k`;
  return String(n);
}

function niceStep(max: number): number {
  for (const step of [1, 2, 5, 10, 20, 50, 100]) if (max / step <= 5) return step;
  return 100;
}
