import { useGT } from "gt-react";
import { PlusIcon, SearchIcon, XIcon } from "~/lib/appIcons";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useStore } from "zustand";

import { Button } from "../ui/button";
import { SidebarInput, SidebarMenuButton, useSidebarMobile } from "../ui/sidebar";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { textDirection } from "~/textDirection";
import {
  activeSearchResultIndex,
  searchResultElementId,
  type SearchHighlight,
} from "./SidebarSearchResults";

export interface SidebarThreadHeaderProps {
  hasProjects: boolean;
  projectScope: ReactNode;
  workspaceNav?: ReactNode;
  viewMenu?: ReactNode;
  activeFilterBanner?: ReactNode;
  onNewThread: (event: ReactMouseEvent) => void;
  newThreadDisabled: boolean;
  newThreadShortcutLabel: string | null | undefined;
  newThreadInProjectShortcutLabel: string | null | undefined;
  showNewThreadInProjectHint: boolean;
  searchInputRef: RefObject<HTMLInputElement | null>;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  onSearchFocus: () => void;
  onSearchKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  isSearching: boolean;
  searchResultKeys: ReadonlyArray<string>;
  searchHighlight: SearchHighlight;
  onClearSearch: () => void;
}

export function SidebarThreadHeader({
  hasProjects,
  projectScope,
  workspaceNav,
  viewMenu,
  activeFilterBanner,
  onNewThread,
  newThreadDisabled,
  newThreadShortcutLabel,
  newThreadInProjectShortcutLabel,
  showNewThreadInProjectHint,
  searchInputRef,
  searchQuery,
  onSearchQueryChange,
  onSearchFocus,
  onSearchKeyDown,
  isSearching,
  searchResultKeys,
  searchHighlight,
  onClearSearch,
}: SidebarThreadHeaderProps) {
  const gt = useGT();
  const { isMobile } = useSidebarMobile();
  const newThreadLabel = newThreadShortcutLabel
    ? gt`New thread (${{ shortcut: newThreadShortcutLabel }})`
    : gt`New thread`;
  const newThreadTooltip = showNewThreadInProjectHint ? (
    <span className="flex flex-col gap-0.5">
      <span>{newThreadLabel}</span>
      <span className="text-muted-foreground">
        {newThreadInProjectShortcutLabel
          ? gt`New thread in current project: Shift+click (${{ shortcut: newThreadInProjectShortcutLabel }})`
          : gt`New thread in current project: Shift+click`}
      </span>
    </span>
  ) : (
    newThreadLabel
  );
  const newThreadButton = (
    <SharedTooltipTrigger
      render={
        <SidebarMenuButton
          variant="action"
          size={!isMobile && hasProjects ? "icon" : "default"}
          aria-label={gt`New thread`}
          type="button"
          disabled={newThreadDisabled}
          onClick={onNewThread}
        />
      }
      label={newThreadTooltip}
      side="right"
    >
      <PlusIcon aria-hidden />
      {isMobile || !hasProjects ? (
        <span className="min-w-0 flex-1 truncate">{gt`New thread`}</span>
      ) : null}
    </SharedTooltipTrigger>
  );

  return (
    <div
      className={
        isMobile
          ? "flex flex-col gap-2"
          : "flex flex-col gap-1.5 border-b border-sidebar-border/60 pb-1.5"
      }
    >
      {isMobile ? (
        <>
          {hasProjects ? <div className="min-w-0">{projectScope}</div> : null}
          <div className="flex flex-col gap-1">
            {newThreadButton}
            {workspaceNav}
          </div>
        </>
      ) : (
        <div className="flex items-center gap-1.5">
          {hasProjects ? <div className="min-w-0 flex-1">{projectScope}</div> : null}
          <div className={hasProjects ? "shrink-0" : "flex-1"}>{newThreadButton}</div>
        </div>
      )}
      <div className="flex items-center gap-1.5">
        <div className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-(--sidebar-row-content-inset) py-1.5 text-sm font-medium text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-within:bg-sidebar-row-hover focus-within:text-sidebar-foreground focus-within:ring-1 focus-within:ring-inset focus-within:ring-ring/70">
          <SearchIcon className="size-4 shrink-0 text-(--sidebar-icon-color)" />
          <SidebarSearchInput
            inputRef={searchInputRef}
            query={searchQuery}
            onQueryChange={onSearchQueryChange}
            onFocus={onSearchFocus}
            onKeyDown={onSearchKeyDown}
            isSearching={isSearching}
            resultKeys={searchResultKeys}
            highlight={searchHighlight}
          />
          {isSearching ? (
            <Button
              type="button"
              size="icon-micro"
              variant="ghost-muted"
              className="shrink-0"
              aria-label={gt`Clear thread search`}
              onClick={() => {
                onClearSearch();
                searchInputRef.current?.focus();
              }}
            >
              <XIcon className="size-3" />
            </Button>
          ) : null}
        </div>
        {!isMobile && viewMenu ? <div className="shrink-0">{viewMenu}</div> : null}
      </div>
      {!isMobile && activeFilterBanner ? activeFilterBanner : null}
      {isMobile ? null : workspaceNav}
    </div>
  );
}

/** The part of the header that follows the highlighted result. */
function SidebarSearchInput({
  inputRef,
  ...props
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQueryChange: (value: string) => void;
  onFocus: () => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  isSearching: boolean;
  resultKeys: ReadonlyArray<string>;
  highlight: SearchHighlight;
}) {
  const gt = useGT();
  const activeIndex = useStore(props.highlight, ({ key }) =>
    activeSearchResultIndex(props.resultKeys, key, !props.isSearching),
  );
  const resultsVisible = props.resultKeys.length > 0;
  return (
    <SidebarInput
      ref={inputRef}
      nativeInput
      type="search"
      dir={textDirection(props.query) ?? "auto"}
      value={props.query}
      onChange={(event) => props.onQueryChange(event.currentTarget.value)}
      onFocus={props.onFocus}
      onKeyDown={props.onKeyDown}
      placeholder={gt({ context: "search field placeholder" })`Search`}
      aria-label={gt`Search threads`}
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={resultsVisible}
      aria-controls={resultsVisible ? "sidebar-thread-search-results" : undefined}
      aria-activedescendant={
        resultsVisible && activeIndex >= 0 ? searchResultElementId(activeIndex) : undefined
      }
      className="min-w-0 flex-1"
    />
  );
}
