import type { WorkflowSummary } from "@t3tools/contracts/workflow";
import { describe, expect, it } from "vite-plus/test";

import { formatTimeOfDay } from "../../timestampFormat";
import {
  computeUpcomingRuns,
  draftToSchedule,
  formatUpcomingDelta,
  formatUpcomingRun,
  formatWorkflowSchedule,
  formatWorkflowScheduleSummary,
  schedulesEqual,
  scheduleToDraft,
} from "./workflowSchedule.logic";

describe("scheduleToDraft / draftToSchedule", () => {
  it("roundtrips all five frequencies and rejects invalid values", () => {
    const manual = scheduleToDraft(undefined);
    expect(manual.frequency).toBe("manual");
    expect(draftToSchedule(manual)).toEqual({ valid: true, schedule: null });

    const daily = scheduleToDraft({ type: "fixed_time", timeOfDay: "9:05" });
    expect(daily).toMatchObject({ frequency: "daily", timeOfDay: "09:05" });
    expect(draftToSchedule(daily)).toEqual({
      valid: true,
      schedule: { type: "fixed_time", timeOfDay: "09:05" },
    });

    const weekdays = scheduleToDraft({
      type: "fixed_time",
      timeOfDay: "09:00",
      weekdays: [1, 2, 3, 4, 5],
    });
    expect(weekdays.frequency).toBe("weekdays");
    expect(draftToSchedule(weekdays)).toEqual({
      valid: true,
      schedule: { type: "fixed_time", timeOfDay: "09:00", weekdays: [1, 2, 3, 4, 5] },
    });

    const weekly = scheduleToDraft({
      type: "fixed_time",
      timeOfDay: "18:30",
      weekdays: [5, 1, 3],
    });
    expect(weekly).toMatchObject({ frequency: "weekly", weekdays: [1, 3, 5] });
    expect(draftToSchedule(weekly)).toEqual({
      valid: true,
      schedule: { type: "fixed_time", timeOfDay: "18:30", weekdays: [1, 3, 5] },
    });

    const hours = scheduleToDraft({ type: "interval", everyMs: 2 * 3_600_000 });
    expect(hours).toMatchObject({
      frequency: "interval",
      intervalValue: "2",
      intervalUnit: "hours",
    });
    expect(draftToSchedule(hours)).toEqual({
      valid: true,
      schedule: { type: "interval", everyMs: 2 * 3_600_000 },
    });

    const minutes = scheduleToDraft({ type: "interval", everyMs: 45 * 60_000 });
    expect(minutes).toMatchObject({
      frequency: "interval",
      intervalValue: "45",
      intervalUnit: "minutes",
    });
    expect(draftToSchedule(minutes)).toEqual({
      valid: true,
      schedule: { type: "interval", everyMs: 45 * 60_000 },
    });

    expect(draftToSchedule({ ...daily, timeOfDay: "25:00" })).toEqual({ valid: false });
    expect(draftToSchedule({ ...weekly, weekdays: [] })).toEqual({ valid: false });
    expect(draftToSchedule({ ...minutes, intervalValue: "0" })).toEqual({ valid: false });
    expect(draftToSchedule({ ...minutes, intervalValue: "1.5" })).toEqual({ valid: false });
    expect(draftToSchedule({ ...hours, intervalValue: "1.5" })).toEqual({
      valid: true,
      schedule: { type: "interval", everyMs: 90 * 60_000 },
    });
  });

  it("compares normalized schedules accurately", () => {
    expect(
      schedulesEqual(
        { type: "fixed_time", timeOfDay: "9:00", weekdays: [0, 1, 2, 3, 4, 5, 6] },
        { type: "fixed_time", timeOfDay: "09:00" },
      ),
    ).toBe(true);
    expect(
      schedulesEqual(
        { type: "fixed_time", timeOfDay: "09:00", weekdays: [5, 1] },
        { type: "fixed_time", timeOfDay: "09:00", weekdays: [1, 5] },
      ),
    ).toBe(true);
    expect(
      schedulesEqual({ type: "interval", everyMs: 60_000 }, { type: "interval", everyMs: 120_000 }),
    ).toBe(false);
  });
});

