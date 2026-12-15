const MAX_WARM_BACKGROUND_WEBVIEWS = 2;
export const BACKGROUND_WEBVIEW_HIBERNATE_MS = 5 * 60_000;

export interface BrowserHibernationCandidate {
  readonly runtimeTabId: string;
  readonly pinned: boolean;
}

export interface BrowserHibernationState {
  readonly nowMs: number;
  readonly lastActiveAtByTabId: ReadonlyMap<string, number>;
  readonly pinnedTabIds: ReadonlySet<string>;
}

/**
 * Updates per-tab background idle timestamps when sessions mount, unmount, or change pinned state.
 * Unpinning resets `lastActiveAt` to `now` so background TTL counts from when a tab leaves foreground.
 */
export function syncBrowserHibernationState(
  current: BrowserHibernationState,
  sessions: ReadonlyArray<BrowserHibernationCandidate>,
  now: number,
): BrowserHibernationState {
  const nextMap = new Map<string, number>();
  const nextPinnedTabIds = new Set<string>();
  let changed = current.lastActiveAtByTabId.size !== sessions.length;

  for (const session of sessions) {
    const existing = current.lastActiveAtByTabId.get(session.runtimeTabId);
    const wasPinned = current.pinnedTabIds.has(session.runtimeTabId);
    if (session.pinned) {
      nextPinnedTabIds.add(session.runtimeTabId);
      const nextTime = existing !== undefined && now - existing < 1_000 ? existing : now;
      if (!wasPinned || existing === undefined || nextTime !== existing) changed = true;
      nextMap.set(session.runtimeTabId, nextTime);
    } else if (wasPinned || existing === undefined) {
      changed = true;
      nextMap.set(session.runtimeTabId, now);
    } else {
      nextMap.set(session.runtimeTabId, existing);
    }
  }

  if (current.pinnedTabIds.size !== nextPinnedTabIds.size) {
    changed = true;
  }

  return changed
    ? { nowMs: now, lastActiveAtByTabId: nextMap, pinnedTabIds: nextPinnedTabIds }
    : current;
}

/** Advances `nowMs` while keeping currently pinned tabs refreshed at `now`. */
export function tickBrowserHibernationState(
  current: BrowserHibernationState,
  now: number,
): BrowserHibernationState {
  if (current.pinnedTabIds.size === 0) {
    return { ...current, nowMs: now };
  }
  const nextMap = new Map(current.lastActiveAtByTabId);
  for (const tabId of current.pinnedTabIds) {
    nextMap.set(tabId, now);
  }
  return {
    nowMs: now,
    lastActiveAtByTabId: nextMap,
    pinnedTabIds: current.pinnedTabIds,
  };
}

/** Expires unpinned background tabs immediately while refreshing pinned tabs at `now`. */
export function hibernateBackgroundBrowserState(
  current: BrowserHibernationState,
  pinnedTabIds: ReadonlySet<string>,
  now: number,
): BrowserHibernationState {
  const nextMap = new Map<string, number>();
  const nextPinnedTabIds = new Set<string>();
  const expiredAt = now - BACKGROUND_WEBVIEW_HIBERNATE_MS;
  for (const [tabId, lastActiveAt] of current.lastActiveAtByTabId) {
    if (pinnedTabIds.has(tabId)) {
      nextPinnedTabIds.add(tabId);
      nextMap.set(tabId, now);
    } else {
      nextMap.set(tabId, Math.min(lastActiveAt, expiredAt));
    }
  }
  return {
    nowMs: now,
    lastActiveAtByTabId: nextMap,
    pinnedTabIds: nextPinnedTabIds,
  };
}

/**
 * Picks which hosted `<webview>` tabs stay mounted: all active/agent/recording/PiP tabs plus
 * up to `maxWarmBackground` recently active background tabs within `hibernateAfterMs`.
 */
export function selectMountedBrowserTabIds(input: {
  readonly sessions: ReadonlyArray<BrowserHibernationCandidate>;
  readonly lastActiveAtByTabId: ReadonlyMap<string, number>;
  readonly previouslyPinnedTabIds?: ReadonlySet<string> | undefined;
  readonly nowMs: number;
  readonly maxWarmBackground?: number | undefined;
  readonly hibernateAfterMs?: number | undefined;
  readonly hibernateAllBackground?: boolean | undefined;
}): ReadonlySet<string> {
  const maxWarmBackground = Math.max(0, input.maxWarmBackground ?? MAX_WARM_BACKGROUND_WEBVIEWS);
  const hibernateAfterMs = Math.max(0, input.hibernateAfterMs ?? BACKGROUND_WEBVIEW_HIBERNATE_MS);
  const mounted = new Set<string>();
  const warmCandidates: Array<{ readonly runtimeTabId: string; readonly lastActiveAt: number }> =
    [];

  for (const session of input.sessions) {
    if (session.pinned) {
      mounted.add(session.runtimeTabId);
      continue;
    }
    if (input.hibernateAllBackground) continue;
    const lastActiveAt = input.previouslyPinnedTabIds?.has(session.runtimeTabId)
      ? input.nowMs
      : (input.lastActiveAtByTabId.get(session.runtimeTabId) ?? input.nowMs);
    if (input.nowMs - lastActiveAt < hibernateAfterMs) {
      warmCandidates.push({ runtimeTabId: session.runtimeTabId, lastActiveAt });
    }
  }

  if (!input.hibernateAllBackground && maxWarmBackground > 0 && warmCandidates.length > 0) {
    warmCandidates.sort(
      (left, right) =>
        right.lastActiveAt - left.lastActiveAt ||
        left.runtimeTabId.localeCompare(right.runtimeTabId),
    );
    for (const candidate of warmCandidates.slice(0, maxWarmBackground)) {
      mounted.add(candidate.runtimeTabId);
    }
  }

  return mounted;
}
