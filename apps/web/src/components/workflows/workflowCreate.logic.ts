import { draftToSchedule, type WorkflowIntervalUnit } from "./workflowSchedule.logic";
import {
  formatTriggerExpression,
  type WorkflowEditableSchedule,
} from "./workflowScheduleRewrite.logic";

export type WorkflowCreateTemplateId = "scheduled-agent" | "approval" | "event" | "blank";
export type WorkflowCreateFrequency = "daily" | "weekdays" | "interval" | "manual";

export interface WorkflowCreateDraft {
  readonly template: WorkflowCreateTemplateId;
  readonly name: string;
  readonly projectPath: string;
  readonly frequency: WorkflowCreateFrequency;
  readonly timeOfDay: string;
  readonly intervalValue: string;
  readonly intervalUnit: WorkflowIntervalUnit;
  readonly brief: string;
}

export type WorkflowCreateValidationError =
  | "empty_name"
  | "invalid_name"
  | "duplicate_file"
  | "invalid_schedule";

const WORKFLOW_FILE_NAME_RE = /^[A-Za-z0-9_][\w.-]*\.(ts|mts|js|mjs)$/;

export const WORKFLOW_TEMPLATE_DEFAULTS: Readonly<
  Record<
    WorkflowCreateTemplateId,
    {
      readonly name: string;
      readonly frequency: WorkflowCreateFrequency;
      readonly brief: string;
    }
  >
> = {
  "scheduled-agent": {
    name: "daily-review",
    frequency: "daily",
    brief:
      "Inspect open pull requests and recent build failures from the last 24 hours, summarize key findings, and highlight items needing review.",
  },
  approval: {
    name: "release-approval",
    frequency: "manual",
    brief:
      "Check pending release changes and summarize deployment risks before requesting approval.",
  },
  event: {
    name: "webhook-triage",
    frequency: "manual",
    brief:
      "Inspect the incoming webhook payload, verify affected files in the project, and summarize next steps.",
  },
  blank: {
    name: "my-workflow",
    frequency: "manual",
    brief: "",
  },
};

export function createInitialWorkflowDraft(projectPath = ""): WorkflowCreateDraft {
  const preset = WORKFLOW_TEMPLATE_DEFAULTS["scheduled-agent"];
  return {
    template: "scheduled-agent",
    name: preset.name,
    projectPath,
    frequency: preset.frequency,
    timeOfDay: "09:00",
    intervalValue: "30",
    intervalUnit: "minutes",
    brief: preset.brief,
  };
}

export function normalizeWorkflowSlug(raw: string): string {
  const withoutExt = raw.trim().replace(/\.(ts|mts|js|mjs)$/i, "");
  if (withoutExt === "") return "";
  return withoutExt.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
}

export function workflowFileNameFromInput(raw: string): string {
  const slug = normalizeWorkflowSlug(raw);
  return slug === "" ? "" : `${slug}.ts`;
}

function createDraftToSchedule(
  draft: Pick<WorkflowCreateDraft, "frequency" | "timeOfDay" | "intervalValue" | "intervalUnit">,
):
  | { readonly valid: true; readonly schedule: WorkflowEditableSchedule | null }
  | { readonly valid: false } {
  return draftToSchedule({
    frequency: draft.frequency,
    timeOfDay: draft.timeOfDay,
    weekdays: [1, 2, 3, 4, 5],
    intervalValue: draft.intervalValue,
    intervalUnit: draft.intervalUnit,
  });
}

export function validateWorkflowCreateDraft(
  draft: WorkflowCreateDraft,
  existingFileNames: ReadonlySet<string>,
): WorkflowCreateValidationError | null {
  if (draft.name.trim() === "") return "empty_name";
  const slug = normalizeWorkflowSlug(draft.name);
  const fileName = workflowFileNameFromInput(draft.name);
  if (slug === "" || fileName === "" || !WORKFLOW_FILE_NAME_RE.test(fileName)) {
    return "invalid_name";
  }
  const normalizedExisting = new Set(Array.from(existingFileNames, (entry) => entry.toLowerCase()));
  if (normalizedExisting.has(fileName.toLowerCase())) {
    return "duplicate_file";
  }
  if (draft.template !== "event" && !createDraftToSchedule(draft).valid) {
    return "invalid_schedule";
  }
  return null;
}

