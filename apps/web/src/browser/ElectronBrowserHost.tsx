import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  AuthPreviewOperateScope,
  type DesktopPreviewBridge,
  type DesktopPreviewOpenLinkEvent,
  type EnvironmentId,
  FILL_PREVIEW_VIEWPORT,
} from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { type ComponentProps, useEffect, useState } from "react";
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";

import { primaryEnvironmentIdAtom } from "~/state/primaryEnvironment";

import { isElectron } from "~/env";
import { useClientSettingsHydrated } from "~/hooks/useSettings";
import { useDesktopHostedPreviewSessions } from "~/components/preview/usePreviewSession";
import { subscribeRendererMemoryTrim } from "~/lib/rendererMemoryTrim";
import {
  readActivePreviewSessions,
  type ThreadPreviewState,
  useActivePreviewSessions,
} from "~/previewStateStore";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { previewEnvironment } from "~/state/preview";
import { readPreviewTunnelUrl } from "~/state/previewTunnel";
import { useEnvironmentScope } from "~/state/session";

import { readPreviewAnnotationTheme } from "./annotationTheme";
import { useBrowserDefaults } from "./browserDefaults";
import { useActiveBrowserRecordingTabIds } from "./browserRecording";
import { useBrowserSurfaceStore } from "./browserSurfaceStore";
import { useBrowserPointerStore } from "./browserPointerStore";
import {
  type BrowserHibernationCandidate,
  selectMountedBrowserTabIds,
} from "./hostedBrowserHibernation";
import { HostedBrowserWebview } from "./HostedBrowserWebview";
import { openUrlInPreview } from "./openFileInPreview";
import { rendersServerTabNatively } from "./previewRuntime";
import { previewRuntimeTabId } from "./previewRuntimeTabId";

/** Every session this window renders as a hosted webview, in a fixed (non-display) order. */
function hostedBrowserSessions(
  previewByThreadKey: Record<string, ThreadPreviewState>,
  primaryEnvironmentId: EnvironmentId | null,
) {
  const activeSessions = Object.entries(previewByThreadKey).flatMap(([threadKey, previewState]) => {
    const threadRef = parseScopedThreadKey(threadKey);
    return threadRef
      ? Object.values(previewState.sessions)
          .filter(
            (snapshot) =>
              snapshot.runtime !== "server" ||
              rendersServerTabNatively(threadRef.environmentId, primaryEnvironmentId, snapshot),
          )
          .map((snapshot) => ({
            threadRef,
            snapshot,
            runtimeTabId: previewRuntimeTabId(threadRef, previewState.serverEpoch, snapshot.tabId),
            pictureInPicture:
              previewState.desktopByTabId[snapshot.tabId]?.pictureInPicture ?? false,
            zoomFactor: previewState.desktopByTabId[snapshot.tabId]?.zoomFactor ?? 1,
          }))
      : [];
  });
  // Electron destroys a moved webview's guest, so the render order must not follow the server's
  // updatedAt order. Any fixed order works; this one is not a display order.
  return activeSessions.toSorted((left, right) =>
    left.runtimeTabId < right.runtimeTabId ? -1 : left.runtimeTabId > right.runtimeTabId ? 1 : 0,
  );
}

function startAnnotationThemeSync(preview: DesktopPreviewBridge): () => void {
  let lastSerializedTheme = "";
  const syncTheme = () => {
    const theme = readPreviewAnnotationTheme();
    const serializedTheme = JSON.stringify(theme);
    if (serializedTheme === lastSerializedTheme) return;
    lastSerializedTheme = serializedTheme;
    void preview.setAnnotationTheme(theme).catch(() => {
      lastSerializedTheme = "";
    });
  };
  // App services start before the first paint, when the theme styles may not be applied yet.
  const frameId = window.requestAnimationFrame(syncTheme);
  const observer = new MutationObserver(syncTheme);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class", "style"],
  });
  const headObserver = new MutationObserver(syncTheme);
  headObserver.observe(document.head, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  return () => {
    window.cancelAnimationFrame(frameId);
    observer.disconnect();
    headObserver.disconnect();
  };
}

