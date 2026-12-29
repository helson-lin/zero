import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useLocation, useNavigate } from "@tanstack/react-router";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { T, useGT } from "gt-react";
import { WorkflowIcon } from "~/lib/appIcons";

import { serverEnvironment } from "../../state/server";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarMenuButton, SidebarMenuItem, useSidebar } from "../ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useWorkflowEnvironmentIds } from "../workflows/useWorkflowEnvironmentIds";

type WorkflowBadgeStatus =
  | { readonly kind: "waiting"; readonly count: number; readonly label: string }
  | { readonly kind: "paused"; readonly count: number; readonly label: string }
  | { readonly kind: "running"; readonly count: number; readonly label: string };

function useWorkflowBadgeStatus(
  environmentIds: ReadonlyArray<EnvironmentId>,
): WorkflowBadgeStatus | null {
  const gt = useGT();
  const sortedIdsKey = JSON.stringify([...environmentIds].toSorted());
  const live = useAtomValue(serverEnvironment.workflowsLiveAcross(sortedIdsKey));

  let waitingCount = 0;
  let pausedCount = 0;
  let runningCount = 0;
  for (const entry of live) {
    const snapshot = Option.getOrNull(AsyncResult.value(entry.result));
    if (snapshot === null) continue;
    waitingCount += snapshot.questions.length;
    for (const run of snapshot.runs) {
      if (run.status === "paused") pausedCount += 1;
      else if (run.status === "running" && run.endedAt === null) runningCount += 1;
    }
  }

  if (waitingCount > 0) {
    return {
      kind: "waiting",
      count: waitingCount,
      label: gt`${{ count: waitingCount }} waiting on you`,
    };
  }
  if (pausedCount > 0) {
    return {
      kind: "paused",
      count: pausedCount,
      label: `${gt({ context: "a workflow run is paused" })`Paused`} (${pausedCount})`,
    };
  }
  if (runningCount > 0) {
    return {
      kind: "running",
      count: runningCount,
      label: gt`${{ count: runningCount }} running`,
    };
  }
  return null;
}

export function SidebarWorkflowsMenuItem() {
  const workflowEnvironmentIds = useWorkflowEnvironmentIds();
  if (workflowEnvironmentIds.length === 0) return null;
  return <SidebarWorkflowsMenuItemContent environmentIds={workflowEnvironmentIds} />;
}

export function SidebarWorkflowsFooterItem({
  tooltipSide = "top",
}: {
  readonly tooltipSide?: "top" | "right";
} = {}) {
  const workflowEnvironmentIds = useWorkflowEnvironmentIds();
  if (workflowEnvironmentIds.length === 0) return null;
  return (
    <SidebarWorkflowsFooterItemContent
      environmentIds={workflowEnvironmentIds}
      tooltipSide={tooltipSide}
    />
  );
}

function SidebarWorkflowsFooterItemContent({
  environmentIds,
  tooltipSide,
}: {
  readonly environmentIds: ReadonlyArray<EnvironmentId>;
  readonly tooltipSide: "top" | "right";
}) {
  const gt = useGT();
  const isActive = useLocation({
    select: (location) => location.pathname === "/workflows",
  });
  const navigate = useNavigate();
  const { open } = useSidebar();
  const status = useWorkflowBadgeStatus(environmentIds);
  const workflowsLabel = gt`Workflows`;
  const tooltipLabel = open && status ? `${workflowsLabel} · ${status.label}` : workflowsLabel;

  return (
    <SidebarMenuItem className="shrink-0">
      <SharedTooltipTrigger
        side={tooltipSide}
        label={tooltipLabel}
        render={
          <SidebarMenuButton
            size="icon"
            className="relative"
            isActive={isActive}
            aria-current={isActive ? "page" : undefined}
            aria-label={tooltipLabel}
            onClick={() => void navigate({ to: "/workflows" })}
          />
        }
      >
        <WorkflowIcon aria-hidden />
        {open && status ? (
          <span
            aria-hidden
            className="pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-background ring-2 ring-background dark:bg-popover dark:ring-popover"
          >
            <span
              className={
                status.kind === "waiting"
                  ? "flex h-full min-w-full items-center justify-center rounded-full bg-warning/20 px-1 text-3xs leading-none font-semibold text-warning-foreground tabular-nums"
                  : status.kind === "paused"
                    ? "flex h-full min-w-full items-center justify-center rounded-full bg-error/15 px-1 text-3xs leading-none font-semibold text-destructive-foreground tabular-nums"
                    : "flex h-full min-w-full items-center justify-center rounded-full bg-info/15 px-1 text-3xs leading-none font-semibold text-info-foreground tabular-nums"
              }
            >
              {status.count > 99 ? "99+" : status.count}
            </span>
          </span>
        ) : null}
      </SharedTooltipTrigger>
    </SidebarMenuItem>
  );
}

function SidebarWorkflowsMenuItemContent({
  environmentIds,
}: {
  readonly environmentIds: ReadonlyArray<EnvironmentId>;
}) {
  const isActive = useLocation({
    select: (location) => location.pathname === "/workflows",
  });
  const navigate = useNavigate();
  const { isMobile, open, openMobile, setOpenMobile } = useSidebar();
  const visible = isMobile ? openMobile : open;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={isActive}
        aria-current={isActive ? "page" : undefined}
        tooltip={{ children: <T>Workflows</T> }}
        onClick={() => {
          if (isMobile) setOpenMobile(false);
          void navigate({ to: "/workflows" });
        }}
      >
        <WorkflowIcon aria-hidden />
        <span className="min-w-0 flex-1 truncate">
          <T>Workflows</T>
        </span>
        {visible ? <SidebarWorkflowsBadge environmentIds={environmentIds} /> : null}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function SidebarWorkflowsBadge({
  environmentIds,
}: {
  readonly environmentIds: ReadonlyArray<EnvironmentId>;
}) {
  const status = useWorkflowBadgeStatus(environmentIds);
  if (status === null) return null;

  if (status.kind === "waiting") {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              aria-label={status.label}
              className="shrink-0 rounded-full bg-warning/15 px-1.5 py-0.5 text-2xs font-medium text-warning-foreground tabular-nums group-data-[collapsible=icon]:hidden"
            />
          }
        >
          {status.count}
        </TooltipTrigger>
        <TooltipPopup>{status.label}</TooltipPopup>
      </Tooltip>
    );
  }
  if (status.kind === "paused") {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              aria-label={status.label}
              className="shrink-0 rounded-full bg-error-surface px-1.5 py-0.5 text-2xs font-medium text-destructive-foreground tabular-nums group-data-[collapsible=icon]:hidden"
            />
          }
        >
          {status.count}
        </TooltipTrigger>
        <TooltipPopup>{status.label}</TooltipPopup>
      </Tooltip>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            aria-label={status.label}
            className="inline-flex shrink-0 items-center gap-1 text-2xs font-medium text-info-foreground tabular-nums group-data-[collapsible=icon]:hidden"
          />
        }
      >
        <span aria-hidden className="size-1.5 rounded-full bg-info" />
        {status.count}
      </TooltipTrigger>
      <TooltipPopup>{status.label}</TooltipPopup>
    </Tooltip>
  );
}
