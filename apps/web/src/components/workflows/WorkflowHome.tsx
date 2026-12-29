import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { useAtomValue } from "@effect/atom-react";
import {
  groupWorkflowRuns,
  listedWorkflowRuns,
  workflowRunLists,
  workflowRunNow,
  workflowRunState,
  type WorkflowRunNode,
  type WorkflowRunTone,
} from "@t3tools/client-runtime/workflows";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { WorkflowSummary } from "@t3tools/contracts/workflow";
import { formatDuration } from "@t3tools/shared/orchestrationTimingCopy";
import { T, useGT, useLocale, useMessages, Var } from "gt-react";
import {
  ClockIcon,
  FileCode2Icon,
  ListFilterIcon,
  PlayIcon,
  PlusIcon,
  SearchIcon,
  ShieldAlertIcon,
  WorkflowIcon,
  XIcon,
  ZapIcon,
} from "~/lib/appIcons";

import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useClientSettings } from "../../hooks/useSettings";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { cn } from "../../lib/utils";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { formatDateTimeTimestamp } from "../../timestampFormat";
import { Button } from "../ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { Kbd } from "../ui/kbd";
import { ScrollArea } from "../ui/scroll-area";
import { toastManager } from "../ui/toast";
import {
  WORKSPACE_LIST_CARD,
  WORKSPACE_LIST_CONTENT,
  WORKSPACE_LIST_GUTTERS,
} from "../WorkspaceListLayout";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { RelativeLabel, WorkflowStateWord } from "./WorkflowRunFeed";
import { WorkflowsEmpty } from "./WorkflowsEmpty";
import {
  computeUpcomingRuns,
  formatHistoryRunStart,
  formatTimeZoneBadge,
  formatUpcomingRun,
  formatWorkflowScheduleSummary,
} from "./workflowSchedule.logic";

const WorkflowScheduleModal = lazy(() => import("./WorkflowScheduleModal"));
const RECENT_RUN_SLOTS = [6, 5, 4, 3, 2, 1, 0] as const;

type HomeTab = "workflows" | "history";
type WorkflowFilter = "all" | "scheduled" | "event" | "manual" | "attention";
type HistoryFilter = "all" | "attention" | "active" | "finished";

export interface WorkflowListSelection {
  readonly environmentId: EnvironmentId;
  readonly runId: string;
  readonly tab: HomeTab;
  readonly query: string;
  readonly workflowFilter: WorkflowFilter;
  readonly historyFilter: HistoryFilter;
}

const RUN_COLOR: Record<WorkflowRunTone, string> = {
  input: "bg-warning",
  failed: "bg-destructive",
  working: "bg-info",
  done: "bg-success/65",
  quiet: "bg-muted-foreground/60",
};

function RecentRuns({
  runs,
  selected,
  open,
}: {
  readonly runs: readonly WorkflowRunNode[];
  readonly selected: string | undefined;
  readonly open: (node: WorkflowRunNode) => void;
}) {
  const m = useMessages();
  const gt = useGT();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  return (
    <div className="flex items-center justify-end @2xl/workflow-list:justify-center">
      {RECENT_RUN_SLOTS.map((slot) => {
        const node = runs[slot];
        if (!node) {
          return (
            <span
              key={slot}
              aria-hidden
              className="grid h-8 w-4 place-items-center pointer-coarse:w-5"
            >
              <span className="h-3.5 w-2 rounded-sm bg-foreground/10" />
            </span>
          );
        }
        const { run } = node;
        const state = workflowRunState(node, m);
        const time = formatDateTimeTimestamp(run.startedAt, timestampFormat);
        const label = gt`${{ title: run.title || run.workflow }} · ${{ status: state.word }}`;
        return (
          <Tooltip key={run.runId}>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label={`${label} · ${time}`}
                  aria-current={run.runId === selected}
                  className="group/tick relative grid h-8 w-4 cursor-pointer place-items-center rounded-sm aria-current:ring-1 aria-current:ring-foreground/65 aria-current:ring-inset focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none pointer-coarse:w-5"
                  onClick={() => open(node)}
                >
                  <span
                    className={cn(
                      "relative h-4 w-2 rounded-sm group-hover/tick:opacity-70",
                      run.status === "stopped"
                        ? "bg-warning after:absolute after:inset-x-0 after:top-1/2 after:h-0.5 after:-translate-y-1/2 after:bg-background"
                        : run.status === "cancelled"
                          ? "border-2 border-muted-foreground/70"
                          : RUN_COLOR[state.tone],
                    )}
                  />
                </button>
              }
            />
            <TooltipPopup>
              {label} · {time}
            </TooltipPopup>
          </Tooltip>
        );
      })}
    </div>
  );
}

