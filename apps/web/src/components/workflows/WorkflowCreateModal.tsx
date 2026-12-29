import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { useAtomValue } from "@effect/atom-react";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { WorkflowDefinitionProblem } from "@t3tools/contracts/workflow";
import { T, useGT, useLocale } from "gt-react";
import {
  CircleAlertIcon,
  ClockIcon,
  Code2Icon,
  FileCode2Icon,
  ShieldCheckIcon,
  WorkflowIcon,
  ZapIcon,
} from "~/lib/appIcons";
import { Suspense, useId, useState } from "react";

import { useRenderedAppearance } from "../../hooks/useTheme";
import { cn } from "../../lib/utils";
import { useProjects, useServerConfigs } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { RenderErrorBoundary } from "../RenderErrorBoundary";
import { HighlightedTokens } from "../chat/HighlightedTokens";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { RadioGroup } from "../ui/radio-group";
import { ScrollArea } from "../ui/scroll-area";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import {
  buildWorkflowTemplateSource,
  createInitialWorkflowDraft,
  validateWorkflowCreateDraft,
  WORKFLOW_TEMPLATE_DEFAULTS,
  workflowFileNameFromInput,
  type WorkflowCreateFrequency,
  type WorkflowCreateTemplateId,
} from "./workflowCreate.logic";
import { formatTimeZoneShort, type WorkflowIntervalUnit } from "./workflowSchedule.logic";

const NO_PROJECT_VALUE = "__none__";

const TEMPLATE_TILE_CLASSES: Readonly<Record<WorkflowCreateTemplateId, string>> = {
  "scheduled-agent": "bg-info/15 text-info-foreground",
  approval: "bg-warning/18 text-warning-foreground",
  event: "bg-success/15 text-success-foreground",
  blank: "bg-primary/15 text-primary",
};

function TemplateIcon({ template }: { readonly template: WorkflowCreateTemplateId }) {
  switch (template) {
    case "scheduled-agent":
      return <ClockIcon className="size-3.5" aria-hidden />;
    case "approval":
      return <ShieldCheckIcon className="size-3.5" aria-hidden />;
    case "event":
      return <ZapIcon className="size-3.5" aria-hidden />;
    case "blank":
      return <Code2Icon className="size-3.5" aria-hidden />;
  }
}

