import { ChevronDownIcon, XIcon } from "~/lib/appIcons";
import { msg, useGT, useMessages } from "gt-react";
import { useEffect, type ReactNode, type Ref, type RefObject } from "react";

import { isCommandPaletteOpen } from "~/commandPaletteBus";
import { cn } from "~/lib/utils";
import { Button } from "./ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "./ui/collapsible";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "./ui/menu";
import type { WorkspaceListGrouping } from "./workspaceListGrouping";

export const WORKSPACE_LIST_GUTTERS = "pl-(--workspace-gutter-start) pr-(--workspace-gutter-end)";
export const WORKSPACE_LIST_HEADER = "relative bg-background";
export const WORKSPACE_LIST_CONTENT = cn(
  "flex min-h-full w-full min-w-0 flex-col gap-3 pt-2.5 pb-10",
  WORKSPACE_LIST_GUTTERS,
);
export const WORKSPACE_LIST_CARD = "overflow-hidden rounded-xl border border-border bg-card";
export const WORKSPACE_LIST_SELECTED_ROW = "bg-foreground/7";

const FIND_BLOCKER_SELECTOR =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [aria-modal="true"], dialog[open], [data-keybinding-capture]';

export function useWorkspaceListSearchShortcut(
  searchRef: RefObject<HTMLDivElement | null>,
  options?: { readonly enabled?: boolean; readonly includeModF?: boolean },
) {
  const enabled = options?.enabled !== false;
  const includeModF = options?.includeModF === true;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- focuses the pinned list search input on "/" or Cmd/Ctrl+F outside inputs and dialogs
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isCommandPaletteOpen()) return;
      const target = event.target;
      if (target instanceof Element && target.closest(FIND_BLOCKER_SELECTOR)) return;

      const isSlash = event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey;
      const isModF =
        includeModF &&
        event.key.toLowerCase() === "f" &&
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey;

      if (!isSlash && !isModF) return;
      if (
        isSlash &&
        target instanceof HTMLElement &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
      ) {
        return;
      }

      const input = searchRef.current?.querySelector("input");
      if (!input) return;
      event.preventDefault();
      input.focus();
      input.select();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, includeModF, searchRef]);
}

export function WorkspaceListTabs<Value extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: Value;
  options: ReadonlyArray<{ readonly value: Value; readonly label: ReactNode }>;
  onChange: (value: Value) => void;
}) {
  return (
    <nav
      aria-label={label}
      className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-current={active ? "page" : undefined}
            className="flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs whitespace-nowrap text-muted-foreground transition-colors hover:bg-foreground/4 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none aria-[current=page]:bg-foreground/8 aria-[current=page]:font-medium aria-[current=page]:text-foreground sm:text-sm"
            onClick={() => {
              if (!active) onChange(option.value);
            }}
          >
            {option.label}
          </button>
        );
      })}
    </nav>
  );
}

export function WorkspaceListSubheader({
  tabs,
  search,
  searchRef,
  controls,
}: {
  tabs: ReactNode;
  search: ReactNode;
  searchRef?: Ref<HTMLDivElement>;
  controls: ReactNode;
}) {
  return (
    <div
      className={cn(
        WORKSPACE_LIST_GUTTERS,
        "flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-1.5",
      )}
    >
      {tabs}
      <div className="flex min-w-0 flex-[1_1_18rem] flex-wrap items-center justify-end gap-1.5">
        <div ref={searchRef} className="min-w-0 flex-1 sm:max-w-48">
          {search}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1">{controls}</div>
      </div>
    </div>
  );
}

const GROUPING_LABELS = {
  repository: msg("By repository"),
  host: msg("By host"),
  none: msg("No grouping"),
  involvement: msg("By involvement"),
};

export function WorkspaceListGroupingMenu<Value extends WorkspaceListGrouping | "involvement">({
  value,
  options,
  onChange,
}: {
  value: Value;
  options: readonly Value[];
  onChange: (value: Value) => void;
}) {
  const gt = useGT();
  const resolve = useMessages();
  return (
    <Menu>
      <MenuTrigger
        render={<Button size="sm" variant={value === "repository" ? "ghost" : "secondary"} />}
        aria-label={gt`Group results`}
      >
        {resolve(GROUPING_LABELS[value])}
        <ChevronDownIcon aria-hidden />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuRadioGroup
          value={value}
          onValueChange={(next) => {
            const option = options.find((option) => option === next);
            if (option) onChange(option);
          }}
        >
          {options.map((option) => (
            <MenuRadioItem key={option} value={option} closeOnClick>
              {resolve(GROUPING_LABELS[option])}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}

export function WorkspaceListCount({
  count,
  attention = false,
}: {
  count: number;
  attention?: boolean;
}) {
  return (
    <span
      className={cn(
        "shrink-0 text-xs font-normal tabular-nums",
        attention ? "text-warning-foreground" : "text-muted-foreground",
      )}
    >
      {count}
    </span>
  );
}

export function WorkspaceListFilterChips({
  filters,
}: {
  filters: ReadonlyArray<{ label: string; removeLabel: string; onRemove: () => void }>;
}) {
  if (filters.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {filters.map(({ label, removeLabel, onRemove }) => (
        <Button
          key={removeLabel}
          size="xs"
          variant="secondary"
          aria-label={removeLabel}
          onClick={onRemove}
          className="min-w-0"
        >
          <span className="truncate">{label}</span>
          <XIcon aria-hidden />
        </Button>
      ))}
    </div>
  );
}

export function WorkspaceListGroup({
  label,
  children,
}: {
  label?: ReactNode;
  children: ReactNode;
}) {
  const rows = <div className="divide-y divide-dashed divide-border/65">{children}</div>;
  if (!label) return <div className={WORKSPACE_LIST_CARD}>{rows}</div>;
  return (
    <section className={WORKSPACE_LIST_CARD}>
      <Collapsible defaultOpen>
        <h2>
          <CollapsibleTrigger className="group flex w-full min-w-0 cursor-pointer items-center gap-2 bg-muted/40 px-3 py-2 text-start text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-panel-open:border-b data-panel-open:border-border/60">
            <ChevronDownIcon
              aria-hidden
              className="size-3.5 shrink-0 -rotate-90 transition-transform group-data-panel-open:rotate-0"
            />
            {label}
          </CollapsibleTrigger>
        </h2>
        <CollapsiblePanel animate={false}>{rows}</CollapsiblePanel>
      </Collapsible>
    </section>
  );
}
