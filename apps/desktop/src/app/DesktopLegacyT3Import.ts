// @effect-diagnostics nodeBuiltinImport:off - Uses node:sqlite read-only backup so live T3 Code databases are snapshotted without writing to ~/.t3.
import * as NodeSqlite from "node:sqlite";

import {
  ClientSettingsSchema,
  DEFAULT_CLIENT_SETTINGS,
  type ClientSettings,
  type DesktopLegacyT3ImportResult,
  type DesktopLegacyT3ImportState,
} from "@t3tools/contracts";
import { fromLenientJson } from "@t3tools/shared/schemaJson";
import { LEGACY_T3_HOME_DIR_NAME } from "@t3tools/shared/zeroHome";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as SecureRandom from "effect/crypto/SecureRandom";

import * as DesktopBackendPool from "../backend/DesktopBackendPool.ts";
import * as DesktopLocalEnvironmentAuth from "../backend/DesktopLocalEnvironmentAuth.ts";
import * as ElectronApp from "../electron/ElectronApp.ts";
import { applyLanguage } from "../i18n/messages.ts";
import * as DesktopAppSettings from "../settings/DesktopAppSettings.ts";
import * as DesktopClientSettings from "../settings/DesktopClientSettings.ts";
import * as DesktopSnapShot from "../snapShot/DesktopSnapShot.ts";
import * as DesktopEnvironment from "./DesktopEnvironment.ts";
import { makeComponentLogger } from "./DesktopObservability.ts";

const IMPORTED_MARKER_FILE = "legacy-t3-imported-at";
const BACKEND_RESTART_READY_TIMEOUT = Duration.minutes(1);

// Volatile auth/runtime tables are cleared on Zero's copied snapshot so Zero keeps its own
// sessions and does not auto-resume T3 Code's in-flight runs.
const CLEARED_IMPORT_TABLES = [
  "auth_sessions",
  "auth_pairing_links",
  "peer_environment_links",
  "provider_session_runtime",
  "orchestration_v2_effect_outbox",
  "orchestration_v2_thread_launch_workflows",
  "orchestration_command_receipts",
] as const;

const COPY_STATE_FILES = ["settings.json", "keybindings.json", "keybindings-migrations"] as const;
const COPY_STATE_DIRS = ["attachments", "themes"] as const;

const decodeClientSettingsDocument = Schema.decodeEffect(
  fromLenientJson(Schema.Record(Schema.String, Schema.Unknown)),
);
const decodeClientSettingsValue = Schema.decodeUnknownEffect(ClientSettingsSchema);

const { logInfo, logWarning } = makeComponentLogger("desktop-legacy-t3-import");

export class DesktopLegacyT3ImportUnavailableError extends Schema.TaggedError<DesktopLegacyT3ImportUnavailableError>()(
  "DesktopLegacyT3ImportUnavailableError",
  {
    reason: Schema.String,
  },
) {
  override get message() {
    return this.reason;
  }
}

export class DesktopLegacyT3ImportError extends Schema.TaggedError<DesktopLegacyT3ImportError>()(
  "DesktopLegacyT3ImportError",
  {
    operation: Schema.String,
    cause: Schema.Defect(),
  },
) {
  override get message() {
    return `Failed to import T3 Code data during ${this.operation}.`;
  }
}

export class DesktopLegacyT3Import extends Context.Service<
  DesktopLegacyT3Import,
  {
    readonly getState: Effect.Effect<DesktopLegacyT3ImportState>;
    readonly importData: Effect.Effect<
      DesktopLegacyT3ImportResult,
      DesktopLegacyT3ImportUnavailableError | DesktopLegacyT3ImportError
    >;
  }
>()("@t3tools/desktop/app/DesktopLegacyT3Import") {}

interface DatabaseCounts {
  readonly projectCount: number;
  readonly threadCount: number;
}

