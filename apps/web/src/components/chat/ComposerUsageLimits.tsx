import { useAtomValue } from "@effect/atom-react";
import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import { refreshUsageLimits } from "@t3tools/client-runtime/state/usage";
import {
  AuthProvidersManageScope,
  type EnvironmentId,
  type ServerProvider,
  type ServerProviderUsageWindow,
  type UsageLimitSourceSnapshots,
  type UsageLimitsReport,
} from "@t3tools/contracts";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import {
  type LimitPace,
  type LimitPoolWindow,
  paceOf,
  paceRemainingPercent,
  remainingPercent,
} from "@t3tools/shared/usageLimits";
import {
  formatDuration,
  formatResetsIn,
  resetCreditChoices,
} from "@t3tools/shared/usageLimitsCopy";
import { Link } from "@tanstack/react-router";
import { msg, part, plural, T, useGT, useMessages } from "gt-react";
import { ArrowUpRightIcon, ChevronLeftIcon, ChevronRightIcon, GaugeIcon } from "~/lib/appIcons";
import { useLayoutEffect, useState } from "react";

import { usePrimarySettings } from "../../hooks/useSettings";
import { m, type MessageResolver } from "../../i18n/messages";
import { ensureLocalApi } from "../../localApi";
import { observeResize } from "../../lib/observeResize";
import { cn } from "../../lib/utils";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { formatUpcomingTimestamp } from "../../timestampFormat";
import { providerClients } from "../settings/providerDriverMeta";
import { RedactedSensitiveText, redactedPlaceholder } from "../settings/RedactedSensitiveText";
import { Button } from "../ui/button";
import { Popover, PopoverPopup } from "../ui/popover";
import { RefreshIcon } from "../ui/refresh-icon";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { UsageAccessDialog, type UsageAccessPrompt } from "../usage/UsageAccessDialog";
import { barColor, ResetCreditDialog, useResetCredit } from "../usage/UsageLimits";
import type { ComposerBannerStackItem } from "./ComposerBannerStack";
import {
  formatCompactResetDuration,
  type PopoverAccountSummary,
  type PopoverWindowTone,
  resolveComposerUsagePopoverModel,
  resolveSummaryAccountLabel,
  resolveWindowBarPresentation,
  type WindowPaceBadge,
} from "./ComposerUsageLimits.logic";
import { nextPoolReset } from "./ThreadDetailsUsage.logic";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";

export function modelFallbackBannerItem(
  {
    fallbackModelName,
    defaultProviderName,
    defaultModelName,
    resetsAt,
    timestampFormat,
    onUseDefault,
    onDismiss,
  }: {
    readonly fallbackModelName: string;
    readonly defaultProviderName: string;
    readonly defaultModelName: string;
    readonly resetsAt: string | null;
    readonly timestampFormat: TimestampFormat;
    readonly onUseDefault: () => void;
    readonly onDismiss: () => void;
  },
  resolve: MessageResolver = m,
): ComposerBannerStackItem {
  return {
    id: "fallback-model",
    variant: "info",
    icon: <GaugeIcon />,
    title: resolve(msg`Using ${{ model: fallbackModelName }}`),
    description: resetsAt
      ? resolve(
          msg`${{ provider: defaultProviderName }} is out of usage · resets ${{
            time: formatUpcomingTimestamp(
              resetsAt,
              timestampFormat,
              Date.now(),
              undefined,
              resolve,
            ),
          }}`,
        )
      : resolve(msg`${{ provider: defaultProviderName }} is out of usage`),
    actions: (
      <Button size="xs" variant="ghost" onClick={onUseDefault}>
        {resolve(msg`Use ${{ model: defaultModelName }}`)}
      </Button>
    ),
    dismissLabel: resolve(msg("Dismiss fallback model notice")),
    onDismiss,
  };
}

function toneTextClass(tone: PopoverWindowTone): string {
  if (tone === "error") return "text-error-foreground";
  if (tone === "warning") return "text-warning-foreground";
  return "text-foreground";
}

