import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as References from "effect/References";
import * as Runtime from "effect/Runtime";
import * as Schema from "effect/Schema";
import * as Command from "effect/cli/Command";
import * as GlobalFlag from "effect/cli/GlobalFlag";

import * as ServerConfig from "../config.ts";
import { readFeedbackReports } from "../feedback/FeedbackList.ts";
import { authLocationFlags, type CliAuthLocationFlags, resolveCliAuthConfig } from "./config.ts";
import { jsonFlag, printJson } from "./thread.ts";

class FeedbackListError extends Schema.TaggedError<FeedbackListError>()("FeedbackListError", {
  cause: Schema.Defect(),
}) {
  override readonly [Runtime.errorReported] = false;
  override get message(): string {
    return "Could not list this machine's feedback reports.";
  }
}

const causeText = (value: unknown, depth = 0): string | undefined => {
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value !== "object" || value === null || depth >= 8) return undefined;
  const inner = "cause" in value ? causeText(value.cause, depth + 1) : undefined;
  if (inner) return inner;
  return "message" in value && typeof value.message === "string"
    ? value.message.trim() || undefined
    : undefined;
};

const firstLine = (error: { readonly _tag: string; readonly message?: unknown }) =>
  (typeof error.message === "string" && error.message.trim() !== ""
    ? error.message
    : error._tag
  ).split("\n")[0];

/** Reads this machine's database directly, whether or not its server runs. */
const listReports = Effect.fn("cli.feedback.listReports")(function* (flags: CliAuthLocationFlags) {
  const config = yield* resolveCliAuthConfig(flags, yield* GlobalFlag.LogLevel, {
    quietLogs: true,
  });
  return yield* Effect.gen(function* () {
    const { dbPath } = yield* ServerConfig.ServerConfig;
    const fs = yield* FileSystem.FileSystem;
    if (!(yield* fs.exists(dbPath))) return [];
    // Read-only: no setup, no migrations, no writes, whether or not a server runs.
    return yield* readFeedbackReports.pipe(
      Effect.provide(NodeSqliteClient.layer({ filename: dbPath, readonly: true })),
    );
  }).pipe(
    Effect.provide(ServerConfig.layer(config)),
    Effect.provideService(References.MinimumLogLevel, "Error"),
  );
});

const feedbackListCommand = Command.make("list", { ...authLocationFlags, json: jsonFlag }).pipe(
  Command.withDescription("List recent feedback reports saved on this machine, newest first."),
  Command.withHandler(
    Effect.fn("cli.feedback.list")(
      function* (flags) {
        const reports = yield* listReports(flags);
        if (flags.json) return yield* printJson(reports);
        for (const report of reports) {
          yield* Console.log(
            [
              report.createdAt,
              report.threadId ?? "-",
              report.kind,
              report.subject || "-",
              report.userRequested ? "approved" : "unprompted",
              report.sent ? "sent" : "local",
            ].join("  "),
          );
          yield* Console.log(`  expected: ${report.expected}`);
          yield* Console.log(`  actual: ${report.actual}`);
          if (report.workaround) yield* Console.log(`  workaround: ${report.workaround}`);
          if (report.trace) {
            const { turns, textTurns, entries } = report.trace;
            const turnLabel = turns === 1 ? "turn" : "turns";
            const entryLabel = entries.length === 1 ? "entry" : "entries";
            yield* Console.log(
              `  trace: outline of ${turns} ${turnLabel} (${entries.length} ${entryLabel}), text of ${textTurns}`,
            );
          }
        }
      },
      // Every failure is one line on stderr; the runtime does not log it again.
      Effect.catch((error) => {
        const failure =
          error._tag === "FeedbackStorageError"
            ? { _tag: error._tag, message: causeText(error.cause) }
            : error;
        const detail = `Could not read this machine's feedback reports: ${firstLine(failure)}`;
        return Console.error(detail).pipe(
          Effect.andThen(Effect.fail(new FeedbackListError({ cause: error }))),
        );
      }),
    ),
  ),
);

export const feedbackCommand = Command.make("feedback").pipe(
  Command.withSubcommands([feedbackListCommand]),
);
