import { ChevronDownIcon, XIcon } from "~/lib/appIcons";
import { msg, useGT, useMessages } from "gt-react";
import type { ReactNode, Ref } from "react";

import { cn } from "~/lib/utils";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "./ui/collapsible";
import { Toggle, ToggleGroup } from "./ui/toggle-group";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "./ui/menu";
import type { WorkspaceListGrouping } from "./workspaceListGrouping";

export const WORKSPACE_LIST_GUTTERS = "pl-(--workspace-gutter-start) pr-(--workspace-gutter-end)";
export const WORKSPACE_LIST_HEADER =
  "relative bg-background after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-border/60";
export const WORKSPACE_LIST_CONTENT = cn(
  "flex min-h-full w-full min-w-0 flex-col gap-3 pt-4 pb-10",
  WORKSPACE_LIST_GUTTERS,
);
export const WORKSPACE_LIST_CARD = "overflow-hidden rounded-xl border border-border bg-card";
export const WORKSPACE_LIST_SELECTED_ROW = "bg-primary/8 shadow-[inset_2px_0_var(--color-primary)]";

export function WorkspaceListScopeBar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-2">{children}</div>;
}

export function WorkspaceListSegments<Value extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: Value;
  options: ReadonlyArray<{ value: Value; label: ReactNode }>;
  onChange: (value: Value) => void;
}) {
  return (
    <ToggleGroup
      aria-label={label}
      variant="segmented"
      size="segmented-lg"
      value={[value]}
      className="min-w-0 flex-wrap"
      onValueChange={([next]) => {
        const option = options.find((option) => option.value === next);
        if (option) onChange(option.value);
      }}
    >
      {options.map((option) => (
        <Toggle key={option.value} value={option.value}>
          {option.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}

export function WorkspaceListToolbar({
  search,
  searchRef,
  children,
}: {
  search: ReactNode;
  searchRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div ref={searchRef} className="min-w-0 flex flex-[1_1_13rem]">
        {search}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">{children}</div>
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
      <MenuTrigger render={<Button variant="outline" />} aria-label={gt`Group results`}>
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
    <Badge size="sm" variant={attention ? "warning" : "secondary"}>
      <span className="tabular-nums">{count}</span>
    </Badge>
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
  const rows = <div className="divide-y divide-border/50">{children}</div>;
  if (!label) return <div className={WORKSPACE_LIST_CARD}>{rows}</div>;
  return (
    <section className={WORKSPACE_LIST_CARD}>
      <Collapsible defaultOpen>
        <h2>
          <CollapsibleTrigger className="group flex w-full min-w-0 items-center gap-2 bg-muted/40 px-3 py-2 text-start text-xs font-medium text-muted-foreground hover:bg-muted/70 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-panel-open:border-b data-panel-open:border-border/60">
            <ChevronDownIcon
              aria-hidden
              className="size-3.5 shrink-0 -rotate-90 group-data-panel-open:rotate-0"
            />
            {label}
          </CollapsibleTrigger>
        </h2>
        <CollapsiblePanel animate={false}>{rows}</CollapsiblePanel>
      </Collapsible>
    </section>
  );
}
