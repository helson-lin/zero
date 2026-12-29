import type { PullRequestInvolvement, PullRequestListState } from "@t3tools/contracts/pullRequest";
import { T, useGT, useMessages } from "gt-react";
import { Plug2Icon } from "~/lib/appIcons";
import { useRef, type ReactNode, type RefObject } from "react";

import { isElectron } from "~/env";
import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { RefreshIcon } from "../ui/refresh-icon";
import { WorkspaceBreadcrumb, WorkspaceBreadcrumbItem } from "../WorkspaceBreadcrumb";
import { ScrollArea } from "../ui/scroll-area";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import {
  useWorkspaceListSearchShortcut,
  WORKSPACE_LIST_CONTENT,
  WORKSPACE_LIST_HEADER,
  WorkspaceListCount,
  WorkspaceListSubheader,
  WorkspaceListTabs,
} from "../WorkspaceListLayout";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import { PullRequestCompactFilterMenu } from "./PullRequestCompactFilterMenu";
import type { PullRequestFilterOption } from "./PullRequestListFilters";
import { INVOLVEMENT_TABS, resolveFilterOptions, STATE_TABS } from "./pullRequestListOptions";

export function PullRequestsColumn({
  refreshing,
  onRefresh,
  resultCount,
  involvement,
  state,
  host,
  hostMenuOptions,
  onInvolvement,
  onState,
  onHost,
  searchInput,
  groupingMenu,
  sortMenu,
  filtersMenu,
  savedViewsMenu,
  rightPanelControl,
  titlebarControls,
  rightPanelOpen,
  maximizedAway,
  listBody,
  activeFilters,
  scrollRef,
}: {
  refreshing: boolean;
  onRefresh: () => void;
  resultCount: number | undefined;
  involvement: PullRequestInvolvement;
  state: PullRequestListState;
  host: string | undefined;
  hostMenuOptions: ReadonlyArray<PullRequestFilterOption<string>>;
  onInvolvement: (involvement: PullRequestInvolvement) => void;
  onState: (state: PullRequestListState) => void;
  onHost: (host: string | undefined) => void;
  searchInput: ReactNode;
  groupingMenu: ReactNode;
  sortMenu: ReactNode;
  filtersMenu: ReactNode;
  savedViewsMenu: ReactNode;
  rightPanelControl: ReactNode;
  titlebarControls: ReactNode;
  rightPanelOpen: boolean;
  maximizedAway: boolean;
  listBody: ReactNode;
  activeFilters: ReactNode;
  scrollRef: RefObject<HTMLDivElement | null>;
}) {
  const gt = useGT();
  const resolve = useMessages();
  const contentArea = workspaceAreaProps("pull-requests", 1, gt`Pull requests`);
  const inFlowSearchRef = useRef<HTMLDivElement | null>(null);
  useWorkspaceListSearchShortcut(inFlowSearchRef, { enabled: !maximizedAway, includeModF: true });

  return (
    <div
      {...contentArea}
      inert={maximizedAway}
      className={cn(
        "@container/pr-list flex min-h-0 min-w-0 flex-col overflow-x-hidden bg-background",
        maximizedAway ? "w-0 flex-none" : "flex-1",
      )}
    >
      <WorkspacePageHeader
        electron={isElectron}
        reserveNativeControls={!rightPanelOpen}
        className={WORKSPACE_LIST_HEADER}
      >
        {titlebarControls}
        <WorkspaceBreadcrumb ariaLabel={gt`Pull requests breadcrumb`}>
          <WorkspaceBreadcrumbItem current>
            <h1 className="truncate">
              <T>Pull requests</T>
            </h1>
          </WorkspaceBreadcrumbItem>
        </WorkspaceBreadcrumb>
        {resultCount !== undefined ? <WorkspaceListCount count={resultCount} /> : null}
        <div className="min-w-0 flex-1" />
        <div className="shrink-0 [-webkit-app-region:no-drag]">
          <PullRequestRefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        </div>
        {rightPanelControl}
      </WorkspacePageHeader>

      <WorkspaceListSubheader
        tabs={
          <WorkspaceListTabs
            label={gt`Filter by involvement`}
            value={involvement}
            options={resolveFilterOptions(INVOLVEMENT_TABS, resolve)}
            onChange={onInvolvement}
          />
        }
        search={searchInput}
        searchRef={inFlowSearchRef}
        controls={
          <>
            <PullRequestCompactFilterMenu
              label={gt`Filter by state`}
              active={state !== "open"}
              value={state}
              options={resolveFilterOptions(STATE_TABS, resolve)}
              onChange={onState}
            />
            {groupingMenu}
            {sortMenu}
            {filtersMenu}
            {savedViewsMenu}
            {hostMenuOptions.length > 2 || host !== undefined ? (
              <PullRequestCompactFilterMenu
                label={gt`Filter by provider`}
                active={host !== undefined}
                iconOnly={host !== undefined}
                triggerIcon={<Plug2Icon aria-hidden />}
                triggerLabel={gt({ context: "all providers" })`All`}
                value={host ?? ""}
                options={hostMenuOptions}
                onChange={(next) => onHost(next === "" ? undefined : next)}
              />
            ) : null}
          </>
        }
      />

      <ScrollArea
        className="min-h-0 flex-1"
        radius="none"
        focusRing={false}
        viewportRef={scrollRef}
      >
        <div className={WORKSPACE_LIST_CONTENT}>
          {activeFilters}
          {listBody}
        </div>
      </ScrollArea>
    </div>
  );
}

function PullRequestRefreshControl({
  refreshing,
  onRefresh,
}: {
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const gt = useGT();
  return (
    <Button
      size="icon-sm"
      variant="ghost-muted"
      aria-label={gt`Refresh pull requests`}
      disabled={refreshing}
      onClick={onRefresh}
    >
      <RefreshIcon size="sm" refreshing={refreshing} />
    </Button>
  );
}
