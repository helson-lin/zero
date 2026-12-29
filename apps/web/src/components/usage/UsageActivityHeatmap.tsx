import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { UsageProviderKind, UsageSummaryInput } from "@t3tools/contracts/usage";
import { formatDayShort, formatTokens, formatUsd } from "@t3tools/shared/usageFormat";
import { T, Var, useGT, useLocale, plural, part } from "gt-react";
import { useEffect, useRef, useState } from "react";

import { useUsage } from "../../state/usage";
import { cn } from "~/lib/utils";
import type { UsageChartMetric } from "./UsageProviderChart";
import { buildUsageHeatmapGrid, type HeatmapCell, type HeatmapLevel } from "./usageHeatmap.logic";

const HEATMAP_LEVEL_CLASSES: Record<HeatmapLevel, string> = {
  0: "usage-heatmap-level-0",
  1: "usage-heatmap-level-1",
  2: "usage-heatmap-level-2",
  3: "usage-heatmap-level-3",
  4: "usage-heatmap-level-4",
  5: "usage-heatmap-level-5",
};

const LEGEND_LEVELS: readonly HeatmapLevel[] = [0, 1, 2, 3, 4, 5];

interface HeatmapTooltipState {
  readonly cell: HeatmapCell;
  readonly x: number;
  readonly y: number;
}

export function UsageActivityHeatmap({
  heatmapWindow,
  selectedEnvironmentIds,
  hiddenProviders,
  metric,
}: {
  readonly heatmapWindow: UsageSummaryInput;
  readonly selectedEnvironmentIds: ReadonlySet<EnvironmentId> | null;
  readonly hiddenProviders: ReadonlySet<UsageProviderKind>;
  readonly metric: UsageChartMetric;
}) {
  const gt = useGT();
  const locale = useLocale();
  const { merged, shown, isPartial } = useUsage(
    heatmapWindow,
    selectedEnvironmentIds,
    hiddenProviders,
  );
  const daily = (shown?.merged ?? merged).daily;
  const grid = buildUsageHeatmapGrid({
    untilDay: heatmapWindow.untilDay,
    daily,
    metric,
    locale,
  });

  const surfaceRef = useRef<HTMLDivElement>(null);
  const showTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [tooltip, setTooltip] = useState<HeatmapTooltipState | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clears pending tooltip delay timers on unmount
  useEffect(() => {
    return () => {
      if (showTimerRef.current !== null) clearTimeout(showTimerRef.current);
      if (hideTimerRef.current !== null) clearTimeout(hideTimerRef.current);
    };
  }, []);

  const formatValue = (value: number) =>
    metric === "cost" ? formatUsd(value, locale) : formatTokens(value, locale);

  const cellDescription = (cell: HeatmapCell) => {
    const dayLabel = formatDayShort(cell.day, locale);
    if (cell.value <= 0) return gt`${{ day: dayLabel }} · No usage`;
    if (metric === "cost") {
      return gt`${{ day: dayLabel }} · ${{ value: formatValue(cell.value) }}`;
    }
    return gt`${{ day: dayLabel }} · ${{ value: formatValue(cell.value) }} tokens`;
  };

  const showTooltip = (cell: HeatmapCell, element: HTMLElement) => {
    if (hideTimerRef.current !== null) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (showTimerRef.current !== null) clearTimeout(showTimerRef.current);
    const computePosition = () => {
      const surface = surfaceRef.current;
      if (!surface) return null;
      const surfaceRect = surface.getBoundingClientRect();
      const cellRect = element.getBoundingClientRect();
      const rawX = cellRect.left - surfaceRect.left + surface.scrollLeft + cellRect.width / 2;
      const clampedX = Math.max(72, Math.min(surface.scrollWidth - 72, rawX));
      const y = cellRect.top - surfaceRect.top;
      return { x: clampedX, y };
    };
    const pos = computePosition();
    if (!pos) return;
    showTimerRef.current = setTimeout(() => {
      showTimerRef.current = null;
      setTooltip({ cell, x: pos.x, y: pos.y });
    }, 120);
  };

  const hideTooltip = () => {
    if (showTimerRef.current !== null) {
      clearTimeout(showTimerRef.current);
      showTimerRef.current = null;
    }
    if (hideTimerRef.current !== null) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      hideTimerRef.current = null;
      setTooltip(null);
    }, 80);
  };

  const activeDaysLabel = gt`${plural(
    { count: grid.activeDays },
    {
      one: part`${{ count: grid.activeDays }} active day`,
      other: part`${{ count: grid.activeDays }} active days`,
    },
  )}`;

  return (
    <section className="flex flex-col gap-3" aria-busy={isPartial}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 className="text-sm font-medium text-foreground">
            <T>Activity</T>
          </h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            <T>
              Past year · <Var>{activeDaysLabel}</Var>
            </T>
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-2xs text-muted-foreground">
          <span>
            <T>Less</T>
          </span>
          <div className="flex items-center gap-0.75" aria-hidden>
            {LEGEND_LEVELS.map((level) => (
              <span
                key={level}
                className={cn("size-2.5 rounded-xs", HEATMAP_LEVEL_CLASSES[level])}
              />
            ))}
          </div>
          <span>
            <T>More</T>
          </span>
        </div>
      </div>

      <div
        ref={surfaceRef}
        className="relative overflow-x-auto rounded-xl border border-border/60 bg-card/40 p-4"
        onPointerLeave={hideTooltip}
      >
        <div className="inline-flex min-w-max flex-col gap-1.5">
          <div className="grid grid-cols-53 gap-0.75 text-3xs text-muted-foreground">
            {grid.months.map((month) => (
              <span
                key={`${month.column}:${month.label}`}
                className="whitespace-nowrap"
                style={{ gridColumn: `${month.column + 1} / span 2` }}
              >
                {month.label}
              </span>
            ))}
          </div>

          <div
            className="grid grid-flow-col grid-rows-7 gap-0.75"
            role="grid"
            aria-label={gt`Daily activity heatmap for the past year`}
          >
            {grid.cells.map((cell) =>
              cell.future ? (
                <span key={cell.day} className="size-2.5 sm:size-3" aria-hidden />
              ) : (
                <button
                  key={cell.day}
                  type="button"
                  aria-label={cellDescription(cell)}
                  onPointerEnter={(event) => showTooltip(cell, event.currentTarget)}
                  onPointerLeave={hideTooltip}
                  onFocus={(event) => showTooltip(cell, event.currentTarget)}
                  onBlur={hideTooltip}
                  className={cn(
                    "size-2.5 cursor-default rounded-xs transition-transform duration-150 outline-none hover:z-10 hover:scale-125 focus-visible:z-10 focus-visible:scale-125 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:focus-visible:scale-100 sm:size-3",
                    HEATMAP_LEVEL_CLASSES[cell.level],
                  )}
                />
              ),
            )}
          </div>
        </div>

        {tooltip ? (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full rounded-md bg-popover px-2 py-1 text-2xs font-medium whitespace-nowrap text-popover-foreground shadow-md ring-1 ring-border/70"
            style={{ left: tooltip.x, top: Math.max(28, tooltip.y - 6) }}
          >
            {cellDescription(tooltip.cell)}
          </div>
        ) : null}
      </div>
    </section>
  );
}
