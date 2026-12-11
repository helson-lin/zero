import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  type ServerProviderUsageLimits,
  UsageLimitSourceId,
  type UsageLimitSourceSnapshot,
} from "@t3tools/contracts";
import { mFallback } from "gt-react";
import { describe, expect, it } from "vite-plus/test";

import {
  composerVisibleUsageWindows,
  resolveComposerCacheHit,
  resolveComposerLimitWindows,
} from "./ComposerStatusMetrics.logic";

const now = Date.parse("2026-10-30T12:00:00.000Z");
const checkedAt = "2026-10-30T11:59:00.000Z";
const claude = ProviderDriverKind.make("claudeAgent");
const instanceId = ProviderInstanceId.make("claudeAgent");

function makeProvider(usageLimits: ServerProviderUsageLimits): ServerProvider {
  return {
    instanceId,
    driver: claude,
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: {
      status: "authenticated",
      type: "subscription",
      label: "Claude Max",
    },
    checkedAt,
    models: [],
    slashCommands: [],
    skills: [],
    usageLimits,
  };
}

describe("resolveComposerLimitWindows", () => {
  it("formats session, weekly, and monthly windows with compact labels and caps at two", () => {
    const provider = makeProvider({
      checkedAt,
      windows: [
        {
          id: "five_hour",
          kind: "session",
          label: "5-hour session",
          usedPercent: 1,
          windowDurationMins: 300,
          resetsAt: "2026-10-30T14:30:00.000Z",
        },
        {
          id: "seven_day",
          kind: "weekly",
          label: "Weekly limit",
          usedPercent: 54,
          windowDurationMins: 10080,
          resetsAt: "2026-11-04T00:00:00.000Z",
        },
        {
          id: "monthly",
          kind: "monthly",
          label: "Monthly limit",
          usedPercent: 10,
        },
      ],
    });

    const windows = resolveComposerLimitWindows({
      providerInstanceId: instanceId,
      model: "claude-sonnet-4-5",
      providers: [provider],
      sources: [],
      now,
      timestampFormat: "24-hour",
      resolve: mFallback,
    });

    expect(windows).toHaveLength(2);
    expect(windows[0]).toMatchObject({
      shortLabel: "5h",
      remainingPercent: 99,
      tone: null,
    });
    expect(windows[1]).toMatchObject({
      shortLabel: "Wk",
      remainingPercent: 46,
      tone: null,
    });
  });

  it("assigns warning and error tones when remaining quota drops below 20% and 10%", () => {
    const provider = makeProvider({
      checkedAt,
      windows: [
        {
          id: "five_hour",
          kind: "session",
          label: "5-hour session",
          usedPercent: 85,
          windowDurationMins: 300,
        },
        {
          id: "seven_day",
          kind: "weekly",
          label: "Weekly limit",
          usedPercent: 92,
          windowDurationMins: 10080,
        },
      ],
    });

    const windows = resolveComposerLimitWindows({
      providerInstanceId: instanceId,
      model: "claude-sonnet-4-5",
      providers: [provider],
      sources: [],
      now,
      timestampFormat: "24-hour",
      resolve: mFallback,
    });

    expect(windows[0]?.tone).toBe("warning");
    expect(windows[1]?.tone).toBe("error");
  });

  it("omits instance windows when limits are unsupported or require usage access", () => {
    const unsupportedProvider = makeProvider({
      checkedAt,
      windows: [],
      unavailable: { reason: "unsupported" },
    });

    expect(
      resolveComposerLimitWindows({
        providerInstanceId: instanceId,
        model: "claude-sonnet-4-5",
        providers: [unsupportedProvider],
        sources: [],
        now,
        timestampFormat: "24-hour",
        resolve: mFallback,
      }),
    ).toEqual([]);

    const accessProvider = makeProvider({
      checkedAt,
      windows: [],
      needsUsageAccess: true,
    });

    expect(
      resolveComposerLimitWindows({
        providerInstanceId: instanceId,
        model: "claude-sonnet-4-5",
        providers: [accessProvider],
        sources: [],
        now,
        timestampFormat: "24-hour",
        resolve: mFallback,
      }),
    ).toEqual([]);
  });

  it("falls back to HTTP quota windows when native instance limits are unavailable", () => {
    const provider = makeProvider({
      checkedAt,
      windows: [],
      unavailable: { reason: "unsupported" },
    });
    const httpSource: UsageLimitSourceSnapshot = {
      id: UsageLimitSourceId.make("proxy"),
      kind: "http",
      label: "Proxy",
      origin: "http://127.0.0.1:8317",
      checkedAt,
      accounts: [],
      quotaAccounts: [
        {
          id: "acct-1",
          label: "Team",
          providerInstanceId: instanceId,
          windows: [
            {
              id: "monthly-quota",
              kind: "monthly",
              label: "Monthly quota",
              usedPercent: 25,
            },
          ],
        },
      ],
    };

    const windows = resolveComposerLimitWindows({
      providerInstanceId: instanceId,
      model: "claude-sonnet-4-5",
      providers: [provider],
      sources: [httpSource],
      now,
      timestampFormat: "24-hour",
      resolve: mFallback,
    });

    expect(windows).toHaveLength(1);
    expect(windows[0]).toMatchObject({
      shortLabel: "Mo",
      remainingPercent: 75,
      details: ["Team"],
    });
  });

  it("shows Grok Build's monthly plan once when pool shares repeat it", () => {
    const cursor = ProviderDriverKind.make("cursor");
    const cursorId = ProviderInstanceId.make("cursor");
    const provider = {
      ...makeProvider({
        checkedAt,
        windows: [
          {
            id: "totalPercentUsed",
            kind: "monthly" as const,
            label: "Overall",
            usedPercent: 5,
          },
          {
            id: "autoPercentUsed",
            kind: "monthly" as const,
            label: "Cursor Models",
            usedPercent: 5,
          },
          {
            id: "apiPercentUsed",
            kind: "monthly" as const,
            label: "Other Models",
            usedPercent: 40,
          },
        ],
      }),
      instanceId: cursorId,
      driver: cursor,
    };

    const windows = resolveComposerLimitWindows({
      providerInstanceId: cursorId,
      model: "grok-4",
      providers: [provider],
      sources: [],
      now,
      timestampFormat: "24-hour",
      resolve: mFallback,
    });

    expect(windows).toHaveLength(1);
    expect(windows[0]).toMatchObject({
      shortLabel: "Mo",
      remainingPercent: 95,
      fullLabel: "Cursor Models",
    });
  });

  it("shows the API pool when the selected model does not spend Cursor Models", () => {
    const cursor = ProviderDriverKind.make("cursor");
    const cursorId = ProviderInstanceId.make("cursor");
    const provider = {
      ...makeProvider({
        checkedAt,
        windows: [
          {
            id: "totalPercentUsed",
            kind: "monthly" as const,
            label: "Overall",
            usedPercent: 72.4,
          },
          {
            id: "autoPercentUsed",
            kind: "monthly" as const,
            label: "Cursor Models",
            usedPercent: 69.5,
          },
          {
            id: "apiPercentUsed",
            kind: "monthly" as const,
            label: "Other Models",
            usedPercent: 100,
          },
        ],
      }),
      instanceId: cursorId,
      driver: cursor,
    };

    const windows = resolveComposerLimitWindows({
      providerInstanceId: cursorId,
      model: "claude-opus-4-6",
      providers: [provider],
      sources: [],
      now,
      timestampFormat: "24-hour",
      resolve: mFallback,
    });

    expect(windows).toHaveLength(1);
    expect(windows[0]).toMatchObject({
      shortLabel: "Mo",
      remainingPercent: 0,
      fullLabel: "Other Models",
    });
  });

  it("shows the API pool for Grok once Cursor Models are spent", () => {
    const cursor = ProviderDriverKind.make("cursor");
    const cursorId = ProviderInstanceId.make("cursor");
    const provider = {
      ...makeProvider({
        checkedAt,
        windows: [
          {
            id: "totalPercentUsed",
            kind: "monthly" as const,
            label: "Overall",
            usedPercent: 80,
          },
          {
            id: "autoPercentUsed",
            kind: "monthly" as const,
            label: "Cursor Models",
            usedPercent: 100,
          },
          {
            id: "apiPercentUsed",
            kind: "monthly" as const,
            label: "Other Models",
            usedPercent: 40,
          },
        ],
      }),
      instanceId: cursorId,
      driver: cursor,
    };

    const windows = resolveComposerLimitWindows({
      providerInstanceId: cursorId,
      model: "grok-4",
      providers: [provider],
      sources: [],
      now,
      timestampFormat: "24-hour",
      resolve: mFallback,
    });

    expect(windows).toHaveLength(1);
    expect(windows[0]).toMatchObject({
      shortLabel: "Mo",
      remainingPercent: 60,
      fullLabel: "Other Models",
    });
  });

  it("uses cursor window ids when the surrounding driver is not cursor", () => {
    const windows = composerVisibleUsageWindows(
      ProviderDriverKind.make("claudeAgent"),
      [
        {
          id: "autoPercentUsed",
          kind: "monthly",
          usedPercent: 69.5,
        },
        {
          id: "apiPercentUsed",
          kind: "monthly",
          usedPercent: 100,
        },
      ],
      "claude-opus-4-6",
    );

    expect(windows).toEqual([
      {
        id: "apiPercentUsed",
        kind: "monthly",
        usedPercent: 100,
      },
    ]);
  });

  it("keeps a non-monthly HTTP window beside Grok Build's monthly pill", () => {
    const cursor = ProviderDriverKind.make("cursor");
    const cursorId = ProviderInstanceId.make("cursor");
    const provider = {
      ...makeProvider({
        checkedAt,
        windows: [
          {
            id: "totalPercentUsed",
            kind: "monthly" as const,
            label: "Overall",
            usedPercent: 5,
          },
        ],
      }),
      instanceId: cursorId,
      driver: cursor,
    };
    const httpSource: UsageLimitSourceSnapshot = {
      id: UsageLimitSourceId.make("proxy"),
      kind: "http",
      label: "Proxy",
      origin: "http://127.0.0.1:8317",
      checkedAt,
      accounts: [],
      quotaAccounts: [
        {
          id: "acct-1",
          label: "Team",
          providerInstanceId: cursorId,
          windows: [
            {
              id: "weekly-budget",
              kind: "weekly",
              label: "Weekly budget",
              usedPercent: 100,
            },
          ],
        },
      ],
    };

    const windows = resolveComposerLimitWindows({
      providerInstanceId: cursorId,
      model: "grok-4",
      providers: [provider],
      sources: [httpSource],
      now,
      timestampFormat: "24-hour",
      resolve: mFallback,
    });

    expect(windows.map((window) => window.shortLabel)).toEqual(["Mo", "Wk"]);
    expect(windows[1]?.remainingPercent).toBe(0);
  });

  it("does not treat a missing Grok pool as spent", () => {
    const cursor = ProviderDriverKind.make("cursor");
    const cursorId = ProviderInstanceId.make("cursor");
    const limits = (
      windows: Array<{
        id: string;
        label: string;
        usedPercent: number;
      }>,
    ) => ({
      ...makeProvider({
        checkedAt,
        windows: windows.map((window) => ({ ...window, kind: "monthly" as const })),
      }),
      instanceId: cursorId,
      driver: cursor,
    });
    const resolve = (windows: Array<{ id: string; label: string; usedPercent: number }>) =>
      resolveComposerLimitWindows({
        providerInstanceId: cursorId,
        model: "grok-4",
        providers: [limits(windows)],
        sources: [],
        now,
        timestampFormat: "24-hour",
        resolve: mFallback,
      });

    expect(
      resolve([
        { id: "totalPercentUsed", label: "Overall", usedPercent: 5 },
        { id: "apiPercentUsed", label: "Other Models", usedPercent: 100 },
      ])[0],
    ).toMatchObject({ fullLabel: "Overall", remainingPercent: 95 });
    expect(
      resolve([
        { id: "totalPercentUsed", label: "Overall", usedPercent: 20 },
        { id: "autoPercentUsed", label: "Cursor Models", usedPercent: 100 },
      ])[0],
    ).toMatchObject({ fullLabel: "Overall", remainingPercent: 80 });
  });

  it("shows one monthly pill when HTTP quotas mix a model pool with another monthly id", () => {
    const cursor = ProviderDriverKind.make("cursor");
    const cursorId = ProviderInstanceId.make("cursor");
    const provider = {
      ...makeProvider({
        checkedAt,
        windows: [],
        unavailable: { reason: "unsupported" },
      }),
      instanceId: cursorId,
      driver: cursor,
    };
    const httpSource: UsageLimitSourceSnapshot = {
      id: UsageLimitSourceId.make("proxy"),
      kind: "http",
      label: "Proxy",
      origin: "http://127.0.0.1:8317",
      checkedAt,
      accounts: [],
      quotaAccounts: [
        {
          id: "acct-1",
          label: "Team",
          providerInstanceId: cursorId,
          windows: [
            {
              id: "autoPercentUsed",
              kind: "monthly",
              label: "Cursor Models",
              usedPercent: 5,
            },
            {
              id: "monthly-budget",
              kind: "monthly",
              label: "Monthly budget",
              usedPercent: 5,
            },
          ],
        },
      ],
    };

    const windows = resolveComposerLimitWindows({
      providerInstanceId: cursorId,
      model: "grok-4",
      providers: [provider],
      sources: [httpSource],
      now,
      timestampFormat: "24-hour",
      resolve: mFallback,
    });

    expect(windows).toHaveLength(1);
    expect(windows[0]).toMatchObject({
      shortLabel: "Mo",
      remainingPercent: 95,
      fullLabel: "Cursor Models",
    });
  });
});

