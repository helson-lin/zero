import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import type {
  ProviderInstanceId,
  ServerProvider,
  ServerProviderUsageWindow,
  UsageLimitSourceSnapshots,
} from "@t3tools/contracts";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import {
  cursorModelUsesAutoPool,
  type LimitPace,
  type LimitPoolWindow,
  paceOf,
  paceRemainingPercent,
  remainingPercent,
} from "@t3tools/shared/usageLimits";
import { formatDuration, limitsNotice } from "@t3tools/shared/usageLimitsCopy";
import { msg } from "gt-react";

import { m, type MessageResolver } from "../../i18n/messages";
import { formatUpcomingTimestamp } from "../../timestampFormat";
import type { UsageTone } from "./ThreadDetailsUsage";
import {
  nextPoolReset,
  poolSources,
  resolveThreadDetailsLimits,
  resolveThreadHttpQuotas,
} from "./ThreadDetailsUsage.logic";

const MAX_LIMIT_WINDOWS = 2;

const CURSOR_QUOTA_IDS = new Set(["totalPercentUsed", "autoPercentUsed", "apiPercentUsed"]);

/**
 * Grok Build reports one monthly cycle as an overall total plus model pools.
 * The compact strip shows the pool the selected model spends, once.
 */
export function composerVisibleUsageWindows<
  T extends { readonly id: string; readonly kind: string; readonly usedPercent?: number },
>(
  driver: ServerProvider["driver"] | undefined,
  windows: readonly T[],
  model: string | null = null,
): readonly T[] {
  if (windows.length <= 1) return windows;
  const cursorWindows = windows.filter((window) => CURSOR_QUOTA_IDS.has(window.id));
  if (cursorWindows.length === 0) {
    if (driver !== "cursor" || windows.some((window) => window.kind !== "monthly")) return windows;
    return [windows[0]!];
  }
  if (cursorWindows.some((window) => window.kind !== "monthly")) return windows;
  const chosen = cursorQuotaForModel(cursorWindows, model);
  if (cursorWindows.length === windows.length) return [chosen];
  let inserted = false;
  return windows.flatMap((window) => {
    if (!CURSOR_QUOTA_IDS.has(window.id)) return [window];
    if (inserted) return [];
    inserted = true;
    return [chosen];
  });
}

function cursorQuotaForModel<T extends { readonly id: string; readonly usedPercent?: number }>(
  windows: readonly T[],
  model: string | null,
): T {
  const auto = windows.find((window) => window.id === "autoPercentUsed");
  const api = windows.find((window) => window.id === "apiPercentUsed");
  const total = windows.find((window) => window.id === "totalPercentUsed");
  if (model === null || model.length === 0) return total ?? auto ?? api ?? windows[0]!;
  if (cursorModelUsesAutoPool(model)) {
    if (auto && (auto.usedPercent ?? 0) < 100) return auto;
    // A missing pool was not reported as spent. An explicit zero can fall through.
    if (auto && (auto.usedPercent ?? 0) >= 100 && api) return api;
    return total ?? auto ?? api ?? windows[0]!;
  }
  return api ?? total ?? windows[0]!;
}

function quotasBesideNativeWindows<
  T extends {
    readonly window: { readonly id: string; readonly kind: string; readonly usedPercent?: number };
  },
>(
  driver: ServerProvider["driver"] | undefined,
  monthlyAlreadyShown: boolean,
  quotas: readonly T[],
  model: string | null,
): readonly T[] {
  if (driver !== "cursor") return quotas;
  const chosen = monthlyAlreadyShown ? undefined : oneMonthlyQuota(quotas, model);
  return quotas.filter((quota) => quota.window.kind !== "monthly" || quota === chosen);
}

function oneMonthlyQuota<
  T extends {
    readonly window: { readonly id: string; readonly kind: string; readonly usedPercent?: number };
  },
