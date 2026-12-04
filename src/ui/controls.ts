import { generations, spontaneousMean } from '../sim';
import { amount, int, percent, sci } from './format';
import { LIMITS, STOPS, paramsOf, type AppState } from './state';

interface Base {
  id: string;
  label: string;
  hint?: (state: AppState) => string;
  disabled?: (state: AppState) => boolean;
}

interface Slider extends Base {
  type: 'slider';
  /** Either explicit stops or a linear range. */
  stops?: readonly number[];
  range?: readonly [min: number, max: number, step: number];
  get: (state: AppState) => number;
  set: (state: AppState, value: number) => void;
  format: (value: number, state: AppState) => string;
}

interface Toggle extends Base {
  type: 'toggle';
  get: (state: AppState) => boolean;
  set: (state: AppState, value: boolean) => void;
}

interface Group {
  legend: string;
  fields: Array<Slider | Toggle>;
}

const mutationsPerCulture = (s: AppState) => s.mu * (s.nt - s.n0);

const GROUPS: Group[] = [
  {
    legend: 'Cultures',
    fields: [
      {
        type: 'slider',
        id: 'n0',
        label: 'Cells inoculated, N₀',
        stops: STOPS.n0,
        get: (s) => s.n0,
        set: (s, v) => (s.n0 = v),
        format: (v) => int(v),
      },
      {
        type: 'slider',
        id: 'nt',
        label: 'Cells at plating, Nₜ',
        stops: STOPS.nt,
        get: (s) => s.nt,
        set: (s, v) => (s.nt = v),
        format: (v) => sci(v),
        hint: (s) => `${generations(paramsOf(s)).toFixed(1)} generations of growth.`,
      },
      {
        type: 'slider',
        id: 'cultures',
        label: 'Parallel cultures',
        stops: STOPS.cultures,
        get: (s) => s.cultures,
        set: (s, v) => (s.cultures = v),
        format: (v) => int(v),
      },
      {
        type: 'toggle',
        id: 'split',
        label: 'Control: one culture split into samples',
        get: (s) => s.split,
        set: (s, v) => (s.split = v),
        hint: (s) =>
          s.split
            ? `One culture of ${s.cultures} times the volume is grown to the same density and divided into ${s.cultures} samples, each plated separately.`
            : '',
      },
    ],
  },
  {
    legend: 'Mutation during growth',
    fields: [
      {
        type: 'slider',
        id: 'mu',
        label: 'Mutation rate μ, per division',
        stops: STOPS.mu,
        get: (s) => s.mu,
        set: (s, v) => (s.mu = v),
        format: (v) => sci(v),
        hint: (s) => {
          const m = mutationsPerCulture(s);
          return `m = μ(Nₜ − N₀) = ${amount(m)} mutations per culture; ${percent(Math.exp(-m), m > 4 ? 1 : 0)} of cultures get none.`;
        },
      },
      {
        type: 'slider',
        id: 'fitness',
        label: 'Relative fitness of mutants',
        range: [LIMITS.fitness[0], LIMITS.fitness[1], 0.05],
        get: (s) => s.fitness,
        set: (s, v) => (s.fitness = v),
        format: (v) => v.toFixed(2),
        hint: (s) =>
          s.fitness === 1
            ? 'Before selection, mutants divide as fast as the wild type.'
            : `Before selection, mutants divide ${s.fitness < 1 ? 'more slowly' : 'faster'} than the wild type.`,
      },
      {
        type: 'slider',
        id: 'lag',
        label: 'Phenotypic lag, generations',
        range: [LIMITS.lag[0], LIMITS.lag[1], 0.5],
        get: (s) => s.lag,
        set: (s, v) => (s.lag = v),
        format: (v) => (v === 0 ? 'none' : v.toFixed(1)),
        hint: (s) =>
          s.lag === 0
            ? ''
            : `Mutations of the last ${s.lag.toFixed(1)} generations are not yet expressed: ${percent(1 - Math.pow(2, -s.lag))} of all mutations.`,
      },
    ],
  },
  {
    legend: 'Plating',
    fields: [
      {
        type: 'slider',
        id: 'plated',
        label: 'Share of the culture plated',
        stops: STOPS.plated,
        get: (s) => s.plated,
        set: (s, v) => (s.plated = v),
        format: (v) => percent(v),
        hint: (s) =>
          s.plated === 1
            ? 'Every cell reaches the plate and every resistant cell forms a colony.'
            : 'Plated share times plating efficiency: each cell has this chance of being counted.',
      },
    ],
  },
  {
    legend: 'Induction on the plate',
    fields: [
      {
        type: 'toggle',
        id: 'matched',
        label: 'Match the expected count of the lanes',
        get: (s) => s.matched,
        set: (s, v) => (s.matched = v),
      },
      {
        type: 'slider',
        id: 'induction',
        label: 'Chance per plated cell',
        stops: STOPS.induction,
        get: (s) => s.induction,
        set: (s, v) => (s.induction = v),
        format: (_v, s) => sci(paramsOf(s).induction),
        disabled: (s) => s.matched,
        hint: (s) => {
          const p = paramsOf(s);
          return `Expected colonies per plate: ${amount(p.induction * p.plated * p.nt)} if induced, ${amount(spontaneousMean(p))} if spontaneous.`;
        },
      },
    ],
  },
  {
    legend: 'Third lane',
    fields: [
      {
        type: 'slider',
        id: 'share',
        label: 'Share of mutations induced',
        range: [0, 1, 0.05],
        get: (s) => s.share,
        set: (s, v) => (s.share = v),
        format: (v) => percent(v),
        hint: (s) =>
          `Growth: ${sci(s.mu * (1 - s.share))} per division. Plate: ${sci(paramsOf(s).induction * s.share)} per cell.`,
      },
    ],
  },
];

