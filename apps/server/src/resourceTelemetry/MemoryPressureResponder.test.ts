import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, expect, it } from "@effect/vitest";
import {
  CALM_HOST_PRESSURE,
  type HostPressure,
  type HostPressureLevel,
} from "@t3tools/contracts/resourceTelemetry";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as RcMap from "effect/RcMap";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as ServerConfig from "../config.ts";
import * as GitManager from "../git/GitManager.ts";
import * as ProviderSessionManager from "../orchestration-v2/ProviderSessionManager.ts";
import * as PullRequestService from "../pullRequest/PullRequestService.ts";
import * as SpeechService from "../speech/SpeechService.ts";
import * as TerminalManager from "../terminal/Manager.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import * as WorkspaceSearchIndex from "../workspace/WorkspaceSearchIndex.ts";
import * as HostResources from "./HostResources.ts";
import * as MemoryPressureResponder from "./MemoryPressureResponder.ts";

function makePressure(memory: HostPressureLevel): HostPressure {
  return {
    ...CALM_HOST_PRESSURE,
    memory,
  };
}

const flushFibers = Effect.forEach(Array.from({ length: 24 }), () => Effect.yieldNow, {
  discard: true,
});

function makeUnusedError(name: string) {
  return Effect.die(`unexpected ${name} call in MemoryPressureResponder test`);
}

