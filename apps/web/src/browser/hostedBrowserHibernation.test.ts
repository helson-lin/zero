import { describe, expect, it } from "vite-plus/test";

import {
  BACKGROUND_WEBVIEW_HIBERNATE_MS,
  type BrowserHibernationState,
  hibernateBackgroundBrowserState,
  selectMountedBrowserTabIds,
  syncBrowserHibernationState,
  tickBrowserHibernationState,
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

  it("starts the 5-minute TTL from when a foreground tab switches to background", () => {
    const t0 = 1_000_000;
    let state: BrowserHibernationState = {
      nowMs: t0,
      lastActiveAtByTabId: new Map(),
      pinnedTabIds: new Set(),
    };
    state = syncBrowserHibernationState(state, [{ runtimeTabId: "tab-a", pinned: true }], t0);

    // User stays on tab-a for > 5 minutes, then opens/switches to tab-b.
    const switchAt = t0 + BACKGROUND_WEBVIEW_HIBERNATE_MS + 60_000;
    state = syncBrowserHibernationState(
      state,
      [
        { runtimeTabId: "tab-a", pinned: false },
        { runtimeTabId: "tab-b", pinned: true },
      ],
      switchAt,
    );

    expect(state.lastActiveAtByTabId.get("tab-a")).toBe(switchAt);
    expect(
      [
        ...selectMountedBrowserTabIds({
          sessions: [
            { runtimeTabId: "tab-a", pinned: false },
            { runtimeTabId: "tab-b", pinned: true },
          ],
          lastActiveAtByTabId: state.lastActiveAtByTabId,
          previouslyPinnedTabIds: state.pinnedTabIds,
          nowMs: state.nowMs,
        }),
      ].toSorted(),
    ).toEqual(["tab-a", "tab-b"]);

    // 4 minutes after switching, tab-a is still mounted.
    state = tickBrowserHibernationState(state, switchAt + 4 * 60_000);
    expect(
      [
        ...selectMountedBrowserTabIds({
          sessions: [
            { runtimeTabId: "tab-a", pinned: false },
            { runtimeTabId: "tab-b", pinned: true },
          ],
          lastActiveAtByTabId: state.lastActiveAtByTabId,
          previouslyPinnedTabIds: state.pinnedTabIds,
          nowMs: state.nowMs,
        }),
      ].toSorted(),
    ).toEqual(["tab-a", "tab-b"]);

    // At +5 minutes after switching, tab-a hibernates.
    state = tickBrowserHibernationState(state, switchAt + BACKGROUND_WEBVIEW_HIBERNATE_MS);
    expect([
      ...selectMountedBrowserTabIds({
        sessions: [
          { runtimeTabId: "tab-a", pinned: false },
          { runtimeTabId: "tab-b", pinned: true },
        ],
        lastActiveAtByTabId: state.lastActiveAtByTabId,
        previouslyPinnedTabIds: state.pinnedTabIds,
        nowMs: state.nowMs,
      }),
    ]).toEqual(["tab-b"]);
  });

  it("resets TTL when the sole foreground tab becomes hidden rather than expiring on first tick", () => {
    const t0 = 1_000_000;
    let state: BrowserHibernationState = {
      nowMs: t0,
      lastActiveAtByTabId: new Map(),
      pinnedTabIds: new Set(),
    };
    state = syncBrowserHibernationState(state, [{ runtimeTabId: "tab-a", pinned: true }], t0);

    const hideAt = t0 + BACKGROUND_WEBVIEW_HIBERNATE_MS + 10_000;
    state = syncBrowserHibernationState(state, [{ runtimeTabId: "tab-a", pinned: false }], hideAt);
    expect(state.lastActiveAtByTabId.get("tab-a")).toBe(hideAt);

    state = tickBrowserHibernationState(state, hideAt + 60_000);
    expect([
      ...selectMountedBrowserTabIds({
        sessions: [{ runtimeTabId: "tab-a", pinned: false }],
        lastActiveAtByTabId: state.lastActiveAtByTabId,
        previouslyPinnedTabIds: state.pinnedTabIds,
        nowMs: state.nowMs,
      }),
    ]).toEqual(["tab-a"]);
  });

  it("keeps a previously pinned tab mounted during the transition render before sync runs", () => {
    const t0 = 1_000_000;
    const mounted = selectMountedBrowserTabIds({
      sessions: [
        { runtimeTabId: "tab-a", pinned: false },
        { runtimeTabId: "tab-b", pinned: true },
      ],
      lastActiveAtByTabId: new Map([["tab-a", t0]]),
      previouslyPinnedTabIds: new Set(["tab-a"]),
      nowMs: t0 + BACKGROUND_WEBVIEW_HIBERNATE_MS + 60_000,
    });

    expect([...mounted].toSorted()).toEqual(["tab-a", "tab-b"]);
  });

  it("hibernates unpinned tabs immediately on memory trim and clears them from pinnedTabIds", () => {
    const t0 = 1_000_000;
    let state: BrowserHibernationState = {
      nowMs: t0,
      lastActiveAtByTabId: new Map([
        ["tab-a", t0],
        ["tab-b", t0],
      ]),
      pinnedTabIds: new Set(["tab-a", "tab-b"]),
    };

    const trimAt = t0 + 10_000;
    state = hibernateBackgroundBrowserState(state, new Set(["tab-b"]), trimAt);
    expect([...state.pinnedTabIds]).toEqual(["tab-b"]);
    expect(
      [
        ...selectMountedBrowserTabIds({
          sessions: [
            { runtimeTabId: "tab-a", pinned: false },
            { runtimeTabId: "tab-b", pinned: true },
          ],
          lastActiveAtByTabId: state.lastActiveAtByTabId,
          previouslyPinnedTabIds: state.pinnedTabIds,
          nowMs: state.nowMs,
        }),
      ].toSorted(),
    ).toEqual(["tab-b"]);
  });
});