function openLinkInPreview({ tabId, url, background }: DesktopPreviewOpenLinkEvent): void {
  const source = hostedBrowserSessions(
    readActivePreviewSessions(),
    appAtomRegistry.get(primaryEnvironmentIdAtom),
  ).find((session) => session.runtimeTabId === tabId);
  if (!source) return;
  void openUrlInPreview({
    threadRef: source.threadRef,
    url,
    openPreview: (input) => runAtomCommand(appAtomRegistry, previewEnvironment.open, input),
    profileId: source.snapshot.profileId,
    background,
  });
}

/** App-lifetime listeners for the desktop preview bridge: annotation theme, agent pointer, links. */
export function startElectronBrowserHost(): () => void {
  const preview = window.desktopBridge?.preview;
  if (!preview) return () => {};
  const disposers = [
    startAnnotationThemeSync(preview),
    preview.onPointerEvent((event) => {
      useBrowserPointerStore.getState().apply(event);
    }),
    preview.onOpenLink(openLinkInPreview),
    preview.onTunnelAccessRequest(({ requestId, environmentId }) => {
      void readPreviewTunnelUrl(environmentId).then((url) =>
        preview.resolveTunnelAccess(requestId, url),
      );
    }),
  ];
  return () => {
    for (const dispose of disposers) dispose();
  };
}

interface BrowserHibernationStoreState {
  readonly nowMs: number;
  readonly lastActiveAtByTabId: ReadonlyMap<string, number>;
  readonly syncSessions: (sessions: ReadonlyArray<BrowserHibernationCandidate>) => void;
  readonly tickNow: () => void;
  readonly hibernateBackground: (pinnedTabIds: ReadonlySet<string>) => void;
}

const useBrowserHibernationStore = create<BrowserHibernationStoreState>((set) => ({
  nowMs: Date.now(),
  lastActiveAtByTabId: new Map(),
  syncSessions: (sessions) => {
    const now = Date.now();
    set((current) => {
      const nextMap = new Map<string, number>();
      let changed = current.lastActiveAtByTabId.size !== sessions.length;
      for (const session of sessions) {
        const existing = current.lastActiveAtByTabId.get(session.runtimeTabId);
        if (session.pinned) {
          const nextTime = existing !== undefined && now - existing < 1_000 ? existing : now;
          if (existing === undefined || nextTime !== existing) changed = true;
          nextMap.set(session.runtimeTabId, nextTime);
        } else if (existing === undefined) {
          changed = true;
          nextMap.set(session.runtimeTabId, now);
        } else {
          nextMap.set(session.runtimeTabId, existing);
        }
      }
      return changed ? { nowMs: now, lastActiveAtByTabId: nextMap } : current;
    });
  },
  tickNow: () => {
    set({ nowMs: Date.now() });
  },
  hibernateBackground: (pinnedTabIds) => {
    const now = Date.now();
    set((current) => {
      const nextMap = new Map<string, number>();
      for (const [tabId, lastActiveAt] of current.lastActiveAtByTabId) {
        nextMap.set(tabId, pinnedTabIds.has(tabId) ? now : Math.min(lastActiveAt, 0));
      }
      return { nowMs: now, lastActiveAtByTabId: nextMap };
    });
  },
}));

