const SUPERSCRIPT: Record<string, string> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

/** 2000 -> "2,000". */
export function int(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

/** 3.2e-8 -> "3.2 × 10⁻⁸"; a mantissa of exactly one is left out. */
export function sci(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '–';
  if (value === 0) return '0';
  let exponent = Math.floor(Math.log10(Math.abs(value)));
  let mantissa = Number((value / Math.pow(10, exponent)).toPrecision(digits));
  if (Math.abs(mantissa) >= 10) {
    mantissa /= 10;
    exponent += 1;
  }
  const power = [...String(exponent)].map((c) => SUPERSCRIPT[c]).join('');
  return mantissa === 1 ? `10${power}` : `${mantissa} × 10${power}`;
}

/** A number of cells: written out while short, as a power of ten beyond. */
export function cells(value: number): string {
  return value < 100000 ? int(value) : sci(value, 2);
}

/** A mean or a ratio, with digits that suit its size. */
export function amount(value: number): string {
  if (!Number.isFinite(value)) return '–';
  const size = Math.abs(value);
  if (size >= 100000) return sci(value, 2);
  if (size >= 100) return int(value);
  if (size >= 10) return value.toFixed(1);
  return value.toFixed(2);
}

/** A multiple of the true value: "× 0.87". */
export function times(ratio: number): string {
  if (!Number.isFinite(ratio)) return '–';
  return `× ${ratio >= 100 ? int(ratio) : ratio >= 10 ? ratio.toFixed(1) : ratio.toFixed(2)}`;
}

export function percent(share: number, digits = 0): string {
  return `${(share * 100).toFixed(digits)}%`;
}

/** "a, b and c". */
export function list(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${int(count)} ${count === 1 ? one : many}`;
}
