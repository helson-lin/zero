const MAX_WARM_BACKGROUND_WEBVIEWS = 2;
export const BACKGROUND_WEBVIEW_HIBERNATE_MS = 5 * 60_000;

export interface BrowserHibernationCandidate {
  readonly runtimeTabId: string;
  readonly pinned: boolean;
}

/**
 * Picks which hosted `<webview>` tabs stay mounted: all active/agent/recording/PiP tabs plus
 * up to `maxWarmBackground` recently active background tabs within `hibernateAfterMs`.
 */
export function selectMountedBrowserTabIds(input: {
  readonly sessions: ReadonlyArray<BrowserHibernationCandidate>;
  readonly lastActiveAtByTabId: ReadonlyMap<string, number>;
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
    const lastActiveAt = input.lastActiveAtByTabId.get(session.runtimeTabId) ?? input.nowMs;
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