function buildOptionsLines(
  triggerExpression: string | null,
  isEventWebhook: boolean,
): ReadonlyArray<string> {
  const lines = ["    version: 1,"];
  if (isEventWebhook) {
    lines.push("    payload: T3.WebhookRequest,");
    lines.push('    triggers: [T3.webhook("incoming")],');
  } else {
    lines.push("    payload: Schema.Struct({}),");
    if (triggerExpression !== null) {
      lines.push(`    triggers: [${triggerExpression}],`);
    }
  }
  return lines;
}

export function buildWorkflowTemplateSource(draft: WorkflowCreateDraft): {
  readonly workflowName: string;
  readonly fileName: string;
  readonly source: string;
} {
  const preset = WORKFLOW_TEMPLATE_DEFAULTS[draft.template];
  const workflowName = normalizeWorkflowSlug(draft.name) || preset.name;
  const fileName = `${workflowName}.ts`;
  const project = draft.projectPath.trim() || "/path/to/project";
  const brief = draft.brief.trim() || preset.brief || "Describe what this workflow should do.";

  const parsedSchedule = createDraftToSchedule(draft);
  const triggerExpression =
    draft.template === "event" || !parsedSchedule.valid
      ? null
      : formatTriggerExpression(parsedSchedule.schedule);
  const optionsLines = buildOptionsLines(triggerExpression, draft.template === "event");

  const nameLiteral = JSON.stringify(workflowName);
  const projectLiteral = JSON.stringify(project);
  const briefLiteral = JSON.stringify(brief);

  if (draft.template === "scheduled-agent") {
    const source = [
      "const { workflow, agent } = T3;",
      "",
      "export default workflow(",
      `  ${nameLiteral},`,
      "  {",
      ...optionsLines,
      "  },",
      "  Effect.fn(function* () {",
      '    yield* agent("run", {',
      `      project: ${projectLiteral},`,
      `      brief: ${briefLiteral},`,
      "    });",
      "  }),",
      ");",
      "",
    ].join("\n");
    return { workflowName, fileName, source };
  }

  if (draft.template === "approval") {
    const approveTitleLiteral = JSON.stringify(`Approve ${workflowName}?`);
    const source = [
      "const { workflow, agent, ask, stop } = T3;",
      "",
      "export default workflow(",
      `  ${nameLiteral},`,
      "  {",
      ...optionsLines,
      "  },",
      "  Effect.fn(function* () {",
      '    const summary = yield* agent("check", {',
      `      project: ${projectLiteral},`,
      `      brief: ${briefLiteral},`,
      "    });",
      '    const decision = yield* ask("approve", {',
      `      title: ${approveTitleLiteral},`,
      "      data: { summary: summary.value },",
      '      choices: ["Approve", "Cancel"],',
      "    });",
      '    if (Option.isNone(decision) || decision.value.choice !== "Approve") {',
      '      return yield* stop("Cancelled");',
      "    }",
      "  }),",
      ");",
      "",
    ].join("\n");
    return { workflowName, fileName, source };
  }

  if (draft.template === "event") {
    const source = [
      "const { workflow, agent } = T3;",
      "",
      "export default workflow(",
      `  ${nameLiteral},`,
      "  {",
      ...optionsLines,
      "  },",
      "  Effect.fn(function* (request) {",
      '    yield* agent("handle", {',
      `      project: ${projectLiteral},`,
      `      brief: ${briefLiteral} + \`\\n\\nWebhook method: \${request.method}\\nBody: \${request.body}\`,`,
      "    });",
      "  }),",
      ");",
      "",
    ].join("\n");
    return { workflowName, fileName, source };
  }

  const source = [
    "const { workflow, step, agent, ask, stop } = T3;",
    "",
    "export default workflow(",
    `  ${nameLiteral},`,
    "  {",
    ...optionsLines,
    "  },",
    "  Effect.fn(function* () {",
    `    // yield* agent("first", { project: ${projectLiteral}, brief: "What to do." });`,
    "  }),",
    ");",
    "",
  ].join("\n");
  return { workflowName, fileName, source };
}