export default function WorkflowCreateModal({
  environmentId,
  close,
  onCreated,
  onOpenInEditor,
  onOpenDefinitions,
}: {
  readonly environmentId: EnvironmentId;
  readonly close: () => void;
  readonly onCreated: (
    workflowName: string,
    fileName: string,
    problems: ReadonlyArray<WorkflowDefinitionProblem>,
  ) => void;
  readonly onOpenInEditor: (fileName: string, draftSource: string) => void;
  readonly onOpenDefinitions: () => void;
}) {
  const gt = useGT();
  const locale = useLocale();
  const resolvedTheme = useRenderedAppearance();
  const nameInputId = useId();
  const projectSelectId = useId();
  const timeInputId = useId();
  const intervalInputId = useId();
  const briefInputId = useId();

  const defs = useEnvironmentQuery(
    serverEnvironment.workflowDefinition({ environmentId, input: {} }),
  );
  const live = useEnvironmentQuery(serverEnvironment.workflowsLive({ environmentId, input: {} }));
  const canSave = useAtomValue(
    serverEnvironment.saveWorkflowDefinition.permissionAtom(environmentId),
  );
  const save = useAtomCommand(serverEnvironment.saveWorkflowDefinition, {
    label: "workflow definition create",
    reportFailure: false,
  });

  const allProjects = useProjects();
  const serverConfigs = useServerConfigs();
  const scratchWorkspaceRoot = serverConfigs.get(environmentId)?.scratchWorkspaceRoot;
  const environmentProjects: Array<{
    readonly title: string;
    readonly workspaceRoot: string;
    readonly pinned: boolean;
  }> = [];
  const seenRoots = new Set<string>();
  for (const project of allProjects) {
    if (
      project.environmentId !== environmentId ||
      project.archivedAt != null ||
      isScratchProject(project, scratchWorkspaceRoot)
    ) {
      continue;
    }
    if (seenRoots.has(project.workspaceRoot)) continue;
    seenRoots.add(project.workspaceRoot);
    environmentProjects.push({
      title: project.title,
      workspaceRoot: project.workspaceRoot,
      pinned: project.pinnedAt != null,
    });
  }
  environmentProjects.sort((left, right) => {
    if (left.pinned !== right.pinned) return left.pinned ? -1 : 1;
    return left.title.localeCompare(right.title);
  });

  const [template, setTemplate] = useState<WorkflowCreateTemplateId>("scheduled-agent");
  const initialDefaults = createInitialWorkflowDraft();
  const [name, setName] = useState(initialDefaults.name);
  const [nameTouched, setNameTouched] = useState(false);
  const [projectChoice, setProjectChoice] = useState<string | null>(null);
  const [frequency, setFrequency] = useState<WorkflowCreateFrequency>(initialDefaults.frequency);
  const [timeOfDay, setTimeOfDay] = useState(initialDefaults.timeOfDay);
  const [intervalValue, setIntervalValue] = useState(initialDefaults.intervalValue);
  const [intervalUnit, setIntervalUnit] = useState<WorkflowIntervalUnit>(
    initialDefaults.intervalUnit,
  );
  const [brief, setBrief] = useState(initialDefaults.brief);
  const [briefTouched, setBriefTouched] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const defaultProjectPath = environmentProjects[0]?.workspaceRoot ?? "";
  const resolvedProjectPath = projectChoice === null ? defaultProjectPath : projectChoice;
  const selectValue = resolvedProjectPath === "" ? NO_PROJECT_VALUE : resolvedProjectPath;
  const selectedProjectLabel =
    environmentProjects.find((project) => project.workspaceRoot === resolvedProjectPath)?.title ??
    gt`No project (set later)`;

  const draft = {
    template,
    name,
    projectPath: resolvedProjectPath,
    frequency,
    timeOfDay,
    intervalValue,
    intervalUnit,
    brief,
  };

  const existingFiles = new Set((defs.data?.files ?? []).map((entry) => entry.name));
  const validationError = validateWorkflowCreateDraft(draft, existingFiles);
  const previewFileName = workflowFileNameFromInput(name) || "workflow.ts";
  const generated = buildWorkflowTemplateSource(draft);

  const serverTimeZone = live.data?.workflows.find((w) => w.timeZone !== undefined)?.timeZone;
  const zoneShort = formatTimeZoneShort(serverTimeZone, locale);
  const isSingle = defs.data?.single === true;
  const previewPath = defs.data?.directory
    ? `${defs.data.directory}/${generated.fileName}`
    : `~/.t3/workflows/${generated.fileName}`;

  const selectTemplate = (next: WorkflowCreateTemplateId) => {
    setError("");
    setTemplate(next);
    const preset = WORKFLOW_TEMPLATE_DEFAULTS[next];
    if (!nameTouched) {
      setName(preset.name);
    }
    setFrequency(preset.frequency);
    if (!briefTouched) {
      setBrief(preset.brief);
    }
  };

  const templates: ReadonlyArray<{
    readonly id: WorkflowCreateTemplateId;
    readonly title: string;
    readonly description: string;
  }> = [
    {
      id: "scheduled-agent",
      title: gt`Scheduled agent`,
      description: gt`Run an agent on a schedule for reviews or summaries`,
    },
    {
      id: "approval",
      title: gt`Approval pipeline`,
      description: gt`Run checks first, then pause for your approval`,
    },
    {
      id: "event",
      title: gt`Event webhook`,
      description: gt`Trigger automatically from an incoming webhook`,
    },
    {
      id: "blank",
      title: gt`Blank TypeScript`,
      description: gt`Start with a minimal scaffold and open the editor`,
    },
  ];

  const frequencyOptions: ReadonlyArray<{
    readonly id: WorkflowCreateFrequency;
    readonly label: string;
  }> = [
    { id: "daily", label: gt`Daily` },
    { id: "weekdays", label: gt`Weekdays` },
    { id: "interval", label: gt`Interval` },
    { id: "manual", label: gt`Manual` },
  ];

  const unitLabels: Readonly<Record<WorkflowIntervalUnit, string>> = {
    minutes: gt`Minutes`,
    hours: gt`Hours`,
  };

  const validationMessage =
    validationError === "empty_name"
      ? gt`Enter a workflow name.`
      : validationError === "invalid_name"
        ? gt`Use letters, digits, underscores, or dashes for the workflow name.`
        : validationError === "duplicate_file"
          ? gt`${{ file: previewFileName }} already exists. Choose a different name or edit it in Definitions.`
          : validationError === "invalid_schedule"
            ? gt`Enter a valid schedule time or interval.`
            : null;

  const definitionsLoadError = defs.data === null && defs.error !== null;
  const definitionsLoaded = defs.data !== null;
  const canCreate = !busy && definitionsLoaded && !isSingle && canSave && validationError === null;
  const canOpenInEditor = canCreate;

  const handleCreate = async () => {
    if (!canCreate) return;
    setError("");
    setBusy(true);
    const result = await save({
      environmentId,
      input: {
        name: generated.fileName,
        source: generated.source,
      },
    });
    setBusy(false);
    if (result._tag === "Failure") {
      if (isAtomCommandInterrupted(result)) return;
      const failure = squashAtomCommandFailure(result);
      const message =
        failure !== null && typeof failure === "object" && "message" in failure
          ? String(failure.message)
          : String(failure);
      setError(message || gt`Could not create workflow`);
      return;
    }
    if (!result.value.changed) {
      const problemsText = result.value.problems.map((problem) => problem.message).join("\n");
      setError(problemsText || gt`Could not create workflow`);
      return;
    }
    onCreated(generated.workflowName, generated.fileName, result.value.problems);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2.5 pe-8">
            <span
              aria-hidden
              className="grid size-7 shrink-0 place-items-center rounded-md bg-primary/15 text-primary"
            >
              <WorkflowIcon className="size-3.5" />
            </span>
            <div className="min-w-0 space-y-0.5">
              <DialogTitle size="sm">
                <T>New workflow</T>
              </DialogTitle>
              <DialogDescription size="sm">
                <T>Choose a template and trigger; saved files hot-reload automatically</T>
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <DialogPanel>
          {isSingle ? (
            <div className="space-y-3 rounded-xl border border-warning/35 bg-warning-surface p-4 text-xs text-warning-foreground">
              <div className="flex items-start gap-2.5">
                <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
                <p>
                  <T>
                    This server is configured with a single workflow file, so additional workflow
                    files cannot be created here.
                  </T>
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={onOpenDefinitions}>
                <FileCode2Icon />
                <T context="workflow definition files">Open definitions</T>
              </Button>
            </div>
          ) : !canSave ? (
            <div className="space-y-3 rounded-xl border border-border bg-muted/40 p-4 text-xs text-muted-foreground">
              <p>
                <T>You do not have permission to create or edit workflow definition files.</T>
              </p>
              <Button size="sm" variant="outline" onClick={onOpenDefinitions}>
                <FileCode2Icon />
                <T context="workflow definition files">View definitions</T>
              </Button>
            </div>
          ) : definitionsLoadError ? (
            <div
              role="alert"
              className="space-y-3 rounded-xl border border-destructive/30 bg-error-surface p-4 text-xs text-destructive-foreground"
            >
              <div className="flex items-start gap-2.5">
                <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
                <div className="min-w-0 space-y-1">
                  <p className="font-medium">{gt`Could not read the workflow files`}</p>
                  <p className="whitespace-pre-wrap">{defs.error}</p>
                </div>
              </div>
              <Button size="sm" variant="outline" disabled={defs.isPending} onClick={defs.refresh}>
                <T>Retry</T>
              </Button>
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <div className="flex min-h-4.5 items-baseline justify-between gap-2 text-xs">
                  <span className="font-semibold text-foreground">
                    <T>Starter template</T>
                  </span>
                </div>
                <RadioGroup
                  aria-label={gt`Starter template`}
                  disabled={busy}
                  value={template}
                  onValueChange={(value) => {
                    if (
                      value === "scheduled-agent" ||
                      value === "approval" ||
                      value === "event" ||
                      value === "blank"
                    ) {
                      selectTemplate(value);
                    }
                  }}
                  className="grid grid-cols-1 sm:grid-cols-2 sm:auto-rows-fr"
                >
                  {templates.map((item) => (
                    <RadioPrimitive.Root
                      key={item.id}
                      value={item.id}
                      className="flex h-full w-full cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-background px-2.5 py-2 text-start transition-colors hover:border-primary/45 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-checked:border-primary data-checked:bg-primary/8 data-checked:shadow-xs data-disabled:pointer-events-none data-disabled:opacity-50"
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "grid size-6.5 shrink-0 place-items-center rounded-md",
                          TEMPLATE_TILE_CLASSES[item.id],
                        )}
                      >
                        <TemplateIcon template={item.id} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs leading-tight font-semibold text-foreground">
                          {item.title}
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-2xs leading-snug text-muted-foreground">
                          {item.description}
                        </span>
                      </span>
                    </RadioPrimitive.Root>
                  ))}
                </RadioGroup>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
                <div className="space-y-1.5">
                  <div className="flex min-h-4.5 items-baseline justify-between gap-2 text-xs">
                    <label htmlFor={nameInputId} className="font-semibold text-foreground">
                      <T>Workflow name</T>
                    </label>
                    <span className="truncate font-mono text-2xs text-muted-foreground">
                      {previewFileName}
                    </span>
                  </div>
                  <Input
                    id={nameInputId}
                    font="mono"
                    disabled={busy}
                    aria-invalid={
                      validationError === "empty_name" ||
                      validationError === "invalid_name" ||
                      validationError === "duplicate_file"
                        ? true
                        : undefined
                    }
                    placeholder="daily-review"
                    value={name}
                    onChange={(event) => {
                      setError("");
                      setNameTouched(true);
                      setName(event.target.value);
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex min-h-4.5 items-baseline justify-between gap-2 text-xs">
                    <label htmlFor={projectSelectId} className="font-semibold text-foreground">
                      <T>Target project</T>
                    </label>
                  </div>
                  <Select
                    value={selectValue}
                    disabled={busy}
                    onValueChange={(value) => {
                      if (value === null) return;
                      setError("");
                      setProjectChoice(value === NO_PROJECT_VALUE ? "" : value);
                    }}
                  >
                    <SelectTrigger id={projectSelectId} aria-label={gt`Target project`}>
                      <SelectValue>{selectedProjectLabel}</SelectValue>
                    </SelectTrigger>
                    <SelectPopup>
                      {environmentProjects.map((project) => (
                        <SelectItem key={project.workspaceRoot} value={project.workspaceRoot}>
                          {project.title}
                        </SelectItem>
                      ))}
                      <SelectItem value={NO_PROJECT_VALUE}>
                        <T>No project (set later)</T>
                      </SelectItem>
                    </SelectPopup>
                  </Select>
                </div>
              </div>

              {template !== "event" ? (
                <div className="space-y-1.5">
                  <div className="flex min-h-4.5 items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold text-foreground">
                      <T>Trigger</T>
                    </span>
                    {zoneShort === undefined ? null : (
                      <span className="font-mono text-2xs text-muted-foreground tabular-nums">
                        {zoneShort}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <ToggleGroup
                      aria-label={gt`Trigger`}
                      variant="segmented"
                      size="segmented-lg"
                      disabled={busy}
                      value={[frequency]}
                      onValueChange={([next]) => {
                        if (
                          next === "daily" ||
                          next === "weekdays" ||
                          next === "interval" ||
                          next === "manual"
                        ) {
                          setError("");
                          setFrequency(next);
                        }
                      }}
                    >
                      {frequencyOptions.map((option) => (
                        <Toggle key={option.id} value={option.id}>
                          {option.label}
                        </Toggle>
                      ))}
                    </ToggleGroup>

                    {frequency === "daily" || frequency === "weekdays" ? (
                      <div className="flex items-center gap-2">
                        <label htmlFor={timeInputId} className="text-xs text-muted-foreground">
                          <T>Time</T>
                        </label>
                        <div className="w-28">
                          <Input
                            id={timeInputId}
                            type="time"
                            nativeInput
                            font="mono"
                            disabled={busy}
                            value={timeOfDay}
                            onChange={(event) => {
                              setError("");
                              setTimeOfDay(event.target.value);
                            }}
                          />
                        </div>
                      </div>
                    ) : null}

                    {frequency === "interval" ? (
                      <div className="flex items-center gap-2">
                        <label htmlFor={intervalInputId} className="text-xs text-muted-foreground">
                          <T>Every</T>
                        </label>
                        <div className="w-20">
                          <Input
                            id={intervalInputId}
                            type="number"
                            nativeInput
                            min={1}
                            step={1}
                            font="mono"
                            disabled={busy}
                            aria-invalid={validationError === "invalid_schedule" ? true : undefined}
                            value={intervalValue}
                            onChange={(event) => {
                              setError("");
                              setIntervalValue(event.target.value);
                            }}
                          />
                        </div>
                        <div className="w-28">
                          <Select
                            value={intervalUnit}
                            disabled={busy}
                            onValueChange={(value) => {
                              if (value === "minutes" || value === "hours") {
                                setError("");
                                setIntervalUnit(value);
                              }
                            }}
                          >
                            <SelectTrigger aria-label={gt`Interval unit`}>
                              <SelectValue>{unitLabels[intervalUnit]}</SelectValue>
                            </SelectTrigger>
                            <SelectPopup>
                              <SelectItem value="minutes">{unitLabels.minutes}</SelectItem>
                              <SelectItem value="hours">{unitLabels.hours}</SelectItem>
                            </SelectPopup>
                          </Select>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {template !== "blank" ? (
                <div className="space-y-1.5">
                  <div className="flex min-h-4.5 items-baseline justify-between gap-2 text-xs">
                    <label htmlFor={briefInputId} className="font-semibold text-foreground">
                      <T>Instructions (Agent prompt)</T>
                    </label>
                  </div>
                  <Textarea
                    id={briefInputId}
                    size="sm"
                    rows={2}
                    disabled={busy}
                    placeholder={gt`Describe what the agent should do…`}
                    value={brief}
                    onChange={(event) => {
                      setError("");
                      setBriefTouched(true);
                      setBrief(event.target.value);
                    }}
                  />
                </div>
              ) : null}

              <div className="overflow-hidden rounded-lg border border-border bg-muted/40">
                <div
                  className={cn(
                    "flex h-7 items-center justify-between gap-2 px-3 text-2xs text-muted-foreground",
                    previewOpen && "border-b border-border",
                  )}
                >
                  <span className="min-w-0 truncate font-mono">{previewPath}</span>
                  <button
                    type="button"
                    onClick={() => setPreviewOpen((open) => !open)}
                    className="shrink-0 cursor-pointer rounded-sm text-2xs font-medium text-primary hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    {previewOpen ? <T>Hide code preview</T> : <T>Show code preview</T>}
                  </button>
                </div>
                {previewOpen ? (
                  <ScrollArea className="h-auto max-h-56" radius="none" focusRing={false}>
                    <pre className="w-max min-w-full px-3 py-2.5 font-mono text-2xs leading-relaxed text-foreground">
                      <code>
                        <RenderErrorBoundary
                          resetKeys={[generated.source, resolvedTheme]}
                          fallback={generated.source}
                        >
                          <Suspense fallback={generated.source}>
                            <HighlightedTokens
                              code={generated.source}
                              language="typescript"
                              theme={resolvedTheme}
                            />
                          </Suspense>
                        </RenderErrorBoundary>
                      </code>
                    </pre>
                  </ScrollArea>
                ) : null}
              </div>

              {validationMessage !== null || error !== "" || defs.error !== null ? (
                <p
                  role="alert"
                  className="rounded-lg border border-destructive/30 bg-error-surface px-3 py-2 text-xs whitespace-pre-wrap text-destructive-foreground"
                >
                  {error !== "" ? error : (validationMessage ?? defs.error)}
                </p>
              ) : null}
            </>
          )}
        </DialogPanel>

        <DialogFooter>
          {!isSingle && canSave && !definitionsLoadError ? (
            <div className="sm:-ms-2 sm:me-auto">
              <Button
                variant="ghost-muted"
                size="sm"
                disabled={!canOpenInEditor}
                onClick={() => onOpenInEditor(generated.fileName, generated.source)}
              >
                <FileCode2Icon />
                <T>Edit in code editor</T>
              </Button>
            </div>
          ) : null}
          <Button variant="outline" size="sm" onClick={close} disabled={busy}>
            <T>Cancel</T>
          </Button>
          {!isSingle && canSave && !definitionsLoadError ? (
            <Button size="sm" disabled={!canCreate} onClick={() => void handleCreate()}>
              {busy ? <T>Creating…</T> : <T>Create workflow</T>}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