function readDatabaseCountsSync(databasePath: string): DatabaseCounts {
  const db = new NodeSqlite.DatabaseSync(databasePath, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout = 1000");
    const tableNames = new Set(
      (
        db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as ReadonlyArray<{
          readonly name?: unknown;
        }>
      )
        .map((row) => row.name)
        .filter((name): name is string => typeof name === "string"),
    );

    let projectCount = 0;
    if (tableNames.has("projection_projects")) {
      const row = db
        .prepare("SELECT COUNT(*) AS count FROM projection_projects WHERE deleted_at IS NULL")
        .get() as { readonly count?: unknown } | undefined;
      projectCount = Number(row?.count ?? 0);
    }

    let threadCount = 0;
    if (tableNames.has("orchestration_v2_projection_threads")) {
      const row = db
        .prepare(
          `SELECT COUNT(*) AS count
           FROM orchestration_v2_projection_threads
           WHERE deleted_at IS NULL
             AND json_extract(payload_json, '$.deletedAt') IS NULL
             AND json_extract(payload_json, '$.archivedAt') IS NULL`,
        )
        .get() as { readonly count?: unknown } | undefined;
      threadCount = Number(row?.count ?? 0);
    } else if (tableNames.has("projection_threads")) {
      const row = db
        .prepare("SELECT COUNT(*) AS count FROM projection_threads WHERE deleted_at IS NULL")
        .get() as { readonly count?: unknown } | undefined;
      threadCount = Number(row?.count ?? 0);
    }

    return {
      projectCount: Number.isFinite(projectCount) ? Math.max(0, Math.trunc(projectCount)) : 0,
      threadCount: Number.isFinite(threadCount) ? Math.max(0, Math.trunc(threadCount)) : 0,
    };
  } finally {
    db.close();
  }
}

async function snapshotSqliteReadOnly(sourcePath: string, destinationPath: string): Promise<void> {
  const sourceDb = new NodeSqlite.DatabaseSync(sourcePath, { readOnly: true });
  try {
    sourceDb.exec("PRAGMA busy_timeout = 5000");
    await NodeSqlite.backup(sourceDb, destinationPath);
  } finally {
    sourceDb.close();
  }
}

