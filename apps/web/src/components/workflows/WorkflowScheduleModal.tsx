import { useId, useState } from "react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { WorkflowSummary } from "@t3tools/contracts/workflow";
import { T, useGT, useLocale, useMessages, Var } from "gt-react";
import { CircleAlertIcon, FileCode2Icon, WorkflowIcon } from "~/lib/appIcons";

import { useNowMinute } from "../../hooks/useNowMinute";
import { useClientSettings } from "../../hooks/useSettings";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { cn } from "../../lib/utils";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { formatTimeOfDay } from "../../timestampFormat";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import {
  computeUpcomingRuns,
  draftToSchedule,
  formatIntervalPresetLabel,
  formatTimeZoneBadge,
  formatTimeZoneShort,
  formatUpcomingRun,
  formatWeekdayButtonLabel,
  formatWorkflowSchedule,
  QUICK_INTERVALS,
  QUICK_TIMES,
  schedulesEqual,
  scheduleToDraft,
  WEEKDAY_ORDER,
  workflowTileToneClass,
  type WorkflowIntervalUnit,
  type WorkflowScheduleDraft,
  type WorkflowScheduleFrequency,
} from "./workflowSchedule.logic";
import {
  formatTriggerExpression,
  locateWorkflowScheduleRewrite,
  type WorkflowScheduleRewriteFailureReason,
} from "./workflowScheduleRewrite.logic";

function UnsupportedReasonMessage({
  reason,
}: {
  readonly reason: WorkflowScheduleRewriteFailureReason;
}) {
  switch (reason) {
    case "multiple_triggers":
      return (
        <T>
          This workflow defines multiple triggers. Manage its schedule directly in the definition
          file.
        </T>
      );
    case "non_schedule_trigger":
      return (
        <T>
          This workflow starts from a webhook or repository event. Open its definition file to
          change triggers.
        </T>
      );
    case "complex_triggers":
      return (
        <T>This workflow uses a dynamic trigger expression that cannot be edited from this form.</T>
      );
    case "not_found":
      return (
        <T>
          Could not locate a literal workflow declaration for this version in the definition file.
        </T>
      );
  }
}

