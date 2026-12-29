import type { DesktopMemoryTrimReason } from "@t3tools/contracts/ipc";

import { clearHighlightedCodeCache } from "~/components/chat/MarkdownCodeBlock";
import { clearMarkdownRenderCache } from "~/components/chat/markdownRenderer";
import { terminateIdleDiffWorkerPool } from "~/components/DiffWorkerPoolProvider";
import { clearRenderablePatchCache } from "~/lib/diffRendering";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { environmentHostPressureAtom, environmentPresentations } from "~/state/presentation";

const MEMORY_PRESSURE_TRIM_COOLDOWN_MS = 30_000;
const trimListeners = new Set<(reason: DesktopMemoryTrimReason) => void>();

export function subscribeRendererMemoryTrim(
  listener: (reason: DesktopMemoryTrimReason) => void,
): () => void {
  trimListeners.add(listener);
  return () => {
    trimListeners.delete(listener);
  };
}

function triggerRendererMemoryTrim(reason: DesktopMemoryTrimReason): void {
  clearHighlightedCodeCache();
  clearRenderablePatchCache();
  clearMarkdownRenderCache();
  terminateIdleDiffWorkerPool();
  for (const listener of trimListeners) {
    listener(reason);
  }
}

export function startRendererMemoryTrim(): () => void {
  let lastPressureTrimAt = 0;
  let hadPressure = false;

  const checkHostPressure = () => {
    const presentations = appAtomRegistry.get(environmentPresentations.presentationsAtom);
    const pressures = appAtomRegistry.get(environmentHostPressureAtom);
    let strained = false;
    for (const [environmentId, pressure] of pressures) {
      if (presentations.get(environmentId)?.connection.phase !== "connected") continue;
      if (pressure.memory === "elevated" || pressure.memory === "severe") {
        strained = true;
        break;
      }
    }
    if (!strained) {
      hadPressure = false;
      return;
    }
    const now = Date.now();
    if (!hadPressure || now - lastPressureTrimAt >= MEMORY_PRESSURE_TRIM_COOLDOWN_MS) {
      hadPressure = true;
      lastPressureTrimAt = now;
      triggerRendererMemoryTrim("memory-pressure");
    }
  };

  const unsubscribePressure = appAtomRegistry.subscribe(
    environmentHostPressureAtom,
    checkHostPressure,
    { immediate: false },
  );
  const unsubscribeBridge =
    window.desktopBridge?.onMemoryTrim?.((reason) => {
      triggerRendererMemoryTrim(reason);
    }) ?? (() => {});

  return () => {
    unsubscribePressure();
    unsubscribeBridge();
  };
}
