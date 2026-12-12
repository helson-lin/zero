import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Option from "effect/Option";

/** Zero isolates its Electron profile from T3 Code, so V1 Chromium Local Storage is not imported automatically. */
export class DesktopLegacyLocalStorage extends Context.Service<
  DesktopLegacyLocalStorage,
  {
    readonly load: (userDataPath: string) => Effect.Effect<void>;
    readonly take: Effect.Effect<Option.Option<Readonly<Record<string, string>>>>;
    readonly complete: Effect.Effect<void>;
  }
>()("@t3tools/desktop/app/DesktopLegacyLocalStorage") {}

const load = Effect.fn("DesktopLegacyLocalStorage.load")(function* (_userDataPath: string) {
  return yield* Effect.void;
});

export const layer = Layer.succeed(
  DesktopLegacyLocalStorage,
  DesktopLegacyLocalStorage.of({
    load,
    take: Effect.succeedNone,
    complete: Effect.void,
  }),
);
