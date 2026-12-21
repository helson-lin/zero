import { useAtomValue } from "@effect/atom-react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { memo } from "react";
import {
  CalendarClockIcon,
  ChartNoAxesColumnIcon,
  MessageSquareIcon,
  SettingsIcon,
} from "~/lib/appIcons";

import {
  useHiddenNavigationEntries,
  WEB_NAVIGATION_ENTRY_LABELS,
} from "../../hooks/useHiddenNavigationEntries";
import { shortcutLabelForCommand } from "../../keybindings";
import { cn } from "../../lib/utils";
import { useIssuesSupported, usePullRequestsSupported } from "../../state/environments";
import { hasMcpFailuresAtom } from "../../state/presentation";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { IssueGlyph } from "../issue/issuePresentation";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "../ui/sidebar";
import { SidebarHostPressureWarning } from "./SidebarHostPressureWarning";
import { SidebarUpdatePill } from "./SidebarUpdatePill";
import { SidebarWorkflowsFooterItem } from "./SidebarWorkflowsEntry";
import { useNavigateToMainApp } from "./mainAppLocation";

export interface SidebarDockRailProps {
  readonly isElectron: boolean;
  readonly attentionCount: number;
  readonly scopedProjectName: string | null;
  readonly pullRequestsScoped: boolean;
  readonly issuesScoped: boolean;
  readonly onOpenPullRequests: () => void;
  readonly onOpenIssues: () => void;
}