describe("computeUpcomingRuns", () => {
  it("rolls over midnight and skips weekends in the server time zone", () => {
    // 2026-12-11 23:30:00 JST (Friday) = 2026-12-11T14:30:00Z
    const fridayLateJst = Date.parse("2026-12-11T14:30:00.000Z");

    // Daily at 09:00 JST -> Saturday 09:00 JST, Sunday 09:00 JST
    expect(
      computeUpcomingRuns(
        { type: "fixed_time", timeOfDay: "09:00" },
        { nowMs: fridayLateJst, timeZone: "Asia/Tokyo", count: 2 },
      ).map((ms) => new Date(ms).toISOString()),
    ).toEqual(["2026-12-12T00:00:00.000Z", "2026-12-13T00:00:00.000Z"]);

    // Weekdays at 09:00 JST -> skips Saturday & Sunday, lands Monday 09:00 & Tuesday 09:00 JST
    expect(
      computeUpcomingRuns(
        { type: "fixed_time", timeOfDay: "09:00", weekdays: [1, 2, 3, 4, 5] },
        { nowMs: fridayLateJst, timeZone: "Asia/Tokyo", count: 2 },
      ).map((ms) => new Date(ms).toISOString()),
    ).toEqual(["2026-12-14T00:00:00.000Z", "2026-12-15T00:00:00.000Z"]);
  });

  it("handles DST transitions accurately and anchors intervals to serverNextAt", () => {
    // 2026-03-08 is US spring-forward day (02:00 EST -> 03:00 EDT).
    // At 2026-03-08T04:00:00Z (2026-03-07 23:00 EST), next 09:00 New York runs on Mar 8 EDT (13:00Z).
    const beforeSpringForward = Date.parse("2026-03-08T04:00:00.000Z");
    expect(
      computeUpcomingRuns(
        { type: "fixed_time", timeOfDay: "09:00" },
        { nowMs: beforeSpringForward, timeZone: "America/New_York", count: 2 },
      ).map((ms) => new Date(ms).toISOString()),
    ).toEqual(["2026-03-08T13:00:00.000Z", "2026-03-09T13:00:00.000Z"]);

    const nowMs = Date.parse("2026-12-10T05:00:00.000Z");
    const serverNextAt = "2026-12-10T05:12:00.000Z";
    expect(
      computeUpcomingRuns(
        { type: "interval", everyMs: 30 * 60_000 },
        { nowMs, serverNextAt, count: 2 },
      ).map((ms) => new Date(ms).toISOString()),
    ).toEqual(["2026-12-10T05:12:00.000Z", "2026-12-10T05:42:00.000Z"]);
  });
});

describe("schedule formatting", () => {
  it("formats schedule summaries, upcoming runs, and deltas cleanly", () => {
    expect(
      formatWorkflowSchedule(
        { type: "fixed_time", timeOfDay: "09:00", weekdays: [1, 2, 3, 4, 5] },
        { timestampFormat: "24-hour", locale: "en" },
      ),
    ).toBe(`Weekdays ${formatTimeOfDay("09:00", "24-hour")}`);

    expect(
      formatWorkflowSchedule(
        { type: "interval", everyMs: 60 * 60_000 },
        { timestampFormat: "24-hour", locale: "en" },
      ),
    ).toBe("Every hour");

    const manualWorkflow: WorkflowSummary = {
      name: "release-gate",
      version: 1,
      triggers: [],
      timeZone: "Asia/Tokyo",
    };
    expect(
      formatWorkflowScheduleSummary(manualWorkflow, {
        timestampFormat: "24-hour",
        locale: "en",
      }),
    ).toEqual({ kind: "manual", label: "Manual trigger" });

    const nowMs = Date.parse("2026-12-10T05:05:00.000Z"); // 14:05 JST
    const runMs = Date.parse("2026-12-10T09:30:00.000Z"); // 18:30 JST
    expect(
      formatUpcomingRun(runMs, {
        nowMs,
        timeZone: "Asia/Tokyo",
        timestampFormat: "24-hour",
        locale: "en",
        formattingLocale: "en-US",
      }),
    ).toEqual({
      when: "Today 18:30",
      relative: "in 4h 25m",
    });

    expect(formatUpcomingDelta(45_000)).toBe("in under a minute");
    expect(formatUpcomingDelta(26 * 3_600_000)).toBe("in 1d 2h");
  });
});
