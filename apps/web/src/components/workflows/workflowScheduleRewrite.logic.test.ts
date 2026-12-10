import { describe, expect, it } from "vite-plus/test";

import {
  formatTriggerExpression,
  locateWorkflowScheduleRewrite,
} from "./workflowScheduleRewrite.logic";

describe("formatTriggerExpression", () => {
  it("formats manual, interval, and fixed_time schedules cleanly", () => {
    expect(formatTriggerExpression(null)).toBeNull();
    expect(formatTriggerExpression({ type: "interval", everyMs: 60_000 })).toBe(
      'T3.every("1 minute")',
    );
    expect(formatTriggerExpression({ type: "interval", everyMs: 30 * 60_000 })).toBe(
      'T3.every("30 minutes")',
    );
    expect(formatTriggerExpression({ type: "interval", everyMs: 60 * 60_000 })).toBe(
      'T3.every("1 hour")',
    );
    expect(formatTriggerExpression({ type: "interval", everyMs: 3 * 60 * 60_000 })).toBe(
      'T3.every("3 hours")',
    );
    expect(formatTriggerExpression({ type: "fixed_time", timeOfDay: "09:00" })).toBe(
      'T3.daily("09:00")',
    );
    expect(
      formatTriggerExpression({
        type: "fixed_time",
        timeOfDay: "09:00",
        weekdays: [0, 1, 2, 3, 4, 5, 6],
      }),
    ).toBe('T3.daily("09:00")');
    expect(
      formatTriggerExpression({
        type: "fixed_time",
        timeOfDay: "18:30",
        weekdays: [5, 1, 3, 1],
      }),
    ).toBe('T3.daily("18:30", { weekdays: [1, 3, 5] })');
  });
});

describe("locateWorkflowScheduleRewrite", () => {
  it("rewrites T3.workflow with an existing T3.daily or T3.every trigger", () => {
    const source = `
T3.workflow(
  "daily-digest",
  {
    version: 1,
    payload: T3.Tick,
    triggers: [T3.daily("09:00", { weekdays: [1, 2, 3, 4, 5] })],
  },
  () => Effect.void,
);
`;
    const plan = locateWorkflowScheduleRewrite(source, { name: "daily-digest", version: 1 });
    expect(plan.editable).toBe(true);
    if (!plan.editable) return;

    expect(plan.apply('T3.daily("18:00", { weekdays: [1, 3, 5] })')).toContain(
      'triggers: [T3.daily("18:00", { weekdays: [1, 3, 5] })],',
    );
    expect(plan.apply('T3.every("30 minutes")')).toContain('triggers: [T3.every("30 minutes")],');
    expect(plan.apply(null)).toContain("triggers: [],");
  });

  it("rewrites destructured workflow() declarations from the NEW_FILE template", () => {
    const singleLine = `const { workflow, step, agent, ask, stop } = T3;

workflow(
  "my-workflow",
  { version: 1, payload: Schema.Struct({}) },
  Effect.fn(function* () {
    // yield* agent("first", { project: "/path/to/project", brief: "What to do." });
  }),
);
`;
    const plan1 = locateWorkflowScheduleRewrite(singleLine, { name: "my-workflow", version: 1 });
    expect(plan1.editable).toBe(true);
    if (!plan1.editable) return;
    expect(plan1.apply(null)).toBe(singleLine);
    expect(plan1.apply('T3.daily("20:00")')).toContain(
      '{ version: 1, payload: Schema.Struct({}), triggers: [T3.daily("20:00")] }',
    );

    const multiLineNoComma = `const { workflow } = T3;
workflow(
  "release-gate",
  {
    version: 2,
    payload: Schema.Struct({})
  },
  () => Effect.void,
);
`;
    const plan2 = locateWorkflowScheduleRewrite(multiLineNoComma, {
      name: "release-gate",
      version: 2,
    });
    expect(plan2.editable).toBe(true);
    if (!plan2.editable) return;
    expect(plan2.apply('T3.every("2 hours")')).toBe(`const { workflow } = T3;
workflow(
  "release-gate",
  {
    version: 2,
    payload: Schema.Struct({}),
    triggers: [T3.every("2 hours")],
  },
  () => Effect.void,
);
`);
  });

  it("handles comments, strings, templates, regexes, export default arrays, and exact versions", () => {
    const source = `
// T3.workflow("fake", { version: 1, triggers: [T3.daily("01:00")] }, () => Effect.void);
const sample = "T3.workflow('fake', { version: 1 })";
const tpl = \`hello \${/triggers:/.test("triggers:") ? "ok" : "no"}\`;
const { workflow, daily } = T3;

export default [
  T3.workflow("multi", { version: 1, payload: T3.Tick, triggers: [T3.daily("08:00")] }, () => Effect.void),
  workflow("multi", { version: 2, payload: T3.Tick, triggers: [daily("10:00")] }, () => Effect.void),
];
`;
    const planV2 = locateWorkflowScheduleRewrite(source, { name: "multi", version: 2 });
    expect(planV2.editable).toBe(true);
    if (!planV2.editable) return;
    const updated = planV2.apply('T3.daily("11:30")');
    expect(updated).toContain('triggers: [T3.daily("08:00")]');
    expect(updated).toContain('triggers: [T3.daily("11:30")]');
  });

  it("refuses multiple triggers, non-schedule triggers, complex triggers, and missing versions", () => {
    const multi = `T3.workflow("a", { version: 1, payload: T3.Tick, triggers: [T3.daily("09:00"), T3.every("1 hour")] }, () => Effect.void);`;
    expect(locateWorkflowScheduleRewrite(multi, { name: "a", version: 1 })).toEqual({
      editable: false,
      reason: "multiple_triggers",
    });

    const hook = `T3.workflow("b", { version: 1, payload: T3.WebhookRequest, triggers: [T3.webhook("in")] }, () => Effect.void);`;
    expect(locateWorkflowScheduleRewrite(hook, { name: "b", version: 1 })).toEqual({
      editable: false,
      reason: "non_schedule_trigger",
    });

    const issues = `T3.workflow("c", { version: 1, payload: Issue, triggers: [T3.issues.opened({ project: "p" })] }, () => Effect.void);`;
    expect(locateWorkflowScheduleRewrite(issues, { name: "c", version: 1 })).toEqual({
      editable: false,
      reason: "non_schedule_trigger",
    });

    const dynamic = `T3.workflow("d", { version: 1, payload: T3.Tick, triggers: myTriggers }, () => Effect.void);`;
    expect(locateWorkflowScheduleRewrite(dynamic, { name: "d", version: 1 })).toEqual({
      editable: false,
      reason: "complex_triggers",
    });

    const spread = `T3.workflow("e", { ...base, version: 1, payload: T3.Tick }, () => Effect.void);`;
    expect(locateWorkflowScheduleRewrite(spread, { name: "e", version: 1 })).toEqual({
      editable: false,
      reason: "complex_triggers",
    });

    expect(locateWorkflowScheduleRewrite(multi, { name: "a", version: 2 })).toEqual({
      editable: false,
      reason: "not_found",
    });
  });
});
