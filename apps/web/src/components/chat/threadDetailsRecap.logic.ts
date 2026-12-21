import type { ThreadStructure } from "@t3tools/client-runtime/state/shell";
import { markdownToPlainText } from "@t3tools/shared/markdownPlainText";
import * as DateTime from "effect/DateTime";

export interface RecapSummary {
  readonly text: string;
  readonly updatedAt: string;
  readonly source: "assistant" | "compaction";
  readonly truncatedByDefault: boolean;
}

export interface RecapFileItem {
  readonly path: string;
  readonly displayName: string;
  readonly parentDir: string | null;
  readonly openablePath: string | null;
}

export interface RecapToolItem {
  readonly name: string;
  readonly count: number;
}

export interface RecapWebItem {
  readonly label: string;
  readonly url: string | null;
  readonly host: string | null;
}

export interface ThreadDetailsRecapData {
  readonly summary: RecapSummary | null;
  readonly outputs: readonly RecapFileItem[];
  readonly tools: readonly RecapToolItem[];
  readonly web: readonly RecapWebItem[];
  readonly sources: readonly RecapFileItem[];
}

const MAX_FILES = 20;
const MAX_TOOLS = 15;
const MAX_WEB = 15;
const PATH_FIELD_KEYS = ["path", "file_path", "filePath", "Path"] as const;

function normalizeSlashes(value: string): string {
  return value.replaceAll("\\", "/");
}

function isAbsolutePath(value: string): boolean {
  return value.startsWith("/") || /^[a-zA-Z]:\//.test(value);
}