function PaceBadge({ badge }: { readonly badge: WindowPaceBadge | null }) {
  const gt = useGT();
  if (!badge) return null;
  if (badge.kind === "exhausted") {
    return (
      <span className="shrink-0 rounded bg-error-surface px-1 py-0.5 text-3xs font-medium leading-none text-error-foreground">
        {gt({ context: "usage limit window pace badge when 0% remains" })`Exhausted`}
      </span>
    );
  }
  if (badge.kind === "critical") {
    return (
      <span className="shrink-0 rounded bg-error-surface px-1 py-0.5 text-3xs font-medium leading-none text-error-foreground">
        {gt({ context: "usage limit window pace badge when <= 10% remains" })`Low`}
      </span>
    );
  }
  if (badge.kind === "ahead") {
    return (
      <span className="shrink-0 rounded bg-warning-surface px-1 py-0.5 text-3xs font-medium leading-none text-warning-foreground">
        {gt({ context: "usage limit window pace badge when spending ahead of pace" })`Fast`}
      </span>
    );
  }
  return (
    <span className="shrink-0 text-3xs font-medium leading-none text-success-foreground/85">
      {gt({ context: "usage limit window pace badge when spending under pace" })`Plentiful`}
    </span>
  );
}

function PopoverWindowRow({
  label,
  remaining,
  timeLeft,
  pace,
  resetDuration,
  tooltipTitle,
  tooltipLines,
  fillColor,
}: {
  readonly label: string;
  readonly remaining: number;
  readonly timeLeft: number | null;
  readonly pace: LimitPace | null;
  readonly resetDuration: string | null;
  readonly tooltipTitle: string;
  readonly tooltipLines: readonly string[];
  readonly fillColor: string;
}) {
  const gt = useGT();
  const presentation = resolveWindowBarPresentation(remaining, timeLeft, pace);
  const clampedRemaining = Math.max(0, Math.min(100, remaining));

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <div
            tabIndex={0}
            aria-label={tooltipTitle}
            className="flex min-w-0 cursor-default flex-col gap-1 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          />
        }
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="min-w-0 truncate text-xs font-medium text-foreground">{label}</span>
            <PaceBadge badge={presentation.paceBadge} />
          </div>
          <span className="shrink-0 whitespace-nowrap tabular-nums">
            <span className={cn("text-xs font-semibold", toneTextClass(presentation.tone))}>
              {`${remaining}%`}
            </span>
            <span className="ms-1 text-3xs text-muted-foreground">
              {gt({ context: "compact remaining quota suffix next to percentage" })`left`}
            </span>
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="relative flex h-3 flex-1 items-center">
            <div className="relative h-[5px] w-full overflow-hidden rounded-full bg-foreground/12">
              {clampedRemaining > 0 ? (
                <div
                  className={cn(
                    "relative z-2 h-full rounded-full transition-[width] duration-200 ease-out motion-reduce:transition-none",
                    presentation.tone === "error" && "bg-error",
                    presentation.tone === "warning" && "bg-warning",
                  )}
                  style={{
                    width: `${clampedRemaining}%`,
                    ...(presentation.tone === "default" ? { backgroundColor: fillColor } : {}),
                  }}
                />
              ) : null}
              {presentation.deficitRange ? (
                <div
                  aria-hidden
                  className="absolute inset-y-0 z-1 rounded-e-full"
                  style={{
                    left: `${presentation.deficitRange.leftPercent}%`,
                    width: `${presentation.deficitRange.widthPercent}%`,
                    backgroundImage:
                      presentation.deficitRange.tone === "error"
                        ? "repeating-linear-gradient(-45deg, color-mix(in srgb, var(--error) 38%, transparent) 0 3px, color-mix(in srgb, var(--error) 14%, transparent) 3px 6px)"
                        : "repeating-linear-gradient(-45deg, color-mix(in srgb, var(--warning) 36%, transparent) 0 3px, color-mix(in srgb, var(--warning) 14%, transparent) 3px 6px)",
                  }}
                />
              ) : null}
            </div>
            {timeLeft !== null ? (
              <span
                aria-hidden
                className="absolute inset-y-0.5 z-3 w-0.5 -translate-x-1/2 rounded-full bg-foreground/85 ring-1 ring-popover"
                style={{ left: `clamp(2px, ${timeLeft}%, calc(100% - 2px))` }}
              />
            ) : null}
          </div>
          {resetDuration ? (
            <span className="min-w-12 shrink-0 text-right text-2xs whitespace-nowrap text-muted-foreground tabular-nums">
              {resetDuration}
            </span>
          ) : null}
        </div>
      </TooltipTrigger>
      <TooltipPopup side="top" sideOffset={6}>
        <div className="flex flex-col gap-0.5">
          <span className="text-foreground">{tooltipTitle}</span>
          {tooltipLines.map((line) => (
            <span key={line} className="text-muted-foreground">
              {line}
            </span>
          ))}
        </div>
      </TooltipPopup>
    </Tooltip>
  );
}

