import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  BookOpenIcon,
  ChevronDownIcon,
  ExternalLinkIcon,
  FileCode2Icon,
  FileTextIcon,
  GlobeIcon,
  WrenchIcon,
} from "~/lib/appIcons";
import { T, useGT, useMessages, plural, part } from "gt-react";
import { useState, type ReactNode } from "react";

import { usePrimarySettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { useQuietThreadProjection } from "../../state/entities";
import { formatDayAwareTimestamp } from "../../timestampFormat";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
import {
  deriveThreadDetailsRecap,
  type RecapFileItem,
  type RecapToolItem,
  type RecapWebItem,
} from "./threadDetailsRecap.logic";

type RecapGroupKey = "outputs" | "tools" | "web" | "sources";

export function ThreadDetailsRecap({
  threadRef,
  isServerThread,
  workspaceRoot,
  compact,
  onOpenFile,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly isServerThread: boolean;
  readonly workspaceRoot: string | null;
  readonly compact: boolean;
  readonly onOpenFile?: ((relativePath: string) => void) | undefined;
}) {
  const gt = useGT();
  const m = useMessages();
  const structure = useQuietThreadProjection(isServerThread ? threadRef : null);
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [groupOverrides, setGroupOverrides] = useState<
    Readonly<Partial<Record<RecapGroupKey, boolean>>>
  >({});

  const recap = deriveThreadDetailsRecap(structure?.projection ?? null, workspaceRoot);
  if (recap === null) return null;

  const resourceTotal =
    recap.outputs.length + recap.tools.length + recap.web.length + recap.sources.length;
  const resourceCountLabel = gt`${plural(
    { count: resourceTotal },
    {
      one: part`${{ count: resourceTotal }} item`,
      other: part`${{ count: resourceTotal }} items`,
    },
  )}`;

  if (compact) {
    return (
      <ThreadDetailsSection
        headingId="thread-details-recap-heading"
        title={gt`Recap`}
        showHeading={false}
        data-thread-details-compact-rows
      >
        <div className="flex h-6 min-w-0 items-center gap-2 px-2.5 text-xs">
          <span className="shrink-0 text-muted-foreground">
            <T>Recap</T>
          </span>
          <span className="min-w-0 flex-1 truncate text-foreground/80">
            {recap.summary?.text ?? resourceCountLabel}
          </span>
        </div>
      </ThreadDetailsSection>
    );
  }

  const nonEmptyGroups: readonly RecapGroupKey[] = (
    [
      recap.outputs.length > 0 ? "outputs" : null,
      recap.tools.length > 0 ? "tools" : null,
      recap.web.length > 0 ? "web" : null,
      recap.sources.length > 0 ? "sources" : null,
    ] as const
  ).filter((key): key is RecapGroupKey => key !== null);
  const defaultOpenGroup = recap.outputs.length > 0 ? "outputs" : (nonEmptyGroups[0] ?? null);
  const isGroupOpen = (key: RecapGroupKey) => groupOverrides[key] ?? key === defaultOpenGroup;
  const toggleGroup = (key: RecapGroupKey) =>
    setGroupOverrides((current) => ({ ...current, [key]: !isGroupOpen(key) }));

  const updatedLabel = recap.summary
    ? formatDayAwareTimestamp(recap.summary.updatedAt, timestampFormat, undefined, undefined, m)
    : null;

  return (
    <ThreadDetailsSection headingId="thread-details-recap-heading" title={gt`Recap`}>
      <div className="flex flex-col gap-1.5 px-1">
        {recap.summary ? (
          recap.summary.truncatedByDefault ? (
            <button
              type="button"
              aria-expanded={summaryExpanded}
              onClick={() => setSummaryExpanded((value) => !value)}
              className="group/recap flex w-full cursor-pointer flex-col gap-1.5 rounded-lg border border-border/60 bg-muted/30 p-2.5 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <div className="flex w-full items-center gap-1.5 text-3xs font-mono text-muted-foreground/80 tabular-nums">
                <BookOpenIcon className="size-3 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0 flex-1 truncate">
                  {recap.summary.source === "compaction"
                    ? gt`Compacted · ${{ time: updatedLabel ?? "" }}`
                    : gt`Updated ${{ time: updatedLabel ?? "" }}`}
                </span>
                <ChevronDownIcon
                  aria-hidden
                  className={cn(
                    "size-3 shrink-0 text-muted-foreground transition-transform duration-200",
                    summaryExpanded && "rotate-180",
                  )}
                />
              </div>
              <p
                className={cn(
                  "text-xs/4.5 whitespace-pre-line text-muted-foreground wrap-anywhere",
                  summaryExpanded
                    ? "max-h-60 overflow-y-auto"
                    : "max-h-[5.25rem] overflow-hidden [mask-image:linear-gradient(black_68%,transparent)]",
                )}
              >
                {recap.summary.text}
              </p>
            </button>
          ) : (
            <div className="flex w-full flex-col gap-1.5 rounded-lg border border-border/60 bg-muted/30 p-2.5 text-left">
              <div className="flex w-full items-center gap-1.5 text-3xs font-mono text-muted-foreground/80 tabular-nums">
                <BookOpenIcon className="size-3 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0 flex-1 truncate">
                  {recap.summary.source === "compaction"
                    ? gt`Compacted · ${{ time: updatedLabel ?? "" }}`
                    : gt`Updated ${{ time: updatedLabel ?? "" }}`}
                </span>
              </div>
              <p className="text-xs/4.5 whitespace-pre-line text-muted-foreground wrap-anywhere">
                {recap.summary.text}
              </p>
            </div>
          )
        ) : null}

        {nonEmptyGroups.length > 0 ? (
          <div className="flex flex-col gap-0.5">
            {recap.outputs.length > 0 ? (
              <RecapGroup
                label={gt`Outputs`}
                count={recap.outputs.length}
                open={isGroupOpen("outputs")}
                onToggle={() => toggleGroup("outputs")}
              >
                {recap.outputs.map((item) => (
                  <RecapFileRow
                    key={item.path}
                    item={item}
                    icon={<FileCode2Icon className="size-3" aria-hidden />}
                    onOpenFile={onOpenFile}
                  />
                ))}
              </RecapGroup>
            ) : null}

            {recap.tools.length > 0 ? (
              <RecapGroup
                label={gt`Tools & MCP`}
                count={recap.tools.length}
                open={isGroupOpen("tools")}
                onToggle={() => toggleGroup("tools")}
              >
                {recap.tools.map((item) => (
                  <RecapToolRow key={item.name} item={item} />
                ))}
              </RecapGroup>
            ) : null}

            {recap.web.length > 0 ? (
              <RecapGroup
                label={gt`Web`}
                count={recap.web.length}
                open={isGroupOpen("web")}
                onToggle={() => toggleGroup("web")}
              >
                {recap.web.map((item) => (
                  <RecapWebRow key={item.url ?? `query:${item.label}`} item={item} />
                ))}
              </RecapGroup>
            ) : null}

            {recap.sources.length > 0 ? (
              <RecapGroup
                label={gt`Sources`}
                count={recap.sources.length}
                open={isGroupOpen("sources")}
                onToggle={() => toggleGroup("sources")}
              >
                {recap.sources.map((item) => (
                  <RecapFileRow
                    key={item.path}
                    item={item}
                    icon={<FileTextIcon className="size-3" aria-hidden />}
                    onOpenFile={onOpenFile}
                  />
                ))}
              </RecapGroup>
            ) : null}
          </div>
        ) : null}
      </div>
    </ThreadDetailsSection>
  );
}

function RecapGroup({
  label,
  count,
  open,
  onToggle,
  children,
}: {
  readonly label: string;
  readonly count: number;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex h-7 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 text-xs text-muted-foreground transition-colors outline-none hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="min-w-0 flex-1 truncate text-left font-medium">{label}</span>
        <span className="shrink-0 text-2xs tabular-nums text-muted-foreground/70">{count}</span>
        <ChevronDownIcon
          aria-hidden
          className={cn("size-3 shrink-0 transition-transform duration-150", !open && "-rotate-90")}
        />
      </button>
      {open ? (
        <ul className="work-log-reveal-settled flex max-h-40 flex-col gap-0.5 overflow-y-auto px-1 pb-1">
          {children}
        </ul>
      ) : null}
    </div>
  );
}

function RecapFileRow({
  item,
  icon,
  onOpenFile,
}: {
  readonly item: RecapFileItem;
  readonly icon: ReactNode;
  readonly onOpenFile?: ((relativePath: string) => void) | undefined;
}) {
  const inner = (
    <>
      <span className="grid size-5 shrink-0 place-items-center rounded-md bg-muted/70 text-muted-foreground">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate text-xs text-foreground/90">
        {item.displayName}
        {item.parentDir ? (
          <span className="ms-1.5 text-2xs text-muted-foreground/70">{item.parentDir}</span>
        ) : null}
      </span>
    </>
  );

  return (
    <li>
      {onOpenFile && item.openablePath ? (
        <SharedTooltipTrigger
          render={
            <button
              type="button"
              onClick={() => onOpenFile(item.openablePath!)}
              className="flex w-full cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            />
          }
          label={item.path}
          side="left"
        >
          {inner}
        </SharedTooltipTrigger>
      ) : (
        <SharedTooltipTrigger
          render={<div className="flex w-full items-center gap-2 rounded-md px-1.5 py-1" />}
          label={item.path}
          side="left"
        >
          {inner}
        </SharedTooltipTrigger>
      )}
    </li>
  );
}

function RecapToolRow({ item }: { readonly item: RecapToolItem }) {
  return (
    <li className="flex items-center gap-2 rounded-md px-1.5 py-1">
      <span className="grid size-5 shrink-0 place-items-center rounded-md bg-muted/70 text-muted-foreground">
        <WrenchIcon className="size-3" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 truncate text-xs text-foreground/90">{item.name}</span>
      {item.count > 1 ? (
        <span className="shrink-0 font-mono text-3xs text-muted-foreground/70 tabular-nums">
          ×{item.count}
        </span>
      ) : null}
    </li>
  );
}

function RecapWebRow({ item }: { readonly item: RecapWebItem }) {
  const inner = (
    <>
      <span className="grid size-5 shrink-0 place-items-center rounded-md bg-muted/70 text-muted-foreground">
        <GlobeIcon className="size-3" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 truncate text-xs text-foreground/90">{item.label}</span>
      {item.url ? (
        <ExternalLinkIcon className="size-3 shrink-0 text-muted-foreground/60" aria-hidden />
      ) : null}
    </>
  );

  return (
    <li>
      {item.url ? (
        <SharedTooltipTrigger
          render={
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 transition-colors outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            />
          }
          label={item.url}
          side="left"
        >
          {inner}
        </SharedTooltipTrigger>
      ) : (
        <SharedTooltipTrigger
          render={<div className="flex w-full items-center gap-2 rounded-md px-1.5 py-1" />}
          label={item.label}
          side="left"
        >
          {inner}
        </SharedTooltipTrigger>
      )}
    </li>
  );
}