export const SidebarDockRail = memo(function SidebarDockRail({
  isElectron,
  attentionCount,
  scopedProjectName,
  pullRequestsScoped,
  issuesScoped,
  onOpenPullRequests,
  onOpenIssues,
}: SidebarDockRailProps) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const navigateToMainApp = useNavigateToMainApp();
  const pathname = useLocation({ select: (location) => location.pathname });
  const pullRequestsSupported = usePullRequestsSupported();
  const issuesSupported = useIssuesSupported();
  const [hiddenEntries] = useHiddenNavigationEntries();
  const hasMcpFailures = useAtomValue(hasMcpFailuresAtom);
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);

  const showPullRequests = pullRequestsSupported && !hiddenEntries.includes("pullRequests");
  const showIssues = issuesSupported && !hiddenEntries.includes("issues");
  const showAutomations = !hiddenEntries.includes("automations");
  const showUsage = !hiddenEntries.includes("usage");

  const isPullRequestsActive = pathname === "/pull-requests";
  const isIssuesActive = pathname === "/issues";
  const isWorkflowsActive = pathname === "/workflows";
  const isAutomationsActive = pathname === "/settings/scheduled-tasks";
  const isUsageActive = pathname === "/usage";
  const isSettingsActive =
    (pathname === "/settings" || pathname.startsWith("/settings/")) && !isAutomationsActive;
  const isThreadsActive =
    !isPullRequestsActive &&
    !isIssuesActive &&
    !isWorkflowsActive &&
    !isAutomationsActive &&
    !isUsageActive &&
    !isSettingsActive;

  const threadsLabel = gt`Threads`;
  const threadsTooltip =
    attentionCount > 0
      ? `${threadsLabel} · ${gt`${{ count: attentionCount }} waiting on you`}`
      : threadsLabel;
  const usageShortcutLabel = shortcutLabelForCommand(keybindings, "usage.open");
  const usageLabel = gt`Usage`;
  const usageTooltip = usageShortcutLabel ? `${usageLabel} (${usageShortcutLabel})` : usageLabel;
  const pullRequestsLabel = gt`Pull requests`;
  const issuesLabel = gt({ context: "sidebar link to the list of issues" })`Issues`;
  const automationsLabel = m(WEB_NAVIGATION_ENTRY_LABELS.automations);
  const pullRequestsTooltip =
    pullRequestsScoped && scopedProjectName
      ? `${pullRequestsLabel} · ${scopedProjectName}`
      : pullRequestsLabel;
  const issuesTooltip =
    issuesScoped && scopedProjectName ? `${issuesLabel} · ${scopedProjectName}` : issuesLabel;

  const pillClassName =
    "flex w-full shrink-0 flex-col items-center rounded-full bg-background/95 p-1 shadow-sm ring-1 ring-border/75 dark:bg-popover/90 dark:ring-white/10";

  return (
    <div
      data-slot="sidebar-dock-rail"
      className="mt-1 mb-2.5 ml-(--sidebar-dock-inset,6px) flex w-10 shrink-0 flex-col items-center"
    >
      <div data-slot="sidebar-dock-pill" className={pillClassName}>
        <SidebarMenu className="items-center">
          <SidebarMenuItem className="shrink-0">
            <SharedTooltipTrigger
              side="right"
              label={threadsTooltip}
              render={
                <SidebarMenuButton
                  size="icon"
                  className="relative"
                  isActive={isThreadsActive}
                  aria-current={isThreadsActive ? "page" : undefined}
                  aria-label={threadsLabel}
                  onClick={() => {
                    if (!isThreadsActive) void navigateToMainApp();
                  }}
                />
              }
            >
              <MessageSquareIcon aria-hidden />
              {attentionCount > 0 ? (
                <span
                  aria-hidden
                  className="pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-background ring-2 ring-background dark:bg-popover dark:ring-popover"
                >
                  <span className="flex h-full min-w-full items-center justify-center rounded-full bg-warning/20 px-1 text-3xs leading-none font-semibold text-warning-foreground tabular-nums">
                    {attentionCount > 99 ? "99+" : attentionCount}
                  </span>
                </span>
              ) : null}
            </SharedTooltipTrigger>
          </SidebarMenuItem>
          {showPullRequests ? (
            <SidebarMenuItem className="shrink-0">
              <SharedTooltipTrigger
                side="right"
                label={pullRequestsTooltip}
                render={
                  <SidebarMenuButton
                    size="icon"
                    isActive={isPullRequestsActive}
                    aria-current={isPullRequestsActive ? "page" : undefined}
                    aria-label={pullRequestsLabel}
                    onClick={onOpenPullRequests}
                  />
                }
              >
                <PullRequestGlyph.pullRequest aria-hidden />
              </SharedTooltipTrigger>
            </SidebarMenuItem>
          ) : null}
          {showIssues ? (
            <SidebarMenuItem className="shrink-0">
              <SharedTooltipTrigger
                side="right"
                label={issuesTooltip}
                render={
                  <SidebarMenuButton
                    size="icon"
                    isActive={isIssuesActive}
                    aria-current={isIssuesActive ? "page" : undefined}
                    aria-label={issuesLabel}
                    onClick={onOpenIssues}
                  />
                }
              >
                <IssueGlyph.issue aria-hidden />
              </SharedTooltipTrigger>
            </SidebarMenuItem>
          ) : null}
          <SidebarWorkflowsFooterItem tooltipSide="right" />
          {showAutomations ? (
            <SidebarMenuItem className="shrink-0">
              <SharedTooltipTrigger
                side="right"
                label={automationsLabel}
                render={
                  <SidebarMenuButton
                    size="icon"
                    isActive={isAutomationsActive}
                    aria-current={isAutomationsActive ? "page" : undefined}
                    aria-label={automationsLabel}
                    onClick={() => void navigate({ to: "/settings/scheduled-tasks" })}
                  />
                }
              >
                <CalendarClockIcon aria-hidden />
              </SharedTooltipTrigger>
            </SidebarMenuItem>
          ) : null}
        </SidebarMenu>
      </div>

      <div
        aria-hidden
        className={cn(
          "my-2 flex min-h-2 w-full flex-1 justify-center",
          isElectron && "drag-region",
        )}
      >
        <div className="h-full w-px scale-x-50 bg-sidebar-dock-divider text-muted-foreground/20 dark:text-white/15" />
      </div>

      <div data-slot="sidebar-dock-pill" className={pillClassName}>
        <SidebarMenu className="items-center">
          {showUsage ? (
            <SidebarMenuItem className="shrink-0">
              <SharedTooltipTrigger
                side="right"
                label={usageTooltip}
                render={
                  <SidebarMenuButton
                    size="icon"
                    isActive={isUsageActive}
                    aria-current={isUsageActive ? "page" : undefined}
                    aria-label={usageLabel}
                    onClick={() => void navigate({ to: "/usage" })}
                  />
                }
              >
                <ChartNoAxesColumnIcon aria-hidden />
              </SharedTooltipTrigger>
            </SidebarMenuItem>
          ) : null}
          <SidebarMenuItem className="shrink-0">
            <SharedTooltipTrigger
              side="right"
              label={<T>Settings</T>}
              render={
                <SidebarMenuButton
                  size="icon"
                  className="relative"
                  isActive={isSettingsActive}
                  aria-current={isSettingsActive ? "page" : undefined}
                  aria-label={gt`Settings`}
                  onClick={() => void navigate({ to: "/settings" })}
                />
              }
            >
              <SettingsIcon aria-hidden />
              {hasMcpFailures ? (
                <span
                  aria-hidden
                  className="absolute right-0.5 top-0.5 size-2 rounded-full bg-warning ring-2 ring-background dark:ring-popover"
                />
              ) : null}
            </SharedTooltipTrigger>
          </SidebarMenuItem>
          <SidebarHostPressureWarning layout="rail" />
          <SidebarUpdatePill layout="rail" />
        </SidebarMenu>
      </div>
    </div>
  );
});
