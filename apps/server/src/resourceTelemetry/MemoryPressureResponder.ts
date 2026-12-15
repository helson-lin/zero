import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import * as GitManager from "../git/GitManager.ts";
import * as ProviderSessionManager from "../orchestration-v2/ProviderSessionManager.ts";
import * as PullRequestService from "../pullRequest/PullRequestService.ts";
import * as SpeechService from "../speech/SpeechService.ts";
import * as TerminalManager from "../terminal/Manager.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as WorkspaceSearchIndex from "../workspace/WorkspaceSearchIndex.ts";
import * as HostResources from "./HostResources.ts";

const ELEVATED_COOLDOWN_MS = 60_000;
const SEVERE_COOLDOWN_MS = 20_000;

const start = Effect.fn("MemoryPressureResponder.start")(function* () {
  const hostResources = yield* HostResources.HostResources;
  const searchIndexMap = yield* WorkspaceSearchIndex.WorkspaceSearchIndexMap;
  const gitManager = yield* GitManager.GitManager;
  const gitVcsDriver = yield* GitVcsDriver.GitVcsDriver;
  const pullRequestService = yield* PullRequestService.PullRequestService;
  const terminalManager = yield* TerminalManager.TerminalManager;
  const providerSessionManager = yield* ProviderSessionManager.ProviderSessionManagerV2;
  const speechService = yield* Effect.serviceOption(SpeechService.SpeechService);

  let lastLevel: "none" | "elevated" | "severe" = "none";
  let lastTrimAtMs = 0;

  const trimForLevel = Effect.fn("MemoryPressureResponder.trim")(function* (
    level: "elevated" | "severe",
  ) {
    const isSevere = level === "severe";
    yield* WorkspaceSearchIndex.invalidateWorkspaceSearchIndexes(
      searchIndexMap,
      isSevere ? "all" : "content",
    ).pipe(Effect.ignoreCause({ log: true }));
    yield* gitManager.trimMemory.pipe(Effect.ignoreCause({ log: true }));
    yield* gitVcsDriver.trimMemory.pipe(Effect.ignoreCause({ log: true }));
    yield* pullRequestService.trimMemory.pipe(Effect.ignoreCause({ log: true }));
    const evictedTerminals = yield* terminalManager.evictInactiveSessions.pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("Failed to evict inactive terminal sessions under memory pressure", {
          cause,
        }).pipe(Effect.as(0)),
      ),
    );
    const reapedSessions = yield* providerSessionManager
      .reapIdleSessions({ aggressive: isSevere })
      .pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("Failed to reap idle provider sessions under memory pressure", {
            cause,
          }).pipe(Effect.as(0)),
        ),
      );
    if (isSevere && Option.isSome(speechService)) {
      yield* speechService.value.unloadModel().pipe(Effect.ignore);
    }
    yield* Effect.logInfo("server.memory-pressure.trimmed", {
      level,
      evictedTerminals,
      reapedSessions,
    });
  });

  yield* hostResources.pressure.pipe(
    Stream.runForEach((pressure) =>
      Effect.gen(function* () {
        const level = pressure.memory;
        if (level === "none") {
          lastLevel = "none";
          return;
        }
        const now = yield* Clock.currentTimeMillis;
        const escalated = lastLevel === "none" || (lastLevel === "elevated" && level === "severe");
        const cooldownMs = level === "severe" ? SEVERE_COOLDOWN_MS : ELEVATED_COOLDOWN_MS;
        if (!escalated && now - lastTrimAtMs < cooldownMs) {
          return;
        }
        lastLevel = level;
        lastTrimAtMs = now;
        yield* trimForLevel(level);
      }),
    ),
    Effect.forkScoped,
  );
});

export const layer = Layer.effectDiscard(start());
