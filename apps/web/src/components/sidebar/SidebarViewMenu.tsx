import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { RotateCcwIcon, SlidersHorizontalIcon } from "~/lib/appIcons";

import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemDetail,
  MenuItemLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarMenuButton } from "../ui/sidebar";

export const SIDEBAR_ROW_DENSITY_STORAGE_KEY = "t3code:sidebar-row-density";
export const SidebarRowDensitySchema = Schema.Literals(["auto", "compact", "card"]);
export type SidebarRowDensity = typeof SidebarRowDensitySchema.Type;

export interface SidebarViewMenuProps {
  readonly rowDensity: SidebarRowDensity;
  readonly onRowDensityChange: (density: SidebarRowDensity) => void;
  readonly attentionOnly: boolean;
  readonly attentionCount: number;
  readonly onAttentionOnlyChange: (enabled: boolean) => void;
  readonly groupByProject: boolean;
  readonly onGroupByProjectChange: (enabled: boolean) => void;
  readonly workingShelfEnabled: boolean;
  readonly onWorkingShelfChange: (enabled: boolean) => void;
  readonly hasCustomization: boolean;
  readonly onResetView: () => void;
}

export function SidebarViewMenu({
  rowDensity,
  onRowDensityChange,
  attentionOnly,
  attentionCount,
  onAttentionOnlyChange,
  groupByProject,
  onGroupByProjectChange,
  workingShelfEnabled,
  onWorkingShelfChange,
  hasCustomization,
  onResetView,
}: SidebarViewMenuProps) {
  const gt = useGT();
  const triggerLabel = gt`Sidebar view`;

  return (
    <Menu>
      <SharedTooltipTrigger
        side="right"
        label={triggerLabel}
        render={
          <MenuTrigger
            render={
              <SidebarMenuButton
                size="icon"
                className="relative"
                type="button"
                aria-label={triggerLabel}
              />
            }
          />
        }
      >
        <SlidersHorizontalIcon aria-hidden />
        {hasCustomization ? (
          <span
            aria-hidden
            data-sidebar-view-active-dot=""
            className="pointer-events-none absolute top-1 right-1 size-1.5 rounded-full bg-primary ring-2 ring-sidebar"
          />
        ) : null}
      </SharedTooltipTrigger>
      <MenuPopup align="end">
        <MenuGroup>
          <MenuGroupLabel>
            <T>Filter</T>
          </MenuGroupLabel>
          <MenuCheckboxItem
            checked={attentionOnly}
            onCheckedChange={(checked) => onAttentionOnlyChange(Boolean(checked))}
          >
            <span className="flex min-w-0 items-center justify-between gap-2">
              <span>
                <T context="sidebar filter for threads requiring user action">Needs you</T>
              </span>
              {attentionCount > 0 ? <MenuItemDetail>{attentionCount}</MenuItemDetail> : null}
            </span>
          </MenuCheckboxItem>
        </MenuGroup>
        {!groupByProject ? (
          <>
            <MenuSeparator />
            <MenuGroup>
              <MenuGroupLabel>
                <T>Row density</T>
              </MenuGroupLabel>
              <MenuRadioGroup
                value={rowDensity}
                onValueChange={(value) => {
                  if (value === "auto" || value === "compact" || value === "card") {
                    onRowDensityChange(value);
                  }
                }}
              >
                <MenuRadioItem value="auto" closeOnClick>
                  <T>Auto</T>
                </MenuRadioItem>
                <MenuRadioItem value="compact" closeOnClick>
                  <T>Compact</T>
                </MenuRadioItem>
                <MenuRadioItem value="card" closeOnClick>
                  <T>Detailed</T>
                </MenuRadioItem>
              </MenuRadioGroup>
            </MenuGroup>
          </>
        ) : null}
        <MenuSeparator />
        <MenuGroup>
          <MenuGroupLabel>
            <T>Layout</T>
          </MenuGroupLabel>
          <MenuCheckboxItem
            checked={groupByProject}
            onCheckedChange={(checked) => onGroupByProjectChange(Boolean(checked))}
          >
            <T>Group by project</T>
          </MenuCheckboxItem>
          {!groupByProject ? (
            <MenuCheckboxItem
              checked={workingShelfEnabled}
              onCheckedChange={(checked) => onWorkingShelfChange(Boolean(checked))}
            >
              <T>Group working threads</T>
            </MenuCheckboxItem>
          ) : null}
        </MenuGroup>
        {hasCustomization ? (
          <>
            <MenuSeparator />
            <MenuItem onClick={onResetView}>
              <RotateCcwIcon aria-hidden />
              <MenuItemLabel>
                <T>Reset to default</T>
              </MenuItemLabel>
            </MenuItem>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}