function toRecapFileItem(rawPath: string, workspaceRoot: string | null): RecapFileItem | null {
  const trimmed = rawPath.trim();
  if (trimmed.length === 0) return null;

  const normalized = normalizeSlashes(trimmed);
  const normalizedRoot = workspaceRoot ? normalizeSlashes(workspaceRoot).replace(/\/+$/, "") : null;

  let openablePath: string | null = null;
  let displayPath = normalized;

  if (normalizedRoot && normalized === normalizedRoot) {
    return null;
  }
  if (normalizedRoot && normalized.startsWith(`${normalizedRoot}/`)) {
    openablePath = normalized.slice(normalizedRoot.length + 1);
    displayPath = openablePath;
  } else if (!isAbsolutePath(normalized)) {
    openablePath = normalized.replace(/^\.\//, "");
    displayPath = openablePath;
  }

  const slashIndex = displayPath.lastIndexOf("/");
  const displayName = slashIndex >= 0 ? displayPath.slice(slashIndex + 1) : displayPath;
  const parentDir = slashIndex > 0 ? displayPath.slice(0, slashIndex) : null;
  if (displayName.length === 0) return null;

  return {
    path: openablePath ?? normalized,
    displayName,
    parentDir,
    openablePath,
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractToolInputPath(toolName: string, input: unknown): string | null {
  if (!isPlainRecord(input)) return null;
  const looksLikeFileTool = /read|view|open|file|grep|search|glob|find|cat/i.test(toolName);
  for (const key of PATH_FIELD_KEYS) {
    const candidate = input[key];
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      if (looksLikeFileTool || key === "file_path" || key === "filePath") {
        return candidate;
      }
    }
  }
  return null;
}

function parseSafeHttpUrl(rawUrl: string): { readonly url: string; readonly host: string } | null {
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  if (!URL.canParse(trimmed)) return null;
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  const host = parsed.hostname.replace(/^www\./i, "");
  return { url: parsed.toString(), host };
}

function deriveSummary(projection: ThreadStructure): RecapSummary | null {
  for (let index = projection.messages.length - 1; index >= 0; index -= 1) {
    const message = projection.messages[index]!;
    if (message.role !== "assistant" || message.streaming) continue;
    if (message.text.trim().length === 0) continue;
    const text = markdownToPlainText(message.text);
    if (text.length === 0) continue;
    return {
      text,
      updatedAt: DateTime.formatIso(message.updatedAt),
      source: "assistant",
      truncatedByDefault: text.length > 160 || text.split("\n").length > 3,
    };
  }

  for (let index = projection.turnItems.length - 1; index >= 0; index -= 1) {
    const item = projection.turnItems[index]!;
    if (item.type !== "compaction" && item.type !== "handoff") continue;
    const raw = item.summary?.trim();
    if (!raw) continue;
    const text = markdownToPlainText(raw);
    if (text.length === 0) continue;
    return {
      text,
      updatedAt: DateTime.formatIso(item.updatedAt),
      source: "compaction",
      truncatedByDefault: text.length > 160 || text.split("\n").length > 3,
    };
  }

  return null;
}

export function deriveThreadDetailsRecap(
  projection: ThreadStructure | null,
  workspaceRoot: string | null,
): ThreadDetailsRecapData | null {
  if (projection === null) return null;

  const summary = deriveSummary(projection);

  const outputs: RecapFileItem[] = [];
  const outputKeys = new Set<string>();
  const addOutput = (rawPath: string) => {
    if (outputs.length >= MAX_FILES) return;
    const item = toRecapFileItem(rawPath, workspaceRoot);
    if (item === null || outputKeys.has(item.path)) return;
    outputKeys.add(item.path);
    outputs.push(item);
  };

  for (let index = projection.turnItems.length - 1; index >= 0; index -= 1) {
    const item = projection.turnItems[index]!;
    if (item.type === "file_change") {
      addOutput(item.fileName);
    }
  }
  for (let index = projection.checkpoints.length - 1; index >= 0; index -= 1) {
    const checkpoint = projection.checkpoints[index]!;
    for (let fileIndex = checkpoint.files.length - 1; fileIndex >= 0; fileIndex -= 1) {
      addOutput(checkpoint.files[fileIndex]!.path);
    }
  }

  const toolCounts = new Map<string, number>();
  for (let index = projection.turnItems.length - 1; index >= 0; index -= 1) {
    const item = projection.turnItems[index]!;
    if (item.type !== "dynamic_tool" || item.toolName === null) continue;
    const name = item.toolName.trim();
    if (name.length === 0) continue;
    toolCounts.set(name, (toolCounts.get(name) ?? 0) + 1);
  }
  const tools: RecapToolItem[] = [...toolCounts.entries()]
    .slice(0, MAX_TOOLS)
    .map(([name, count]) => ({ name, count }));

  const web: RecapWebItem[] = [];
  const webKeys = new Set<string>();
  const addWeb = (item: RecapWebItem, key: string) => {
    if (web.length >= MAX_WEB || webKeys.has(key)) return;
    webKeys.add(key);
    web.push(item);
  };

  for (let index = projection.turnItems.length - 1; index >= 0; index -= 1) {
    const item = projection.turnItems[index]!;
    if (item.type !== "web_search") continue;
    let addedUrl = false;
    for (const result of item.results ?? []) {
      if (!result.url) continue;
      const safe = parseSafeHttpUrl(result.url);
      if (safe === null) continue;
      addedUrl = true;
      const label = result.title?.trim() || safe.host || safe.url;
      addWeb({ label, url: safe.url, host: safe.host }, safe.url);
    }
    if (!addedUrl) {
      for (const pattern of item.patterns ?? []) {
        const trimmed = pattern.trim();
        if (trimmed.length === 0) continue;
        addWeb({ label: trimmed, url: null, host: null }, `query:${trimmed.toLowerCase()}`);
      }
    }
  }

  const sources: RecapFileItem[] = [];
  const sourceKeys = new Set<string>();
  const addSource = (rawPath: string) => {
    if (sources.length >= MAX_FILES) return;
    const item = toRecapFileItem(rawPath, workspaceRoot);
    if (item === null || outputKeys.has(item.path) || sourceKeys.has(item.path)) return;
    sourceKeys.add(item.path);
    sources.push(item);
  };

  for (let index = projection.turnItems.length - 1; index >= 0; index -= 1) {
    const item = projection.turnItems[index]!;
    if (item.type === "file_search") {
      for (const result of item.results ?? []) {
        addSource(result.fileName);
      }
    } else if (item.type === "dynamic_tool") {
      if (item.viewedImagePath) addSource(item.viewedImagePath);
      if (item.toolName) {
        const inputPath = extractToolInputPath(item.toolName, item.input);
        if (inputPath) addSource(inputPath);
      }
    }
  }

  if (
    summary === null &&
    outputs.length === 0 &&
    tools.length === 0 &&
    web.length === 0 &&
    sources.length === 0
  ) {
    return null;
  }

  return { summary, outputs, tools, web, sources };
}
