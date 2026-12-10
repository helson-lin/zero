import "~/index.css";

import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import { EnvironmentId, ThreadId, type ThreadContextBreakdown } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { ThreadDetailsContext } from "./ThreadDetailsContext";

const state = vi.hoisted(() => ({
  breakdown: null as ThreadContextBreakdown | null,
}));

vi.mock(import("~/state/query"), async (importOriginal) => ({
  ...(await importOriginal()),
  useEnvironmentQuery: ((atom: unknown) => ({
    data: atom === null ? null : { breakdown: state.breakdown },
    dataUpdatedAt: 0,
    error: null,
    failure: null,
    isPending: false,
    isSuccess: atom !== null,
    refresh: () => {},
  })) as never,
}));

function makeUsage(overrides: Partial<ContextWindowSnapshot> = {}): ContextWindowSnapshot {
  return {
    usedTokens: 18_000,
    totalProcessedTokens: null,
    maxTokens: 1_000_000,
    remainingTokens: 982_000,
    usedPercentage: 1.8,
    remainingPercentage: 98.2,
    inputTokens: 17_000,
    cachedInputTokens: 12_000,
    outputTokens: 1_000,
    reasoningOutputTokens: 0,
    lastUsedTokens: null,
    lastInputTokens: null,
    lastCachedInputTokens: null,
    lastOutputTokens: null,
    lastReasoningOutputTokens: null,
    toolUses: 4,
    durationMs: null,
    compactsAutomatically: true,
    autoCompactThreshold: 800_000,
    cost: null,
    updatedAt: "2026-12-09T00:00:00.000Z",
    ...overrides,
  };
}

const environmentId = EnvironmentId.make("environment");
const threadId = ThreadId.make("thread-context-test");

it("renders breakdown rows, toggles collapse, runs Compact now, and opens Details dialog", async () => {
  state.breakdown = {
    source: "provider",
    usedTokens: 18_000,
    maxTokens: 1_000_000,
    autoCompactThreshold: 800_000,
    categories: [
      { id: "system_prompt", label: "System prompt", tokens: 4_200, kind: "used" },
      { id: "system_tools", label: "System tools", tokens: 12_300, kind: "used" },
      { id: "messages", label: "Messages", tokens: 1_500, kind: "used" },
    ],
    details: [
      { name: "Base prompt", tokens: 4_200, group: "system_prompt" },
      { name: "read_file", tokens: 6_000, group: "mcp_tools", secondary: "fs" },
    ],
    updatedAt: "2026-12-09T00:00:00.000Z",
  };
  const onCompact = vi.fn();

  await using screen = await render(
    <ThreadDetailsContext
      environmentId={environmentId}
      threadId={threadId}
      isServerThread
      usage={makeUsage()}
      canCompact
      compactDisabled={false}
      onCompact={onCompact}
    />,
  );

  await expect.element(page.getByText("18k / 1m")).toBeVisible();
  await expect.element(page.getByText("System prompt")).toBeVisible();
  await expect.element(page.getByText("Tools")).toBeVisible();
  await expect.element(page.getByText("Messages")).toBeVisible();
  await expect.element(page.getByText("Free")).toBeVisible();
  await expect.element(page.getByText("Compacts at 80%")).toBeVisible();

  await page.getByRole("button", { name: "Compact now" }).click();
  expect(onCompact).toHaveBeenCalledTimes(1);

  await page.getByRole("button", { name: "Details" }).click();
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await expect.element(page.getByText("Base prompt")).toBeVisible();
  await expect.element(page.getByText("read_file")).toBeVisible();

  await page.getByRole("button", { name: "Close" }).first().click();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();

  const toggle = screen.getByRole("button", { name: /Context: 2% used/ });
  await toggle.click();
  await expect.element(page.getByText("System prompt")).not.toBeInTheDocument();
});

it("disables Compact now when compactDisabled is true", async () => {
  state.breakdown = null;

  await using screen = await render(
    <ThreadDetailsContext
      environmentId={environmentId}
      threadId={threadId}
      isServerThread
      usage={makeUsage()}
      canCompact
      compactDisabled
      onCompact={() => {}}
    />,
  );

  await expect.element(screen.getByRole("button", { name: "Compact now" })).toBeDisabled();
  await expect.element(screen.getByText("Cached input")).toBeVisible();
});