const makeResponderHarness = Effect.fn("MemoryPressureResponderTest.makeHarness")(
  function* (options?: {
    readonly hasPressureWatchers?: boolean;
    readonly seedSearchIndex?: boolean;
    readonly readPressure?: Effect.Effect<HostPressure>;
  }) {
    const pressureQueue = yield* Queue.unbounded<HostPressure>();
    const invalidatedSearchKeys: Array<string> = [];
    let gitManagerTrims = 0;
    let gitVcsDriverTrims = 0;
    let pullRequestTrims = 0;
    let terminalEvictions = 0;
    const reapCalls: Array<{ readonly aggressive: boolean }> = [];
    let speechUnloadCalls = 0;
    let failSpeechUnloadAsBusy = false;
    let hasLiveSessions = false;
    let readPressureCalls = 0;

    const contentKey = WorkspaceSearchIndex.workspaceSearchIndexKey("/repo", "content");
    const pathsKey = WorkspaceSearchIndex.workspaceSearchIndexKey("/repo", "paths");
    const fakeRcMap = yield* RcMap.make({
      lookup: (_key: string) => Effect.void,
    });
    const seedSearchKeys = Effect.all(
      [RcMap.get(fakeRcMap, contentKey), RcMap.get(fakeRcMap, pathsKey)],
      { discard: true },
    );
    if (options?.seedSearchIndex !== false) {
      yield* seedSearchKeys;
    }

    const layerSearchIndexMap = Layer.effect(
      WorkspaceSearchIndex.WorkspaceSearchIndexMap,
      Effect.gen(function* () {
        const real = yield* WorkspaceSearchIndex.WorkspaceSearchIndexMap;
        return WorkspaceSearchIndex.WorkspaceSearchIndexMap.of({
          ...real,
          rcMap:
            fakeRcMap as unknown as WorkspaceSearchIndex.WorkspaceSearchIndexMap["Service"]["rcMap"],
          invalidate: (key: string) =>
            Effect.sync(() => {
              invalidatedSearchKeys.push(key);
            }).pipe(Effect.andThen(RcMap.invalidate(fakeRcMap, key))),
        });
      }),
    ).pipe(
      Layer.provide(WorkspaceSearchIndex.WorkspaceSearchIndexMap.layer),
      Layer.provide(VcsProcess.layer),
      Layer.provide(NodeServices.layer),
    );

    const layerGitVcsDriver = Layer.effect(
      GitVcsDriver.GitVcsDriver,
      Effect.map(GitVcsDriver.GitVcsDriver, (base) =>
        GitVcsDriver.GitVcsDriver.of({
          ...base,
          trimMemory: Effect.sync(() => {
            gitVcsDriverTrims += 1;
          }),
        }),
      ),
    ).pipe(
      Layer.provide(GitVcsDriver.layer),
      Layer.provide(
        Layer.succeed(
          VcsProcess.VcsProcess,
          VcsProcess.VcsProcess.of({
            run: () => makeUnusedError("VcsProcess.run") as never,
          }),
        ),
      ),
      Layer.provide(
        ServerConfig.layerTest(process.cwd(), { prefix: "t3-mem-responder-" }).pipe(
          Layer.provideMerge(NodeServices.layer),
          Layer.provideMerge(NodeCrypto.layer),
        ),
      ),
    );

    const layerPullRequestService = Layer.succeed(
      PullRequestService.PullRequestService,
      PullRequestService.PullRequestService.of({
        withSharedProjectReads: (effect) => effect,
        routing: () => makeUnusedError("PullRequestService.routing"),
        routingIdentity: () => makeUnusedError("PullRequestService.routingIdentity"),
        withRoutingCredential: (_input, effect) => effect,
        list: () => makeUnusedError("PullRequestService.list"),
        filterOptions: () => makeUnusedError("PullRequestService.filterOptions"),
        listStats: () => makeUnusedError("PullRequestService.listStats"),
        summary: () => makeUnusedError("PullRequestService.summary"),
        batchesReads: () => makeUnusedError("PullRequestService.batchesReads"),
        stack: () => makeUnusedError("PullRequestService.stack"),
        subscribeMerges: Effect.succeed(Stream.empty),
        subscribeStateChanges: Effect.succeed(Stream.empty),
        reportState: () => makeUnusedError("PullRequestService.reportState"),
        subscribeRefreshes: Stream.empty,
        subscribeRefreshEvents: Stream.empty,
        subscribeLinkedThreadRefreshes: Stream.empty,
        notifyLinkedThreadsChanged: Effect.void,
        refreshAfterTurn: () => Effect.void,
        detail: () => makeUnusedError("PullRequestService.detail"),
        checks: () => makeUnusedError("PullRequestService.checks"),
        watchFingerprint: () => makeUnusedError("PullRequestService.watchFingerprint"),
        pollsChecks: () => false,
        mergeLandsStack: () => makeUnusedError("PullRequestService.mergeLandsStack"),
        linkStack: () => makeUnusedError("PullRequestService.linkStack"),
        artifacts: () => makeUnusedError("PullRequestService.artifacts"),
        respondToThread: () => makeUnusedError("PullRequestService.respondToThread"),
        activity: () => makeUnusedError("PullRequestService.activity"),
        changes: () => Effect.succeed(Stream.empty),
        servesProject: () => Effect.succeed(false),
        addressedProject: () => makeUnusedError("PullRequestService.addressedProject"),
        preview: () => makeUnusedError("PullRequestService.preview"),
        threadComments: () => makeUnusedError("PullRequestService.threadComments"),
        diff: () => makeUnusedError("PullRequestService.diff"),
        diffFileContents: () => makeUnusedError("PullRequestService.diffFileContents"),
        filesViewed: () => makeUnusedError("PullRequestService.filesViewed"),
        setFilesViewed: () => makeUnusedError("PullRequestService.setFilesViewed"),
        changeBreakdown: () => makeUnusedError("PullRequestService.changeBreakdown"),
        runAction: () => makeUnusedError("PullRequestService.runAction"),
        checkLogs: () => makeUnusedError("PullRequestService.checkLogs"),
        rerunChecks: () => makeUnusedError("PullRequestService.rerunChecks"),
        update: () => makeUnusedError("PullRequestService.update"),
        comment: () => makeUnusedError("PullRequestService.comment"),
        updateComment: () => makeUnusedError("PullRequestService.updateComment"),
        submitReview: () => makeUnusedError("PullRequestService.submitReview"),
        replyToThread: () => makeUnusedError("PullRequestService.replyToThread"),
        setThreadResolution: () => makeUnusedError("PullRequestService.setThreadResolution"),
        setReaction: () => makeUnusedError("PullRequestService.setReaction"),
        reviewerCandidates: () => makeUnusedError("PullRequestService.reviewerCandidates"),
        requestReviewers: () => makeUnusedError("PullRequestService.requestReviewers"),
        labelCandidates: () => makeUnusedError("PullRequestService.labelCandidates"),
        setLabels: () => makeUnusedError("PullRequestService.setLabels"),
        invalidate: () => Effect.void,
        trimMemory: Effect.sync(() => {
          pullRequestTrims += 1;
        }),
      }),
    );

    const layerDeps = Layer.mergeAll(
      Layer.succeed(
        HostResources.HostResources,
        HostResources.HostResources.of({
          read: makeUnusedError("HostResources.read"),
          pressure: Stream.die(
            "MemoryPressureResponder must not subscribe to HostResources.pressure",
          ),
          observedPressure: Stream.fromQueue(pressureQueue),
          hasPressureWatchers: Effect.succeed(options?.hasPressureWatchers ?? true),
          readPressure: Effect.suspend(() => {
            readPressureCalls += 1;
            return options?.readPressure ?? Effect.succeed(CALM_HOST_PRESSURE);
          }),
        }),
      ),
      layerSearchIndexMap,
      Layer.succeed(
        GitManager.GitManager,
        GitManager.GitManager.of({
          prepareWorktreeCheckout: () => makeUnusedError("GitManager.prepareWorktreeCheckout"),
          readNonDefaultBranch: () => makeUnusedError("GitManager.readNonDefaultBranch"),
          createWorktree: () => makeUnusedError("GitManager.createWorktree"),
          updateWorktreeSubmodules: () => makeUnusedError("GitManager.updateWorktreeSubmodules"),
          status: () => makeUnusedError("GitManager.status"),
          localStatus: () => makeUnusedError("GitManager.localStatus"),
          remoteStatus: () => makeUnusedError("GitManager.remoteStatus"),
          branchPullRequest: () => makeUnusedError("GitManager.branchPullRequest"),
          commitPullRequest: () => makeUnusedError("GitManager.commitPullRequest"),
          checkedOutPullRequest: () => makeUnusedError("GitManager.checkedOutPullRequest"),
          pullRequestDetail: () => makeUnusedError("GitManager.pullRequestDetail"),
          pullRequestRead: () => makeUnusedError("GitManager.pullRequestRead"),
          invalidateLocalStatus: () => Effect.void,
          invalidateRemoteStatus: () => Effect.void,
          invalidateStatus: () => Effect.void,
          resolvePullRequest: () => makeUnusedError("GitManager.resolvePullRequest"),
          preparePullRequestThread: () => makeUnusedError("GitManager.preparePullRequestThread"),
          runStackedAction: () => makeUnusedError("GitManager.runStackedAction"),
          createPullRequest: () => makeUnusedError("GitManager.createPullRequest"),
          subscribePullRequestStateChanges: Effect.succeed(Stream.empty),
          trimMemory: Effect.sync(() => {
            gitManagerTrims += 1;
          }),
        }),
      ),
      layerGitVcsDriver,
      layerPullRequestService,
      Layer.succeed(
        TerminalManager.TerminalManager,
        TerminalManager.TerminalManager.of({
          open: () => makeUnusedError("TerminalManager.open"),
          getShell: () => Effect.succeed("/bin/zsh"),
          attachStream: () => makeUnusedError("TerminalManager.attachStream"),
          attachOutputStream: () => Stream.die("unused"),
          observeStream: () => makeUnusedError("TerminalManager.observeStream"),
          resyncStream: () => makeUnusedError("TerminalManager.resyncStream"),
          subscribe: () => Effect.succeed(() => {}),
          write: () => Effect.void,
          writeAuthorized: () => Effect.succeed(false),
          resize: () => Effect.void,
          clear: () => Effect.void,
          close: () => Effect.void,
          closeIdle: () => Effect.void,
          evictInactiveSessions: Effect.sync(() => {
            terminalEvictions += 1;
            return 2;
          }),
          closeOnSettle: () => Effect.void,
          hasActiveSubprocess: () => Effect.succeed(false),
          listMetadata: Effect.succeed([]),
          subscribeMetadata: () => Effect.succeed(() => {}),
        }),
      ),
      Layer.succeed(
        ProviderSessionManager.ProviderSessionManagerV2,
        ProviderSessionManager.ProviderSessionManagerV2.of({
          shutdown: Effect.void,
          checkCompatible: () => Effect.void,
          open: () => makeUnusedError("ProviderSessionManagerV2.open"),
          get: () => Effect.succeedNone,
          isLive: () => Effect.succeed(false),
          close: () => Effect.void,
          closeInstance: () => Effect.void,
          release: () => Effect.void,
          detach: () => Effect.void,
          otherWorkingThreads: () => Effect.succeed([]),
          releaseUnlessBusy: () => Effect.succeed(true),
          forgetLoadedProviderThread: () => Effect.void,
          holdForTurnStart: (_input, effect) => effect,
          hasLiveSessions: Effect.sync(() => hasLiveSessions),
          reapIdleSessions: (opts) =>
            Effect.sync(() => {
              reapCalls.push({ aggressive: opts?.aggressive === true });
              return 1;
            }),
          subscribePromptSuggestion: () => Stream.empty,
        }),
      ),
      Layer.succeed(
        SpeechService.SpeechService,
        SpeechService.SpeechService.of({
          status: Effect.succeed({ supported: false as const, reason: "test" }),
          prepareModel: Effect.void,
          unloadModel: () =>
            Effect.suspend(() => {
              speechUnloadCalls += 1;
              return failSpeechUnloadAsBusy
                ? Effect.fail(new SpeechService.SpeechBusyError({ operation: "model unload" }))
                : Effect.void;
            }),
          models: () => Effect.succeed({ models: [] }),
          downloadModel: () => Effect.succeed({ models: [], cancelled: false }),
          linkModels: () => Effect.succeed({ models: [] }),
          selectModel: () => Effect.succeed({ models: [] }),
          cancelDownload: () => Effect.succeed({ models: [] }),
          updateAcceleration: () => Effect.succeed({ supported: false as const, reason: "test" }),
          updateModelUnloadTimeout: () =>
            Effect.succeed({ supported: false as const, reason: "test" }),
          transcribe: () => Effect.succeed(""),
          startStream: () => makeUnusedError("SpeechService.startStream"),
          removeModel: () => Effect.succeed({ models: [] }),
        }),
      ),
    );

    yield* Layer.build(MemoryPressureResponder.layer.pipe(Layer.provide(layerDeps)));
    yield* flushFibers;

    return {
      pressureQueue,
      contentKey,
      pathsKey,
      invalidatedSearchKeys,
      seedSearchKeys,
      setFailSpeechUnloadAsBusy: (next: boolean) => {
        failSpeechUnloadAsBusy = next;
      },
      setHasLiveSessions: (next: boolean) => {
        hasLiveSessions = next;
      },
      counts: () => ({
        gitManagerTrims,
        gitVcsDriverTrims,
        pullRequestTrims,
        terminalEvictions,
        reapCalls,
        speechUnloadCalls,
        readPressureCalls,
      }),
    };
  },
);

