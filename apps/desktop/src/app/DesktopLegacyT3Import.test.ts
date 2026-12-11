// @effect-diagnostics nodeBuiltinImport:off - Test seeds real SQLite fixture files on disk.
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeSqlite from "node:sqlite";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import * as DesktopBackendPool from "../backend/DesktopBackendPool.ts";
import * as DesktopLocalEnvironmentAuth from "../backend/DesktopLocalEnvironmentAuth.ts";
import * as DesktopAppSettings from "../settings/DesktopAppSettings.ts";
import * as DesktopClientSettings from "../settings/DesktopClientSettings.ts";
import * as DesktopConfig from "./DesktopConfig.ts";
import * as DesktopEnvironment from "./DesktopEnvironment.ts";
import * as DesktopLegacyT3Import from "./DesktopLegacyT3Import.ts";

function makeTestLayer(homeDir: string) {
  const events: Array<string> = [];
  const primaryBackend = {
    stop: () =>
      Effect.sync(() => {
        events.push("backend:stop");
      }),
    start: Effect.sync(() => {
      events.push("backend:start");
    }),
    waitForReady: () =>
      Effect.sync(() => {
        events.push("backend:waitForReady");
        return true;
      }),
  } as unknown as DesktopBackendPool.DesktopBackendInstance;

  const layerEnvironment = DesktopEnvironment.layer({
    dirname: "/repo/apps/desktop/src",
    homeDirectory: homeDir,
    platform: "darwin",
    processArch: "arm64",
    appVersion: "1.0.0",
    appPath: "/repo",
    isPackaged: true,
    resourcesPath: "/missing/resources",
    runningUnderArm64Translation: false,
  }).pipe(
    Layer.provide(
      Layer.mergeAll(NodeServices.layer, NodeCrypto.layer, DesktopConfig.layerTest({})),
    ),
  );

  const layerBackendPool = Layer.succeed(
    DesktopBackendPool.DesktopBackendPool,
    DesktopBackendPool.DesktopBackendPool.of({
      get: () => Effect.succeedNone,
      list: Effect.succeed([primaryBackend]),
      primary: Effect.succeed(primaryBackend),
      register: () => Effect.die("unused"),
      unregister: () => Effect.die("unused"),
    }),
  );

  const layerLocalAuth = Layer.succeed(
    DesktopLocalEnvironmentAuth.DesktopLocalEnvironmentAuth,
    DesktopLocalEnvironmentAuth.DesktopLocalEnvironmentAuth.of({
      getBearerToken: Effect.succeed("token"),
      clearCachedToken: Effect.sync(() => {
        events.push("auth:clear");
      }),
    }),
  );

  const layer = DesktopLegacyT3Import.layer.pipe(
    Layer.provideMerge(DesktopClientSettings.layer),
    Layer.provideMerge(DesktopAppSettings.layerTest()),
    Layer.provideMerge(layerBackendPool),
    Layer.provideMerge(layerLocalAuth),
    Layer.provideMerge(layerEnvironment),
    Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
  );

  return { layer, events };
}

