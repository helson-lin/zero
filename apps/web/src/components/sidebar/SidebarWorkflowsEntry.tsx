import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import { useLocation, useNavigate } from "@tanstack/react-router";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import { T, useGT } from "gt-react";
import { WorkflowIcon } from "lucide-react";

import { serverEnvironment } from "../../state/server";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "../ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useWorkflowEnvironmentIds } from "../workflows/useWorkflowEnvironmentIds";

export function SidebarWorkflowsEntry() {
  const workflowEnvironmentIds = useWorkflowEnvironmentIds();
  if (workflowEnvironmentIds.length === 0) return null;
  return (
    <SidebarMenu className="mt-1">
      <SidebarWorkflowsMenuItemContent environmentIds={workflowEnvironmentIds} />
    </SidebarMenu>
  );
}

export function SidebarWorkflowsMenuItem() {
  const workflowEnvironmentIds = useWorkflowEnvironmentIds();
  if (workflowEnvironmentIds.length === 0) return null;
  return <SidebarWorkflowsMenuItemContent environmentIds={workflowEnvironmentIds} />;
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
    const label = gt`${{ count: waitingCount }} waiting on you`;
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              aria-label={label}
              className="shrink-0 rounded-full bg-warning/15 px-1.5 py-0.5 text-2xs font-medium text-warning-foreground tabular-nums group-data-[collapsible=icon]:hidden"
            />
          }
        >
          {waitingCount}
        </TooltipTrigger>
        <TooltipPopup>{label}</TooltipPopup>
      </Tooltip>
    );
  }
  if (pausedCount > 0) {
    const label = `${gt({ context: "a workflow run is paused" })`Paused`} (${pausedCount})`;
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              aria-label={label}
              className="shrink-0 rounded-full bg-error-surface px-1.5 py-0.5 text-2xs font-medium text-destructive-foreground tabular-nums group-data-[collapsible=icon]:hidden"
            />
          }
        >
          {pausedCount}
        </TooltipTrigger>
        <TooltipPopup>{label}</TooltipPopup>
      </Tooltip>
    );
  }
  if (runningCount > 0) {
    const label = gt`${{ count: runningCount }} running`;
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              aria-label={label}
              className="inline-flex shrink-0 items-center gap-1 text-2xs font-medium text-info-foreground tabular-nums group-data-[collapsible=icon]:hidden"
            />
          }
        >
          <span aria-hidden className="size-1.5 rounded-full bg-info" />
          {runningCount}
        </TooltipTrigger>
        <TooltipPopup>{label}</TooltipPopup>
      </Tooltip>
    );
  }
  return null;
}
