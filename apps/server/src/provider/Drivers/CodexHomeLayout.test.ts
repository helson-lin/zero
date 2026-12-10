import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { CodexSettings } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import {
  codexHomeLaunchArgs,
  CodexShadowHomeEntryConflictError,
  CodexShadowHomePathConflictError,
  materializeCodexShadowHome,
  readCodexAuthFingerprint,
  resolveCodexHomeLayout,
} from "./CodexHomeLayout.ts";
import { codexAppServerArgs } from "../codexLaunchArgs.ts";
import { symlinksSupported } from "@t3tools/shared/testing/symlinks";
const decodeCodexSettingsValue = Schema.decodeSync(CodexSettings);

const decodeCodexSettings = (input: {
  readonly enabled?: boolean;
  readonly homePath?: string;
  readonly shadowHomePath?: string;
  readonly customModels?: readonly string[];
  readonly binaryPath?: string;
}): CodexSettings => decodeCodexSettingsValue(input);

const makeTempDir = Effect.fn("CodexHomeLayout.test.makeTempDir")(function* (prefix: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.makeTempDirectoryScoped({ prefix });
});

const writeTextFile = Effect.fn("CodexHomeLayout.test.writeTextFile")(function* (
  filePath: string,
  contents: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fileSystem.makeDirectory(path.dirname(filePath), { recursive: true });
  yield* fileSystem.writeFileString(filePath, contents);
});

