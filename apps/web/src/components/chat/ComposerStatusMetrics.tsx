import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import type {
  EnvironmentId,
  ProviderInstanceId,
  ServerProvider,
  ThreadId,
  UsageLimitSourceSnapshots,
} from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { useGT, useLocale, useMessages } from "gt-react";
import { Fragment, useState } from "react";

import { useNowMinute } from "../../hooks/useNowMinute";
import { usePrimarySettings } from "../../hooks/useSettings";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { formatContextWindowTokens } from "../../lib/contextWindow";
import { cn } from "../../lib/utils";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  resolveComposerCacheHit,
  resolveComposerLimitWindows,
  type ComposerLimitWindowMetric,
} from "./ComposerStatusMetrics.logic";
import { ThreadContextDetailsDialog } from "./ThreadDetailsContext";
import { buildContextMeterModel, type ContextMeterTone } from "./ThreadDetailsContext.logic";
import type { UsageTone } from "./ThreadDetailsUsage";

function toneTextClass(tone: UsageTone | ContextMeterTone): string | null {
  if (tone === "error") return "text-error-foreground";
  if (tone === "warning") return "text-warning-foreground";
  return null;
}

function ContextRing({ share, tone }: { readonly share: number; readonly tone: ContextMeterTone }) {
  const radius = 5.5;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, share));

  return (
    <svg
      aria-hidden="true"
      className={cn("size-4 shrink-0 -rotate-90", toneTextClass(tone) ?? "text-primary")}
      fill="none"
      viewBox="0 0 16 16"
    >
      <circle className="stroke-muted-foreground/25" cx="8" cy="8" r={radius} strokeWidth="2" />
      {clamped > 0 ? (
        <circle
          className="stroke-current"
          cx="8"
          cy="8"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped)}
          strokeLinecap="round"
          strokeWidth="2"
        />
      ) : null}
    </svg>
  );
}

function LimitWindowPill({
  metric,
  usageLimitsOpen = false,
  onOpenUsageLimits,
}: {
  readonly metric: ComposerLimitWindowMetric;
  readonly usageLimitsOpen?: boolean | undefined;
  readonly onOpenUsageLimits?: (() => void) | undefined;
}) {
  const gt = useGT();
  const triggerClassName = cn(
    "inline-flex h-5.5 cursor-pointer items-center gap-1 rounded-full px-1.5 whitespace-nowrap outline-none transition-[background-color,color,box-shadow] duration-150 hover:bg-background/90 hover:shadow-2xs focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring dark:hover:bg-white/8",
    usageLimitsOpen && "bg-primary/10 text-foreground dark:bg-primary/16",
    toneTextClass(metric.tone),
  );
  const content = (
    <>
      <span className="text-muted-foreground">{metric.shortLabel}</span>
      <span className={cn("font-medium", toneTextClass(metric.tone) ?? "text-foreground/85")}>
        {`${metric.remainingPercent}%`}
      </span>
    </>
  );

  return (
    <Tooltip disabled={usageLimitsOpen}>
      <TooltipTrigger
        render={
          onOpenUsageLimits ? (
            <button
              type="button"
              data-usage-limits-trigger="true"
              aria-expanded={usageLimitsOpen}
              aria-label={metric.tooltipTitle}
              className={triggerClassName}
              onClick={onOpenUsageLimits}
            >
              {content}
            </button>
          ) : (
            <Link to="/usage" aria-label={metric.tooltipTitle} className={triggerClassName}>
              {content}
            </Link>
          )
        }
      />
      <TooltipPopup side="top" sideOffset={8}>
        <div className="flex flex-col gap-0.5">
          <span className="text-foreground">{metric.tooltipTitle}</span>
          {metric.details.map((detail) => (
            <span key={detail} className="text-muted-foreground">
              {detail}
            </span>
          ))}
          <span className="text-muted-foreground">
            {usageLimitsOpen ? gt`Close usage limits` : gt`Open usage limits`}
          </span>
        </div>
      </TooltipPopup>
    </Tooltip>
  );
}

export interface ComposerStatusMetricsProps {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId | null;
  readonly isServerThread: boolean;
  readonly providerInstanceId: ProviderInstanceId | null;
  readonly model: string | null;
  readonly providers: readonly ServerProvider[];
  readonly sources: UsageLimitSourceSnapshots;
  readonly contextWindow: ContextWindowSnapshot | null;
  readonly canCompactContext: boolean;
  readonly compactDisabled: boolean;
  readonly onCompactContext: () => void;
  readonly usageLimitsOpen?: boolean | undefined;
  readonly onOpenUsageLimits?: (() => void) | undefined;
  readonly onLimitPillsRef?: ((element: HTMLElement | null) => void) | undefined;
  readonly className?: string | undefined;
}

