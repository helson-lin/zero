import {
  DesktopLegacyT3ImportResultSchema,
  DesktopLegacyT3ImportStateSchema,
} from "@t3tools/contracts/ipc";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as DesktopLegacyT3Import from "../../app/DesktopLegacyT3Import.ts";
import * as IpcChannels from "../channels.ts";
import { makeIpcMethod } from "../DesktopIpc.ts";

export const getLegacyT3ImportState = makeIpcMethod({
  channel: IpcChannels.LEGACY_T3_IMPORT_GET_STATE_CHANNEL,
  payload: Schema.Void,
  result: DesktopLegacyT3ImportStateSchema,
  handler: Effect.fn("desktop.ipc.legacyT3Import.getState")(function* () {
    return yield* (yield* DesktopLegacyT3Import.DesktopLegacyT3Import).getState;
  }),
});

export const runLegacyT3Import = makeIpcMethod({
  channel: IpcChannels.LEGACY_T3_IMPORT_RUN_CHANNEL,
  payload: Schema.Void,
  result: DesktopLegacyT3ImportResultSchema,
  handler: Effect.fn("desktop.ipc.legacyT3Import.run")(function* () {
    return yield* (yield* DesktopLegacyT3Import.DesktopLegacyT3Import).importData;
  }),
});