function InstanceWindowRow({
  window,
  fillColor,
  now,
}: {
  readonly window: ServerProviderUsageWindow;
  readonly fillColor: string;
  readonly now: number;
}) {
  const gt = useGT();
  const messages = useMessages();
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const remaining = remainingPercent(window);
  const timeLeft = paceRemainingPercent(window, now);
  const pace = paceOf(window, now);
  const resetDuration = formatCompactResetDuration(window, now, messages);
  const resetsIn = formatResetsIn(window, now, messages);
  const resetsAt = window.resetsAt
    ? formatUpcomingTimestamp(window.resetsAt, timestampFormat, now, undefined, messages)
    : null;

  const tooltipLines = [
    timeLeft !== null ? gt`${{ timeLeft }}% of the window left` : null,
    timeLeft !== null ? gt`The line marks even spending.` : null,
    resetsAt
      ? resetsIn
        ? gt`Resets ${{ resetsAt }} · ${{ resetsIn }}`
        : gt`Resets ${{ resetsAt }}`
      : null,
  ].filter((line): line is string => line !== null);

  return (
    <PopoverWindowRow
      label={window.label}
      remaining={remaining}
      timeLeft={timeLeft}
      pace={pace}
      resetDuration={resetDuration}
      tooltipTitle={gt`${{ label: window.label }}: ${{ remaining }}% left`}
      tooltipLines={tooltipLines}
      fillColor={fillColor}
    />
  );
}

function PoolWindowRow({
  window,
  fillColor,
  now,
}: {
  readonly window: LimitPoolWindow;
  readonly fillColor: string;
  readonly now: number;
}) {
  const gt = useGT();
  const messages = useMessages();
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const remaining = window.remainingPercent;
  const accounts = window.members.length;
  const next = nextPoolReset(window, now);
  const resetsAt = next?.member.window.resetsAt;
  const resetDuration = next ? formatCompactResetDuration(next.member.window, now, messages) : null;
  const duration = next ? formatDuration(next.at - now, messages) : null;
  const formattedResetTime = resetsAt
    ? formatUpcomingTimestamp(resetsAt, timestampFormat, now, undefined, messages)
    : null;

  const tooltipTitle =
    accounts > 1
      ? gt`${{ label: window.label }}: ${{ remaining }}% left across ${{ accounts }} accounts`
      : gt`${{ label: window.label }}: ${{ remaining }}% left`;

  const tooltipLines = [
    window.paceRemainingPercent !== null
      ? gt`${{ timeLeft: window.paceRemainingPercent }}% of the window left`
      : null,
    window.paceRemainingPercent !== null ? gt`The line marks even spending.` : null,
    next && duration && formattedResetTime
      ? accounts > 1
        ? gt`+${{ percent: next.restoresPercent }}% in ${{ duration }} · ${{ time: formattedResetTime }}`
        : gt`Resets in ${{ duration }} · ${{ time: formattedResetTime }}`
      : null,
  ].filter((line): line is string => line !== null);

  return (
    <PopoverWindowRow
      label={window.label}
      remaining={remaining}
      timeLeft={window.paceRemainingPercent}
      pace={window.pace}
      resetDuration={resetDuration}
      tooltipTitle={tooltipTitle}
      tooltipLines={tooltipLines}
      fillColor={fillColor}
    />
  );
}

