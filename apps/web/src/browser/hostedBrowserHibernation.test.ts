import { describe, expect, it } from "vite-plus/test";

import {
  BACKGROUND_WEBVIEW_HIBERNATE_MS,
  selectMountedBrowserTabIds,
} from "./hostedBrowserHibernation";

describe("selectMountedBrowserTabIds", () => {
  it("always keeps pinned tabs and limits warm background tabs by recency", () => {
    const nowMs = 1_000_000;
    const mounted = selectMountedBrowserTabIds({
      sessions: [
        { runtimeTabId: "tab-active", pinned: true },
        { runtimeTabId: "tab-server", pinned: true },
        { runtimeTabId: "tab-bg-old", pinned: false },
        { runtimeTabId: "tab-bg-recent-1", pinned: false },
        { runtimeTabId: "tab-bg-recent-2", pinned: false },
      ],
      lastActiveAtByTabId: new Map([
        ["tab-bg-old", nowMs - 60_000],
        ["tab-bg-recent-1", nowMs - 10_000],
        ["tab-bg-recent-2", nowMs - 5_000],
      ]),
      nowMs,
    });

    expect([...mounted].toSorted()).toEqual([
      "tab-active",
      "tab-bg-recent-1",
      "tab-bg-recent-2",
      "tab-server",
    ]);
  });

  it("hibernates background tabs older than the idle TTL", () => {
    const nowMs = 1_000_000;
    const mounted = selectMountedBrowserTabIds({
      sessions: [
        { runtimeTabId: "tab-active", pinned: true },
        { runtimeTabId: "tab-expired", pinned: false },
        { runtimeTabId: "tab-fresh", pinned: false },
      ],
      lastActiveAtByTabId: new Map([
        ["tab-expired", nowMs - BACKGROUND_WEBVIEW_HIBERNATE_MS],
        ["tab-fresh", nowMs - 1_000],
      ]),
      nowMs,
    });

    expect([...mounted].toSorted()).toEqual(["tab-active", "tab-fresh"]);
  });

  it("drops all non-pinned background tabs when hibernateAllBackground is true", () => {
    const nowMs = 1_000_000;
    const mounted = selectMountedBrowserTabIds({
      sessions: [
        { runtimeTabId: "tab-pinned", pinned: true },
        { runtimeTabId: "tab-fresh", pinned: false },
      ],
      lastActiveAtByTabId: new Map([["tab-fresh", nowMs - 100]]),
      nowMs,
      hibernateAllBackground: true,
    });

    expect([...mounted]).toEqual(["tab-pinned"]);
  });
});
