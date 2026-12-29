import type { ComponentProps } from "react";

import { cn } from "../../lib/utils";

export const SETTINGS_ROW_DIVIDERS =
  "*:not-first:border-t *:not-first:border-dashed *:not-first:border-border/80 [&>[data-slot=settings-row]]:rounded-none";

export function SettingsGroup({
  variant = "grouped",
  divided = true,
  className,
  ...props
}: ComponentProps<"div"> & {
  variant?: "grouped" | "plain";
  divided?: boolean;
}) {
  return (
    <div
      data-slot="settings-group"
      data-variant={variant}
      {...props}
      className={cn(
        "relative overflow-visible text-foreground",
        variant === "grouped"
          ? "rounded-xl border border-border/70 bg-background shadow-xs dark:border-border dark:bg-card/60 dark:shadow-none"
          : "space-y-1",
        variant === "grouped" && divided && SETTINGS_ROW_DIVIDERS,
        className,
      )}
    />
  );
}