function WorkflowScheduleEditorBody({
  environmentId,
  workflow,
  fileName,
  initialSource,
  busy,
  onBusyChange,
  close,
  openFile,
  onSaved,
}: {
  readonly environmentId: EnvironmentId;
  readonly workflow: WorkflowSummary;
  readonly fileName: string;
  readonly initialSource: string;
  readonly busy: boolean;
  readonly onBusyChange: (next: boolean) => void;
  readonly close: () => void;
  readonly openFile: (file: string | null) => void;
  readonly onSaved: (workflowName: string, scheduleLabel: string) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const formattingLocale = useFormattingLocale();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const nowMinute = useNowMinute();
  const nowMs = Date.parse(`${nowMinute}:00.000Z`);
  const timeInputId = useId();
  const intervalInputId = useId();

  const save = useAtomCommand(serverEnvironment.saveWorkflowDefinition, {
    label: "workflow schedule",
    reportFailure: false,
  });

  const [baseline] = useState(initialSource);
  const initialSchedule = workflow.schedules?.[0]?.schedule;
  const savedNextAt = workflow.schedules?.[0]?.nextAt;
  const [draft, setDraft] = useState<WorkflowScheduleDraft>(() => scheduleToDraft(initialSchedule));
  const [error, setError] = useState("");

  const rewritePlan = locateWorkflowScheduleRewrite(baseline, workflow);
  const parsed = draftToSchedule(draft);
  const hasExistingSchedule = (workflow.schedules?.length ?? 0) > 0;
  const payloadBlocksSchedule = workflow.acceptsSchedule === false && !hasExistingSchedule;
  const canSaveSchedule = !payloadBlocksSchedule || (parsed.valid && parsed.schedule === null);

  const zoneBadge = formatTimeZoneBadge(workflow.timeZone, locale);
  const zoneShort = formatTimeZoneShort(workflow.timeZone, locale);
  const matchesSaved = parsed.valid && schedulesEqual(parsed.schedule, initialSchedule);
  const upcomingEpochs =
    parsed.valid && parsed.schedule !== null
      ? computeUpcomingRuns(parsed.schedule, {
          nowMs,
          ...(workflow.timeZone === undefined ? {} : { timeZone: workflow.timeZone }),
          ...(matchesSaved && savedNextAt !== undefined ? { serverNextAt: savedNextAt } : {}),
          count: 2,
        })
      : [];
  const upcomingFormatted = upcomingEpochs.map((epochMs) => ({
    epochMs,
    ...formatUpcomingRun(epochMs, {
      nowMs,
      ...(workflow.timeZone === undefined ? {} : { timeZone: workflow.timeZone }),
      timestampFormat,
      locale,
      ...(formattingLocale === undefined ? {} : { formattingLocale }),
      resolve: m,
    }),
  }));

  const selectFrequency = (frequency: WorkflowScheduleFrequency) => {
    setError("");
    setDraft((current) => ({
      ...current,
      frequency,
      timeOfDay: current.timeOfDay || "09:00",
      weekdays:
        frequency === "weekdays"
          ? [1, 2, 3, 4, 5]
          : frequency === "weekly" &&
              (current.weekdays.length === 0 || current.weekdays.length === 7)
            ? [1, 3, 5]
            : current.weekdays,
    }));
  };

  const toggleWeekday = (day: number) => {
    setError("");
    setDraft((current) => {
      if (current.weekdays.includes(day)) {
        if (current.weekdays.length <= 1) return current;
        return {
          ...current,
          weekdays: current.weekdays.filter((candidate) => candidate !== day),
        };
      }
      return {
        ...current,
        weekdays: [...current.weekdays, day].toSorted((left, right) => left - right),
      };
    });
  };

  const pickIntervalPreset = (minutes: number) => {
    setError("");
    const useHours = minutes >= 60 && minutes % 60 === 0;
    setDraft((current) => ({
      ...current,
      intervalValue: String(useHours ? minutes / 60 : minutes),
      intervalUnit: useHours ? "hours" : "minutes",
    }));
  };

  const handleSave = async () => {
    if (!rewritePlan.editable || !parsed.valid || !canSaveSchedule || busy) return;
    const expression = formatTriggerExpression(parsed.schedule);
    const nextSource = rewritePlan.apply(expression);
    const savedLabel =
      parsed.schedule === null
        ? gt`Manual trigger`
        : formatWorkflowSchedule(parsed.schedule, {
            timestampFormat,
            locale,
            resolve: m,
          });
    setError("");
    onBusyChange(true);
    const result = await save({
      environmentId,
      input: {
        name: fileName,
        source: nextSource,
        expectedSource: baseline,
      },
    });
    onBusyChange(false);
    if (result._tag === "Failure") {
      if (isAtomCommandInterrupted(result)) return;
      const failure = squashAtomCommandFailure(result);
      const message =
        failure !== null && typeof failure === "object" && "message" in failure
          ? String(failure.message)
          : String(failure);
      setError(message || gt`Could not save the schedule`);
      return;
    }
    if (result.value.problems.length > 0) {
      setError(result.value.problems.map((problem) => problem.message).join("\n"));
      return;
    }
    onSaved(workflow.name, savedLabel);
    close();
  };

  const frequencyOptions: ReadonlyArray<{
    readonly id: WorkflowScheduleFrequency;
    readonly label: string;
  }> = [
    { id: "daily", label: gt`Daily` },
    { id: "weekdays", label: gt`Weekdays` },
    { id: "weekly", label: gt`Weekly` },
    { id: "interval", label: gt`Interval` },
    { id: "manual", label: gt`Manual` },
  ];

  const unitLabels: Readonly<Record<WorkflowIntervalUnit, string>> = {
    minutes: gt`Minutes`,
    hours: gt`Hours`,
  };

  const showDays = draft.frequency === "weekly";
  const showTime =
    draft.frequency === "daily" || draft.frequency === "weekdays" || draft.frequency === "weekly";
  const showInterval = draft.frequency === "interval";
  const activeIntervalMinutes =
    parsed.valid && parsed.schedule?.type === "interval"
      ? Math.round(parsed.schedule.everyMs / 60_000)
      : null;

  return (
    <>
      <DialogPanel>
        {!rewritePlan.editable ? (
          <div className="space-y-3 rounded-xl border border-border bg-muted/40 p-4">
            <p className="text-sm text-foreground">
              <UnsupportedReasonMessage reason={rewritePlan.reason} />
            </p>
            <Button size="sm" variant="outline" onClick={() => openFile(fileName)}>
              <FileCode2Icon />
              <T>Edit in definition</T>
            </Button>
          </div>
        ) : (
          <>
            {payloadBlocksSchedule ? (
              <div className="flex items-start gap-2.5 rounded-xl border border-warning/35 bg-warning-surface p-3 text-xs text-warning-foreground">
                <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
                <div className="min-w-0 flex-1 space-y-2">
                  <p>
                    <T>
                      This workflow requires custom payload fields, so it cannot run on a schedule
                      until its payload accepts <code className="font-mono">T3.Tick</code> or an
                      empty object.
                    </T>
                  </p>
                  <Button size="xs" variant="outline" onClick={() => openFile(fileName)}>
                    <FileCode2Icon />
                    <T>Edit in definition</T>
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground">
                  <T>Repeat frequency</T>
                </span>
                <span className="text-muted-foreground">
                  <T>Choose an automatic schedule or manual</T>
                </span>
              </div>
              <div
                role="radiogroup"
                aria-label={gt`Repeat frequency`}
                className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-muted/50 p-1 sm:grid-cols-5"
              >
                {frequencyOptions.map((option) => {
                  const active = draft.frequency === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={busy}
                      onClick={() => selectFrequency(option.id)}
                      className={cn(
                        "h-8 cursor-pointer rounded-md px-2 text-xs transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
                        active
                          ? "bg-background font-semibold text-primary shadow-xs border border-primary/25"
                          : "font-medium text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {showDays ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-foreground">
                    <T>Run days</T>
                  </span>
                  <span className="text-muted-foreground">
                    <T>Select at least 1 day</T>
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {WEEKDAY_ORDER.map((day) => {
                    const active = draft.weekdays.includes(day);
                    const { short, full } = formatWeekdayButtonLabel(day, locale);
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={active}
                        aria-label={full}
                        disabled={busy}
                        onClick={() => toggleWeekday(day)}
                        className={cn(
                          "h-8 cursor-pointer rounded-lg border text-xs font-semibold transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
                          active
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background text-muted-foreground hover:border-input hover:text-foreground",
                        )}
                      >
                        {short}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {showTime ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label htmlFor={timeInputId} className="font-semibold text-foreground">
                    <T>Run time</T>
                  </label>
                  {zoneShort === undefined ? null : (
                    <span className="text-muted-foreground tabular-nums">{zoneShort}</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="w-36">
                    <Input
                      id={timeInputId}
                      type="time"
                      nativeInput
                      font="mono"
                      disabled={busy}
                      value={draft.timeOfDay}
                      onChange={(event) => {
                        setError("");
                        setDraft((current) => ({ ...current, timeOfDay: event.target.value }));
                      }}
                    />
                  </div>
                  <span className="text-xs text-muted-foreground">
                    <T>Or pick a common time</T>
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_TIMES.map((preset) => {
                    const active = draft.timeOfDay === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setError("");
                          setDraft((current) => ({ ...current, timeOfDay: preset }));
                        }}
                        className={cn(
                          "h-7 cursor-pointer rounded-md border px-2.5 text-xs tabular-nums transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
                          active
                            ? "border-primary bg-primary/10 font-semibold text-primary"
                            : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:bg-primary/5 hover:text-foreground",
                        )}
                      >
                        {formatTimeOfDay(preset, timestampFormat)}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {showInterval ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label htmlFor={intervalInputId} className="font-semibold text-foreground">
                    <T>Repeat interval</T>
                  </label>
                  <span className="text-muted-foreground">
                    <T>Minimum 1 minute</T>
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_INTERVALS.map((minutes) => {
                    const active = activeIntervalMinutes === minutes;
                    return (
                      <button
                        key={minutes}
                        type="button"
                        disabled={busy}
                        onClick={() => pickIntervalPreset(minutes)}
                        className={cn(
                          "h-7 cursor-pointer rounded-md border px-2.5 text-xs tabular-nums transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
                          active
                            ? "border-primary bg-primary/10 font-semibold text-primary"
                            : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:bg-primary/5 hover:text-foreground",
                        )}
                      >
                        {formatIntervalPresetLabel(minutes, m)}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-28">
                    <Input
                      id={intervalInputId}
                      type="number"
                      nativeInput
                      min={1}
                      step={1}
                      font="mono"
                      disabled={busy}
                      value={draft.intervalValue}
                      onChange={(event) => {
                        setError("");
                        setDraft((current) => ({ ...current, intervalValue: event.target.value }));
                      }}
                    />
                  </div>
                  <div className="w-32">
                    <Select
                      value={draft.intervalUnit}
                      disabled={busy}
                      onValueChange={(value) => {
                        if (value === "minutes" || value === "hours") {
                          setError("");
                          setDraft((current) => ({ ...current, intervalUnit: value }));
                        }
                      }}
                    >
                      <SelectTrigger aria-label={gt`Interval unit`}>
                        <SelectValue>{unitLabels[draft.intervalUnit]}</SelectValue>
                      </SelectTrigger>
                      <SelectPopup>
                        <SelectItem value="minutes">{unitLabels.minutes}</SelectItem>
                        <SelectItem value="hours">{unitLabels.hours}</SelectItem>
                      </SelectPopup>
                    </Select>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="rounded-xl border border-border bg-muted/40 p-3.5">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-2xs text-muted-foreground">
                <span>
                  <T>Schedule preview</T>
                </span>
                {zoneBadge === null ? null : <span className="tabular-nums">{zoneBadge}</span>}
              </div>
              <div className="text-sm font-semibold text-foreground">
                {draft.frequency === "manual" ? (
                  <T>Manual trigger only, will not run automatically</T>
                ) : parsed.valid && parsed.schedule !== null ? (
                  <T>
                    <Var>
                      {formatWorkflowSchedule(parsed.schedule, {
                        timestampFormat,
                        locale,
                        resolve: m,
                      })}
                    </Var>{" "}
                    · Runs automatically
                  </T>
                ) : (
                  <T>Enter a valid schedule to preview upcoming runs</T>
                )}
              </div>
              <div className="mt-2.5 space-y-1 border-t border-dashed border-border pt-2.5 text-xs">
                {draft.frequency === "manual" ? (
                  <p className="text-muted-foreground">
                    <T>You can turn scheduling back on at any time from the workflows list.</T>
                  </p>
                ) : upcomingFormatted.length > 0 ? (
                  upcomingFormatted.map((item, idx) => (
                    <div
                      key={item.epochMs}
                      className="flex items-center justify-between gap-2 tabular-nums"
                    >
                      <span className="text-muted-foreground">
                        {idx === 0 ? <T>Next run</T> : <T>Following run</T>}
                      </span>
                      <strong className="font-medium text-foreground">
                        {item.when} · {item.relative}
                      </strong>
                    </div>
                  ))
                ) : (
                  <p className="text-muted-foreground">
                    <T>Pick a valid time or interval above to preview the next runs.</T>
                  </p>
                )}
              </div>
            </div>
          </>
        )}

        {error !== "" ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-error-surface px-3 py-2 text-xs whitespace-pre-wrap text-destructive-foreground"
          >
            {error}
          </p>
        ) : null}
      </DialogPanel>
      <DialogFooter>
        <Button
          variant="ghost-muted"
          size="sm"
          className="sm:me-auto"
          disabled={busy}
          onClick={() => openFile(fileName)}
        >
          <FileCode2Icon />
          <T>Edit in definition</T>
        </Button>
        <Button variant="outline" size="sm" onClick={close} disabled={busy}>
          <T>Cancel</T>
        </Button>
        {rewritePlan.editable ? (
          <Button
            size="sm"
            disabled={busy || !parsed.valid || !canSaveSchedule}
            onClick={() => void handleSave()}
          >
            {busy ? <T>Saving…</T> : <T>Save schedule</T>}
          </Button>
        ) : null}
      </DialogFooter>
    </>
  );
}

export default function WorkflowScheduleModal({
  environmentId,
  workflow,
  close,
  openFile,
  onSaved,
}: {
  readonly environmentId: EnvironmentId;
  readonly workflow: WorkflowSummary;
  readonly close: () => void;
  readonly openFile: (file: string | null) => void;
  readonly onSaved: (workflowName: string, scheduleLabel: string) => void;
}) {
  const gt = useGT();
  const defs = useEnvironmentQuery(
    serverEnvironment.workflowDefinition({ environmentId, input: {} }),
  );
  const [busy, setBusy] = useState(false);

  const file = defs.data?.files.find((candidate) =>
    candidate.workflows.includes(`${workflow.name}@${workflow.version}`),
  );
  const isManual = (workflow.schedules?.length ?? 0) === 0 && workflow.triggers.length === 0;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-3 pe-8">
            <span
              aria-hidden
              className={cn(
                "grid size-9 shrink-0 place-items-center rounded-lg",
                workflowTileToneClass(workflow.name),
              )}
            >
              <WorkflowIcon className="size-4.5" />
            </span>
            <div className="min-w-0">
              <span className="block truncate text-xs text-muted-foreground">{workflow.name}</span>
              <DialogTitle>{isManual ? gt`Set schedule` : gt`Edit schedule`}</DialogTitle>
            </div>
          </div>
        </DialogHeader>
        {file !== undefined ? (
          <WorkflowScheduleEditorBody
            key={`${file.name}:${workflow.name}:${workflow.version}`}
            environmentId={environmentId}
            workflow={workflow}
            fileName={file.name}
            initialSource={file.source}
            busy={busy}
            onBusyChange={setBusy}
            close={close}
            openFile={openFile}
            onSaved={onSaved}
          />
        ) : (
          <>
            <DialogPanel>
              {defs.data !== undefined ? (
                <div className="space-y-3 rounded-xl border border-border bg-muted/40 p-4">
                  <p className="text-sm text-foreground">
                    <T>
                      Could not find the definition file for this workflow. Open Definitions to
                      inspect it directly.
                    </T>
                  </p>
                  <Button size="sm" variant="outline" onClick={() => openFile(null)}>
                    <FileCode2Icon />
                    <T>Edit in definition</T>
                  </Button>
                </div>
              ) : defs.error ? (
                <div className="space-y-3">
                  <p
                    role="alert"
                    className="rounded-lg border border-destructive/30 bg-error-surface px-3 py-2 text-xs text-destructive-foreground"
                  >
                    {defs.error}
                  </p>
                  <Button size="sm" variant="outline" onClick={() => openFile(null)}>
                    <FileCode2Icon />
                    <T>Edit in definition</T>
                  </Button>
                </div>
              ) : (
                <p role="status" className="text-sm text-muted-foreground">
                  <T>Loading schedule editor…</T>
                </p>
              )}
            </DialogPanel>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={close}>
                <T>Cancel</T>
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogPopup>
    </Dialog>
  );
}
