import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  UsageLimitSourceId,
  type UsageLimitSourceSnapshot,
  type UsageLimitsReport,
} from "@t3tools/contracts";
import { mFallback } from "gt-react";
import { describe, expect, it } from "vite-plus/test";

import {
  formatCompactResetDuration,
  resolveComposerUsagePopoverModel,
  resolveWindowBarPresentation,
} from "./ComposerUsageLimits.logic";

const now = Date.parse("2026-10-30T12:00:00.000Z");
const checkedAt = "2026-10-30T11:59:00.000Z";
const codex = ProviderDriverKind.make("codex");
const claude = ProviderDriverKind.make("claudeAgent");

describe("resolveWindowBarPresentation", () => {
  it("marks 0% remaining as exhausted error with deficit when time remains", () => {
    expect(resolveWindowBarPresentation(0, 42, "ahead")).toEqual({
      tone: "error",
      paceBadge: { kind: "exhausted", emphasis: "error" },
      deficitRange: { leftPercent: 0, widthPercent: 42, tone: "error" },
    });
  });

  it("marks <= 10% remaining as critical error", () => {
    expect(resolveWindowBarPresentation(8, 29, "ahead")).toEqual({
      tone: "error",
      paceBadge: { kind: "critical", emphasis: "error" },
      deficitRange: { leftPercent: 8, widthPercent: 21, tone: "error" },
    });
  });

  it("marks ahead-of-pace warning windows with warning deficit band", () => {
    expect(resolveWindowBarPresentation(18, 36, "ahead")).toEqual({
      tone: "warning",
      paceBadge: { kind: "ahead", emphasis: "warning" },
      deficitRange: { leftPercent: 18, widthPercent: 18, tone: "warning" },
    });
  });

  it("marks under-pace healthy windows as calm with no deficit", () => {
    expect(resolveWindowBarPresentation(64, 51, "under")).toEqual({
      tone: "default",
      paceBadge: { kind: "under", emphasis: "calm" },
      deficitRange: null,
    });
  });

  it("keeps on-pace windows silent and skips deficit narrower than 4%", () => {
    expect(resolveWindowBarPresentation(46, 48, "on")).toEqual({
      tone: "default",
      paceBadge: null,
      deficitRange: null,
    });
  });
});

describe("formatCompactResetDuration", () => {
  it("formats compact countdown variants", () => {
    expect(
      formatCompactResetDuration(
        {
          id: "s",
          kind: "session",
          label: "5-hour session",
          usedPercent: 80,
          resetsAt: "2026-10-30T13:42:00.000Z",
        },
        now,
        mFallback,
      ),
    ).toBe("1h 42m");
    expect(
      formatCompactResetDuration(
        {
          id: "s",
          kind: "session",
          label: "5-hour session",
          usedPercent: 80,
          resetsAt: "2026-10-30T12:00:30.000Z",
        },
        now,
        mFallback,
      ),
    ).toBe("<1m");
    expect(
      formatCompactResetDuration(
        {
          id: "s",
          kind: "session",
          label: "5-hour session",
          usedPercent: 80,
          resetsAt: "2026-10-30T11:59:00.000Z",
        },
        now,
        mFallback,
      ),
    ).toBe("now");
  });
});