describe("resolveComposerCacheHit", () => {
  const baseSnapshot: ContextWindowSnapshot = {
    usedTokens: 148_000,
    totalProcessedTokens: 148_000,
    maxTokens: 200_000,
    remainingTokens: 52_000,
    usedPercentage: 74,
    remainingPercentage: 26,
    inputTokens: 120_000,
    cachedInputTokens: 119_160,
    outputTokens: 8_000,
    reasoningOutputTokens: 0,
    lastUsedTokens: null,
    lastInputTokens: null,
    lastCachedInputTokens: null,
    lastOutputTokens: null,
    lastReasoningOutputTokens: null,
    toolUses: 3,
    durationMs: null,
    compactsAutomatically: true,
    autoCompactThreshold: 160_000,
    cost: null,
    updatedAt: "2026-10-30T12:00:00.000Z",
  };

  it("computes cache hit percentage when both input and cached tokens are positive", () => {
    const metric = resolveComposerCacheHit(baseSnapshot);
    expect(metric).not.toBeNull();
    expect(metric?.formattedPercent).toBe("99.3%");
    expect(metric?.cachedInputTokens).toBe(119_160);
    expect(metric?.inputTokens).toBe(120_000);
  });

  it("returns null when cached tokens or input tokens are missing or zero", () => {
    expect(resolveComposerCacheHit(null)).toBeNull();
    expect(resolveComposerCacheHit({ ...baseSnapshot, cachedInputTokens: 0 })).toBeNull();
    expect(resolveComposerCacheHit({ ...baseSnapshot, cachedInputTokens: null })).toBeNull();
    expect(resolveComposerCacheHit({ ...baseSnapshot, inputTokens: 0 })).toBeNull();
  });
});
