import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import type { ThreadContextBreakdown } from "@t3tools/contracts/providerRuntime";
import { describe, expect, it } from "vite-plus/test";

import { buildContextMeterModel, formatContextSegmentPercent } from "./ThreadDetailsContext.logic";

function snapshot(overrides: Partial<ContextWindowSnapshot> = {}): ContextWindowSnapshot {
  return {
    usedTokens: 0,
    totalProcessedTokens: null,
    maxTokens: 200_000,
    remainingTokens: 200_000,
    usedPercentage: 0,
    remainingPercentage: 100,
    inputTokens: null,
    cachedInputTokens: null,
    outputTokens: null,
    reasoningOutputTokens: null,
    lastUsedTokens: null,
    lastInputTokens: null,
    lastCachedInputTokens: null,
    lastOutputTokens: null,
    lastReasoningOutputTokens: null,
    toolUses: null,
    durationMs: null,
    compactsAutomatically: true,
    autoCompactThreshold: null,
    cost: null,
    updatedAt: "2026-12-09T00:00:00.000Z",
    ...overrides,
  };
}

describe("ThreadDetailsContext.logic", () => {
  it("groups provider categories into system, tools, files, messages, and other", () => {
    const breakdown: ThreadContextBreakdown = {
      source: "provider",
      usedTokens: 18_000,
      maxTokens: 1_000_000,
      autoCompactThreshold: 800_000,
      categories: [
        { id: "system_prompt", label: "System prompt", tokens: 4_200, kind: "used" },
        { id: "system_tools", label: "System tools", tokens: 8_000, kind: "used" },
        { id: "mcp_tools", label: "MCP tools", tokens: 3_500, kind: "used" },
        { id: "mcp_instructions", label: "MCP instructions", tokens: 800, kind: "used" },
        { id: "memory_files", label: "Memory files", tokens: 600, kind: "used" },
        { id: "skills", label: "Skills", tokens: 382, kind: "used" },
        { id: "messages", label: "Messages", tokens: 518, kind: "used" },
        { id: "autocompact_buffer", label: "Autocompact buffer", tokens: 200_000, kind: "buffer" },
        { id: "free_space", label: "Free space", tokens: 782_000, kind: "free" },
      ],
      details: [],
      updatedAt: "2026-12-09T00:00:00.000Z",
    };

    const model = buildContextMeterModel({
      usage: snapshot({ usedTokens: 18_000, maxTokens: 1_000_000 }),
      breakdown,
    });

    expect(model.source).toBe("provider");
    expect(model.segments.map((segment) => [segment.id, segment.tokens])).toEqual([
      ["system", 4_200],
      ["tools", 12_300],
      ["files", 982],
      ["messages", 518],
    ]);
    expect(model.usedTokens).toBe(18_000);
    expect(model.freeTokens).toBe(982_000);
    expect(model.compactAt).toBeCloseTo(0.8, 5);
    expect(model.tone).toBeNull();
  });

  it("clamps token fallback dimensions so segments never exceed usedTokens", () => {
    const model = buildContextMeterModel({
      usage: snapshot({
        usedTokens: 50_000,
        maxTokens: 100_000,
        inputTokens: 40_000,
        cachedInputTokens: 30_000,
        outputTokens: 20_000,
        reasoningOutputTokens: 12_000,
        autoCompactThreshold: 80_000,
      }),
      breakdown: null,
    });

    expect(model.source).toBe("snapshot");
    const total = model.segments.reduce((sum, segment) => sum + segment.tokens, 0);
    expect(total).toBe(50_000);
    expect(model.segments.map((segment) => [segment.id, segment.tokens])).toEqual([
      ["cachedInput", 30_000],
      ["uncachedInput", 10_000],
      ["reasoning", 10_000],
    ]);
    expect(model.freeTokens).toBe(50_000);
    expect(model.compactAt).toBe(0.8);
  });

  it("falls back to a single Used bar when only usedTokens is reported", () => {
    const model = buildContextMeterModel({
      usage: snapshot({ usedTokens: 92_000, maxTokens: 100_000 }),
      breakdown: null,
    });

    expect(model.segments.map((segment) => [segment.id, segment.tokens])).toEqual([
      ["used", 92_000],
    ]);
    expect(model.tone).toBe("error");
  });

  it("formats tiny positive percentages as <0.1%", () => {
    expect(formatContextSegmentPercent(12, 1_000_000)).toBe("<0.1%");
    expect(formatContextSegmentPercent(4_200, 1_000_000)).toBe("0.4%");
    expect(formatContextSegmentPercent(0, 1_000_000)).toBe("0.0%");
    expect(formatContextSegmentPercent(100, null)).toBeNull();
  });
});