>(quotas: readonly T[], model: string | null): T | undefined {
  const monthly = quotas.filter((quota) => quota.window.kind === "monthly");
  const cursor = monthly.filter((quota) => CURSOR_QUOTA_IDS.has(quota.window.id));
  if (cursor.length === 0) return monthly[0];
  const chosen = cursorQuotaForModel(
    cursor.map((quota) => quota.window),
    model,
  );
  return cursor.find((quota) => quota.window === chosen);
}

const PACE_LABEL: Record<LimitPace, string> = {
  ahead: msg("Ahead of pace"),
  on: msg("On pace"),
  under: msg("Under pace"),
};

export interface ComposerLimitWindowMetric {
  readonly key: string;
  readonly shortLabel: string;
  readonly fullLabel: string;
  readonly remainingPercent: number;
  readonly tone: UsageTone;
  readonly tooltipTitle: string;
  readonly details: readonly string[];
}

export interface ComposerCacheHitMetric {
  readonly hitPercent: number;
  readonly formattedPercent: string;
  readonly cachedInputTokens: number;
  readonly inputTokens: number;
}

function limitTone(left: number): UsageTone {
  if (left <= 10) return "error";
  if (left <= 20) return "warning";
  return null;
}

export function formatShortWindowLabel(
  kind: ServerProviderUsageWindow["kind"],
  label: string,
  windowDurationMins: number | undefined,
  resolve: MessageResolver,
): string {
  switch (kind) {
    case "session": {
      if (windowDurationMins !== undefined && windowDurationMins > 0) {
        if (windowDurationMins % 60 === 0) {
          return `${windowDurationMins / 60}h`;
        }
        if (windowDurationMins < 60) {
          return `${windowDurationMins}m`;
        }
      }
      return "5h";
    }
    case "weekly":
      return resolve(msg({ context: "compact composer weekly quota label" })`Wk`);
    case "monthly":
      return resolve(msg({ context: "compact composer monthly quota label" })`Mo`);
    default:
      return label;
  }
}

function buildInstanceMetric(
  key: string,
  window: ServerProviderUsageWindow,
  now: number,
  timestampFormat: TimestampFormat,
  resolve: MessageResolver,
  accountLabel?: string,
): ComposerLimitWindowMetric {
  const left = remainingPercent(window);
  const pace = paceOf(window, now);
  const timeLeft = paceRemainingPercent(window, now);
  const resetsAt = window.resetsAt ? Date.parse(window.resetsAt) : Number.NaN;
  const details = [
    accountLabel || null,
    pace && timeLeft !== null
      ? `${resolve(PACE_LABEL[pace])} · ${resolve(msg`${{ timeLeft }}% of the window left`)}`
      : null,
    window.resetsAt && resetsAt > now
      ? resolve(
          msg`Resets in ${{ duration: formatDuration(resetsAt - now, resolve) }} · ${{ time: formatUpcomingTimestamp(window.resetsAt, timestampFormat, now, undefined, resolve) }}`,
        )
      : null,
  ].filter((detail): detail is string => detail !== null);

  return {
    key,
    shortLabel: formatShortWindowLabel(
      window.kind,
      window.label,
      window.windowDurationMins,
      resolve,
    ),
    fullLabel: window.label,
    remainingPercent: left,
    tone: limitTone(left),
    tooltipTitle: resolve(msg`${{ label: window.label }}: ${{ left }}% left`),
    details,
  };
}

