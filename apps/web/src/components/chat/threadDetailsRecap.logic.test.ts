import type { ThreadStructure } from "@t3tools/client-runtime/state/shell";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { deriveThreadDetailsRecap } from "./threadDetailsRecap.logic";

const ts1 = DateTime.makeUnsafe("2026-12-20T10:00:00.000Z");
const ts2 = DateTime.makeUnsafe("2026-12-20T10:05:00.000Z");

function makeProjection(partial: Partial<ThreadStructure> = {}): ThreadStructure {
  return {
    thread: {} as ThreadStructure["thread"],
    runs: [],
    attempts: [],
    nodes: [],
    subagents: [],
    providerSessions: [],
    providerThreads: [],
    providerTurns: [],
    runtimeRequests: [],
    messages: [],
    plans: [],
    turnItems: [],
    checkpointScopes: [],
    checkpoints: [],
    contextHandoffs: [],
    contextTransfers: [],
    visibleTurnItems: [],
    ...partial,
  };
}

describe("deriveThreadDetailsRecap", () => {
  it("returns null for null or empty projections", () => {
    expect(deriveThreadDetailsRecap(null, "/repo")).toBeNull();
    expect(deriveThreadDetailsRecap(makeProjection(), "/repo")).toBeNull();
  });

  it("picks the latest settled assistant message as recap and ignores streaming messages", () => {
    const projection = makeProjection({
      messages: [
        {
          id: "m1",
          role: "assistant",
          text: "## Summary\n\nUpdated **button** styling.",
          streaming: false,
          createdAt: ts1,
          updatedAt: ts1,
        },
        {
          id: "m2",
          role: "assistant",
          text: "Still streaming...",
          streaming: true,
          createdAt: ts2,
          updatedAt: ts2,
        },
      ] as unknown as ThreadStructure["messages"],
    });

    const recap = deriveThreadDetailsRecap(projection, "/repo");
    expect(recap?.summary).toEqual({
      text: "Summary\n\nUpdated button styling.",
      updatedAt: "2026-12-20T10:00:00.000Z",
      source: "assistant",
      truncatedByDefault: false,
    });
  });

  it("falls back to compaction or handoff summary when no settled assistant message exists", () => {
    const projection = makeProjection({
      turnItems: [
        {
          id: "c1",
          type: "compaction",
          driver: null,
          summary: "Compacted **3 turns** into a short brief.",
          createdAt: ts1,
          updatedAt: ts2,
        },
      ] as unknown as ThreadStructure["turnItems"],
    });

    const recap = deriveThreadDetailsRecap(projection, "/repo");
    expect(recap?.summary).toEqual({
      text: "Compacted 3 turns into a short brief.",
      updatedAt: "2026-12-20T10:05:00.000Z",
      source: "compaction",
      truncatedByDefault: false,
    });
  });

  it("normalizes workspace paths, deduplicates outputs from sources, aggregates tools, and filters unsafe web urls", () => {
    const projection = makeProjection({
      turnItems: [
        {
          id: "fc1",
          type: "file_change",
          fileName: "/repo/apps/web/src/App.tsx",
        },
        {
          id: "fs1",
          type: "file_search",
          results: [
            { fileName: "/repo/apps/web/src/App.tsx" },
            { fileName: "/repo/apps/web/src/index.css" },
            { fileName: "/outside/notes.md" },
          ],
        },
        {
          id: "dt1",
          type: "dynamic_tool",
          toolName: "read_file",
          input: { file_path: "packages/shared/src/index.ts" },
        },
        {
          id: "dt2",
          type: "dynamic_tool",
          toolName: "read_file",
          viewedImagePath: "/repo/docs/diagram.png",
          input: {},
        },
        {
          id: "ws1",
          type: "web_search",
          results: [
            { title: "MDN Clip Path", url: "https://www.mdn.org/clip-path" },
            { title: "Unsafe", url: "javascript:alert(1)" },
          ],
          patterns: ["ignored when safe url exists"],
        },
        {
          id: "ws2",
          type: "web_search",
          patterns: ["css clip-path inset"],
        },
      ] as unknown as ThreadStructure["turnItems"],
      checkpoints: [
        {
          files: [{ path: "apps/web/src/App.tsx", kind: "modified", additions: 1, deletions: 0 }],
        },
      ] as unknown as ThreadStructure["checkpoints"],
    });

    const recap = deriveThreadDetailsRecap(projection, "/repo");
    expect(recap).not.toBeNull();
    expect(recap?.outputs).toEqual([
      {
        path: "apps/web/src/App.tsx",
        displayName: "App.tsx",
        parentDir: "apps/web/src",
        openablePath: "apps/web/src/App.tsx",
      },
    ]);
    expect(recap?.sources).toEqual([
      {
        path: "docs/diagram.png",
        displayName: "diagram.png",
        parentDir: "docs",
        openablePath: "docs/diagram.png",
      },
      {
        path: "packages/shared/src/index.ts",
        displayName: "index.ts",
        parentDir: "packages/shared/src",
        openablePath: "packages/shared/src/index.ts",
      },
      {
        path: "apps/web/src/index.css",
        displayName: "index.css",
        parentDir: "apps/web/src",
        openablePath: "apps/web/src/index.css",
      },
      {
        path: "/outside/notes.md",
        displayName: "notes.md",
        parentDir: "/outside",
        openablePath: null,
      },
    ]);
    expect(recap?.tools).toEqual([{ name: "read_file", count: 2 }]);
    expect(recap?.web).toEqual([
      { label: "css clip-path inset", url: null, host: null },
      {
        label: "MDN Clip Path",
        url: "https://www.mdn.org/clip-path",
        host: "mdn.org",
      },
    ]);
  });
});
