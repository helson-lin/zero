import type { DailyTotals } from "@t3tools/shared/usageMerge";
import type { UsageChartMetric } from "./UsageProviderChart";

export const USAGE_HEATMAP_WEEKS = 53;
export const USAGE_HEATMAP_FETCH_DAYS = 371;

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface HeatmapCell {
  readonly day: string;
  readonly value: number;
  readonly level: HeatmapLevel;
  readonly column: number;
  readonly row: number;
  readonly future: boolean;
}

export interface HeatmapMonthLabel {
  readonly column: number;
  readonly label: string;
}

export interface UsageHeatmapGrid {
  readonly cells: readonly HeatmapCell[];
  readonly months: readonly HeatmapMonthLabel[];
  readonly activeDays: number;
  readonly totalValue: number;
  readonly sinceDay: string;
  readonly untilDay: string;
}

const DAY_MS = 86_400_000;

function parseUtcDay(day: string): number {
  const [year = 0, month = 1, dayOfMonth = 1] = day
    .split("-")
    .map((part) => Number.parseInt(part, 10));
  return Date.UTC(year, month - 1, dayOfMonth);
}

function formatIsoDay(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 10);
}

function quantileLevel(value: number, sortedPositives: readonly number[]): HeatmapLevel {
  if (value <= 0 || sortedPositives.length === 0) return 0;
  if (sortedPositives.length === 1) return 5;
  const maxIndex = sortedPositives.length - 1;
  const q1 = sortedPositives[Math.floor(maxIndex * 0.2)]!;
  const q2 = sortedPositives[Math.floor(maxIndex * 0.4)]!;
  const q3 = sortedPositives[Math.floor(maxIndex * 0.6)]!;
  const q4 = sortedPositives[Math.floor(maxIndex * 0.8)]!;
  if (value <= q1) return 1;
  if (value <= q2) return 2;
  if (value <= q3) return 3;
  if (value <= q4) return 4;
  return 5;
}

export function buildUsageHeatmapGrid(input: {
  readonly untilDay: string;
  readonly daily: readonly DailyTotals[];
  readonly metric: UsageChartMetric;
  readonly locale?: string;
}): UsageHeatmapGrid {
  const untilMs = parseUtcDay(input.untilDay);
  const untilWeekday = new Date(untilMs).getUTCDay();
  const startMs = untilMs - ((USAGE_HEATMAP_WEEKS - 1) * 7 + untilWeekday) * DAY_MS;

  const valueByDay = new Map<string, number>();
  for (const entry of input.daily) {
    const value = input.metric === "tokens" ? entry.totalTokens : entry.costUsd;
    valueByDay.set(entry.day, (valueByDay.get(entry.day) ?? 0) + value);
  }

  const rawCells: Array<{
    readonly day: string;
    readonly value: number;
    readonly column: number;
    readonly row: number;
    readonly future: boolean;
    readonly utcMs: number;
  }> = [];
  const positives: number[] = [];
  let activeDays = 0;
  let totalValue = 0;

  const totalSlots = USAGE_HEATMAP_WEEKS * 7;
  for (let index = 0; index < totalSlots; index += 1) {
    const utcMs = startMs + index * DAY_MS;
    const day = formatIsoDay(utcMs);
    const future = utcMs > untilMs;
    const value = future ? 0 : (valueByDay.get(day) ?? 0);
    if (!future && value > 0) {
      positives.push(value);
      activeDays += 1;
      totalValue += value;
    }
    rawCells.push({
      day,
      value,
      column: Math.floor(index / 7),
      row: index % 7,
      future,
      utcMs,
    });
  }

  positives.sort((a, b) => a - b);

  const cells: HeatmapCell[] = rawCells.map((cell) => ({
    day: cell.day,
    value: cell.value,
    level: cell.future ? 0 : quantileLevel(cell.value, positives),
    column: cell.column,
    row: cell.row,
    future: cell.future,
  }));

  const intlLocale = input.locale === undefined || input.locale === "en" ? "en-US" : input.locale;
  const monthFormatter = new Intl.DateTimeFormat(intlLocale, {
    timeZone: "UTC",
    month: "short",
  });

  const months: HeatmapMonthLabel[] = [];
  let column1HasFirstOfMonth = false;
  for (const cell of rawCells) {
    if (cell.future || cell.column !== 1) continue;
    if (new Date(cell.utcMs).getUTCDate() === 1) {
      column1HasFirstOfMonth = true;
      break;
    }
  }

  for (const cell of rawCells) {
    if (cell.future) continue;
    const date = new Date(cell.utcMs);
    const isFirstOfMonth = date.getUTCDate() === 1;
    const isOpeningColumn = cell.column === 0 && cell.row === 0 && !column1HasFirstOfMonth;
    if (!isFirstOfMonth && !isOpeningColumn) continue;
    const previous = months.at(-1);
    if (previous !== undefined && cell.column - previous.column < 2) continue;
    months.push({
      column: cell.column,
      label: monthFormatter.format(date),
    });
  }

  return {
    cells,
    months,
    activeDays,
    totalValue,
    sinceDay: formatIsoDay(startMs),
    untilDay: input.untilDay,
  };
}
