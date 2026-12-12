import { describe, expect, it } from "vite-plus/test";

import {
  buildWorkflowTemplateSource,
  createInitialWorkflowDraft,
  normalizeWorkflowSlug,
  validateWorkflowCreateDraft,
  workflowFileNameFromInput,
  type WorkflowCreateDraft,
} from "./workflowCreate.logic";
import { locateWorkflowScheduleRewrite } from "./workflowScheduleRewrite.logic";

describe("normalizeWorkflowSlug & workflowFileNameFromInput", () => {
  it("normalizes plain names, extensions, special characters, and leading dots or dashes", () => {
    expect(normalizeWorkflowSlug("daily-review")).toBe("daily-review");
    expect(normalizeWorkflowSlug("daily-review.ts")).toBe("daily-review");
    expect(normalizeWorkflowSlug("nightly_job.MTS")).toBe("nightly_job");
    expect(normalizeWorkflowSlug("  My Cool Workflow!  ")).toBe("My-Cool-Workflow");
    expect(normalizeWorkflowSlug(".hidden-flow.ts")).toBe("hidden-flow");
    expect(normalizeWorkflowSlug("---test---")).toBe("test");
    expect(normalizeWorkflowSlug("???")).toBe("");

    expect(workflowFileNameFromInput("daily-review")).toBe("daily-review.ts");
    expect(workflowFileNameFromInput("daily-review.ts")).toBe("daily-review.ts");
    expect(workflowFileNameFromInput("   ")).toBe("");
    expect(workflowFileNameFromInput("---")).toBe("");
  });
});

describe("validateWorkflowCreateDraft", () => {
  const existing = new Set(["daily-review.ts", "Release.ts"]);

  it("reports empty, invalid, duplicate, and invalid schedule errors", () => {
    const base = createInitialWorkflowDraft("/repo");

    expect(validateWorkflowCreateDraft({ ...base, name: "   " }, existing)).toBe("empty_name");
    expect(validateWorkflowCreateDraft({ ...base, name: "---" }, existing)).toBe("invalid_name");
    expect(validateWorkflowCreateDraft({ ...base, name: "daily-review" }, existing)).toBe(
      "duplicate_file",
    );
    expect(validateWorkflowCreateDraft({ ...base, name: "release.ts" }, existing)).toBe(
      "duplicate_file",
    );
    expect(
      validateWorkflowCreateDraft(
        { ...base, name: "fresh-flow", frequency: "interval", intervalValue: "0" },
        existing,
      ),
    ).toBe("invalid_schedule");
  });

  it("allows valid drafts and skips schedule validation for event webhooks", () => {
    const base = createInitialWorkflowDraft("/repo");
    expect(validateWorkflowCreateDraft({ ...base, name: "fresh-flow" }, existing)).toBeNull();
    expect(
      validateWorkflowCreateDraft(
        {
          ...base,
          template: "event",
          name: "webhook-flow",
          frequency: "interval",
          intervalValue: "0",
        },
        existing,
      ),
    ).toBeNull();
  });
});

describe("buildWorkflowTemplateSource", () => {
  it("generates all 4 templates without imports and safely escapes special characters", () => {
    const templates: ReadonlyArray<WorkflowCreateDraft> = [
      {
        ...createInitialWorkflowDraft('/Users/test/"repo"'),
        template: "scheduled-agent",
        name: "daily-review",
        frequency: "daily",
        timeOfDay: "08:30",
        brief: 'Line 1 with "quotes"\nLine 2 with `backticks` & ${dollar}',
      },
      {
        ...createInitialWorkflowDraft("/Users/test/repo"),
        template: "approval",
        name: "release-gate",
        frequency: "weekdays",
        timeOfDay: "10:00",
        brief: "Check release notes",
      },
      {
        ...createInitialWorkflowDraft(""),
        template: "event",
        name: "gh-hook",
        frequency: "manual",
        brief: "Triage incoming webhook",
      },
      {
        ...createInitialWorkflowDraft(""),
        template: "blank",
        name: "starter",
        frequency: "interval",
        intervalValue: "2",
        intervalUnit: "hours",
        brief: "",
      },
    ];

    for (const draft of templates) {
      const built = buildWorkflowTemplateSource(draft);
      expect(built.source).not.toMatch(/^\s*import\s/m);
      expect(built.fileName).toBe(`${built.workflowName}.ts`);
      expect(built.source).toContain("export default workflow(");
    }

    const scheduled = buildWorkflowTemplateSource(templates[0]!);
    expect(scheduled.source).toContain('triggers: [T3.daily("08:30")]');
    expect(scheduled.source).toContain(JSON.stringify('/Users/test/"repo"'));
    expect(scheduled.source).toContain(
      JSON.stringify('Line 1 with "quotes"\nLine 2 with `backticks` & ${dollar}'),
    );

    const approval = buildWorkflowTemplateSource(templates[1]!);
    expect(approval.source).toContain(
      'triggers: [T3.daily("10:00", { weekdays: [1, 2, 3, 4, 5] })]',
    );
    expect(approval.source).toContain('ask("approve"');
    expect(approval.source).toContain('stop("Cancelled")');

    const event = buildWorkflowTemplateSource(templates[2]!);
    expect(event.source).toContain("payload: T3.WebhookRequest");
    expect(event.source).toContain('triggers: [T3.webhook("incoming")]');
    expect(event.source).toContain(JSON.stringify("/path/to/project"));

    const blank = buildWorkflowTemplateSource(templates[3]!);
    expect(blank.source).toContain('triggers: [T3.every("2 hours")]');
    expect(blank.source).toContain("payload: Schema.Struct({})");
  });

  it("keeps scheduled, approval, and blank templates editable by locateWorkflowScheduleRewrite", () => {
    const cases: ReadonlyArray<WorkflowCreateDraft> = [
      {
        ...createInitialWorkflowDraft("/repo"),
        template: "scheduled-agent",
        name: "daily-a",
        frequency: "daily",
      },
      {
        ...createInitialWorkflowDraft("/repo"),
        template: "scheduled-agent",
        name: "manual-a",
        frequency: "manual",
      },
      {
        ...createInitialWorkflowDraft("/repo"),
        template: "approval",
        name: "approval-weekdays",
        frequency: "weekdays",
      },
      {
        ...createInitialWorkflowDraft("/repo"),
        template: "approval",
        name: "approval-manual",
        frequency: "manual",
      },
      {
        ...createInitialWorkflowDraft("/repo"),
        template: "blank",
        name: "blank-interval",
        frequency: "interval",
        intervalValue: "15",
        intervalUnit: "minutes",
      },
      {
        ...createInitialWorkflowDraft("/repo"),
        template: "blank",
        name: "blank-manual",
        frequency: "manual",
      },
    ];

    for (const draft of cases) {
      const built = buildWorkflowTemplateSource(draft);
      const plan = locateWorkflowScheduleRewrite(built.source, {
        name: built.workflowName,
        version: 1,
      });
      expect(plan.editable).toBe(true);
      if (!plan.editable) continue;

      const updated = plan.apply('T3.every("45 minutes")');
      expect(updated).toContain('triggers: [T3.every("45 minutes")]');

      const rePlan = locateWorkflowScheduleRewrite(updated, {
        name: built.workflowName,
        version: 1,
      });
      expect(rePlan.editable).toBe(true);
      if (!rePlan.editable) continue;
      expect(rePlan.apply(null)).not.toContain('T3.every("45 minutes")');
    }
  });
});