it.layer(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))("CodexHomeLayout", (it) => {
  describe("resolveCodexHomeLayout", () => {
    it.effect("uses the shared home for continuation and the shadow home for runtime", () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const sharedHome = yield* makeTempDir("t3code-codex-shared-");
        const shadowRoot = yield* makeTempDir("t3code-codex-shadow-root-");
        const shadowHome = path.join(shadowRoot, "shadow");

        const layout = yield* resolveCodexHomeLayout(
          decodeCodexSettings({
            homePath: sharedHome,
            shadowHomePath: shadowHome,
          }),
        );

        expect(layout).toMatchObject({
          mode: "authOverlay",
          sharedHomePath: sharedHome,
          effectiveHomePath: shadowHome,
          isolateCredentials: true,
          continuationKey: `codex:home:${sharedHome}`,
        });
      }),
    );

    it.effect("injects file credential storage for shadow and custom CODEX_HOME layouts", () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const home = yield* HostProcess.HomeDirectory;
        const defaultHome = path.resolve(path.join(home, ".codex"));
        const customHome = yield* makeTempDir("t3code-codex-custom-");
        const shadowRoot = yield* makeTempDir("t3code-codex-shadow-root-");
        const shadowHome = path.join(shadowRoot, "shadow");

        const defaultLayout = yield* resolveCodexHomeLayout(decodeCodexSettings({}));
        const explicitDefaultLayout = yield* resolveCodexHomeLayout(
          decodeCodexSettings({ homePath: defaultHome }),
        );
        const customDirectLayout = yield* resolveCodexHomeLayout(
          decodeCodexSettings({ homePath: customHome }),
        );
        const shadowLayout = yield* resolveCodexHomeLayout(
          decodeCodexSettings({ homePath: defaultHome, shadowHomePath: shadowHome }),
        );

        expect(defaultLayout.isolateCredentials).toBe(false);
        expect(explicitDefaultLayout.isolateCredentials).toBe(false);
        expect(customDirectLayout.isolateCredentials).toBe(true);
        expect(shadowLayout.isolateCredentials).toBe(true);

        expect(codexHomeLaunchArgs(path, defaultLayout, "-c foo=1")).toBe("-c foo=1");
        expect(codexHomeLaunchArgs(path, explicitDefaultLayout, "")).toBe("");
        expect(codexAppServerArgs(codexHomeLaunchArgs(path, customDirectLayout, "-c foo=1"))).toEqual(
          [
            "app-server",
            "-c",
            "thread_unload_delay_secs=0",
            "-c",
            'cli_auth_credentials_store="file"',
            "-c",
            "foo=1",
          ],
        );
        expect(
          codexAppServerArgs(
            codexHomeLaunchArgs(path, shadowLayout, '-c cli_auth_credentials_store="keyring"'),
          ),
        ).toEqual([
          "app-server",
          "-c",
          "thread_unload_delay_secs=0",
          "-c",
          `marketplaces.openai-bundled.source=${JSON.stringify(
            path.join(shadowHome, ".tmp", "bundled-marketplaces", "openai-bundled"),
          )}`,
          "-c",
          'cli_auth_credentials_store="file"',
          "-c",
          "cli_auth_credentials_store=keyring",
        ]);
      }),
    );
  });

  describe("materializeCodexShadowHome", () => {
    it.effect.skipIf(!symlinksSupported)(
      "materializes a shadow home with shared state links and private auth",
      () =>
        Effect.gen(function* () {
          const fileSystem = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const sharedHome = yield* makeTempDir("t3code-codex-shared-");
          const shadowRoot = yield* makeTempDir("t3code-codex-shadow-root-");
          const shadowHome = path.join(shadowRoot, "shadow");

          yield* fileSystem.makeDirectory(path.join(sharedHome, "sessions"));
          yield* writeTextFile(path.join(sharedHome, "config.toml"), 'model = "gpt-5-codex"\n');
          yield* writeTextFile(
            path.join(sharedHome, "models_cache.json"),
            '{"models":["shared"]}\n',
          );
          yield* writeTextFile(path.join(sharedHome, "auth.json"), '{"shared":true}\n');
          yield* writeTextFile(path.join(sharedHome, "auth.lock"), "");
          yield* writeTextFile(path.join(sharedHome, "auth.json.lock"), "");
          yield* fileSystem.makeDirectory(path.join(sharedHome, "app-server-daemon"));
          yield* fileSystem.makeDirectory(path.join(sharedHome, "ipc"));
          yield* fileSystem.makeDirectory(shadowHome, { recursive: true });
          yield* writeTextFile(path.join(shadowHome, "auth.json"), '{"shadow":true}\n');
          yield* writeTextFile(path.join(shadowHome, "auth.lock"), "");
          yield* fileSystem.symlink(
            path.join(sharedHome, "models_cache.json"),
            path.join(shadowHome, "models_cache.json"),
          );
          yield* fileSystem.symlink(
            path.join(sharedHome, "auth.json.lock"),
            path.join(shadowHome, "auth.json.lock"),
          );
          yield* fileSystem.symlink(
            path.join(sharedHome, "app-server-daemon"),
            path.join(shadowHome, "app-server-daemon"),
          );
          yield* fileSystem.symlink(
            path.join(sharedHome, "ipc"),
            path.join(shadowHome, "ipc"),
          );

          const layout = yield* resolveCodexHomeLayout(
            decodeCodexSettings({
              homePath: sharedHome,
              shadowHomePath: shadowHome,
            }),
          );

          yield* materializeCodexShadowHome(layout);

          const sessionsTarget = yield* fileSystem.readLink(path.join(shadowHome, "sessions"));
          const configTarget = yield* fileSystem.readLink(path.join(shadowHome, "config.toml"));
          const mcpOauthLocksTarget = yield* fileSystem.readLink(
            path.join(shadowHome, "mcp-oauth-locks"),
          );
          const modelsCacheExists = yield* fileSystem.exists(
            path.join(shadowHome, "models_cache.json"),
          );
          const authJsonLockExists = yield* fileSystem.exists(
            path.join(shadowHome, "auth.json.lock"),
          );
          const daemonExists = yield* fileSystem.exists(
            path.join(shadowHome, "app-server-daemon"),
          );
          const ipcExists = yield* fileSystem.exists(path.join(shadowHome, "ipc"));
          const authLinkResult = yield* fileSystem
            .readLink(path.join(shadowHome, "auth.json"))
            .pipe(Effect.result);
          const authContents = yield* fileSystem.readFileString(path.join(shadowHome, "auth.json"));
          const authLockLinkResult = yield* fileSystem
            .readLink(path.join(shadowHome, "auth.lock"))
            .pipe(Effect.result);

          expect(sessionsTarget).toBe(path.join(sharedHome, "sessions"));
          expect(configTarget).toBe(path.join(sharedHome, "config.toml"));
          expect(mcpOauthLocksTarget).toBe(path.join(sharedHome, "mcp-oauth-locks"));
          expect(modelsCacheExists).toBe(false);
          expect(authJsonLockExists).toBe(false);
          expect(daemonExists).toBe(false);
          expect(ipcExists).toBe(false);
          expect(authLinkResult._tag).toBe("Failure");
          expect(authContents).toContain("shadow");
          expect(authLockLinkResult._tag).toBe("Failure");
        }),
    );

    it.effect.skipIf(!symlinksSupported)(
      "replaces a Codex-created local sqlite maintenance lock with the shared lock",
      () =>
        Effect.gen(function* () {
          const fileSystem = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const sharedHome = yield* makeTempDir("t3code-codex-shared-");
          const shadowRoot = yield* makeTempDir("t3code-codex-shadow-root-");
          const shadowHome = path.join(shadowRoot, "shadow");
          const sharedLock = path.join(sharedHome, ".sqlite-maintenance.lock");
          const shadowLock = path.join(shadowHome, ".sqlite-maintenance.lock");

          yield* writeTextFile(sharedLock, "");
          yield* writeTextFile(shadowLock, "");

          const layout = yield* resolveCodexHomeLayout(
            decodeCodexSettings({
              homePath: sharedHome,
              shadowHomePath: shadowHome,
            }),
          );

          yield* materializeCodexShadowHome(layout);

          expect(yield* fileSystem.readLink(shadowLock)).toBe(sharedLock);
        }),
    );

    it.effect.skipIf(!symlinksSupported)(
      "accepts Codex-created shadow-local runtime directories",
      () =>
        Effect.gen(function* () {
          const fileSystem = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const sharedHome = yield* makeTempDir("t3code-codex-shared-");
          const shadowRoot = yield* makeTempDir("t3code-codex-shadow-root-");
          const shadowHome = path.join(shadowRoot, "shadow");

          yield* fileSystem.makeDirectory(path.join(sharedHome, "log"));
          yield* fileSystem.makeDirectory(path.join(sharedHome, "memories"));
          yield* fileSystem.makeDirectory(path.join(sharedHome, "tmp"));
          yield* writeTextFile(path.join(sharedHome, "config.toml"), 'model = "gpt-5-codex"\n');
          yield* writeTextFile(path.join(shadowHome, "auth.json"), '{"shadow":true}\n');
          yield* fileSystem.makeDirectory(path.join(shadowHome, "log"), { recursive: true });
          yield* fileSystem.makeDirectory(path.join(shadowHome, "memories"), { recursive: true });
          yield* fileSystem.makeDirectory(path.join(shadowHome, "tmp"), { recursive: true });

          const layout = yield* resolveCodexHomeLayout(
            decodeCodexSettings({
              homePath: sharedHome,
              shadowHomePath: shadowHome,
            }),
          );

          yield* materializeCodexShadowHome(layout);

          const configTarget = yield* fileSystem.readLink(path.join(shadowHome, "config.toml"));
          const logLinkResult = yield* fileSystem
            .readLink(path.join(shadowHome, "log"))
            .pipe(Effect.result);
          const memoriesLinkResult = yield* fileSystem
            .readLink(path.join(shadowHome, "memories"))
            .pipe(Effect.result);
          const tmpLinkResult = yield* fileSystem
            .readLink(path.join(shadowHome, "tmp"))
            .pipe(Effect.result);

          expect(configTarget).toBe(path.join(sharedHome, "config.toml"));
          expect(logLinkResult._tag).toBe("Failure");
          expect(memoriesLinkResult._tag).toBe("Failure");
          expect(tmpLinkResult._tag).toBe("Failure");
        }),
    );

    it.effect("rejects shadow homes that point at the shared home", () =>
      Effect.gen(function* () {
        const sharedHome = yield* makeTempDir("t3code-codex-shared-");
        const layout = yield* resolveCodexHomeLayout(
          decodeCodexSettings({
            homePath: sharedHome,
            shadowHomePath: sharedHome,
          }),
        );

        const error = yield* materializeCodexShadowHome(layout).pipe(Effect.flip);

        expect(error).toBeInstanceOf(CodexShadowHomePathConflictError);
        expect(error).toMatchObject({
          sharedHomePath: sharedHome,
          effectiveHomePath: sharedHome,
        });
        expect(error.message).toBe(
          `Codex shadow home path '${sharedHome}' must be different from the shared home path '${sharedHome}'.`,
        );
      }),
    );

    it.effect.skipIf(!symlinksSupported)(
      "rejects shared entries that already exist in the shadow home as real files",
      () =>
        Effect.gen(function* () {
          const path = yield* Path.Path;
          const sharedHome = yield* makeTempDir("t3code-codex-shared-");
          const shadowRoot = yield* makeTempDir("t3code-codex-shadow-root-");
          const shadowHome = path.join(shadowRoot, "shadow");
          yield* writeTextFile(path.join(sharedHome, "config.toml"), 'model = "gpt-5-codex"\n');
          yield* writeTextFile(path.join(shadowHome, "config.toml"), 'model = "local"\n');

          const layout = yield* resolveCodexHomeLayout(
            decodeCodexSettings({
              homePath: sharedHome,
              shadowHomePath: shadowHome,
            }),
          );

          const error = yield* materializeCodexShadowHome(layout).pipe(Effect.flip);

          expect(error).toBeInstanceOf(CodexShadowHomeEntryConflictError);
          expect(error).toMatchObject({
            sharedHomePath: sharedHome,
            effectiveHomePath: shadowHome,
            entryName: "config.toml",
            linkPath: path.join(shadowHome, "config.toml"),
            targetPath: path.join(sharedHome, "config.toml"),
          });
          expect(error.message).toBe(
            `Cannot create Codex shadow home entry 'config.toml' because '${path.join(shadowHome, "config.toml")}' already exists and is not a symlink. Use an empty directory for Shadow home path, or set CODEX_HOME path to this directory and leave Shadow home path empty.`,
          );
        }),
    );
  });

  describe("readCodexAuthFingerprint", () => {
    it.effect("distinguishes account changes while ignoring access token refreshes", () =>
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* makeTempDir("t3code-codex-auth-fp-");
        const authPath = path.join(dir, "auth.json");

        expect(yield* readCodexAuthFingerprint(fileSystem, authPath)).toBe("missing");

        yield* writeTextFile(
          authPath,
          JSON.stringify({
            auth_mode: "chatgpt",
            last_refresh: "2026-12-01T00:00:00Z",
            tokens: { account_id: "acct-one", access_token: "token-1" },
          }),
        );
        const fpOne = yield* readCodexAuthFingerprint(fileSystem, authPath);

        yield* writeTextFile(
          authPath,
          JSON.stringify({
            auth_mode: "chatgpt",
            last_refresh: "2026-12-02T00:00:00Z",
            tokens: { account_id: "acct-one", access_token: "token-2" },
          }),
        );
        expect(yield* readCodexAuthFingerprint(fileSystem, authPath)).toBe(fpOne);

        yield* writeTextFile(
          authPath,
          JSON.stringify({
            auth_mode: "chatgpt",
            last_refresh: "2026-12-02T00:00:00Z",
            tokens: { account_id: "acct-two", access_token: "token-2" },
          }),
        );
        const fpTwo = yield* readCodexAuthFingerprint(fileSystem, authPath);
        expect(fpTwo).not.toBe(fpOne);

        yield* writeTextFile(
          authPath,
          JSON.stringify({ auth_mode: "apikey", OPENAI_API_KEY: "sk-key-a" }),
        );
        const fpKeyA = yield* readCodexAuthFingerprint(fileSystem, authPath);
        yield* writeTextFile(
          authPath,
          JSON.stringify({ auth_mode: "apikey", OPENAI_API_KEY: "sk-key-b" }),
        );
        expect(yield* readCodexAuthFingerprint(fileSystem, authPath)).not.toBe(fpKeyA);
      }),
    );
  });
});
