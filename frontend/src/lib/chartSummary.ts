/**
 * Text descriptions and data tables that stand in for a chart's visuals.
 *
 * A chart's point is the trend, which a raw list of numbers does not convey, so
 * every description leads with what the chart shows (which line runs highest,
 * how high, and when) and only then offers the numbers.
 */

export interface ChartTable {
  caption: string;
  head: string[];
  rows: (string | number)[][];
}

export interface ChartDescription {
  summary: string;
  table: ChartTable;
}

export interface SeriesSpec {
  key: string;
  label: string;
}

function fixed(value: number, digits: number): string {
  return Number.isFinite(value) ? value.toFixed(digits) : '0';
}

/**
 * Describe a multi-line time series. The table is thinned to about a dozen
 * points: a 240-hour ODE run would otherwise read out as 240 rows.
 */
export function describeLineChart(
  series: Array<Record<string, number>>,
  lines: SeriesSpec[],
  opts: {
    xKey: string;
    xLabel: string;
    caption: string;
    lead: string;
    xUnit?: string;
    digits?: number;
    tableStep?: number;
  },
): ChartDescription {
  const digits = opts.digits ?? 2;
  const unit = opts.xUnit ?? '';
  const head = [opts.xLabel, ...lines.map((l) => l.label)];

  if (series.length === 0) {
    return {
      summary: `${opts.lead} No data has been computed yet.`,
      table: { caption: opts.caption, head, rows: [] },
    };
  }

  const peaks = lines.map((line) => {
    let peak = Number.NEGATIVE_INFINITY;
    let at: string | number = series[0][opts.xKey];
    for (const row of series) {
      const value = Number(row[line.key]);
      if (Number.isFinite(value) && value > peak) {
        peak = value;
        at = row[opts.xKey];
      }
    }
    return { label: line.label, peak: Number.isFinite(peak) ? peak : 0, at };
  });

  const ranked = [...peaks].sort((a, b) => b.peak - a.peak);
  const span = `${series[series.length - 1][opts.xKey]}${unit}`;
  const phrases = ranked.map((p) => `${p.label} peaks at ${fixed(p.peak, digits)} around ${p.at}${unit}`);

  const step = opts.tableStep ?? Math.max(1, Math.ceil(series.length / 12));
  const rows: (string | number)[][] = [];
  const asRow = (row: Record<string, number>) => [
    `${row[opts.xKey]}${unit}`,
    ...lines.map((l) => fixed(Number(row[l.key] ?? 0), digits)),
  ];
  for (let i = 0; i < series.length; i += step) {
    rows.push(asRow(series[i]));
  }
  const last = series[series.length - 1];
  if (rows.length === 0 || rows[rows.length - 1][0] !== `${last[opts.xKey]}${unit}`) {
    rows.push(asRow(last));
  }

  return {
    summary: `${opts.lead} It runs from 0${unit} to ${span}. ${phrases.join('; ')}.`,
    table: { caption: opts.caption, head, rows },
  };
}

/** Describe a grouped bar chart: for each series, the category where it runs highest. */
export function describeBarChart(
  rows: Array<Record<string, string | number>>,
  categoryKey: string,
  series: SeriesSpec[],
  opts: { caption: string; lead: string; categoryLabel: string; digits?: number },
): ChartDescription {
  const digits = opts.digits ?? 2;
  const head = [opts.categoryLabel, ...series.map((s) => s.label)];

  if (rows.length === 0) {
    return {
      summary: `${opts.lead} No data has been measured yet.`,
      table: { caption: opts.caption, head, rows: [] },
    };
  }

  const phrases = series.map((s) => {
    let peak = Number.NEGATIVE_INFINITY;
    let where = String(rows[0][categoryKey]);
    for (const row of rows) {
      const value = Number(row[s.key]);
      if (Number.isFinite(value) && value > peak) {
        peak = value;
        where = String(row[categoryKey]);
      }
    }
    return `${s.label} is highest in ${where} at ${fixed(peak, digits)}`;
  });

  return {
    summary: `${opts.lead} ${phrases.join('; ')}.`,
    table: {
      caption: opts.caption,
      head,
      rows: rows.map((row) => [
        String(row[categoryKey]),
        ...series.map((s) => fixed(Number(row[s.key] ?? 0), digits)),
      ]),
    },
  };
}