function buildPoolMetric(
  window: LimitPoolWindow,
  now: number,
  timestampFormat: TimestampFormat,
  resolve: MessageResolver,
): ComposerLimitWindowMetric {
  const left = window.remainingPercent;
  const accounts = window.members.length;
  const from = poolSources(window);
  const sourceLabels = [
    ...from.hubs,
    ...(from.signedIn ? [resolve(msg("Signed-in accounts"))] : []),
  ];
  const next = nextPoolReset(window, now);
  const resetsAt = next?.member.window.resetsAt;
  const reset =
    next && resetsAt
      ? {
          duration: formatDuration(next.at - now, resolve),
          time: formatUpcomingTimestamp(resetsAt, timestampFormat, now, undefined, resolve),
        }
      : null;
  const details = [
    window.pace ? resolve(PACE_LABEL[window.pace]) : null,
    next && reset
      ? accounts > 1
        ? resolve(
            msg`+${{ percent: next.restoresPercent }}% in ${{ duration: reset.duration }} · ${{ time: reset.time }}`,
          )
        : resolve(msg`Resets in ${{ duration: reset.duration }} · ${{ time: reset.time }}`)
      : null,
    sourceLabels.length > 0 ? resolve(msg`From ${{ sources: sourceLabels.join(", ") }}`) : null,
  ].filter((detail): detail is string => detail !== null);

  const windowDurationMins = window.members[0]?.window.windowDurationMins;
  return {
    key: `pool:${window.id}`,
    shortLabel: formatShortWindowLabel(window.kind, window.label, windowDurationMins, resolve),
    fullLabel: window.label,
    remainingPercent: left,
    tone: limitTone(left),
    tooltipTitle:
      accounts > 1
        ? resolve(
            msg`${{ label: window.label }}: ${{ left }}% left across ${{ accounts }} accounts`,
          )
        : resolve(msg`${{ label: window.label }}: ${{ left }}% left`),
    details,
  };
}

export function resolveComposerLimitWindows(input: {
  readonly providerInstanceId: ProviderInstanceId | null;
  readonly model: string | null;
  readonly providers: readonly ServerProvider[];
  readonly sources: UsageLimitSourceSnapshots;
  readonly now: number;
  readonly timestampFormat: TimestampFormat;
  readonly resolve?: MessageResolver;
}): readonly ComposerLimitWindowMetric[] {
  const resolve = input.resolve ?? m;
  const provider = input.providers.find((entry) => entry.instanceId === input.providerInstanceId);
  const resolved = resolveThreadDetailsLimits(
    input.providerInstanceId,
    input.model,
    input.providers,
    input.sources,
    input.now,
  );
  const quotas = resolveThreadHttpQuotas(input.providerInstanceId, input.sources);

  const metrics: ComposerLimitWindowMetric[] = [];
  let monthlyAlreadyShown = false;
  if (resolved?.kind === "pool") {
    const windows = composerVisibleUsageWindows(provider?.driver, resolved.windows, input.model);
    monthlyAlreadyShown = windows.some((window) => window.kind === "monthly");
    for (const window of windows) {
      metrics.push(buildPoolMetric(window, input.now, input.timestampFormat, resolve));
    }
  } else if (
    resolved &&
    !resolved.limits.needsUsageAccess &&
    limitsNotice(resolved.limits) === null
  ) {
    const windows = composerVisibleUsageWindows(
      provider?.driver,
      resolved.limits.windows,
      input.model,
    );
    monthlyAlreadyShown = windows.some((window) => window.kind === "monthly");
    for (const window of windows) {
      metrics.push(
        buildInstanceMetric(
          `instance:${window.id}`,
          window,
          input.now,
          input.timestampFormat,
          resolve,
        ),
      );
    }
  }

  for (const quota of quotasBesideNativeWindows(
    provider?.driver,
    monthlyAlreadyShown,
    quotas,
    input.model,
  )) {
    metrics.push(
      buildInstanceMetric(
        quota.key,
        quota.window,
        input.now,
        input.timestampFormat,
        resolve,
        quota.accountLabel,
      ),
    );
  }

  return metrics.slice(0, MAX_LIMIT_WINDOWS);
}

export function resolveComposerCacheHit(
  contextWindow: ContextWindowSnapshot | null,
): ComposerCacheHitMetric | null {
  if (!contextWindow) return null;
  const { inputTokens, cachedInputTokens } = contextWindow;
  if (
    inputTokens == null ||
    cachedInputTokens == null ||
    inputTokens <= 0 ||
    cachedInputTokens <= 0
  ) {
    return null;
  }
  const clampedCached = Math.min(cachedInputTokens, inputTokens);
  const hitPercent = (clampedCached / inputTokens) * 100;
  return {
    hitPercent,
    formattedPercent: `${hitPercent.toFixed(1)}%`,
    cachedInputTokens: clampedCached,
    inputTokens,
  };
}