export function ElectronBrowserHost() {
  const previewByThreadKey = useActivePreviewSessions();
  const primaryEnvironmentId = useAtomValue(primaryEnvironmentIdAtom);
  useDesktopHostedPreviewSessions(primaryEnvironmentId);
  const surfaceByTabId = useBrowserSurfaceStore(useShallow((state) => state.byTabId));
  const activityByTabId = useBrowserSurfaceStore(useShallow((state) => state.activityByTabId));
  const recordingTabIds = useActiveBrowserRecordingTabIds();
  const hibernationNowMs = useBrowserHibernationStore((state) => state.nowMs);
  const hibernationLastActiveAtByTabId = useBrowserHibernationStore(
    (state) => state.lastActiveAtByTabId,
  );

  const allSessions = hostedBrowserSessions(previewByThreadKey, primaryEnvironmentId);
  const sessionsWithPin = allSessions.map((session) => {
    const surface = surfaceByTabId[session.runtimeTabId];
    const active = Boolean(surface?.visible && surface.rect !== null);
    const backgroundActivity = (activityByTabId[session.runtimeTabId] ?? 0) > 0;
    const pinned =
      active ||
      backgroundActivity ||
      session.pictureInPicture ||
      recordingTabIds.has(session.runtimeTabId) ||
      session.snapshot.runtime === "server";
    return { ...session, pinned };
  });

  const mountedTabIds = selectMountedBrowserTabIds({
    sessions: sessionsWithPin,
    lastActiveAtByTabId: hibernationLastActiveAtByTabId,
    nowMs: hibernationNowMs,
  });
  const sessions = sessionsWithPin.filter((session) => mountedTabIds.has(session.runtimeTabId));
  const hasMountedUnpinnedBackground = sessions.some((session) => !session.pinned);
  const pinnedTabIds = new Set(
    sessionsWithPin.filter((session) => session.pinned).map((session) => session.runtimeTabId),
  );
  const pinnedSignature = [...pinnedTabIds].toSorted().join("\u0000");

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps module-level hibernation timestamps in step with mounted tab pin state without cascading React state sets
  useEffect(() => {
    useBrowserHibernationStore.getState().syncSessions(sessionsWithPin);
  }, [sessionsWithPin]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to Electron/host memory-trim events and the 60s expiry sweep timer while unpinned background webviews are mounted
  useEffect(() => {
    const pinnedSet = new Set(pinnedSignature === "" ? [] : pinnedSignature.split("\u0000"));
    const unsubscribeTrim = subscribeRendererMemoryTrim(() => {
      useBrowserHibernationStore.getState().hibernateBackground(pinnedSet);
    });
    if (!hasMountedUnpinnedBackground) return unsubscribeTrim;
    const timer = window.setInterval(() => {
      useBrowserHibernationStore.getState().tickNow();
    }, 60_000);
    return () => {
      unsubscribeTrim();
      window.clearInterval(timer);
    };
  }, [hasMountedUnpinnedBackground, pinnedSignature]);

  if (!isElectron) return null;
  return (
    <div className="contents" data-electron-browser-host>
      {sessions.map(({ threadRef, snapshot, runtimeTabId, pictureInPicture, zoomFactor }) => {
        const url = snapshot.navStatus._tag === "Idle" ? null : snapshot.navStatus.url;
        return (
          <AuthorizedBrowserWebview
            key={runtimeTabId}
            threadRef={threadRef}
            tabId={snapshot.tabId}
            runtimeTabId={runtimeTabId}
            initialUrl={url}
            viewport={snapshot.viewport ?? FILL_PREVIEW_VIEWPORT}
            pictureInPicture={pictureInPicture}
            profileId={snapshot.profileId}
            zoomFactor={zoomFactor}
            serverDriven={snapshot.runtime === "server"}
            {...(snapshot.runtime === "server"
              ? {
                  serverRendering: {
                    colorScheme: snapshot.colorScheme ?? "system",
                    zoomFactor: snapshot.zoomFactor ?? 1,
                  },
                }
              : {})}
          />
        );
      })}
    </div>
  );
}

function AuthorizedBrowserWebview(props: ComponentProps<typeof HostedBrowserWebview>) {
  const canOperatePreview = useEnvironmentScope(
    props.threadRef.environmentId,
    AuthPreviewOperateScope,
  );
  const profileId = useTabProfileId(props.profileId);
  return canOperatePreview ? <HostedBrowserWebview {...props} profileId={profileId} /> : null;
}

// Latch after hydration: Electron fixes the partition when the guest attaches.
function useTabProfileId(profileId: string | undefined): string | undefined {
  const hydrated = useClientSettingsHydrated();
  const defaultProfileId = useBrowserDefaults().profileId;
  const [fallback, setFallback] = useState<string | undefined>(undefined);
  if (profileId === undefined && hydrated && fallback === undefined) {
    setFallback(defaultProfileId);
  }
  return profileId ?? fallback;
}
