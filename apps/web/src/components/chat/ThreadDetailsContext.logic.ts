import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import type {
  ContextBreakdownCategoryId,
  ThreadContextBreakdown,
} from "@t3tools/contracts/providerRuntime";
import { msg, type Msg } from "gt-react";
import type { CSSProperties } from "react";

/** A 4×4 Bayer matrix: the order in which pixels switch on as density rises. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const;

function pixelMask(
  columns: number,
  rows: number,
  densityAt: (row: number) => number,
  cell: number,
): CSSProperties {
  let rects = "";
  for (let y = 0; y < rows; y++) {
    const on = Math.round(densityAt(y) * 16);
    for (let x = 0; x < columns; x++) {
      if ((BAYER[(y % 4) * 4 + (x % 4)] ?? 0) < on) {
        rects += `<rect x='${x}' y='${y}' width='1' height='1'/>`;
      }
    }
  }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${columns}' height='${rows}' shape-rendering='crispEdges'>${rects}</svg>`;
  const image = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  const size = `${columns * cell}px ${rows * cell}px`;
  return {
    maskImage: image,
    WebkitMaskImage: image,
    maskSize: size,
    WebkitMaskSize: size,
    maskPosition: "left bottom",
    WebkitMaskPosition: "left bottom",
  };
}

export const FREE_DITHER = pixelMask(4, 4, () => 0.25, 2);
export const LIMIT_DITHER = pixelMask(4, 4, () => 0.25, 2);
export const FREE_SWATCH = pixelMask(4, 4, () => 0.5, 1);

export type ContextMeterSegmentId =
  | "system"
  | "tools"
  | "files"
  | "messages"
  | "cachedInput"
  | "uncachedInput"
  | "reasoning"
  | "output"
  | "used"
  | "other";

export interface ContextMeterSegment {
  readonly id: ContextMeterSegmentId;
  readonly label: string | Msg;
  readonly tokens: number;
  readonly colorClass: string;
}

export type ContextMeterTone = "error" | "warning" | null;

export interface ContextMeterModel {
  readonly source: "provider" | "snapshot";
  readonly segments: ReadonlyArray<ContextMeterSegment>;
  readonly usedTokens: number;
  readonly maxTokens: number | null;
  readonly freeTokens: number | null;
  readonly denominator: number | null;
  readonly usedPercentage: number | null;
  readonly compactAt: number | null;
  readonly autoCompactThreshold: number | null;
  readonly tone: ContextMeterTone;
}

const PROVIDER_GROUP_META: Record<
  "system" | "tools" | "files" | "messages" | "other",
  { readonly label: string | Msg; readonly colorClass: string }
> = {
  system: {
    label: msg("System prompt"),
    colorClass: "bg-zinc-400 dark:bg-zinc-500",
  },
  tools: {
    label: msg("Tools"),
    colorClass: "bg-violet-500 dark:bg-violet-400",
  },
  files: {
    label: msg("Files & skills"),
    colorClass: "bg-orange-400 dark:bg-orange-400",
  },
  messages: {
    label: msg("Messages"),
    colorClass: "bg-sky-500 dark:bg-sky-400",
  },
  other: {
    label: msg({ context: "context window segment" })`Other`,
    colorClass: "bg-teal-500 dark:bg-teal-400",
  },
};

const SNAPSHOT_SEGMENT_META: Record<
  "cachedInput" | "uncachedInput" | "reasoning" | "output" | "used" | "other",
  { readonly label: string | Msg; readonly colorClass: string }
> = {
  cachedInput: {
    label: msg("Cached input"),
    colorClass: "bg-violet-500 dark:bg-violet-400",
  },
  uncachedInput: {
    label: msg("Uncached input"),
    colorClass: "bg-sky-500 dark:bg-sky-400",
  },
  reasoning: {
    label: msg({ context: "token breakdown category" })`Reasoning`,
    colorClass: "bg-orange-400 dark:bg-orange-400",
  },
  output: {
    label: msg({ context: "token breakdown category" })`Output`,
    colorClass: "bg-teal-500 dark:bg-teal-400",
  },
  used: {
    label: msg({ context: "context window segment" })`Used`,
    colorClass: "bg-sky-500 dark:bg-sky-400",
  },
  other: {
    label: msg({ context: "context window segment" })`Other`,
    colorClass: "bg-zinc-400 dark:bg-zinc-500",
  },
};

function providerCategoryGroup(
  id: ContextBreakdownCategoryId,
): "system" | "tools" | "files" | "messages" | "other" {
  switch (id) {
    case "system_prompt":
      return "system";
    case "system_tools":
    case "mcp_tools":
    case "mcp_instructions":
      return "tools";
    case "memory_files":
    case "skills":
    case "custom_agents":
      return "files";
    case "messages":
      return "messages";
    default:
      return "other";
  }
}

function buildProviderSegments(
  breakdown: ThreadContextBreakdown,
): ReadonlyArray<ContextMeterSegment> {
  const totals = {
    system: 0,
    tools: 0,
    files: 0,
    messages: 0,
    other: 0,
  };
  for (const category of breakdown.categories) {
    if (category.kind !== "used" || category.tokens <= 0) continue;
    totals[providerCategoryGroup(category.id)] += category.tokens;
  }
  const order = ["system", "tools", "files", "messages", "other"] as const;
  return order
    .filter((id) => totals[id] > 0)
    .map((id) => ({
      id,
      label: PROVIDER_GROUP_META[id].label,
      tokens: totals[id],
      colorClass: PROVIDER_GROUP_META[id].colorClass,
    }));
}

function buildSnapshotSegments(usage: ContextWindowSnapshot): ReadonlyArray<ContextMeterSegment> {
  const totalUsed = Math.max(0, Math.round(usage.usedTokens));
  if (totalUsed === 0) return [];
  if (usage.inputTokens === null && usage.outputTokens === null) {
    return [
      {
        id: "used",
        label: SNAPSHOT_SEGMENT_META.used.label,
        tokens: totalUsed,
        colorClass: SNAPSHOT_SEGMENT_META.used.colorClass,
      },
    ];
  }

  const rawInput = Math.max(0, Math.round(usage.inputTokens ?? 0));
  const rawCached = Math.min(rawInput, Math.max(0, Math.round(usage.cachedInputTokens ?? 0)));
  const rawUncached = Math.max(0, rawInput - rawCached);
  const rawOutput = Math.max(0, Math.round(usage.outputTokens ?? 0));
  const rawReasoning = Math.min(
    rawOutput,
    Math.max(0, Math.round(usage.reasoningOutputTokens ?? 0)),
  );
  const rawNonReasoningOutput = Math.max(0, rawOutput - rawReasoning);

  let budget = totalUsed;
  const take = (amount: number) => {
    const taken = Math.min(budget, amount);
    budget -= taken;
    return taken;
  };

  const entries: ReadonlyArray<{
    readonly id: keyof typeof SNAPSHOT_SEGMENT_META;
    readonly tokens: number;
  }> = [
    { id: "cachedInput", tokens: take(rawCached) },
    { id: "uncachedInput", tokens: take(rawUncached) },
    { id: "reasoning", tokens: take(rawReasoning) },
    { id: "output", tokens: take(rawNonReasoningOutput) },
    { id: "other", tokens: budget },
  ];

  return entries
    .filter((entry) => entry.tokens > 0)
    .map((entry) => ({
      id: entry.id,
      label: SNAPSHOT_SEGMENT_META[entry.id].label,
      tokens: entry.tokens,
      colorClass: SNAPSHOT_SEGMENT_META[entry.id].colorClass,
    }));
}

function resolveTone(usedPercentage: number | null, compactAt: number | null): ContextMeterTone {
  if (usedPercentage === null) return null;
  const share = usedPercentage / 100;
  if (compactAt !== null) {
    if (share >= compactAt + (1 - compactAt) / 2) return "error";
    if (share >= compactAt - 0.1) return "warning";
    return null;
  }
  if (usedPercentage >= 90) return "error";
  if (usedPercentage >= 80) return "warning";
  return null;
}

export function buildContextMeterModel(input: {
  readonly usage: ContextWindowSnapshot;
  readonly breakdown: ThreadContextBreakdown | null;
}): ContextMeterModel {
  const { usage, breakdown } = input;
  const providerSegments = breakdown ? buildProviderSegments(breakdown) : [];
  const useProvider =
    breakdown !== null && (providerSegments.length > 0 || breakdown.usedTokens === 0);
  const segments = useProvider ? providerSegments : buildSnapshotSegments(usage);
  const segmentsTotal = segments.reduce((sum, segment) => sum + segment.tokens, 0);
  const usedTokens = useProvider
    ? Math.max(0, Math.round(segmentsTotal > 0 ? segmentsTotal : breakdown.usedTokens))
    : Math.max(0, Math.round(usage.usedTokens));

  const maxTokens =
    (breakdown?.maxTokens != null && breakdown.maxTokens > 0 ? breakdown.maxTokens : null) ??
    (usage.maxTokens != null && usage.maxTokens > 0 ? usage.maxTokens : null);
  const autoCompactThreshold =
    (breakdown?.autoCompactThreshold != null && breakdown.autoCompactThreshold > 0
      ? breakdown.autoCompactThreshold
      : null) ??
    (usage.autoCompactThreshold != null && usage.autoCompactThreshold > 0
      ? usage.autoCompactThreshold
      : null);

  const denominator = maxTokens ?? (usedTokens > 0 ? usedTokens : null);
  const freeTokens = maxTokens !== null ? Math.max(0, Math.round(maxTokens - usedTokens)) : null;
  const usedPercentage =
    maxTokens !== null && maxTokens > 0
      ? Math.min(100, Math.max(0, (usedTokens / maxTokens) * 100))
      : null;
  const compactAt =
    maxTokens !== null &&
    autoCompactThreshold !== null &&
    autoCompactThreshold > 0 &&
    autoCompactThreshold < maxTokens
      ? autoCompactThreshold / maxTokens
      : null;

  return {
    source: useProvider ? "provider" : "snapshot",
    segments,
    usedTokens,
    maxTokens,
    freeTokens,
    denominator,
    usedPercentage,
    compactAt,
    autoCompactThreshold,
    tone: resolveTone(usedPercentage, compactAt),
  };
}

export function formatContextSegmentPercent(
  tokens: number,
  denominator: number | null,
): string | null {
  if (denominator === null || denominator <= 0) return null;
  const pct = (Math.max(0, tokens) / denominator) * 100;
  if (pct > 0 && pct < 0.1) return "<0.1%";
  return `${pct.toFixed(1)}%`;
}