function AccountSummaryRow({
  summary,
  onSelect,
}: {
  readonly summary: PopoverAccountSummary;
  readonly onSelect: () => void;
}) {
  const gt = useGT();
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-1.5 py-1 text-left text-2xs transition-colors hover:bg-foreground/6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <span className="flex min-w-0 items-center gap-1.5">
        {summary.isEmail ? (
          <span className="truncate rounded bg-foreground/6 px-1 py-0.5 font-mono text-3xs text-muted-foreground select-none blur-xs">
            {redactedPlaceholder(summary.label)}
          </span>
        ) : (
          <span className="truncate font-medium text-foreground/90">{summary.label}</span>
        )}
        {summary.plan ? (
          <span className="shrink-0 rounded bg-foreground/6 px-1 py-0.5 text-3xs font-medium text-muted-foreground">
            {summary.plan}
          </span>
        ) : null}
      </span>
      <span className="flex shrink-0 items-center gap-2 tabular-nums">
        {summary.notice !== null ? (
          <span className="text-3xs text-muted-foreground">{gt`Unavailable`}</span>
        ) : (
          summary.shortMetrics.map((metric) => (
            <span key={metric.key} className="inline-flex items-center gap-1">
              <span className="text-muted-foreground">{metric.shortLabel}</span>
              <span className={cn("font-semibold", toneTextClass(metric.tone))}>
                {`${metric.remainingPercent}%`}
              </span>
            </span>
          ))
        )}
        <ChevronRightIcon aria-hidden className="size-3 shrink-0 text-muted-foreground/60" />
      </span>
    </button>
  );
}