function seedLegacyT3Home(homeDir: string) {
  const legacyUserdata = NodePath.join(homeDir, ".t3", "userdata");
  NodeFS.mkdirSync(NodePath.join(legacyUserdata, "attachments"), { recursive: true });
  NodeFS.mkdirSync(NodePath.join(legacyUserdata, "themes"), { recursive: true });
  NodeFS.mkdirSync(NodePath.join(homeDir, ".t3", "workflows"), { recursive: true });

  const dbPath = NodePath.join(legacyUserdata, "statev2.sqlite");
  const db = new NodeSqlite.DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE projection_projects (project_id TEXT PRIMARY KEY, deleted_at TEXT);
    CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT PRIMARY KEY, deleted_at TEXT, payload_json TEXT);
    CREATE TABLE auth_sessions (session_id TEXT PRIMARY KEY);
    CREATE TABLE orchestration_v2_effect_outbox (id INTEGER PRIMARY KEY);
    INSERT INTO projection_projects VALUES ('p1', NULL), ('p2', NULL), ('p3', '2026-01-01');
    INSERT INTO orchestration_v2_projection_threads VALUES
      ('t1', NULL, '{"deletedAt":null,"archivedAt":null}'),
      ('t2', NULL, '{"deletedAt":null,"archivedAt":"2026-01-02"}'),
      ('t3', NULL, '{"deletedAt":"2026-01-03","archivedAt":null}');
    INSERT INTO auth_sessions VALUES ('legacy-session');
    INSERT INTO orchestration_v2_effect_outbox VALUES (1);
  `);

  NodeFS.writeFileSync(
    NodePath.join(legacyUserdata, "settings.json"),
    JSON.stringify({ favorites: ["codex"] }),
  );
  NodeFS.writeFileSync(
    NodePath.join(legacyUserdata, "client-settings.json"),
    JSON.stringify({ timestampFormat: "24-hour", onboardingCompletedAt: null }),
  );
  NodeFS.writeFileSync(NodePath.join(legacyUserdata, "keybindings.json"), "[]\n");
  NodeFS.writeFileSync(NodePath.join(legacyUserdata, "environment-id"), "legacy-env-id\n");
  NodeFS.writeFileSync(NodePath.join(legacyUserdata, "attachments", "a.txt"), "attachment");
  NodeFS.writeFileSync(NodePath.join(legacyUserdata, "themes", "custom.json"), "{}");
  NodeFS.writeFileSync(NodePath.join(homeDir, ".t3", "workflows", "wf.ts"), "// wf");

  return { legacyUserdata, db };
}

describe("DesktopLegacyT3Import", () => {
  it.effect("reports unavailable when ~/.t3/userdata does not exist", () =>
    Effect.gen(function* () {
      const homeDir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "zero-legacy-empty-"));
      try {
        const { layer } = makeTestLayer(homeDir);
        const state = yield* Effect.gen(function* () {
          const service = yield* DesktopLegacyT3Import.DesktopLegacyT3Import;
          return yield* service.getState;
        }).pipe(Effect.provide(layer));
        assert.strictEqual(state.available, false);
        assert.strictEqual(state.projectCount, 0);
        assert.strictEqual(state.threadCount, 0);
      } finally {
        NodeFS.rmSync(homeDir, { recursive: true, force: true });
      }
    }),
  );

  it.effect(
    "inspects and copies ~/.t3/userdata without modifying T3 Code or Zero's environment-id",
    () =>
      Effect.gen(function* () {
        const homeDir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "zero-legacy-import-"));
        const { legacyUserdata, db: liveLegacyDb } = seedLegacyT3Home(homeDir);
        const zeroUserdata = NodePath.join(homeDir, ".zero", "userdata");
        NodeFS.mkdirSync(zeroUserdata, { recursive: true });
        NodeFS.writeFileSync(NodePath.join(zeroUserdata, "environment-id"), "zero-env-id\n");

        try {
          const { layer, events } = makeTestLayer(homeDir);
          const { before, imported, after } = yield* Effect.gen(function* () {
            const service = yield* DesktopLegacyT3Import.DesktopLegacyT3Import;
            const fs = yield* FileSystem.FileSystem;
            const beforeState = yield* service.getState;
            const importResult = yield* service.importData;
            const afterState = yield* service.getState;
            const zeroEnvId = yield* fs.readFileString(
              NodePath.join(zeroUserdata, "environment-id"),
            );
            assert.strictEqual(zeroEnvId, "zero-env-id\n");
            return { before: beforeState, imported: importResult, after: afterState };
          }).pipe(Effect.provide(layer));

          assert.strictEqual(before.available, true);
          assert.strictEqual(before.projectCount, 2);
          assert.strictEqual(before.threadCount, 1);
          assert.strictEqual(before.hasSettings, true);
          assert.strictEqual(before.hasKeybindings, true);
          assert.strictEqual(before.hasThemes, true);
          assert.strictEqual(before.hasWorkflows, true);
          assert.strictEqual(before.alreadyImported, false);

          assert.deepStrictEqual(imported, { projectCount: 2, threadCount: 1 });
          assert.strictEqual(after.alreadyImported, true);
          assert.deepStrictEqual(events, [
            "backend:stop",
            "auth:clear",
            "backend:start",
            "backend:waitForReady",
          ]);

          // Verify imported SQLite copied visible data and cleared auth/outbox tables.
          const zeroDb = new NodeSqlite.DatabaseSync(
            NodePath.join(zeroUserdata, "statev2.sqlite"),
            {
              readOnly: true,
            },
          );
          try {
            const projects = zeroDb
              .prepare("SELECT COUNT(*) AS count FROM projection_projects WHERE deleted_at IS NULL")
              .get() as { count: number };
            const sessions = zeroDb
              .prepare("SELECT COUNT(*) AS count FROM auth_sessions")
              .get() as {
              count: number;
            };
            const outbox = zeroDb
              .prepare("SELECT COUNT(*) AS count FROM orchestration_v2_effect_outbox")
              .get() as { count: number };
            assert.strictEqual(projects.count, 2);
            assert.strictEqual(sessions.count, 0);
            assert.strictEqual(outbox.count, 0);
          } finally {
            zeroDb.close();
          }

          // Verify original T3 Code DB still has its auth_sessions row untouched.
          const legacySessions = liveLegacyDb
            .prepare("SELECT COUNT(*) AS count FROM auth_sessions")
            .get() as { count: number };
          assert.strictEqual(legacySessions.count, 1);

          // Verify settings, attachments, themes, workflows, and completed onboarding.
          const clientSettings = JSON.parse(
            NodeFS.readFileSync(NodePath.join(zeroUserdata, "client-settings.json"), "utf8"),
          ) as { timestampFormat: string; onboardingCompletedAt: string | null };
          assert.strictEqual(clientSettings.timestampFormat, "24-hour");
          assert.isString(clientSettings.onboardingCompletedAt);
          assert.strictEqual(
            NodeFS.readFileSync(NodePath.join(zeroUserdata, "attachments", "a.txt"), "utf8"),
            "attachment",
          );
          assert.strictEqual(
            NodeFS.readFileSync(NodePath.join(zeroUserdata, "themes", "custom.json"), "utf8"),
            "{}",
          );
          assert.strictEqual(
            NodeFS.readFileSync(NodePath.join(homeDir, ".zero", "workflows", "wf.ts"), "utf8"),
            "// wf",
          );
          assert.strictEqual(
            NodeFS.readFileSync(NodePath.join(legacyUserdata, "environment-id"), "utf8"),
            "legacy-env-id\n",
          );
        } finally {
          liveLegacyDb.close();
          NodeFS.rmSync(homeDir, { recursive: true, force: true });
        }
      }),
  );
});