describe("MemoryPressureResponder", () => {
  it.effect(
    "trims caches cleanly per pressure level, respects cooldowns, escalates immediately, and resets on none",
    () =>
      Effect.gen(function* () {
        const h = yield* makeResponderHarness({ hasPressureWatchers: true, seedSearchIndex: true });

        // 1. Elevated triggers content search index invalidation and non-aggressive reap, without speech unload.
        yield* Queue.offer(h.pressureQueue, makePressure("elevated"));
        yield* flushFibers;

        expect(h.invalidatedSearchKeys).toEqual([h.contentKey]);
        expect(h.counts().gitManagerTrims).toBe(1);
        expect(h.counts().gitVcsDriverTrims).toBe(1);
        expect(h.counts().pullRequestTrims).toBe(1);
        expect(h.counts().terminalEvictions).toBe(1);
        expect(h.counts().reapCalls).toEqual([{ aggressive: false }]);
        expect(h.counts().speechUnloadCalls).toBe(0);

        // 2. Repeated elevated within 60s cooldown is debounced.
        yield* TestClock.adjust("30 seconds");
        yield* Queue.offer(h.pressureQueue, makePressure("elevated"));
        yield* flushFibers;
        expect(h.counts().gitManagerTrims).toBe(1);

        // After >= 60s cooldown elapses, elevated trims again.
        yield* TestClock.adjust("35 seconds");
        yield* Queue.offer(h.pressureQueue, makePressure("elevated"));
        yield* flushFibers;
        expect(h.counts().gitManagerTrims).toBe(2);
        expect(h.counts().speechUnloadCalls).toBe(0);

        // 3. Escalation from elevated -> severe bypasses cooldown, invalidates all search indexes,
        //    aggressively reaps sessions, and tolerates SpeechBusyError when unloading speech.
        yield* h.seedSearchKeys;
        h.invalidatedSearchKeys.length = 0;
        h.setFailSpeechUnloadAsBusy(true);

        yield* Queue.offer(h.pressureQueue, makePressure("severe"));
        yield* flushFibers;

        assert.sameMembers(h.invalidatedSearchKeys, [h.contentKey, h.pathsKey]);
        expect(h.counts().gitManagerTrims).toBe(3);
        expect(h.counts().terminalEvictions).toBe(3);
        expect(h.counts().reapCalls).toEqual([
          { aggressive: false },
          { aggressive: false },
          { aggressive: true },
        ]);
        expect(h.counts().speechUnloadCalls).toBe(1);

        // Repeated severe within 20s cooldown is debounced; after >= 20s it trims again.
        yield* TestClock.adjust("10 seconds");
        yield* Queue.offer(h.pressureQueue, makePressure("severe"));
        yield* flushFibers;
        expect(h.counts().gitManagerTrims).toBe(3);

        yield* TestClock.adjust("12 seconds");
        h.setFailSpeechUnloadAsBusy(false);
        yield* Queue.offer(h.pressureQueue, makePressure("severe"));
        yield* flushFibers;
        expect(h.counts().gitManagerTrims).toBe(4);
        expect(h.counts().speechUnloadCalls).toBe(2);

        // 4. Returning to "none" resets state so the next "elevated" triggers immediately without cooldown.
        yield* Queue.offer(h.pressureQueue, makePressure("none"));
        yield* flushFibers;
        yield* Queue.offer(h.pressureQueue, makePressure("elevated"));
        yield* flushFibers;

        expect(h.counts().gitManagerTrims).toBe(5);
        expect(h.counts().reapCalls).toEqual([
          { aggressive: false },
          { aggressive: false },
          { aggressive: true },
          { aggressive: true },
          { aggressive: false },
        ]);
      }).pipe(Effect.scoped),
  );

  it.effect(
    "skips headless sampling while idle and samples every minute once reclaimable state exists",
    () =>
      Effect.gen(function* () {
        const h = yield* makeResponderHarness({
          hasPressureWatchers: false,
          seedSearchIndex: false,
          readPressure: Effect.succeed(makePressure("elevated")),
        });

        yield* TestClock.adjust("3 minutes");
        yield* flushFibers;
        expect(h.counts().readPressureCalls).toBe(0);
        expect(h.counts().gitManagerTrims).toBe(0);

        h.setHasLiveSessions(true);
        yield* TestClock.adjust("1 minute");
        yield* flushFibers;
        expect(h.counts().readPressureCalls).toBe(1);
        expect(h.counts().gitManagerTrims).toBe(1);
        expect(h.counts().reapCalls).toEqual([{ aggressive: false }]);
      }).pipe(Effect.scoped),
  );
});