export function ComposerUsageLimitsPopover({
  open,
  onOpenChange,
  report,
  model: selectedModel,
  now,
  environmentId,
  providers,
  sources,
  pillsAnchorEl,
  fallbackAnchorEl,
  onRefreshNow,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly report: UsageLimitsReport | null;
  readonly model: string | null;
  readonly now: number;
  readonly environmentId: EnvironmentId;
  readonly providers: readonly ServerProvider[];
  readonly sources: UsageLimitSourceSnapshots;
  readonly pillsAnchorEl: HTMLElement | null;
  readonly fallbackAnchorEl: HTMLElement | null;
  readonly onRefreshNow: () => void;
}) {
  const gt = useGT();
  const messages = useMessages();
  const canManageProviders = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const canRefresh = useAtomValue(serverEnvironment.refreshProviders.permissionAtom(environmentId));
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    label: "Refresh usage limits",
  });
  const resetCredit = useResetCredit(environmentId);

  const [anchorState, setAnchorState] = useState<{
    readonly el: HTMLElement;
    readonly alignedToPills: boolean;
  } | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [accessPrompt, setAccessPrompt] = useState<UsageAccessPrompt | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  if (!open && selectedAccountId !== null) {
    setSelectedAccountId(null);
  }

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures whether the limit pills strip is laid out before positioning the popover
  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      if (pillsAnchorEl && pillsAnchorEl.getBoundingClientRect().width > 0) {
        setAnchorState((current) =>
          current?.el === pillsAnchorEl && current.alignedToPills
            ? current
            : { el: pillsAnchorEl, alignedToPills: true },
        );
        return;
      }
      if (fallbackAnchorEl) {
        setAnchorState((current) =>
          current?.el === fallbackAnchorEl && !current.alignedToPills
            ? current
            : { el: fallbackAnchorEl, alignedToPills: false },
        );
        return;
      }
      setAnchorState(null);
    };
    measure();
    const observed = [pillsAnchorEl, fallbackAnchorEl].filter(
      (element): element is HTMLElement => element !== null,
    );
    return observed.length > 0 ? observeResize(observed, measure) : undefined;
  }, [open, pillsAnchorEl, fallbackAnchorEl]);

  const model =
    report !== null
      ? resolveComposerUsagePopoverModel({
          report,
          model: selectedModel,
          providers,
          sources,
          now,
          resolve: messages,
        })
      : null;

  const resolvedAnchor =
    open &&
    anchorState !== null &&
    (anchorState.el === pillsAnchorEl || anchorState.el === fallbackAnchorEl)
      ? anchorState
      : null;

  const isVisible = open && report !== null && model !== null && resolvedAnchor !== null;

  const drilledAccount =
    model?.kind === "multi" && selectedAccountId !== null
      ? (report?.accounts.find((entry) => entry.id === selectedAccountId) ?? null)
      : null;

  const handleRefresh = async () => {
    if (refreshing || !canRefresh) return;
    setRefreshing(true);
    await refreshUsageLimits(
      environmentId,
      () =>
        refreshProviders({
          environmentId,
          input: { limitsOnly: true, fresh: true },
        }),
      false,
    ).then(
      () => {
        onRefreshNow();
      },
      () => undefined,
    );
    setRefreshing(false);
  };

  let headerDriver: ServerProvider["driver"] | null = null;
  let headerTitle = gt`Usage limits`;
  let headerAccentColor: string | undefined;
  let headerPlan: string | undefined;
  let headerIsEmail = false;

  if (model?.kind === "single") {
    headerDriver = model.account.driver;
    headerTitle = model.label;
    headerAccentColor = model.account.accentColor;
    headerPlan = model.account.plan;
    headerIsEmail = model.isEmail;
  } else if (drilledAccount !== null) {
    headerDriver = drilledAccount.driver;
    headerTitle =
      providerClients.get(drilledAccount.driver)?.label ?? String(drilledAccount.driver);
    headerAccentColor = drilledAccount.accentColor;
    headerPlan = drilledAccount.plan;
  } else if (model?.kind === "multi" && report !== null && report.accounts.length > 0) {
    const first = report.accounts[0]!;
    const sameDriver = report.accounts.every((entry) => entry.driver === first.driver);
    headerDriver = first.driver;
    headerTitle = sameDriver
      ? (providerClients.get(first.driver)?.label ?? String(first.driver))
      : gt`Usage limits`;
    headerAccentColor = report.accounts.find((entry) => entry.accentColor)?.accentColor;
    headerPlan = gt`${plural(
      { count: report.accounts.length },
      {
        one: part`${{ count: report.accounts.length }} account`,
        other: part`${{ count: report.accounts.length }} accounts`,
      },
    )}`;
  }

  const activeAccount =
    model?.kind === "single" ? model.account : drilledAccount !== null ? drilledAccount : null;
  const activeAccountNotice =
    model?.kind === "single"
      ? model.notice
      : drilledAccount !== null
        ? ((model?.kind === "multi"
            ? model.accountSummaries.find((summary) => summary.id === drilledAccount.id)?.notice
            : null) ?? null)
        : null;
  const drilledLabel = drilledAccount !== null ? resolveSummaryAccountLabel(drilledAccount) : null;

  const resetCreditInput =
    activeAccount !== null
      ? (activeAccount.resetCreditInput ??
        (activeAccount.instanceId ? { instanceId: activeAccount.instanceId } : undefined))
      : undefined;
  const creditChoices =
    activeAccount !== null &&
    resetCreditInput !== undefined &&
    activeAccount.limits.resetCredits !== undefined &&
    (activeAccount.limits.resetCredits.availableCount > 0 || resetCredit.status !== null)
      ? resetCreditChoices(activeAccount.limits.resetCredits, resetCreditInput, now, true, messages)
      : [];
  const anyActiveWindowExhausted =
    activeAccount?.limits.windows.some((window) => remainingPercent(window) === 0) ?? false;
  const externalUsage = activeAccount?.limits.externalUsage;
  const needsAccess = Boolean(
    activeAccount?.limits.needsUsageAccess && activeAccount.instanceId && canManageProviders,
  );
  const showPoolCreditFooter =
    activeAccount === null &&
    model?.kind === "multi" &&
    model.totalResetCredits > 0 &&
    model.firstCreditAccountId !== null;
  const hasFooter =
    creditChoices.length > 0 ||
    resetCredit.status !== null ||
    externalUsage !== undefined ||
    needsAccess ||
    showPoolCreditFooter;

  return (
    <>
      <Popover
        open={isVisible}
        onOpenChange={(nextOpen, eventDetails) => {
          if (
            !nextOpen &&
            eventDetails.reason === "outside-press" &&
            eventDetails.event.target instanceof Element &&
            eventDetails.event.target.closest("[data-usage-limits-trigger]") !== null
          ) {
            eventDetails.cancel();
            return;
          }
          onOpenChange(nextOpen);
        }}
      >
        <PopoverPopup
          anchor={resolvedAnchor?.el}
          side="top"
          align={resolvedAnchor?.alignedToPills ? "center" : "end"}
          sideOffset={8}
          padding="none"
        >
          {isVisible && model !== null && report !== null ? (
            <div className="flex w-[18.25rem] max-w-[calc(100vw-2rem)] flex-col">
              <div className="flex items-center justify-between gap-2 border-b border-border/60 px-2.5 py-1.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  {headerDriver !== null ? (
                    <ProviderInstanceIcon
                      driverKind={headerDriver}
                      displayName={headerTitle}
                      accentColor={headerAccentColor}
                      size="compact"
                      indicatorBackground="var(--popover)"
                    />
                  ) : (
                    <GaugeIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                  )}
                  {headerIsEmail ? (
                    <RedactedSensitiveText
                      key={headerTitle}
                      value={headerTitle}
                      ariaLabel={gt`Toggle account label visibility`}
                      revealTooltip={gt`Click to reveal account`}
                      hideTooltip={gt`Click to hide account`}
                      className="min-w-0 truncate font-sans text-xs font-semibold text-foreground"
                    />
                  ) : (
                    <span className="min-w-0 truncate text-xs font-semibold text-foreground">
                      {headerTitle}
                    </span>
                  )}
                  {headerPlan ? (
                    <span className="shrink-0 rounded bg-foreground/6 px-1.5 py-0.5 text-3xs font-medium whitespace-nowrap text-muted-foreground">
                      {headerPlan}
                    </span>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  <Button
                    size="icon-micro"
                    variant="ghost-muted"
                    aria-label={gt`Refresh usage limits`}
                    aria-busy={refreshing}
                    disabled={refreshing || !canRefresh}
                    onClick={() => void handleRefresh()}
                  >
                    <RefreshIcon refreshing={refreshing} />
                  </Button>
                  <Button
                    size="micro"
                    variant="ghost-muted"
                    render={<Link to="/usage" />}
                    onClick={() => onOpenChange(false)}
                  >
                    <span>{gt({ context: "compact link to full usage page" })`Usage`}</span>
                    <ArrowUpRightIcon aria-hidden />
                  </Button>
                </div>
              </div>

              {drilledAccount !== null && drilledLabel !== null ? (
                <div className="flex items-center gap-1.5 px-2.5 pt-1.5 text-2xs text-muted-foreground">
                  <Button
                    size="micro"
                    variant="ghost-muted"
                    onClick={() => setSelectedAccountId(null)}
                  >
                    <ChevronLeftIcon aria-hidden />
                    <span>{gt`All accounts`}</span>
                  </Button>
                  <span aria-hidden className="text-muted-foreground/50">
                    /
                  </span>
                  {drilledLabel.includes("@") ? (
                    <RedactedSensitiveText
                      key={drilledLabel}
                      value={drilledLabel}
                      ariaLabel={gt`Toggle account label visibility`}
                      revealTooltip={gt`Click to reveal account`}
                      hideTooltip={gt`Click to hide account`}
                      className="min-w-0 truncate rounded bg-foreground/6 px-1 py-0.5 text-3xs"
                    />
                  ) : (
                    <span className="min-w-0 truncate font-medium text-foreground/85">
                      {drilledLabel}
                    </span>
                  )}
                </div>
              ) : null}

              <div className="flex flex-col gap-2.5 px-2.5 py-2.5">
                {activeAccount !== null ? (
                  activeAccountNotice !== null ? (
                    <span className="text-xs leading-relaxed text-muted-foreground">
                      {activeAccountNotice}
                    </span>
                  ) : (
                    activeAccount.limits.windows.map((window) => (
                      <InstanceWindowRow
                        key={window.id}
                        window={window}
                        fillColor={
                          normalizeProviderAccentColor(activeAccount.accentColor) ??
                          barColor(activeAccount.driver)
                        }
                        now={now}
                      />
                    ))
                  )
                ) : model.kind === "multi" ? (
                  <>
                    {model.pooledWindows.map((entry) => (
                      <PoolWindowRow
                        key={entry.key}
                        window={entry.window}
                        fillColor={
                          normalizeProviderAccentColor(entry.accentColor) ?? barColor(entry.driver)
                        }
                        now={now}
                      />
                    ))}
                    <div
                      className={cn(
                        "flex max-h-36 flex-col gap-0.5 overflow-y-auto",
                        model.pooledWindows.length > 0 && "border-t border-border/60 pt-2",
                      )}
                    >
                      {model.accountSummaries.map((summary) => (
                        <AccountSummaryRow
                          key={summary.id}
                          summary={summary}
                          onSelect={() => setSelectedAccountId(summary.id)}
                        />
                      ))}
                    </div>
                  </>
                ) : null}

                {report.notices.map((notice) => (
                  <span key={notice} className="text-2xs leading-relaxed text-muted-foreground">
                    {notice}
                  </span>
                ))}
                {model.kind === "empty" && report.notices.length === 0 ? (
                  <span className="text-xs leading-relaxed text-muted-foreground">
                    {gt`Usage limits are unavailable for this provider`}
                  </span>
                ) : null}
              </div>

              {hasFooter ? (
                <div className="flex flex-col gap-1.5 border-t border-border/60 bg-foreground/3 px-2.5 py-1.5 text-2xs text-muted-foreground">
                  {creditChoices.map((choice) => (
                    <div key={choice.key} className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate tabular-nums">{choice.summary}</span>
                      {choice.availableCount > 0 ? (
                        <Button
                          size="micro"
                          variant={anyActiveWindowExhausted ? "default" : "outline"}
                          disabled={resetCredit.busy || !resetCredit.canManageProviders}
                          onClick={() => {
                            resetCredit.confirm(choice);
                            onOpenChange(false);
                          }}
                        >
                          {resetCredit.busy ? gt`Using…` : choice.actionLabel}
                        </Button>
                      ) : null}
                    </div>
                  ))}
                  {resetCredit.status ? (
                    <span className="text-foreground">{resetCredit.status}</span>
                  ) : null}
                  {showPoolCreditFooter && model?.kind === "multi" ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate tabular-nums">
                        {gt`${plural(
                          { count: model.totalResetCredits },
                          {
                            one: part`${{ count: model.totalResetCredits }} reset credit available`,
                            other: part`${{ count: model.totalResetCredits }} reset credits available`,
                          },
                        )}`}
                      </span>
                      <Button
                        size="micro"
                        variant="outline"
                        onClick={() => setSelectedAccountId(model.firstCreditAccountId)}
                      >
                        {gt({ context: "button opening multi-account reset credit detail" })`View`}
                      </Button>
                    </div>
                  ) : null}
                  {externalUsage ? (
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        size="micro"
                        variant="outline"
                        onClick={() => void ensureLocalApi().shell.openExternal(externalUsage.url)}
                      >
                        <span>
                          <T>Manage usage</T>
                        </span>
                        <ArrowUpRightIcon aria-hidden />
                      </Button>
                    </div>
                  ) : null}
                  {needsAccess && activeAccount?.instanceId ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate">{gt`Usage access required`}</span>
                      <Button
                        size="micro"
                        variant="default"
                        onClick={() => {
                          setAccessPrompt({
                            environmentId,
                            environmentLabel: "",
                            instanceId: activeAccount.instanceId!,
                            driver: activeAccount.driver,
                          });
                          onOpenChange(false);
                        }}
                      >
                        {gt({ context: "allow reading an agent's usage limits" })`Set up`}
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </PopoverPopup>
      </Popover>

      <ResetCreditDialog
        open={resetCredit.confirming}
        onOpenChange={resetCredit.setConfirming}
        choice={resetCredit.choice}
        onConfirm={() => void resetCredit.redeem()}
        disabled={!resetCredit.canManageProviders}
      />

      {accessPrompt !== null ? (
        <UsageAccessDialog
          prompts={[accessPrompt]}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setAccessPrompt(null);
          }}
        />
      ) : null}
    </>
  );
}
