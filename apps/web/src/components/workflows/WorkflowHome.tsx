import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useAtomValue } from "@effect/atom-react";
import {
  groupWorkflowRuns,
  listedWorkflowRuns,
  readWorkflowQuestion,
  workflowRunLists,
  workflowChip,
  workflowRunNow,
  workflowRunState,
  type WorkflowRunNode,
  type WorkflowRunTone,
} from "@t3tools/client-runtime/workflows";
import type { EnvironmentId, WorkflowQuestion, WorkflowSummary } from "@t3tools/contracts";
import { formatDuration } from "@t3tools/shared/orchestrationTimingCopy";
import { part, plural, T, useGT, useLocale, useMessages, Var } from "gt-react";
import {
  ArrowRightIcon,
  ClockIcon,
  FileCode2Icon,
  PlusIcon,
  SearchIcon,
  ShieldAlertIcon,
  WorkflowIcon,
  XIcon,
} from "~/lib/appIcons";

import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useClientSettings } from "../../hooks/useSettings";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { cn } from "../../lib/utils";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { Button } from "../ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { Kbd } from "../ui/kbd";
import { ScrollArea } from "../ui/scroll-area";
import { toastManager } from "../ui/toast";
import {
  WORKSPACE_LIST_CARD,
  WORKSPACE_LIST_CONTENT,
  WorkspaceListSegments,
  WorkspaceListToolbar,
} from "../WorkspaceListLayout";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { RelativeLabel } from "./WorkflowRunFeed";
import { WorkflowsEmpty } from "./WorkflowsEmpty";
import {
  computeUpcomingRuns,
  formatHistoryRunStart,
  formatTimeZoneBadge,
  formatUpcomingRun,
  formatWorkflowScheduleSummary,
  workflowTileToneClass,
} from "./workflowSchedule.logic";

const WorkflowScheduleModal = lazy(() => import("./WorkflowScheduleModal"));
const RECENT_RUN_SLOTS = [6, 5, 4, 3, 2, 1, 0] as const;

type HomeTab = "workflows" | "history";
type WorkflowFilter = "all" | "scheduled" | "manual" | "attention";
type HistoryFilter = "all" | "attention" | "active" | "finished";

const STATUS_PILL_CLASSES: Record<
  WorkflowRunTone,
  { readonly pill: string; readonly dot: string }
> = {
  input: {
    pill: "border-warning/35 bg-warning-surface text-warning-foreground",
    dot: "bg-warning",
  },
  failed: {
    pill: "border-destructive/35 bg-error-surface text-destructive-foreground",
    dot: "bg-destructive",
  },
  working: {
    pill: "border-info/35 bg-info/10 text-info-foreground",
    dot: "bg-info",
  },
  done: {
    pill: "border-success/35 bg-success/10 text-success-foreground",
    dot: "bg-success",
  },
  quiet: {
    pill: "border-border bg-muted/60 text-muted-foreground",
    dot: "bg-muted-foreground",
  },
};

function firstOpenQuestion(node: WorkflowRunNode): WorkflowQuestion | null {
  if (node.questions.length > 0) return node.questions[0] ?? null;
  for (const child of node.children) {
    const nested = firstOpenQuestion(child);
    if (nested !== null) return nested;
  }
  return null;
}

function StatusPill({
  tone,
  label,
  compact = false,
}: {
  readonly tone: WorkflowRunTone;
  readonly label: string;
  readonly compact?: boolean;
}) {
  const style = STATUS_PILL_CLASSES[tone];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap",
        compact
          ? "rounded-md px-1.5 py-0.5 text-2xs font-medium"
          : "rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        style.pill,
      )}
    >
      {compact ? null : (
        <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", style.dot)} />
      )}
      {label}
    </span>
  );
}

