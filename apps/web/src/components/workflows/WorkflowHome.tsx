import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useAtomValue } from "@effect/atom-react";
import {
  groupWorkflowRuns,
  listedWorkflowRuns,
  readWorkflowQuestion,
  workflowRunLists,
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
  ChevronRightIcon,
  ClockIcon,
  FileCode2Icon,
  PencilIcon,
  SearchIcon,
  ShieldAlertIcon,
  WorkflowIcon,
  XIcon,
} from "lucide-react";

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
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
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

function StatusPill({ tone, label }: { readonly tone: WorkflowRunTone; readonly label: string }) {
  const style = STATUS_PILL_CLASSES[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        style.pill,
      )}
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", style.dot)} />
      {label}
    </span>
  );
}

export function WorkflowHome({
  environmentId,
  openRun,
  openQueue,
  openQueueRun,
  openFile,
}: {
  readonly environmentId: EnvironmentId;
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

  const [activeTab, setActiveTab] = useState<HomeTab>("workflows");
  const [query, setQuery] = useState("");
  const [workflowFilter, setWorkflowFilter] = useState<WorkflowFilter>("all");
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("all");
  const [editing, setEditing] = useState<WorkflowSummary | null>(null);
  const [flashedWorkflow, setFlashedWorkflow] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clears the row flash highlight timer on unmount
  useEffect(
    () => () => {
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    },
    [],
  );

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
  const latestByWorkflow = new Map<string, WorkflowRunNode>();
  for (const node of historyNodes) {
    if (!latestByWorkflow.has(node.run.workflow)) {
      latestByWorkflow.set(node.run.workflow, node);
    }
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

  const filteredWorkflows = snapshot.workflows.filter((w) => {
    const isScheduled = (w.schedules?.length ?? 0) > 0;
    const isManual = !isScheduled && w.triggers.length === 0;
    const attentionNode = attentionByWorkflow.get(w.name) ?? null;
    if (workflowFilter === "scheduled" && !isScheduled) return false;
    if (workflowFilter === "manual" && !isManual) return false;
    if (workflowFilter === "attention" && attentionNode === null) return false;
    if (normalizedQuery === "") return true;

    const latestNode = latestByWorkflow.get(w.name) ?? null;
    const displayNode = attentionNode ?? latestNode;
    const schedSummary = formatWorkflowScheduleSummary(w, {
      timestampFormat,
      locale,
      resolve: m,
    });
    const statusWord = displayNode === null ? gt`Never run` : workflowRunState(displayNode, m).word;
    const fileName = definitionFileByTag.get(`${w.name}@${w.version}`) ?? "";
    const haystack = [w.name, fileName, schedSummary.label, ...w.triggers, statusWord]
      .join(" ")
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  });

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

  const switchTab = (next: HomeTab) => {
    setActiveTab(next);
    setWorkflowFilter("all");
    setHistoryFilter("all");
  };

  const resetFilters = () => {
    setQuery("");
    setWorkflowFilter("all");
    setHistoryFilter("all");
  };

  const handleScheduleSaved = (workflowName: string, scheduleLabel: string) => {
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    setFlashedWorkflow(workflowName);
    flashTimerRef.current = window.setTimeout(() => {
      setFlashedWorkflow(null);
      flashTimerRef.current = null;
    }, 1100);
    toastManager.add({
      type: "success",
      title: gt`Schedule updated`,
      description: gt`${{ name: workflowName }}: ${{ schedule: scheduleLabel }}`,
    });
  };

  const workflowFilterOptions: ReadonlyArray<{
    readonly key: WorkflowFilter;
    readonly label: string;
  }> = [
    { key: "all", label: gt({ context: "filter chip, all workflows" })`All` },
    { key: "scheduled", label: gt({ context: "filter chip, scheduled workflows" })`Scheduled` },
    { key: "manual", label: gt({ context: "filter chip, manual workflows" })`Manual` },
    {
      key: "attention",
      label: gt({ context: "filter chip, workflows needing attention" })`Needs you`,
    },
  ];

  const historyFilterOptions: ReadonlyArray<{
    readonly key: HistoryFilter;
    readonly label: string;
  }> = [
    { key: "all", label: gt({ context: "filter chip, all workflow runs" })`All runs` },
    { key: "attention", label: gt({ context: "filter chip, runs needing attention" })`Needs you` },
    { key: "active", label: gt({ context: "filter chip, active workflow runs" })`Running` },
    { key: "finished", label: gt({ context: "filter chip, finished workflow runs" })`Finished` },
  ];

  return (
    <div className="topbar-scroll-fade scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto bg-background">
      <WorkspacePageContainer width="expanded" className="min-h-full gap-0 pt-4 pb-10">
        <header className="mb-5 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-start sm:gap-4">
          <div className="min-w-0">
            <h2 className="text-2xl font-bold tracking-tight text-foreground">
              <T>Workflows</T>
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-muted-foreground">
              <span>
                <T>Run agent tasks on a schedule or trigger them on demand</T>
              </span>
              {totalWorkflows > 0 ? (
                <>
                  <span aria-hidden>·</span>
                  <span className="text-xs tabular-nums">
                    <T>
                      Scheduled{" "}
                      <strong className="font-semibold text-foreground">
                        <Var>{scheduledCount}</Var>
                      </strong>{" "}
                      / <Var>{totalWorkflows}</Var>
                    </T>
                  </span>
                </>
              ) : null}
              {pendingCount > 0 ? (
                <>
                  <span aria-hidden>·</span>
                  <span className="text-xs font-medium text-warning-foreground tabular-nums">
                    <T>
                      Needs attention <Var>{pendingCount}</Var>
                    </T>
                  </span>
                </>
              ) : null}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => openFile(null)}>
              <FileCode2Icon />
              <T context="workflow definition files">View definitions</T>
            </Button>
          </div>
        </header>

        {snapshot.definition?.problem ? (
          <section
            role="alert"
            className="mb-5 flex flex-col gap-2.5 rounded-xl border border-destructive/30 bg-error-surface px-4 py-3 sm:flex-row sm:items-center"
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
            className="mb-5 flex flex-col gap-3 rounded-xl border border-warning/35 bg-warning-surface px-4 py-3.5 sm:flex-row sm:items-center"
          >
            <span
              aria-hidden
              className="hidden size-9 shrink-0 place-items-center rounded-lg bg-warning/20 text-warning-foreground sm:grid"
            >
              <ShieldAlertIcon className="size-4.5" />
            </span>
            <div className="min-w-0 flex-1">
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
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {firstAttentionNode !== null ? (
                  firstAttentionDesc
                ) : (
                  <T>Older paused or waiting runs need your review in the queue.</T>
                )}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2 max-sm:grid max-sm:grid-flow-col max-sm:auto-cols-fr">
              {firstAttentionNode !== null ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openRun(firstAttentionNode.run.runId)}
                >
                  <T>View details</T>
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="default"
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

        <div className="flex flex-col gap-2 border-b border-border sm:flex-row sm:items-center sm:justify-between">
          <div role="tablist" aria-label={gt`Workflow views`} className="flex items-center gap-5">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "workflows"}
              onClick={() => switchTab("workflows")}
              className={cn(
                "relative inline-flex cursor-pointer items-center gap-2 rounded-sm py-2.5 text-sm transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                activeTab === "workflows"
                  ? "font-semibold text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-t after:bg-primary"
                  : "font-medium text-muted-foreground hover:text-foreground",
              )}
            >
              <span>
                <T>My workflows</T>
              </span>
              <span
                className={cn(
                  "rounded-full border px-2 py-0.5 font-mono text-2xs leading-none font-semibold tabular-nums",
                  activeTab === "workflows"
                    ? "border-primary/30 bg-primary/10 text-primary"
                    : "border-border bg-muted/60 text-muted-foreground",
                )}
              >
                {totalWorkflows}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "history"}
              onClick={() => switchTab("history")}
              className={cn(
                "relative inline-flex cursor-pointer items-center gap-2 rounded-sm py-2.5 text-sm transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                activeTab === "history"
                  ? "font-semibold text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-t after:bg-primary"
                  : "font-medium text-muted-foreground hover:text-foreground",
              )}
            >
              <span>
                <T>Run history</T>
              </span>
              <span
                className={cn(
                  "rounded-full border px-2 py-0.5 font-mono text-2xs leading-none font-semibold tabular-nums",
                  activeTab === "history"
                    ? "border-primary/30 bg-primary/10 text-primary"
                    : "border-border bg-muted/60 text-muted-foreground",
                )}
              >
                {historyNodes.length}
              </span>
            </button>
          </div>
          {timeZoneBadge === null ? null : (
            <span className="hidden items-center gap-1.5 text-xs text-muted-foreground tabular-nums sm:inline-flex">
              <ClockIcon aria-hidden className="size-3.5" />
              <span>{timeZoneBadge}</span>
            </span>
          )}
        </div>

        <div className="my-3.5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <InputGroup className="w-full sm:w-72">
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

            {activeTab === "workflows" ? (
              <ToggleGroup
                aria-label={gt`Quick filters`}
                variant="segmented"
                value={[workflowFilter]}
                onValueChange={(next) => {
                  const picked = next[0];
                  if (
                    picked === "all" ||
                    picked === "scheduled" ||
                    picked === "manual" ||
                    picked === "attention"
                  ) {
                    setWorkflowFilter(picked);
                  }
                }}
              >
                {workflowFilterOptions.map((option) => (
                  <Toggle key={option.key} value={option.key}>
                    {option.label}
                  </Toggle>
                ))}
              </ToggleGroup>
            ) : (
              <ToggleGroup
                aria-label={gt`Quick filters`}
                variant="segmented"
                value={[historyFilter]}
                onValueChange={(next) => {
                  const picked = next[0];
                  if (
                    picked === "all" ||
                    picked === "attention" ||
                    picked === "active" ||
                    picked === "finished"
                  ) {
                    setHistoryFilter(picked);
                  }
                }}
              >
                {historyFilterOptions.map((option) => (
                  <Toggle key={option.key} value={option.key}>
                    {option.label}
                  </Toggle>
                ))}
              </ToggleGroup>
            )}
          </div>

          {activeTab === "workflows" ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <ClockIcon aria-hidden className="size-3.5 shrink-0" />
              <T>Click any schedule to edit its run time</T>
            </span>
          ) : null}
        </div>

        {activeTab === "workflows" ? (
          <div className="overflow-hidden rounded-xl border border-border bg-card md:grid md:grid-cols-[minmax(200px,1.4fr)_minmax(200px,1.15fr)_minmax(115px,0.7fr)_auto] md:gap-x-3.5">
            <div className="hidden items-center border-b border-border bg-muted/50 px-4 py-2.5 text-2xs font-semibold text-muted-foreground md:col-span-4 md:grid md:grid-cols-subgrid">
              <span>
                <T>Workflow</T>
              </span>
              <span>
                <T>Schedule (click to edit)</T>
              </span>
              <span>
                <T>Latest status</T>
              </span>
              <span className="text-end">
                <T>Actions</T>
              </span>
            </div>

            {totalWorkflows === 0 ? (
              <div className="flex flex-col items-center gap-3 px-6 py-12 text-center md:col-span-4">
                <span className="grid size-10 place-items-center rounded-xl bg-muted text-muted-foreground">
                  <WorkflowIcon className="size-5" />
                </span>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-foreground">
                    <T>No workflows defined yet</T>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <T>
                      Create your first workflow definition file to run it on a schedule or
                      manually.
                    </T>
                  </p>
                </div>
                <Button size="sm" onClick={() => openFile(null)}>
                  <FileCode2Icon />
                  <T>Create workflow</T>
                </Button>
              </div>
            ) : filteredWorkflows.length === 0 ? (
              <div className="flex flex-col items-center gap-2.5 px-6 py-10 text-center md:col-span-4">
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
              <div className="divide-y divide-border md:col-span-4 md:grid md:grid-cols-subgrid">
                {filteredWorkflows.map((w) => {
                  const fileName = definitionFileByTag.get(`${w.name}@${w.version}`) ?? null;
                  const latestNode = latestByWorkflow.get(w.name) ?? null;
                  const attentionNode = attentionByWorkflow.get(w.name) ?? null;
                  const displayNode = attentionNode ?? latestNode;
                  const attentionQuestion =
                    attentionNode === null ? null : firstOpenQuestion(attentionNode);
                  const displayState =
                    displayNode === null
                      ? { tone: "quiet" as const, word: gt`Never run` }
                      : workflowRunState(displayNode, m);

                  const isScheduled = (w.schedules?.length ?? 0) > 0;
                  const isManual = !isScheduled && w.triggers.length === 0;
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
                        "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2.5 px-3.5 py-3.5 transition-colors hover:bg-muted/35 md:col-span-4 md:grid-cols-subgrid md:items-center md:gap-y-0 md:px-4 md:py-3.5",
                        flashedWorkflow === w.name && "bg-primary/8",
                      )}
                    >
                      <button
                        type="button"
                        onClick={openPrimaryView}
                        className="group flex min-w-0 cursor-pointer items-center gap-3 rounded-lg text-start focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      >
                        <span
                          aria-hidden
                          className={cn(
                            "grid size-9 shrink-0 place-items-center rounded-lg",
                            workflowTileToneClass(w.name),
                          )}
                        >
                          <WorkflowIcon className="size-4.5" />
                        </span>
                        <span className="min-w-0 flex-1">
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
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                            {subtitle}
                          </span>
                        </span>
                      </button>

                      <div className="flex min-w-0 flex-col items-start gap-1 max-md:col-span-2">
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => setEditing(w)}
                          aria-label={gt`Edit schedule for ${{ name: w.name }}: ${{ schedule: schedSummary.label }}`}
                          className={cn(
                            "group inline-flex max-w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs shadow-xs transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-55 max-md:w-full max-md:px-3 max-md:py-2",
                            isManual
                              ? "border-dashed border-border bg-muted/40 font-medium text-muted-foreground hover:border-solid hover:border-primary/45 hover:bg-primary/6 hover:text-primary"
                              : "border-border bg-background font-semibold text-foreground hover:border-primary/45 hover:bg-primary/6 hover:text-primary max-md:bg-muted/35",
                          )}
                        >
                          <span className="inline-flex min-w-0 items-center gap-1.5">
                            <ClockIcon
                              aria-hidden
                              className={cn(
                                "size-3.5 shrink-0",
                                isManual
                                  ? "text-muted-foreground group-hover:text-primary"
                                  : "text-primary",
                              )}
                            />
                            <span className="truncate tabular-nums">{schedSummary.label}</span>
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1">
                            <PencilIcon
                              aria-hidden
                              className="hidden size-3 text-muted-foreground/75 transition-colors group-hover:text-primary md:inline-block"
                            />
                            <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-2xs font-semibold text-primary md:hidden">
                              <PencilIcon aria-hidden className="size-3" />
                              <span>{isManual ? <T>Set schedule</T> : <T>Edit</T>}</span>
                            </span>
                          </span>
                        </button>
                        <span className="max-w-full truncate ps-0.5 text-2xs text-muted-foreground tabular-nums">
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

                      <div className="flex flex-col items-start gap-1 max-md:col-start-2 max-md:row-start-1 max-md:items-end">
                        <StatusPill tone={displayState.tone} label={displayState.word} />
                        <span className="ps-0.5 text-2xs text-muted-foreground tabular-nums">
                          {displayNode !== null ? (
                            <RelativeLabel value={displayNode.run.updatedAt} />
                          ) : (
                            <T>No runs yet</T>
                          )}
                        </span>
                      </div>

                      <div className="flex items-center justify-end gap-1.5 max-md:col-span-2 max-md:grid max-md:grid-flow-col max-md:auto-cols-fr max-md:gap-2">
                        {attentionNode !== null ? (
                          <Button
                            size="xs"
                            variant="warning-outline"
                            onClick={() =>
                              attentionQuestion !== null
                                ? openQueueRun(attentionNode.run.runId)
                                : openRun(attentionNode.run.runId)
                            }
                          >
                            <T>Review</T>
                          </Button>
                        ) : null}
                        <span className="hidden md:inline-flex">
                          <Button
                            size="xs"
                            variant="outline"
                            disabled={!canEdit}
                            onClick={() => setEditing(w)}
                          >
                            <ClockIcon />
                            {isManual ? <T>Set schedule</T> : <T>Edit schedule</T>}
                          </Button>
                        </span>
                        {displayNode !== null ? (
                          <Button
                            size="xs"
                            variant="ghost-muted"
                            aria-label={gt`View details for ${{ name: w.name }}`}
                            onClick={() => openRun(displayNode.run.runId)}
                          >
                            <T>Details</T>
                            <ChevronRightIcon />
                          </Button>
                        ) : (
                          <Button
                            size="xs"
                            variant="ghost-muted"
                            aria-label={gt`Open definition for ${{ name: w.name }}`}
                            onClick={() => openFile(fileName)}
                          >
                            <T>Code</T>
                            <ChevronRightIcon />
                          </Button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card md:grid md:grid-cols-[minmax(190px,1.35fr)_minmax(150px,0.95fr)_minmax(115px,0.75fr)_auto] md:gap-x-3.5">
            <div className="hidden items-center border-b border-border bg-muted/50 px-4 py-2.5 text-2xs font-semibold text-muted-foreground md:col-span-4 md:grid md:grid-cols-subgrid">
              <span>
                <T>Workflow / Run</T>
              </span>
              <span>
                <T>Started & duration</T>
              </span>
              <span>
                <T>Status</T>
              </span>
              <span className="text-end">
                <T>Actions</T>
              </span>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="flex flex-col items-center gap-2.5 px-6 py-10 text-center md:col-span-4">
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
              <div className="divide-y divide-border md:col-span-4 md:grid md:grid-cols-subgrid">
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
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2.5 px-3.5 py-3.5 transition-colors hover:bg-muted/35 md:col-span-4 md:grid-cols-subgrid md:items-center md:gap-y-0 md:px-4 md:py-3.5"
                    >
                      <button
                        type="button"
                        onClick={() => openRun(node.run.runId)}
                        className="group flex min-w-0 cursor-pointer items-center gap-3 rounded-lg text-start focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      >
                        <span
                          aria-hidden
                          className={cn(
                            "grid size-9 shrink-0 place-items-center rounded-lg",
                            workflowTileToneClass(node.run.workflow),
                          )}
                        >
                          <WorkflowIcon className="size-4.5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-foreground transition-colors group-hover:text-primary">
                              {node.run.title || node.run.workflow}
                            </span>
                            <span className="shrink-0 font-mono text-2xs text-muted-foreground">
                              {node.run.workflow}
                            </span>
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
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

                      <div className="flex flex-col gap-0.5 max-md:col-span-2">
                        <span className="text-xs font-medium text-foreground tabular-nums">
                          {startedText}
                        </span>
                        <span className="text-2xs text-muted-foreground tabular-nums">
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

                      <div className="flex flex-col items-start gap-1 max-md:col-start-2 max-md:row-start-1 max-md:items-end">
                        <StatusPill tone={state.tone} label={state.word} />
                      </div>

                      <div className="flex items-center justify-end gap-1.5 max-md:col-span-2 max-md:grid max-md:grid-flow-col max-md:auto-cols-fr max-md:gap-2">
                        {workflow !== null && canEdit ? (
                          <Button size="xs" variant="outline" onClick={() => setEditing(workflow)}>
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

        {serverTimeZone !== undefined ? (
          <footer className="mt-3.5 flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs text-muted-foreground">
            <span>
              <T>
                Schedules are triggered by the server in the{" "}
                <strong className="font-medium text-foreground">
                  <Var>{serverTimeZone}</Var>
                </strong>{" "}
                time zone.
              </T>
            </span>
          </footer>
        ) : null}
      </WorkspacePageContainer>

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
    </div>
  );
}