function FilterMenu<Value extends string>({
  value,
  options,
  onChange,
  summary,
}: {
  readonly value: Value;
  readonly options: ReadonlyArray<{ readonly value: Value; readonly label: string }>;
  readonly onChange: (value: Value) => void;
  readonly summary?: ReactNode;
}) {
  const gt = useGT();
  return (
    <Select
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <SelectTrigger size="compact" variant="ghost" aria-label={gt`Quick filters`}>
        <ListFilterIcon aria-hidden />
        <SelectValue>{options.find((option) => option.value === value)?.label}</SelectValue>
      </SelectTrigger>
      <SelectPopup align="end">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
        {summary}
      </SelectPopup>
    </Select>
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
  views,
  selection,
  openFile,
}: {
  readonly environmentId: EnvironmentId;
  readonly activeTab: HomeTab;
  readonly canCreate: boolean;
  readonly highlightedWorkflow?: { readonly name: string; readonly token: number } | null;
  readonly onCreateWorkflow: () => void;
  readonly openRun: (selection: WorkflowListSelection) => void;
  readonly openQueue: () => void;
  readonly views: ReactNode;
  readonly selection: WorkflowListSelection | null;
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

  const restored = selection?.tab === activeTab ? selection : null;
  const [seenTab, setSeenTab] = useState<HomeTab>(activeTab);
  const [query, setQuery] = useState(restored?.query ?? "");
  const [workflowFilter, setWorkflowFilter] = useState<WorkflowFilter>(
    restored?.workflowFilter ?? "all",
  );
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>(
    restored?.historyFilter ?? "all",
  );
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
        <div className={cn(WORKSPACE_LIST_GUTTERS, "flex shrink-0 items-center py-1.5")}>
          {views}
        </div>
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
  const showRun = (node: WorkflowRunNode) =>
    openRun({
      environmentId,
      tab: activeTab,
      query,
      workflowFilter,
      historyFilter,
      runId: node.run.runId,
    });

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
      if (workflowFilter === "event" && w.triggers.length <= (w.schedules?.length ?? 0))
        return false;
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
      const haystack = [
        w.name,
        !isScheduled && !isManual ? gt`Event trigger` : "",
        fileName,
        schedSummary.label,
        ...w.triggers,
        statusWord,
        displayNode?.run.title,
        displayNode && workflowRunNow(displayNode, m),
      ]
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
    { value: "event", label: gt`Event trigger` },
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
      <div
        className={cn(
          WORKSPACE_LIST_GUTTERS,
          "flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-1.5",
        )}
      >
        {views}
        <div className="flex min-w-0 flex-[1_1_15rem] items-center justify-end gap-2">
          <div className="min-w-0 flex-1 sm:max-w-48">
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
                placeholder={gt`Search`}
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
          </div>
          {activeTab === "workflows" ? (
            <FilterMenu
              value={workflowFilter}
              options={workflowFilterOptions}
              onChange={setWorkflowFilter}
              summary={
                totalWorkflows > 0 || timeZoneBadge !== null ? (
                  <span className="flex items-center gap-1.5 border-t border-border px-2 py-1.5 text-xs text-muted-foreground tabular-nums">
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
                    {totalWorkflows > 0 && timeZoneBadge !== null ? (
                      <span aria-hidden>·</span>
                    ) : null}
                    {timeZoneBadge !== null ? <span>{timeZoneBadge}</span> : null}
                  </span>
                ) : null
              }
            />
          ) : (
            <FilterMenu
              value={historyFilter}
              options={historyFilterOptions}
              onChange={setHistoryFilter}
            />
          )}
        </div>
      </div>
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

          {unlistedRuns > 0 ? (
            <div className="flex items-center gap-2 text-xs text-warning-foreground">
              <ShieldAlertIcon aria-hidden className="size-4 shrink-0" />
              <T>Older paused or waiting runs need your review in the queue.</T>
              <Button size="xs" variant="ghost-warning" onClick={openQueue}>
                <T>Review now</T>
              </Button>
            </div>
          ) : null}
          {activeTab === "workflows" ? (
            <div
              className={cn(
                WORKSPACE_LIST_CARD,
                "@2xl/workflow-list:grid @2xl/workflow-list:grid-cols-[minmax(0,1.45fr)_minmax(9rem,1fr)_7rem_minmax(7rem,auto)] @2xl/workflow-list:gap-x-3",
              )}
            >
              <div className="hidden items-center border-b border-border/60 bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground @2xl/workflow-list:col-span-4 @2xl/workflow-list:grid @2xl/workflow-list:grid-cols-subgrid">
                <span>
                  <T>Workflow</T>
                </span>
                <span>
                  <T context="how a workflow starts">Trigger</T>
                </span>
                <span className="text-center">
                  <T>Last 7 runs</T>
                </span>
                <span className="text-end">
                  <T>Status</T>
                </span>
              </div>

              {totalWorkflows === 0 ? (
                <div className="flex flex-col items-center gap-3 px-6 py-12 text-center @2xl/workflow-list:col-span-4">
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
                <div className="flex flex-col items-center gap-2.5 px-6 py-10 text-center @2xl/workflow-list:col-span-4">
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
                <div className="divide-y divide-dashed divide-border/65 @2xl/workflow-list:col-span-4 @2xl/workflow-list:grid @2xl/workflow-list:grid-cols-subgrid">
                  {filteredWorkflows.map((w) => {
                    const fileName = definitionFileByTag.get(`${w.name}@${w.version}`) ?? null;
                    const recentRuns = recentByWorkflow.get(w.name) ?? [];
                    const latestNode = recentRuns[0] ?? null;
                    const attentionNode = attentionByWorkflow.get(w.name) ?? null;
                    const displayNode = attentionNode ?? latestNode;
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
                    const selected =
                      restored?.runId !== undefined &&
                      (displayNode?.run.runId === restored.runId ||
                        recentRuns.some((node) => node.run.runId === restored.runId));
                    const eventOnly = !isManual && firstSchedule === undefined;
                    const TriggerIcon = isManual ? PlayIcon : eventOnly ? ZapIcon : ClockIcon;
                    const scheduleLabel = gt`Edit schedule for ${{ name: w.name }}: ${{ schedule: schedSummary.label }}`;
                    return (
                      <article
                        key={w.name}
                        className={cn(
                          "group/flow relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-3 py-2 hover:bg-foreground/4 @2xl/workflow-list:col-span-4 @2xl/workflow-list:grid-cols-subgrid",
                          (selected || flashedWorkflow === w.name) && "bg-foreground/7",
                        )}
                      >
                        <div className="flex min-w-0 items-center">
                          <button
                            type="button"
                            aria-current={selected}
                            onClick={() =>
                              displayNode ? showRun(displayNode) : openFile(fileName)
                            }
                            className="flex min-w-0 flex-1 cursor-pointer flex-col text-start after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                          >
                            <span className="flex w-full items-center gap-1.5">
                              <span className="truncate text-sm leading-5 font-medium">
                                {w.name}
                              </span>
                              {w.version > 1 ? (
                                <span className="font-mono text-2xs text-muted-foreground">
                                  v{w.version}
                                </span>
                              ) : null}
                            </span>
                            <span className="block w-full truncate text-xs leading-4.5 text-muted-foreground">
                              {subtitle}
                            </span>
                          </button>
                          <div className="relative opacity-0 group-focus-within/flow:opacity-100 group-hover/flow:opacity-100 pointer-coarse:opacity-100">
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <Button
                                    size="icon-sm"
                                    variant="ghost-muted"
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
                        </div>
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <button
                                type="button"
                                disabled={!canEdit}
                                aria-label={scheduleLabel}
                                onClick={() => setEditing(w)}
                                className="relative -ms-1.5 flex min-h-8 min-w-0 cursor-pointer flex-wrap items-center gap-x-1.5 rounded-md px-1.5 py-0.5 text-start text-xs enabled:hover:bg-foreground/7 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none disabled:cursor-default @2xl/workflow-list:flex-col @2xl/workflow-list:flex-nowrap @2xl/workflow-list:items-start @2xl/workflow-list:justify-center"
                              >
                                <span className="flex max-w-full min-w-0 items-center gap-1.5 leading-5">
                                  <TriggerIcon
                                    aria-hidden
                                    className="size-3.5 shrink-0 text-muted-foreground"
                                  />
                                  <span className="truncate">
                                    {eventOnly ? gt`Event trigger` : schedSummary.label}
                                  </span>
                                </span>
                                {eventOnly || nextRunFormatted !== null ? (
                                  <span className="min-w-0 max-w-full truncate leading-4.5 text-muted-foreground tabular-nums @2xl/workflow-list:ps-5">
                                    {nextRunFormatted !== null ? (
                                      <T>
                                        Next <Var>{nextRunFormatted.when}</Var>
                                      </T>
                                    ) : (
                                      schedSummary.label
                                    )}
                                  </span>
                                ) : null}
                              </button>
                            }
                          />
                          <TooltipPopup>
                            {canEdit ? scheduleLabel : schedSummary.label}
                            {nextRunFormatted && <> · {nextRunFormatted.relative}</>}
                          </TooltipPopup>
                        </Tooltip>
                        <RecentRuns runs={recentRuns} selected={restored?.runId} open={showRun} />
                        <div className="pointer-events-none flex flex-col items-end text-xs leading-4.5 text-muted-foreground tabular-nums @max-2xl/workflow-list:col-start-2 @max-2xl/workflow-list:row-start-1">
                          <WorkflowStateWord node={displayNode} />
                          {finishedAt ??
                            (displayNode === null ? null : (
                              <RelativeLabel value={displayNode.run.updatedAt} />
                            ))}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className={WORKSPACE_LIST_CARD}>
              {filteredHistory.length === 0 ? (
                <div className="flex flex-col items-center gap-2.5 px-6 py-10 text-center @2xl/workflow-list:col-span-4">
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
                <div className="divide-y divide-dashed divide-border/65">
                  {filteredHistory.map((node) => {
                    const workflow = workflowByName.get(node.run.workflow);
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
                        className={cn(
                          "group/run relative flex items-center gap-2 px-3 py-2 hover:bg-foreground/4",
                          restored?.runId === node.run.runId && "bg-foreground/7",
                        )}
                      >
                        <button
                          type="button"
                          aria-current={restored?.runId === node.run.runId}
                          onClick={() => showRun(node)}
                          className="flex min-w-0 flex-1 cursor-pointer flex-col text-start after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                        >
                          <span className="w-full truncate text-sm leading-5 font-medium">
                            {node.run.title || node.run.workflow}
                          </span>
                          <span className="w-full truncate text-xs leading-4.5 text-muted-foreground">
                            {node.run.workflow} · {workflowRunNow(node, m)}
                          </span>
                        </button>
                        {workflow && canEdit ? (
                          <div className="relative opacity-0 group-focus-within/run:opacity-100 group-hover/run:opacity-100 pointer-coarse:opacity-100">
                            <Button
                              size="icon-sm"
                              variant="ghost-muted"
                              title={gt`Edit schedule`}
                              aria-label={gt`Edit schedule`}
                              onClick={() => setEditing(workflow)}
                            >
                              <ClockIcon />
                            </Button>
                          </div>
                        ) : null}
                        <div className="pointer-events-none flex flex-col items-end text-right text-xs leading-4.5 text-muted-foreground tabular-nums">
                          <WorkflowStateWord node={node} />
                          <span>
                            {startedText} · {formatDuration(ranMs, m)}
                          </span>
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