export function WorkflowHome({
  environmentId,
  activeTab,
  canCreate,
  highlightedWorkflow,
  onCreateWorkflow,
  openRun,
  openQueue,
  openQueueRun,
  openFile,
}: {
  readonly environmentId: EnvironmentId;
  readonly activeTab: HomeTab;
  readonly canCreate: boolean;
  readonly highlightedWorkflow?: { readonly name: string; readonly token: number } | null;
  readonly onCreateWorkflow: () => void;
  readonly openRun: (runId: string) => void;
  readonly openQueue: () => void;
  readonly openQueueRun: (runId: string) => void;
  readonly openFile: (file: string | null) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const formattingLocale = useFormattingLocale();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const nowMinute = useNowMinute();
  const nowMs = Date.parse(`${nowMinute}:00.000Z`);

  const live = useEnvironmentQuery(serverEnvironment.workflowsLive({ environmentId, input: {} }));
  const definitions = useEnvironmentQuery(
    serverEnvironment.workflowDefinition({ environmentId, input: {} }),
  );
  const canEdit = useAtomValue(
    serverEnvironment.saveWorkflowDefinition.permissionAtom(environmentId),
  );

  const [seenTab, setSeenTab] = useState<HomeTab>(activeTab);
  const [query, setQuery] = useState("");
  const [workflowFilter, setWorkflowFilter] = useState<WorkflowFilter>("all");
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("all");
  if (activeTab !== seenTab) {
    setSeenTab(activeTab);
    setWorkflowFilter("all");
    setHistoryFilter("all");
  }
  const [editing, setEditing] = useState<WorkflowSummary | null>(null);
  const [flashedWorkflow, setFlashedWorkflow] = useState<string | null>(null);
  const [seenHighlightToken, setSeenHighlightToken] = useState<number | null>(
    highlightedWorkflow?.token ?? null,
  );
  if (
    highlightedWorkflow !== null &&
    highlightedWorkflow !== undefined &&
    highlightedWorkflow.token !== seenHighlightToken
  ) {
    setSeenHighlightToken(highlightedWorkflow.token);
    setFlashedWorkflow(highlightedWorkflow.name);
  }

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clears the row flash highlight after 1100ms
  useEffect(() => {
    if (flashedWorkflow === null) return;
    const timer = window.setTimeout(() => {
      setFlashedWorkflow(null);
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [flashedWorkflow]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- focuses the workflow search input when "/" is pressed outside inputs and dialogs
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (editing !== null || isCommandPaletteOpen()) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
          target.closest("[role=dialog],[role=alertdialog]") !== null)
      ) {
        return;
      }
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editing]);

  const snapshot = live.data;
  if (!snapshot) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
        {live.error ? (
          <WorkflowsEmpty title={gt`Could not load workflows`} description={live.error} />
        ) : (
          <p role="status" className="p-6 text-sm text-muted-foreground">
            <T>Loading workflows…</T>
          </p>
        )}
      </div>
    );
  }

  const listed = listedWorkflowRuns(snapshot.runs, false).runs;
  const groups = groupWorkflowRuns(snapshot.workflows, listed, snapshot.questions);
  const lists = workflowRunLists(groups);
  const historyNodes = [...lists.all].toSorted((left, right) =>
    right.run.startedAt.localeCompare(left.run.startedAt),
  );

  const definitionFileByTag = new Map<string, string>();
  for (const file of definitions.data?.files ?? []) {
    for (const tag of file.workflows) {
      definitionFileByTag.set(tag, file.name);
    }
  }

  const workflowByName = new Map(snapshot.workflows.map((w) => [w.name, w] as const));
  const recentByWorkflow = new Map<string, WorkflowRunNode[]>();
  for (const node of historyNodes) {
    const recent = recentByWorkflow.get(node.run.workflow);
    if (recent === undefined) recentByWorkflow.set(node.run.workflow, [node]);
    else if (recent.length < RECENT_RUN_SLOTS.length) recent.push(node);
  }

  const needsYouNodes = lists["needs-you"];
  const needsYouRunIds = new Set(needsYouNodes.map((node) => node.run.runId));
  const attentionByWorkflow = new Map<string, WorkflowRunNode>();
  for (const node of needsYouNodes) {
    if (!attentionByWorkflow.has(node.run.workflow)) {
      attentionByWorkflow.set(node.run.workflow, node);
    }
  }

  const unlistedRuns = snapshot.unlisted?.runs ?? 0;
  const pendingCount = needsYouNodes.length + unlistedRuns;
  const firstAttentionNode = needsYouNodes[0] ?? null;
  const firstAttentionQuestion =
    firstAttentionNode === null ? null : firstOpenQuestion(firstAttentionNode);
  const firstAttentionAt =
    firstAttentionQuestion?.askedAt ?? firstAttentionNode?.run.updatedAt ?? "";
  const firstAttentionTitle =
    firstAttentionNode === null
      ? ""
      : firstAttentionNode.run.title || firstAttentionNode.run.workflow;
  const firstAttentionDesc =
    firstAttentionNode === null
      ? ""
      : firstAttentionQuestion !== null
        ? readWorkflowQuestion(firstAttentionQuestion).title
        : workflowRunNow(firstAttentionNode, m);

  const scheduledCount = snapshot.workflows.filter((w) => (w.schedules?.length ?? 0) > 0).length;
  const totalWorkflows = snapshot.workflows.length;
  const serverTimeZone = snapshot.workflows.find((w) => w.timeZone !== undefined)?.timeZone;
  const timeZoneBadge = formatTimeZoneBadge(serverTimeZone, locale);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredWorkflows = snapshot.workflows
    .filter((w) => {
      const isScheduled = (w.schedules?.length ?? 0) > 0;
      const isManual = !isScheduled && w.triggers.length === 0;
      const attentionNode = attentionByWorkflow.get(w.name) ?? null;
      if (workflowFilter === "scheduled" && !isScheduled) return false;
      if (workflowFilter === "manual" && !isManual) return false;
      if (workflowFilter === "attention" && attentionNode === null) return false;
      if (normalizedQuery === "") return true;

      const latestNode = recentByWorkflow.get(w.name)?.[0] ?? null;
      const displayNode = attentionNode ?? latestNode;
      const schedSummary = formatWorkflowScheduleSummary(w, {
        timestampFormat,
        locale,
        resolve: m,
      });
      const statusWord =
        displayNode === null ? gt`Never run` : workflowRunState(displayNode, m).word;
      const fileName = definitionFileByTag.get(`${w.name}@${w.version}`) ?? "";
      const haystack = [w.name, fileName, schedSummary.label, ...w.triggers, statusWord]
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    })
    .sort(
      (left, right) =>
        Number(attentionByWorkflow.has(right.name)) - Number(attentionByWorkflow.has(left.name)),
    );

  const filteredHistory = historyNodes.filter((node) => {
    const needsAttention = needsYouRunIds.has(node.run.runId);
    const isActive = node.run.endedAt === null && !needsAttention;
    const isFinished = node.run.endedAt !== null;
    if (historyFilter === "attention" && !needsAttention) return false;
    if (historyFilter === "active" && !isActive) return false;
    if (historyFilter === "finished" && !isFinished) return false;
    if (normalizedQuery === "") return true;

    const state = workflowRunState(node, m);
    const nowText = workflowRunNow(node, m);
    const haystack = [node.run.title, node.run.workflow, state.word, nowText]
      .join(" ")
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  });

  const resetFilters = () => {
    setQuery("");
    setWorkflowFilter("all");
    setHistoryFilter("all");
  };

  const handleScheduleSaved = (workflowName: string, scheduleLabel: string) => {
    setFlashedWorkflow(workflowName);
    toastManager.add({
      type: "success",
      title: gt`Schedule updated`,
      description: gt`${{ name: workflowName }}: ${{ schedule: scheduleLabel }}`,
    });
  };

  const workflowFilterOptions: ReadonlyArray<{
    readonly value: WorkflowFilter;
    readonly label: string;
  }> = [
    { value: "all", label: gt({ context: "filter chip, all workflows" })`All` },
    { value: "scheduled", label: gt({ context: "filter chip, scheduled workflows" })`Scheduled` },
    { value: "manual", label: gt({ context: "filter chip, manual workflows" })`Manual` },
    {
      value: "attention",
      label: gt({ context: "filter chip, workflows needing attention" })`Needs you`,
    },
  ];

  const historyFilterOptions: ReadonlyArray<{
    readonly value: HistoryFilter;
    readonly label: string;
  }> = [
    { value: "all", label: gt({ context: "filter chip, all workflow runs" })`All runs` },
    {
      value: "attention",
      label: gt({ context: "filter chip, runs needing attention" })`Needs you`,
    },
    { value: "active", label: gt({ context: "filter chip, active workflow runs" })`Running` },
    { value: "finished", label: gt({ context: "filter chip, finished workflow runs" })`Finished` },
  ];

  return (
    <>
      <ScrollArea className="min-h-0 flex-1" radius="none" focusRing={false}>
        <div className={cn(WORKSPACE_LIST_CONTENT, "@container/workflow-list")}>
          {snapshot.definition?.problem ? (
            <section
              role="alert"
              className="flex flex-col gap-2.5 rounded-xl border border-destructive/30 bg-error-surface px-4 py-3 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1 text-xs text-destructive-foreground">
                <p className="font-semibold">
                  <T>Workflow definition issue</T>
                </p>
                <p className="mt-0.5 break-words opacity-90">{snapshot.definition.problem}</p>
              </div>
              <Button size="xs" variant="destructive-outline" onClick={() => openFile(null)}>
                <T context="workflow definition files">Open definitions</T>
              </Button>
            </section>
          ) : null}

          {pendingCount > 0 ? (
            <section
              aria-label={gt`Pending approvals and attention items`}
              className="flex flex-col gap-3 rounded-xl border border-warning/35 bg-warning-surface px-4 py-2.5 sm:flex-row sm:items-center"
            >
              <span
                aria-hidden
                className="hidden size-8 shrink-0 place-items-center rounded-lg bg-warning/20 text-warning-foreground sm:grid"
              >
                <ShieldAlertIcon className="size-4" />
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-sm font-semibold text-foreground">
                    {pendingCount === 1 && firstAttentionNode !== null ? (
                      <T>
                        <Var>{firstAttentionTitle}</Var> needs your input
                      </T>
                    ) : (
                      gt`${plural(
                        { count: pendingCount },
                        {
                          one: "1 workflow run needs your attention",
                          other: part`${{ count: pendingCount }} workflow runs need your attention`,
                        },
                      )}`
                    )}
                  </span>
                  {firstAttentionAt !== "" ? (
                    <span className="text-xs font-medium text-warning-foreground tabular-nums">
                      · <RelativeLabel value={firstAttentionAt} />
                    </span>
                  ) : null}
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  {firstAttentionNode !== null ? (
                    firstAttentionDesc
                  ) : (
                    <T>Older paused or waiting runs need your review in the queue.</T>
                  )}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2 max-sm:grid max-sm:grid-flow-col max-sm:auto-cols-fr">
                <Button
                  size="xs"
                  variant="warning-outline"
                  onClick={() => {
                    if (firstAttentionNode !== null && firstAttentionQuestion !== null) {
                      openQueueRun(firstAttentionNode.run.runId);
                    } else if (firstAttentionNode !== null) {
                      openRun(firstAttentionNode.run.runId);
                    } else {
                      openQueue();
                    }
                  }}
                >
                  <T>Review now</T>
                  <ArrowRightIcon />
                </Button>
              </div>
            </section>
          ) : null}

          <WorkspaceListToolbar
            search={
              <InputGroup size="sm" className="w-full">
                <InputGroupAddon align="inline-start">
                  <SearchIcon aria-hidden />
                </InputGroupAddon>
                <InputGroupInput
                  ref={searchInputRef}
                  size="sm"
                  type="search"
                  aria-label={
                    activeTab === "workflows" ? gt`Search workflows` : gt`Search run history`
                  }
                  placeholder={
                    activeTab === "workflows"
                      ? gt`Search name, schedule, or status…`
                      : gt`Search run, workflow, or status…`
                  }
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <InputGroupAddon align="inline-end">
                  {query === "" ? (
                    <Kbd className="hidden sm:inline-flex">/</Kbd>
                  ) : (
                    <Button
                      size="icon-micro"
                      variant="ghost-muted"
                      aria-label={gt`Clear search`}
                      onClick={() => {
                        setQuery("");
                        searchInputRef.current?.focus();
                      }}
                    >
                      <XIcon />
                    </Button>
                  )}
                </InputGroupAddon>
              </InputGroup>
            }
          >
            {totalWorkflows > 0 || timeZoneBadge !== null ? (
              <span className="hidden items-center gap-1.5 text-xs text-muted-foreground tabular-nums @5xl/workflow-list:inline-flex">
                {totalWorkflows > 0 ? (
                  <span>
                    <T>
                      Scheduled{" "}
                      <strong className="font-semibold text-foreground">
                        <Var>{scheduledCount}</Var>
                      </strong>
                      /<Var>{totalWorkflows}</Var>
                    </T>
                  </span>
                ) : null}
                {totalWorkflows > 0 && timeZoneBadge !== null ? <span aria-hidden>·</span> : null}
                {timeZoneBadge !== null ? <span>{timeZoneBadge}</span> : null}
              </span>
            ) : null}
            {activeTab === "workflows" ? (
              <WorkspaceListSegments
                label={gt`Quick filters`}
                value={workflowFilter}
                options={workflowFilterOptions}
                onChange={setWorkflowFilter}
              />
            ) : (
              <WorkspaceListSegments
                label={gt`Quick filters`}
                value={historyFilter}
                options={historyFilterOptions}
                onChange={setHistoryFilter}
              />
            )}
          </WorkspaceListToolbar>

          {activeTab === "workflows" ? (
            <div
              className={cn(
                WORKSPACE_LIST_CARD,
                "@3xl/workflow-list:grid @3xl/workflow-list:grid-cols-[minmax(210px,1.45fr)_minmax(195px,1.1fr)_minmax(150px,0.9fr)_5.75rem] @3xl/workflow-list:gap-x-3",
              )}
            >
              <div className="hidden h-8 items-center border-b border-border bg-muted/50 px-3.5 text-2xs font-semibold text-muted-foreground @3xl/workflow-list:col-span-4 @3xl/workflow-list:grid @3xl/workflow-list:grid-cols-subgrid">
                <span>
                  <T>Workflow</T>
                </span>
                <span>
                  <T>Trigger / schedule (click to edit)</T>
                </span>
                <span>
                  <T>Recent runs and status</T>
                </span>
                <span className="text-end">
                  <T>Actions</T>
                </span>
              </div>

              {totalWorkflows === 0 ? (
                <div className="flex flex-col items-center gap-3 px-6 py-12 text-center @3xl/workflow-list:col-span-4">
                  <span className="grid size-10 place-items-center rounded-xl bg-muted text-muted-foreground">
                    <WorkflowIcon className="size-5" />
                  </span>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-foreground">
                      <T>No workflows defined yet</T>
                    </p>
                    <p className="max-w-sm text-xs text-muted-foreground">
                      <T>
                        Create your first workflow from a template or edit definition files directly
                        to run agent tasks on a schedule or on demand.
                      </T>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button size="sm" disabled={!canCreate} onClick={onCreateWorkflow}>
                      <PlusIcon />
                      <T>New workflow</T>
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => openFile(null)}>
                      <FileCode2Icon />
                      <T context="workflow definition files">View definitions</T>
                    </Button>
                  </div>
                </div>
              ) : filteredWorkflows.length === 0 ? (
                <div className="flex flex-col items-center gap-2.5 px-6 py-10 text-center @3xl/workflow-list:col-span-4">
                  <p className="text-sm font-semibold text-foreground">
                    <T>No matching workflows</T>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <T>Try a different search keyword or reset your filters.</T>
                  </p>
                  <Button size="xs" variant="outline" onClick={resetFilters}>
                    <T>Reset filters</T>
                  </Button>
                </div>
              ) : (
                <div className="divide-y divide-border @3xl/workflow-list:col-span-4 @3xl/workflow-list:grid @3xl/workflow-list:grid-cols-subgrid">
                  {filteredWorkflows.map((w) => {
                    const fileName = definitionFileByTag.get(`${w.name}@${w.version}`) ?? null;
                    const recentRuns = recentByWorkflow.get(w.name) ?? [];
                    const latestNode = recentRuns[0] ?? null;
                    const attentionNode = attentionByWorkflow.get(w.name) ?? null;
                    const displayNode = attentionNode ?? latestNode;
                    const attentionQuestion =
                      attentionNode === null ? null : firstOpenQuestion(attentionNode);
                    const displayState =
                      displayNode === null
                        ? { tone: "quiet" as const, word: gt`Never run` }
                        : workflowRunState(displayNode, m);

                    const isManual = (w.schedules?.length ?? 0) === 0 && w.triggers.length === 0;
                    const schedSummary = formatWorkflowScheduleSummary(w, {
                      timestampFormat,
                      locale,
                      resolve: m,
                    });

                    const firstSchedule = w.schedules?.[0];
                    const nextEpochs =
                      firstSchedule === undefined
                        ? []
                        : computeUpcomingRuns(firstSchedule.schedule, {
                            nowMs,
                            ...(w.timeZone === undefined ? {} : { timeZone: w.timeZone }),
                            ...(firstSchedule.nextAt === undefined
                              ? {}
                              : { serverNextAt: firstSchedule.nextAt }),
                            count: 1,
                          });
                    const nextRunFormatted =
                      nextEpochs[0] === undefined
                        ? null
                        : formatUpcomingRun(nextEpochs[0], {
                            nowMs,
                            ...(w.timeZone === undefined ? {} : { timeZone: w.timeZone }),
                            timestampFormat,
                            locale,
                            ...(formattingLocale === undefined ? {} : { formattingLocale }),
                            resolve: m,
                          });

                    const subtitle =
                      displayNode !== null
                        ? workflowRunNow(displayNode, m)
                        : fileName !== null
                          ? fileName
                          : isManual
                            ? gt`Ready to run on demand`
                            : gt`Waiting for first scheduled run`;

                    const finishedAt =
                      displayNode?.run.endedAt == null
                        ? null
                        : formatHistoryRunStart(displayNode.run.endedAt, {
                            nowMs,
                            timestampFormat,
                            locale,
                            ...(formattingLocale === undefined ? {} : { formattingLocale }),
                            resolve: m,
                          });
                    const openPrimaryView = () => {
                      if (attentionNode !== null && attentionQuestion !== null) {
                        openQueueRun(attentionNode.run.runId);
                      } else if (displayNode !== null) {
                        openRun(displayNode.run.runId);
                      } else {
                        openFile(fileName);
                      }
                    };

                    return (
                      <article
                        key={w.name}
                        className={cn(
                          "relative grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-muted/35 @3xl/workflow-list:col-span-4 @3xl/workflow-list:min-h-17 @3xl/workflow-list:grid-cols-subgrid @3xl/workflow-list:items-center @3xl/workflow-list:gap-y-0",
                          flashedWorkflow === w.name && "bg-primary/8",
                        )}
                      >
                        <button
                          type="button"
                          onClick={openPrimaryView}
                          className="group flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg text-start after:absolute after:inset-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                        >
                          <span
                            aria-hidden
                            className={cn(
                              "grid size-8 shrink-0 place-items-center rounded-lg text-xs font-bold",
                              workflowTileToneClass(w.name),
                            )}
                          >
                            {workflowChip(w.name).letters}
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-sm font-semibold text-foreground transition-colors group-hover:text-primary">
                                {w.name}
                              </span>
                              {w.version > 1 ? (
                                <span className="shrink-0 font-mono text-2xs text-muted-foreground">
                                  {gt`v${{ version: w.version }}`}
                                </span>
                              ) : null}
                            </span>
                            <span className="block h-4 truncate text-xs leading-4 text-muted-foreground">
                              {subtitle}
                            </span>
                          </span>
                        </button>

                        <div className="flex min-w-0 flex-col items-start gap-1">
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() => setEditing(w)}
                            aria-label={gt`Edit schedule for ${{ name: w.name }}: ${{ schedule: schedSummary.label }}`}
                            className={cn(
                              "relative z-10 inline-flex h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2 text-xs font-medium transition-colors hover:border-primary/45 hover:bg-primary/6 hover:text-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default disabled:opacity-55",
                              isManual
                                ? "border-dashed bg-muted/40 text-muted-foreground"
                                : "bg-background",
                            )}
                          >
                            <ClockIcon aria-hidden className="size-3 shrink-0" />
                            <span className="truncate tabular-nums">{schedSummary.label}</span>
                          </button>
                          <span className="block h-4 max-w-full truncate text-2xs leading-4 text-muted-foreground tabular-nums">
                            {nextRunFormatted !== null ? (
                              <T>
                                Next <Var>{nextRunFormatted.when}</Var> (
                                <Var>{nextRunFormatted.relative}</Var>)
                              </T>
                            ) : isManual ? (
                              w.acceptsSchedule === false ? (
                                <T>Run on demand · Custom payload</T>
                              ) : (
                                <T>Run on demand · Click to schedule</T>
                              )
                            ) : (
                              <T>Event trigger · Edit in definition</T>
                            )}
                          </span>
                        </div>

                        <div className="flex flex-col items-start gap-1 @max-3xl/workflow-list:col-start-2 @max-3xl/workflow-list:row-start-1 @max-3xl/workflow-list:items-end">
                          <div className="hidden items-center @3xl/workflow-list:flex">
                            {RECENT_RUN_SLOTS.map((slot) => {
                              const node = recentRuns[slot];
                              if (node === undefined) {
                                return (
                                  <span
                                    key={`empty-${slot}`}
                                    aria-hidden
                                    className="grid h-4 w-2.75 place-items-center"
                                  >
                                    <span className="h-3.5 w-1.75 rounded-sm bg-muted" />
                                  </span>
                                );
                              }
                              const state = workflowRunState(node, m);
                              const title = node.run.title || node.run.workflow;
                              const label = gt`${{ title }} · ${{ status: state.word }}`;
                              return (
                                <Tooltip key={node.run.runId}>
                                  <TooltipTrigger
                                    render={
                                      <button
                                        type="button"
                                        aria-label={label}
                                        className="group relative z-10 grid h-4 w-2.75 cursor-pointer place-items-center rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                                        onClick={() => openRun(node.run.runId)}
                                      />
                                    }
                                  >
                                    <span
                                      className={cn(
                                        "h-3.5 w-1.75 rounded-sm group-hover:opacity-75",
                                        STATUS_PILL_CLASSES[state.tone].dot,
                                      )}
                                    />
                                  </TooltipTrigger>
                                  <TooltipPopup>{label}</TooltipPopup>
                                </Tooltip>
                              );
                            })}
                          </div>
                          <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-1.5 gap-y-0.5 @3xl/workflow-list:justify-start">
                            <StatusPill
                              tone={displayState.tone}
                              label={displayState.word}
                              compact
                            />
                            <span className="truncate text-2xs text-muted-foreground tabular-nums">
                              {displayNode === null ? (
                                <T>No runs yet</T>
                              ) : finishedAt !== null ? (
                                finishedAt
                              ) : (
                                <RelativeLabel value={displayNode.run.updatedAt} />
                              )}
                            </span>
                          </div>
                        </div>

                        <div className="relative z-10 flex items-center justify-end gap-1.5 @max-3xl/workflow-list:col-start-2 @max-3xl/workflow-list:row-start-2 @max-3xl/workflow-list:self-center">
                          {attentionNode !== null ? (
                            <Button
                              size="sm"
                              variant="contrast"
                              onClick={() =>
                                attentionQuestion !== null
                                  ? openQueueRun(attentionNode.run.runId)
                                  : openRun(attentionNode.run.runId)
                              }
                            >
                              {attentionQuestion === null ? <T>Review</T> : <T>Respond</T>}
                            </Button>
                          ) : null}
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  size="icon-sm"
                                  variant="outline"
                                  aria-label={gt`Open definition for ${{ name: w.name }}`}
                                  onClick={() => openFile(fileName)}
                                >
                                  <FileCode2Icon />
                                </Button>
                              }
                            />
                            <TooltipPopup>
                              {fileName !== null ? (
                                <span className="font-mono">{fileName}</span>
                              ) : (
                                <T context="workflow definition files">View definitions</T>
                              )}
                            </TooltipPopup>
                          </Tooltip>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div
              className={cn(
                WORKSPACE_LIST_CARD,
                "@3xl/workflow-list:grid @3xl/workflow-list:grid-cols-[minmax(190px,1.35fr)_minmax(150px,0.95fr)_minmax(115px,0.75fr)_auto] @3xl/workflow-list:gap-x-3.5",
              )}
            >
              <div className="hidden h-9 items-center border-b border-border bg-muted/50 px-4 text-2xs font-semibold text-muted-foreground @3xl/workflow-list:col-span-4 @3xl/workflow-list:grid @3xl/workflow-list:grid-cols-subgrid">
                <span>
                  <T>Workflow / Run</T>
                </span>
                <span>
                  <T>Started &amp; duration</T>
                </span>
                <span>
                  <T>Status</T>
                </span>
                <span className="text-end">
                  <T>Actions</T>
                </span>
              </div>

              {filteredHistory.length === 0 ? (
                <div className="flex flex-col items-center gap-2.5 px-6 py-10 text-center @3xl/workflow-list:col-span-4">
                  <p className="text-sm font-semibold text-foreground">
                    {historyNodes.length === 0 ? (
                      <T>No workflow runs yet</T>
                    ) : (
                      <T>No matching runs</T>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {historyNodes.length === 0 ? (
                      <T>Scheduled or manual workflow runs will appear here once they start.</T>
                    ) : (
                      <T>Try adjusting your search or filter selection.</T>
                    )}
                  </p>
                  {historyNodes.length > 0 ? (
                    <Button size="xs" variant="outline" onClick={resetFilters}>
                      <T>Reset filters</T>
                    </Button>
                  ) : null}
                </div>
              ) : (
                <div className="divide-y divide-border @3xl/workflow-list:col-span-4 @3xl/workflow-list:grid @3xl/workflow-list:grid-cols-subgrid">
                  {filteredHistory.map((node) => {
                    const workflow = workflowByName.get(node.run.workflow) ?? null;
                    const state = workflowRunState(node, m);
                    const openQuestion = firstOpenQuestion(node);
                    const needsAttention = needsYouRunIds.has(node.run.runId);
                    const schedSummary =
                      workflow === null
                        ? null
                        : formatWorkflowScheduleSummary(workflow, {
                            timestampFormat,
                            locale,
                            resolve: m,
                          });
                    const startedMs = Date.parse(node.run.startedAt);
                    const endedMs = node.run.endedAt === null ? null : Date.parse(node.run.endedAt);
                    const ranMs =
                      endedMs !== null
                        ? Math.max(0, endedMs - startedMs)
                        : Math.max(1000, Math.round((nowMs - startedMs) / 1000) * 1000);
                    const startedText = formatHistoryRunStart(node.run.startedAt, {
                      nowMs,
                      timestampFormat,
                      locale,
                      ...(formattingLocale === undefined ? {} : { formattingLocale }),
                      resolve: m,
                    });

                    return (
                      <article
                        key={node.run.runId}
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2.5 px-4 py-3 transition-colors hover:bg-muted/35 @3xl/workflow-list:col-span-4 @3xl/workflow-list:grid-cols-subgrid @3xl/workflow-list:items-center @3xl/workflow-list:gap-y-0 @3xl/workflow-list:px-4 @3xl/workflow-list:py-3"
                      >
                        <button
                          type="button"
                          onClick={() => openRun(node.run.runId)}
                          className="group flex min-w-0 cursor-pointer items-center gap-3 rounded-lg text-start focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                        >
                          <span
                            aria-hidden
                            className={cn(
                              "grid size-8 shrink-0 place-items-center rounded-lg",
                              workflowTileToneClass(node.run.workflow),
                            )}
                          >
                            <WorkflowIcon className="size-4" />
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col gap-1">
                            <span className="flex h-6 items-center gap-1.5">
                              <span className="truncate text-sm font-semibold text-foreground transition-colors group-hover:text-primary">
                                {node.run.title || node.run.workflow}
                              </span>
                              <span className="shrink-0 font-mono text-2xs text-muted-foreground">
                                {node.run.workflow}
                              </span>
                            </span>
                            <span className="block h-4 truncate text-xs leading-4 text-muted-foreground">
                              {schedSummary !== null ? (
                                <T>
                                  Schedule: <Var>{schedSummary.label}</Var>
                                </T>
                              ) : (
                                workflowRunNow(node, m)
                              )}
                            </span>
                          </span>
                        </button>

                        <div className="flex flex-col gap-1 @max-3xl/workflow-list:col-span-2">
                          <span className="inline-flex h-6 items-center text-xs font-medium text-foreground tabular-nums">
                            {startedText}
                          </span>
                          <span className="h-4 text-2xs leading-4 text-muted-foreground tabular-nums">
                            {node.run.endedAt === null ? (
                              <T>
                                Running <Var>{formatDuration(ranMs, m)}</Var>
                              </T>
                            ) : (
                              <T>
                                Duration <Var>{formatDuration(ranMs, m)}</Var>
                              </T>
                            )}
                          </span>
                        </div>

                        <div className="flex flex-col items-start gap-1 @max-3xl/workflow-list:col-start-2 @max-3xl/workflow-list:row-start-1 @max-3xl/workflow-list:items-end">
                          <span className="inline-flex h-6 items-center">
                            <StatusPill tone={state.tone} label={state.word} />
                          </span>
                          <span className="h-4 text-2xs leading-4 text-muted-foreground tabular-nums">
                            <RelativeLabel value={node.run.updatedAt} />
                          </span>
                        </div>

                        <div
                          className={cn(
                            "flex items-center justify-end gap-1.5 @max-3xl/workflow-list:col-span-2 @max-3xl/workflow-list:grid @max-3xl/workflow-list:grid-flow-col @max-3xl/workflow-list:auto-cols-fr @max-3xl/workflow-list:gap-2",
                            !needsAttention && "@3xl/workflow-list:-me-2",
                          )}
                        >
                          {workflow !== null && canEdit ? (
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() => setEditing(workflow)}
                            >
                              <ClockIcon />
                              <T>Edit schedule</T>
                            </Button>
                          ) : null}
                          <Button
                            size="xs"
                            variant={needsAttention ? "warning-outline" : "ghost-muted"}
                            onClick={() =>
                              openQuestion !== null
                                ? openQueueRun(node.run.runId)
                                : openRun(node.run.runId)
                            }
                          >
                            {needsAttention ? <T>Review</T> : <T>View log</T>}
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </ScrollArea>

      {editing !== null ? (
        <Suspense>
          <WorkflowScheduleModal
            environmentId={environmentId}
            workflow={editing}
            close={() => setEditing(null)}
            openFile={openFile}
            onSaved={handleScheduleSaved}
          />
        </Suspense>
      ) : null}
    </>
  );
}