function sanitizeStagedV2DatabaseSync(stagedPath: string): void {
  const db = new NodeSqlite.DatabaseSync(stagedPath);
  try {
    const tableNames = new Set(
      (
        db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as ReadonlyArray<{
          readonly name?: unknown;
        }>
      )
        .map((row) => row.name)
        .filter((name): name is string => typeof name === "string"),
    );

    db.exec("BEGIN IMMEDIATE");
    try {
      for (const table of CLEARED_IMPORT_TABLES) {
        if (tableNames.has(table)) {
          db.exec(`DELETE FROM "${table}"`);
        }
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  } finally {
    db.close();
  }
}

const decodeClientSettingsJson = Effect.fnUntraced(function* (raw: string) {
  const document = yield* decodeClientSettingsDocument(raw);
  return yield* decodeClientSettingsValue(
    Object.hasOwn(document, "settings") ? document.settings : document,
  );
});

const emptyState = (sourcePath: string): DesktopLegacyT3ImportState => ({
  available: false,
  sourcePath,
  projectCount: 0,
  threadCount: 0,
  hasSettings: false,
  hasKeybindings: false,
  hasThemes: false,
  hasWorkflows: false,
  alreadyImported: false,
});

const make = Effect.gen(function* () {
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  const appSettings = yield* DesktopAppSettings.DesktopAppSettings;
  const clientSettingsService = yield* DesktopClientSettings.DesktopClientSettings;
  const backendPool = yield* DesktopBackendPool.DesktopBackendPool;
  const localAuth = yield* DesktopLocalEnvironmentAuth.DesktopLocalEnvironmentAuth;
  const electronApp = yield* Effect.serviceOption(ElectronApp.ElectronApp);
  const snapShot = yield* Effect.serviceOption(DesktopSnapShot.DesktopSnapShot);
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const random = yield* SecureRandom.SecureRandom;
  const mutex = yield* Semaphore.make(1);

  const sourceBaseDir = path.join(environment.homeDirectory, LEGACY_T3_HOME_DIR_NAME);
  const sourceStateDir = path.join(sourceBaseDir, "userdata");
  const sourceWorkflowsDir = path.join(sourceBaseDir, "workflows");

  const comparablePath = (targetPath: string) =>
    fileSystem.realPath(targetPath).pipe(
      Effect.orElseSucceed(() => path.resolve(targetPath)),
      Effect.map((resolved) =>
        environment.platform === "linux" ? resolved : resolved.toLowerCase(),
      ),
    );

  const directoryHasEntries = (dirPath: string) =>
    fileSystem.readDirectory(dirPath).pipe(
      Effect.map((entries) => entries.some((entry) => !entry.startsWith("."))),
      Effect.orElseSucceed(() => false),
    );

  const removeSqliteSidecars = (databasePath: string) =>
    Effect.forEach(
      ["-wal", "-shm"],
      (suffix) =>
        fileSystem.remove(`${databasePath}${suffix}`, { force: true }).pipe(Effect.ignore),
      { discard: true },
    );

  const inspect = Effect.fn("desktop.legacyT3Import.inspect")(function* () {
    const desktopSettings = yield* appSettings.get;
    if (
      !desktopSettings.localEnvironmentEnabled ||
      (desktopSettings.wslOnly && desktopSettings.wslBackendEnabled)
    ) {
      return emptyState(sourceStateDir);
    }

    const sourceExists = yield* fileSystem
      .exists(sourceStateDir)
      .pipe(Effect.orElseSucceed(() => false));
    if (!sourceExists) {
      return emptyState(sourceStateDir);
    }

    const [canonicalSource, canonicalDestination] = yield* Effect.all([
      comparablePath(sourceStateDir),
      comparablePath(environment.stateDir),
    ]);
    if (canonicalSource === canonicalDestination) {
      return emptyState(sourceStateDir);
    }

    const sourceV2DbPath = path.join(sourceStateDir, "statev2.sqlite");
    const sourceV1DbPath = path.join(sourceStateDir, "state.sqlite");
    const [
      hasV2Db,
      hasV1Db,
      hasServerSettings,
      hasClientSettings,
      hasKeybindings,
      hasThemes,
      hasWorkflows,
      alreadyImported,
    ] = yield* Effect.all([
      fileSystem.exists(sourceV2DbPath).pipe(Effect.orElseSucceed(() => false)),
      fileSystem.exists(sourceV1DbPath).pipe(Effect.orElseSucceed(() => false)),
      fileSystem
        .exists(path.join(sourceStateDir, "settings.json"))
        .pipe(Effect.orElseSucceed(() => false)),
      fileSystem
        .exists(path.join(sourceStateDir, "client-settings.json"))
        .pipe(Effect.orElseSucceed(() => false)),
      fileSystem
        .exists(path.join(sourceStateDir, "keybindings.json"))
        .pipe(Effect.orElseSucceed(() => false)),
      directoryHasEntries(path.join(sourceStateDir, "themes")),
      directoryHasEntries(sourceWorkflowsDir),
      fileSystem
        .exists(path.join(environment.stateDir, IMPORTED_MARKER_FILE))
        .pipe(Effect.orElseSucceed(() => false)),
    ]);

    const counts = hasV2Db
      ? yield* Effect.try({
          try: () => readDatabaseCountsSync(sourceV2DbPath),
          catch: (cause) =>
            new DesktopLegacyT3ImportError({ operation: "inspect-database", cause }),
        }).pipe(
          Effect.catch((cause) =>
            logWarning("could not inspect legacy T3 Code database", {
              sourceV2DbPath,
              error: String(cause),
            }).pipe(Effect.as({ projectCount: 0, threadCount: 0 })),
          ),
        )
      : { projectCount: 0, threadCount: 0 };

    const hasSettings = hasServerSettings || hasClientSettings;
    const available =
      counts.projectCount > 0 ||
      counts.threadCount > 0 ||
      hasV2Db ||
      hasV1Db ||
      hasSettings ||
      hasKeybindings ||
      hasThemes ||
      hasWorkflows;

    return {
      available,
      sourcePath: sourceStateDir,
      projectCount: counts.projectCount,
      threadCount: counts.threadCount,
      hasSettings,
      hasKeybindings,
      hasThemes,
      hasWorkflows,
      alreadyImported,
    } satisfies DesktopLegacyT3ImportState;
  });

  const copyDirectoryContents = Effect.fn("desktop.legacyT3Import.copyDirectoryContents")(
    function* (sourceDir: string, destinationDir: string) {
      const exists = yield* fileSystem.exists(sourceDir).pipe(Effect.orElseSucceed(() => false));
      if (!exists) return;
      yield* fileSystem.makeDirectory(destinationDir, { recursive: true });
      const entries = yield* fileSystem.readDirectory(sourceDir);
      for (const entry of entries) {
        const srcEntry = path.join(sourceDir, entry);
        const dstEntry = path.join(destinationDir, entry);
        yield* fileSystem.copy(srcEntry, dstEntry, { overwrite: true });
      }
    },
  );

  const importData = mutex.withPermits(1)(
    Effect.gen(function* () {
      const state = yield* inspect();
      if (!state.available) {
        return yield* new DesktopLegacyT3ImportUnavailableError({
          reason: `No importable T3 Code data was found in ${sourceStateDir}.`,
        });
      }

      const suffix = (yield* random.uuidV4()).replaceAll("-", "");
      const stagingDir = path.join(environment.stateDir, `.legacy-t3-import-${suffix}`);
      const sourceV2DbPath = path.join(sourceStateDir, "statev2.sqlite");
      const sourceV1DbPath = path.join(sourceStateDir, "state.sqlite");

      const wrapError =
        (operation: string) =>
        <A, E, R>(effect: Effect.Effect<A, E, R>) =>
          effect.pipe(
            Effect.mapError((cause) => new DesktopLegacyT3ImportError({ operation, cause })),
          );

      return yield* Effect.gen(function* () {
        yield* fileSystem.makeDirectory(stagingDir, { recursive: true }).pipe(wrapError("stage"));

        const hasV2Db = yield* fileSystem
          .exists(sourceV2DbPath)
          .pipe(Effect.orElseSucceed(() => false));
        const hasV1Db =
          !hasV2Db &&
          (yield* fileSystem.exists(sourceV1DbPath).pipe(Effect.orElseSucceed(() => false)));

        const stagedV2DbPath = path.join(stagingDir, "statev2.sqlite");
        const stagedV1DbPath = path.join(stagingDir, "state.sqlite");

        if (hasV2Db) {
          yield* Effect.tryPromise({
            try: () => snapshotSqliteReadOnly(sourceV2DbPath, stagedV2DbPath),
            catch: (cause) =>
              new DesktopLegacyT3ImportError({ operation: "snapshot-database", cause }),
          });
          yield* Effect.try({
            try: () => sanitizeStagedV2DatabaseSync(stagedV2DbPath),
            catch: (cause) =>
              new DesktopLegacyT3ImportError({ operation: "sanitize-database", cause }),
          });
          yield* removeSqliteSidecars(stagedV2DbPath);
        } else if (hasV1Db) {
          yield* Effect.tryPromise({
            try: () => snapshotSqliteReadOnly(sourceV1DbPath, stagedV1DbPath),
            catch: (cause) =>
              new DesktopLegacyT3ImportError({ operation: "snapshot-legacy-database", cause }),
          });
          yield* removeSqliteSidecars(stagedV1DbPath);
        }

        const stagedFiles: Array<{ readonly staged: string; readonly destination: string }> = [];
        for (const fileName of COPY_STATE_FILES) {
          const sourceFile = path.join(sourceStateDir, fileName);
          if (yield* fileSystem.exists(sourceFile).pipe(Effect.orElseSucceed(() => false))) {
            const stagedFile = path.join(stagingDir, fileName);
            yield* fileSystem.copyFile(sourceFile, stagedFile).pipe(wrapError(`stage-${fileName}`));
            stagedFiles.push({
              staged: stagedFile,
              destination: path.join(environment.stateDir, fileName),
            });
          }
        }

        for (const dirName of COPY_STATE_DIRS) {
          const sourceDir = path.join(sourceStateDir, dirName);
          if (yield* fileSystem.exists(sourceDir).pipe(Effect.orElseSucceed(() => false))) {
            yield* copyDirectoryContents(sourceDir, path.join(stagingDir, dirName)).pipe(
              wrapError(`stage-${dirName}`),
            );
          }
        }

        const hasWorkflows = yield* fileSystem
          .exists(sourceWorkflowsDir)
          .pipe(Effect.orElseSucceed(() => false));
        if (hasWorkflows) {
          yield* copyDirectoryContents(sourceWorkflowsDir, path.join(stagingDir, "workflows")).pipe(
            wrapError("stage-workflows"),
          );
        }

        const sourceClientSettingsPath = path.join(sourceStateDir, "client-settings.json");
        const importedClientSettings = yield* fileSystem
          .readFileString(sourceClientSettingsPath)
          .pipe(Effect.flatMap(decodeClientSettingsJson), Effect.option);
        const existingClientSettings = yield* clientSettingsService.get.pipe(
          Effect.orElseSucceed(() => Option.none<ClientSettings>()),
        );
        const baseClientSettings = Option.getOrElse(importedClientSettings, () =>
          Option.getOrElse(existingClientSettings, () => DEFAULT_CLIENT_SETTINGS),
        );
        const importedAt = DateTime.formatIso(yield* DateTime.now);
        const nextClientSettings: ClientSettings = {
          ...baseClientSettings,
          onboardingCompletedAt: baseClientSettings.onboardingCompletedAt ?? importedAt,
        };

        const primaryBackend = yield* backendPool.primary;
        yield* logInfo("stopping primary backend to apply T3 Code import", {
          sourceStateDir,
          projectCount: state.projectCount,
          threadCount: state.threadCount,
        });
        yield* primaryBackend.stop();

        let backendRestarted = false;
        const restartBackend = Effect.gen(function* () {
          if (backendRestarted) return true;
          backendRestarted = true;
          yield* primaryBackend.start;
          return yield* primaryBackend.waitForReady(BACKEND_RESTART_READY_TIMEOUT);
        });

        yield* Effect.gen(function* () {
          const targetV2DbPath = path.join(environment.stateDir, "statev2.sqlite");
          const targetV1DbPath = path.join(environment.stateDir, "state.sqlite");

          if (hasV2Db) {
            yield* fileSystem.remove(targetV2DbPath, { force: true }).pipe(Effect.ignore);
            yield* removeSqliteSidecars(targetV2DbPath);
            yield* fileSystem.rename(stagedV2DbPath, targetV2DbPath).pipe(wrapError("install-db"));
            yield* fileSystem.chmod(targetV2DbPath, 0o600).pipe(Effect.ignore);
          } else if (hasV1Db) {
            yield* fileSystem.remove(targetV2DbPath, { force: true }).pipe(Effect.ignore);
            yield* removeSqliteSidecars(targetV2DbPath);
            yield* fileSystem.remove(targetV1DbPath, { force: true }).pipe(Effect.ignore);
            yield* removeSqliteSidecars(targetV1DbPath);
            yield* fileSystem
              .rename(stagedV1DbPath, targetV1DbPath)
              .pipe(wrapError("install-legacy-db"));
            yield* fileSystem.chmod(targetV1DbPath, 0o600).pipe(Effect.ignore);
          }

          for (const file of stagedFiles) {
            yield* fileSystem
              .rename(file.staged, file.destination)
              .pipe(wrapError(`install-${path.basename(file.destination)}`));
          }

          for (const dirName of COPY_STATE_DIRS) {
            yield* copyDirectoryContents(
              path.join(stagingDir, dirName),
              path.join(environment.stateDir, dirName),
            ).pipe(wrapError(`install-${dirName}`));
          }

          if (hasWorkflows) {
            yield* copyDirectoryContents(
              path.join(stagingDir, "workflows"),
              path.join(environment.baseDir, "workflows"),
            ).pipe(wrapError("install-workflows"));
          }

          yield* clientSettingsService
            .set(nextClientSettings)
            .pipe(wrapError("install-client-settings"));
          if (Option.isSome(snapShot)) {
            yield* snapShot.value.configure(nextClientSettings).pipe(Effect.ignore);
          }
          if (Option.isSome(electronApp)) {
            yield* applyLanguage(nextClientSettings.language).pipe(
              Effect.provideService(ElectronApp.ElectronApp, electronApp.value),
              Effect.ignore,
            );
          }
          yield* fileSystem
            .writeFileString(
              path.join(environment.stateDir, IMPORTED_MARKER_FILE),
              `${importedAt}\n`,
            )
            .pipe(Effect.ignore);
          yield* localAuth.clearCachedToken;
        }).pipe(
          Effect.onError(() =>
            Effect.suspend(() =>
              backendRestarted ? Effect.void : restartBackend.pipe(Effect.asVoid),
            ),
          ),
        );

        const ready = yield* restartBackend;
        if (!ready) {
          return yield* new DesktopLegacyT3ImportError({
            operation: "restart-backend",
            cause: "Primary backend did not become ready after importing T3 Code data.",
          });
        }

        yield* logInfo("completed T3 Code data import", {
          projectCount: state.projectCount,
          threadCount: state.threadCount,
        });

        return {
          projectCount: state.projectCount,
          threadCount: state.threadCount,
        } satisfies DesktopLegacyT3ImportResult;
      }).pipe(
        Effect.ensuring(
          fileSystem.remove(stagingDir, { recursive: true, force: true }).pipe(Effect.ignore),
        ),
      );
    }),
  );

  return DesktopLegacyT3Import.of({
    getState: inspect().pipe(Effect.withSpan("desktop.legacyT3Import.getState")),
    importData: importData.pipe(Effect.withSpan("desktop.legacyT3Import.importData")),
  });
});

export const layer = Layer.effect(DesktopLegacyT3Import, make);
