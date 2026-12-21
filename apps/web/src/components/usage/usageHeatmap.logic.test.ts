import { describe, expect, it } from "vite-plus/test";
import type { DailyTotals } from "@t3tools/shared/usageMerge";

import { buildUsageHeatmapGrid, USAGE_HEATMAP_WEEKS } from "./usageHeatmap.logic";

function daily(day: string, costUsd: number, totalTokens = costUsd * 1000): DailyTotals {
  return {
    day,
    costUsd,
    totalTokens,
    byProvider: new Map(),
  };
}

describe("buildUsageHeatmapGrid", () => {
  it("aligns a 53x7 Sunday-start rectangular grid and pads trailing future days", () => {
    // 2026-12-20 is a Sunday (UTC weekday 0), so the last 6 days of column 52 are future.
    const grid = buildUsageHeatmapGrid({
      untilDay: "2026-12-20",
      daily: [],
      metric: "cost",
      locale: "en",
    });

    expect(grid.cells).toHaveLength(USAGE_HEATMAP_WEEKS * 7);
    expect(grid.cells[0]?.row).toBe(0);
    expect(grid.cells[0]?.column).toBe(0);
    expect(grid.cells.filter((cell) => cell.future)).toHaveLength(6);
    expect(grid.cells.find((cell) => cell.day === "2026-12-20")).toMatchObject({
      column: 52,
      row: 0,
      future: false,
      level: 0,
    });
    expect(grid.activeDays).toBe(0);
    expect(grid.totalValue).toBe(0);
  });

  it("assigns level 5 to a single positive day", () => {
    const grid = buildUsageHeatmapGrid({
      untilDay: "2026-12-20",
      daily: [daily("2026-12-19", 4.5)],
      metric: "cost",
      locale: "en",
    });

    expect(grid.activeDays).toBe(1);
    expect(grid.totalValue).toBe(4.5);
    expect(grid.cells.find((cell) => cell.day === "2026-12-19")?.level).toBe(5);
  });

  it("uses quantile levels so one outlier spike does not flatten normal days", () => {
    const entries = [
      daily("2026-12-10", 1),
      daily("2026-12-11", 2),
      daily("2026-12-12", 3),
      daily("2026-12-13", 4),
      daily("2026-12-14", 5),
      daily("2026-12-15", 1000),
    ];

    const grid = buildUsageHeatmapGrid({
      untilDay: "2026-12-20",
      daily: entries,
      metric: "cost",
      locale: "en",
    });

    const levelOf = (day: string) => grid.cells.find((cell) => cell.day === day)?.level;
    expect(levelOf("2026-12-10")).toBe(1);
    expect(levelOf("2026-12-12")).toBe(2);
    expect(levelOf("2026-12-13")).toBe(3);
    expect(levelOf("2026-12-14")).toBe(4);
    expect(levelOf("2026-12-15")).toBe(5);
    expect(grid.activeDays).toBe(6);
  });

  it("produces non-overlapping month labels across the year", () => {
    const grid = buildUsageHeatmapGrid({
      untilDay: "2026-12-20",
      daily: [],
      metric: "tokens",
      locale: "en",
    });

    expect(grid.months.length).toBeGreaterThanOrEqual(11);
    for (let index = 1; index < grid.months.length; index += 1) {
      expect(grid.months[index]!.column - grid.months[index - 1]!.column).toBeGreaterThanOrEqual(2);
    }
  });
});