describe("resolveComposerUsagePopoverModel", () => {
  it("returns a single-account model when one account is reported", () => {
    const report: UsageLimitsReport = {
      createdAt: checkedAt,
      accounts: [
        {
          id: "claudeAgent",
          driver: claude,
          label: "Claude Code [claudeAgent]",
          plan: "Max",
          instanceId: ProviderInstanceId.make("claudeAgent"),
          limits: {
            checkedAt,
            windows: [
              {
                id: "five_hour",
                kind: "session",
                label: "5-hour session",
                usedPercent: 82,
                resetsAt: "2026-10-30T13:42:00.000Z",
                windowDurationMins: 300,
              },
            ],
          },
        },
      ],
      notices: [],
    };

    const model = resolveComposerUsagePopoverModel({
      report,
      providers: [],
      sources: [],
      now,
      resolve: mFallback,
    });

    expect(model.kind).toBe("single");
    if (model.kind === "single") {
      expect(model.label).toBe("Claude");
      expect(model.isEmail).toBe(false);
      expect(model.notice).toBeNull();
    }
  });

  it("returns an empty model when report has no accounts", () => {
    const model = resolveComposerUsagePopoverModel({
      report: {
        createdAt: checkedAt,
        accounts: [],
        notices: ["Local Hub: Connection refused"],
      },
      providers: [],
      sources: [],
      now,
      resolve: mFallback,
    });

    expect(model).toEqual({ kind: "empty" });
  });

  it("computes pooled windows, account summaries, and reset credit targets for multi-account reports", () => {
    const workInstanceId = ProviderInstanceId.make("codex-work");
    const workProvider: ServerProvider = {
      instanceId: workInstanceId,
      driver: codex,
      enabled: true,
      installed: true,
      version: null,
      status: "ready",
      auth: {
        status: "authenticated",
        type: "subscription",
        email: "work@acme.dev",
        label: "ChatGPT Plus Subscription",
      },
      checkedAt,
      models: [],
      slashCommands: [],
      skills: [],
      usageLimits: {
        checkedAt,
        resetCredits: { availableCount: 1 },
        windows: [
          {
            id: "primary",
            kind: "session",
            label: "5-hour session",
            usedPercent: 88,
            resetsAt: "2026-10-30T13:08:00.000Z",
            windowDurationMins: 300,
          },
          {
            id: "secondary",
            kind: "weekly",
            label: "Weekly limit",
            usedPercent: 96,
            resetsAt: "2026-11-01T16:00:00.000Z",
            windowDurationMins: 10080,
          },
        ],
      },
    };
    const sourceId = UsageLimitSourceId.make("hub-1");
    const source: UsageLimitSourceSnapshot = {
      id: sourceId,
      kind: "cliproxy",
      label: "Local Hub",
      checkedAt,
      accounts: [
        {
          id: "personal.json",
          driver: codex,
          email: "lin@gmail.com",
          plan: "ChatGPT Plus Subscription",
          usageLimits: {
            checkedAt,
            windows: [
              {
                id: "primary",
                kind: "session",
                label: "5-hour session",
                usedPercent: 20,
                resetsAt: "2026-10-30T14:15:00.000Z",
                windowDurationMins: 300,
              },
              {
                id: "secondary",
                kind: "weekly",
                label: "Weekly limit",
                usedPercent: 88,
                resetsAt: "2026-11-02T06:00:00.000Z",
                windowDurationMins: 10080,
              },
            ],
          },
        },
      ],
    };

    const report: UsageLimitsReport = {
      createdAt: checkedAt,
      accounts: [
        {
          id: workInstanceId,
          driver: codex,
          label: "Codex [codex-work]",
          email: "work@acme.dev",
          plan: "ChatGPT Plus Subscription",
          instanceId: workInstanceId,
          limits: workProvider.usageLimits!,
        },
        {
          id: `${sourceId}:personal.json`,
          driver: codex,
          label: "Local Hub · personal",
          sourceLabel: "CLI Proxy",
          email: "lin@gmail.com",
          plan: "ChatGPT Plus Subscription",
          limits: source.accounts[0]!.usageLimits,
        },
      ],
      notices: [],
    };

    const model = resolveComposerUsagePopoverModel({
      report,
      providers: [workProvider],
      sources: [source],
      now,
      resolve: mFallback,
    });

    expect(model?.kind).toBe("multi");
    if (model?.kind === "multi") {
      expect(model.pooledWindows).toHaveLength(2);
      expect(model.pooledWindows[0]?.window.remainingPercent).toBe(46);
      expect(model.pooledWindows[1]?.window.remainingPercent).toBe(8);
      expect(model.accountSummaries).toHaveLength(2);
      expect(model.accountSummaries[0]).toMatchObject({
        id: workInstanceId,
        label: "work@acme.dev",
        isEmail: true,
        availableResetCredits: 1,
        shortMetrics: [
          { shortLabel: "5h", remainingPercent: 12, tone: "warning" },
          { shortLabel: "Wk", remainingPercent: 4, tone: "error" },
        ],
      });
      expect(model.accountSummaries[1]).toMatchObject({
        id: `${sourceId}:personal.json`,
        label: "lin@gmail.com",
        isEmail: true,
        availableResetCredits: 0,
        shortMetrics: [
          { shortLabel: "5h", remainingPercent: 80, tone: "default" },
          { shortLabel: "Wk", remainingPercent: 12, tone: "warning" },
        ],
      });
      expect(model.totalResetCredits).toBe(1);
      expect(model.firstCreditAccountId).toBe(workInstanceId);
    }
  });
});
