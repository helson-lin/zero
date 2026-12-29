// Allow pending cards from older servers to be dismissed without submitting a report.
import {
  type AgentFeedbackAnswerInput,
  AgentFeedbackRequestError,
} from "@t3tools/contracts/agentFeedback";
import { CommandId } from "@t3tools/contracts/baseSchemas";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Semaphore from "effect/Semaphore";

import * as Threads from "../orchestration-v2/ThreadManagementService.ts";

const CARD_PREFIX = "turn-item:feedback-request:";

export class FeedbackStore extends Context.Service<
  FeedbackStore,
  {
    readonly answer: (
      input: AgentFeedbackAnswerInput,
    ) => Effect.Effect<void, AgentFeedbackRequestError>;
  }
>()("t3/feedback/FeedbackStore") {}

const make = Effect.gen(function* () {
  const threads = yield* Threads.ThreadManagementService;
  const answering = yield* Semaphore.make(1);
  const answer = Effect.fn("FeedbackStore.answer")(function* (input: AgentFeedbackAnswerInput) {
    yield* Effect.annotateCurrentSpan({
      "orchestration_v2.thread_id": input.threadId,
      "agent_feedback.answer": input.answer,
    });
    const fail = (reason: AgentFeedbackRequestError["reason"]) =>
      Effect.fail(new AgentFeedbackRequestError({ reason }));
    const recordFailed = (cause: unknown) =>
      new AgentFeedbackRequestError({ reason: "record_failed", cause });
    const { turnItems } = yield* threads
      .getThreadRecords(input.threadId, ["turnItems"], {
        turnItemTypes: ["feedback_request"],
        messageRoles: [],
      })
      .pipe(
        Effect.mapError((cause) => new AgentFeedbackRequestError({ reason: "load_failed", cause })),
      );
    const item = turnItems.find((candidate) => candidate.id === input.turnItemId);
    // A fork lists the cards it inherited; only the thread that asked answers one.
    if (
      item?.type !== "feedback_request" ||
      item.threadId !== input.threadId ||
      item.runId === null ||
      item.nodeId === null ||
      !item.id.startsWith(CARD_PREFIX)
    ) {
      return yield* fail("not_found");
    }
    if (item.feedbackStatus !== "pending") return yield* fail("already_answered");
    const card = {
      reportId: item.id.slice(CARD_PREFIX.length),
      threadId: input.threadId,
      runId: item.runId,
      nodeId: item.nodeId,
    };
    yield* threads
      .dispatch({
        type: "feedback_request.record",
        commandId: CommandId.make(`feedback-request:${card.reportId}:cancelled`),
        threadId: card.threadId,
        runId: card.runId,
        nodeId: card.nodeId,
        turnItemId: input.turnItemId,
        preview: item.preview,
        feedbackStatus: input.answer === "decline" ? "declined" : "cancelled",
      })
      .pipe(Effect.mapError(recordFailed));
    if (input.answer !== "decline") return yield* fail("feedback_off");
  }, answering.withPermit);
  return FeedbackStore.of({ answer });
});

export const layer = Layer.effect(FeedbackStore, make);