export interface Controls {
  /** Brings every input in line with the state, after a preset or a reset. */
  sync(): void;
}

export function buildControls(
  form: HTMLFormElement,
  state: () => AppState,
  onChange: () => void,
): Controls {
  const updates: Array<() => void> = [];
  const syncAll = () => updates.forEach((update) => update());

  for (const group of GROUPS) {
    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = group.legend;
    fieldset.append(legend);

    for (const field of group.fields) {
      const row = document.createElement('div');
      row.className = field.type === 'toggle' ? 'field field-toggle' : 'field';
      const id = `set-${field.id}`;
      const label = document.createElement('label');
      label.htmlFor = id;
      label.textContent = field.label;
      const input = document.createElement('input');
      input.id = id;

      if (field.type === 'toggle') {
        input.type = 'checkbox';
        input.addEventListener('change', () => {
          field.set(state(), input.checked);
          onChange();
          syncAll();
        });
        row.append(input, label);
        updates.push(() => {
          input.checked = field.get(state());
          input.disabled = field.disabled?.(state()) ?? false;
        });
      } else {
        input.type = 'range';
        const output = document.createElement('output');
        output.htmlFor.add(id);
        const { stops, range } = field;
        if (stops) {
          input.min = '0';
          input.max = String(stops.length - 1);
          input.step = '1';
        } else if (range) {
          input.min = String(range[0]);
          input.max = String(range[1]);
          input.step = String(range[2]);
        }
        input.addEventListener('input', () => {
          const raw = Number(input.value);
          field.set(state(), stops ? stops[raw] : raw);
          onChange();
          syncAll();
        });
        row.append(label, output, input);
        updates.push(() => {
          const s = state();
          const value = field.get(s);
          input.value = String(stops ? Math.max(0, stops.indexOf(value)) : value);
          input.disabled = field.disabled?.(s) ?? false;
          output.textContent = field.format(value, s);
          input.setAttribute('aria-valuetext', output.textContent);
        });
      }

      if (field.hint) {
        const hint = document.createElement('p');
        hint.className = 'hint';
        row.append(hint);
        updates.push(() => {
          hint.textContent = field.hint!(state());
          hint.hidden = hint.textContent === '';
        });
      }
      fieldset.append(row);
    }
    form.append(fieldset);
  }

  syncAll();
  return { sync: syncAll };
}