/** Compact inline exact-metrics strip inside the composer footer. */
export function ComposerStatusMetrics({
  environmentId,
  threadId,
  isServerThread,
  providerInstanceId,
  model,
  providers,
  sources,
  contextWindow,
  canCompactContext,
  compactDisabled,
  onCompactContext,
  usageLimitsOpen = false,
  onOpenUsageLimits,
  onLimitPillsRef,
  className,
}: ComposerStatusMetricsProps) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const formattingLocale = useFormattingLocale();
  const nowMinute = useNowMinute();
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const now = Date.parse(`${nowMinute}:00Z`);
  const limits = resolveComposerLimitWindows({
    providerInstanceId,
    model,
    providers,
    sources,
    now,
    timestampFormat,
    resolve: m,
  });
  const cacheHit = resolveComposerCacheHit(contextWindow);
  const contextModel = contextWindow
    ? buildContextMeterModel({ usage: contextWindow, breakdown: null })
    : null;

  if (limits.length === 0 && cacheHit === null && contextModel === null) {
    return null;
  }

  const roundedContextPercent =
    contextModel && contextModel.usedPercentage !== null
      ? Math.round(contextModel.usedPercentage)
      : null;
  const usedFormatted = contextModel
    ? formatContextWindowTokens(contextModel.usedTokens, formattingLocale)
    : null;
  const maxFormatted =
    contextModel && contextModel.maxTokens !== null
      ? formatContextWindowTokens(contextModel.maxTokens, formattingLocale)
      : null;
  const contextShare =
    contextModel && contextModel.usedPercentage !== null ? contextModel.usedPercentage / 100 : 0;

  return (
    <>
      <div
        data-composer-status-metrics="true"
        className={cn(
          "hidden h-7 shrink-0 items-center gap-0.5 rounded-full border border-border/55 bg-background/85 px-1 text-xs text-muted-foreground shadow-2xs tabular-nums transition-[border-color,background-color] duration-150 hover:border-border dark:border-white/8 dark:bg-white/4 dark:hover:border-white/14 @sm/composer-surface:inline-flex",
          usageLimitsOpen && "border-primary/30 dark:border-primary/35",
          className,
        )}
      >
        {limits.length > 0 ? (
          <span
            ref={onLimitPillsRef}
            className="hidden items-center gap-0.5 @md/composer-surface:inline-flex"
          >
            {limits.map((metric, index) => (
              <Fragment key={metric.key}>
                {index > 0 ? (
                  <span aria-hidden className="text-muted-foreground/40 select-none">
                    ·
                  </span>
                ) : null}
                <LimitWindowPill
                  metric={metric}
                  usageLimitsOpen={usageLimitsOpen}
                  onOpenUsageLimits={onOpenUsageLimits}
                />
              </Fragment>
            ))}
            {contextModel !== null ? (
              <span aria-hidden className="text-muted-foreground/40 select-none">
                ·
              </span>
            ) : cacheHit !== null ? (
              <span
                aria-hidden
                className="hidden text-muted-foreground/40 select-none @lg/composer-surface:inline"
              >
                ·
              </span>
            ) : null}
          </span>
        ) : null}

        {cacheHit !== null ? (
          <span className="hidden items-center gap-0.5 @lg/composer-surface:inline-flex">
            <Tooltip>
              <TooltipTrigger
                render={
                  <span
                    tabIndex={0}
                    aria-label={gt`Cache hit rate: ${{ percent: cacheHit.formattedPercent }}`}
                    className="inline-flex h-6 cursor-default items-center gap-1 rounded-full px-1.5 whitespace-nowrap outline-none transition-all hover:bg-background/80 hover:shadow-2xs focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring dark:hover:bg-muted/70"
                  >
                    <span className="text-muted-foreground">
                      {gt({ context: "compact composer prompt cache hit label" })`Cache`}
                    </span>
                    <span className="font-medium text-foreground/85">
                      {cacheHit.formattedPercent}
                    </span>
                  </span>
                }
              />
              <TooltipPopup side="top" sideOffset={8}>
                <div className="flex flex-col gap-0.5">
                  <span className="text-foreground">
                    {gt`Cache hit: ${{ percent: cacheHit.formattedPercent }}`}
                  </span>
                  <span className="text-muted-foreground">
                    {gt`${{ cached: cacheHit.cachedInputTokens.toLocaleString(locale) }} / ${{ input: cacheHit.inputTokens.toLocaleString(locale) }} input tokens`}
                  </span>
                </div>
              </TooltipPopup>
            </Tooltip>
            {contextModel !== null ? (
              <span aria-hidden className="text-muted-foreground/40 select-none">
                ·
              </span>
            ) : null}
          </span>
        ) : null}

        {contextModel !== null ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label={
                    roundedContextPercent !== null
                      ? gt`Context: ${{ percent: roundedContextPercent }}% used`
                      : gt`Context: ${{ tokens: usedFormatted ?? "" }} tokens used`
                  }
                  className="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-full px-1.5 whitespace-nowrap outline-none transition-all hover:bg-background/80 hover:shadow-2xs focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring dark:hover:bg-muted/70"
                  onClick={() => setDetailsOpen(true)}
                >
                  <ContextRing share={contextShare} tone={contextModel.tone} />
                  <span
                    className={cn(
                      "font-medium",
                      toneTextClass(contextModel.tone) ?? "text-foreground/85",
                    )}
                  >
                    {roundedContextPercent !== null ? `${roundedContextPercent}%` : usedFormatted}
                  </span>
                </button>
              }
            />
            <TooltipPopup side="top" sideOffset={8}>
              <div className="flex flex-col gap-0.5">
                <span className="text-foreground">
                  {roundedContextPercent !== null
                    ? gt`Context: ${{ percent: roundedContextPercent }}% used`
                    : gt`Context: ${{ tokens: usedFormatted ?? "" }} tokens used`}
                </span>
                <span className="text-muted-foreground">
                  {maxFormatted !== null ? `${usedFormatted} / ${maxFormatted}` : usedFormatted}
                </span>
                <span className="text-muted-foreground">{gt`Click for context details`}</span>
              </div>
            </TooltipPopup>
          </Tooltip>
        ) : null}
      </div>

      {detailsOpen && contextWindow !== null ? (
        <ThreadContextDetailsDialog
          open={detailsOpen}
          onOpenChange={setDetailsOpen}
          environmentId={environmentId}
          threadId={threadId}
          isServerThread={isServerThread}
          usage={contextWindow}
          canCompact={canCompactContext}
          compactDisabled={compactDisabled}
          onCompact={onCompactContext}
        />
      ) : null}
    </>
  );
}
