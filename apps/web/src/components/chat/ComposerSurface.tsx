import type { ComponentProps } from "react";

import { cn } from "~/lib/utils";

function Shell({
  framed = false,
  className,
  ...props
}: ComponentProps<"div"> & { framed?: boolean }) {
  return (
    <div
      data-slot="composer-shell"
      data-framed={framed || undefined}
      className={cn(
        "@container/composer-surface group/composer-surface relative isolate mx-auto w-full max-w-(--chat-content-max-width)",
        "[--chat-composer-radius:1.125rem] [--chat-composer-input-radius:var(--chat-composer-radius)] [--chat-composer-tray-inner-radius:calc(var(--chat-composer-radius)-1px)] [--chat-composer-surface-radius:calc(var(--chat-composer-input-radius)-1px)] data-framed:[--chat-composer-radius:1.375rem] data-framed:[--chat-composer-input-radius:calc(var(--chat-composer-radius)-(--spacing(1.5))-1px)]",
        "[--chat-composer-drawer-inset:1.375rem] [--chat-composer-glass-surface:var(--card)] [--chat-composer-outline:rgb(0_0_0/6%)] [--chat-composer-contrast-outline:color-mix(in_srgb,var(--chat-composer-outline),var(--foreground)_var(--appearance-contrast-border-boost))]",
        "dark:[--chat-composer-glass-surface:var(--surface-raised)] dark:[--chat-composer-highlight:rgb(255_255_255/3%)] dark:[--chat-composer-outline:color-mix(in_srgb,var(--color-white)_5%,transparent)]",
        "[html[data-theme-id]_&]:[--chat-composer-glass-surface:var(--app-theme-surface-raised)] [html[data-theme-id]_&]:[--chat-composer-outline:color-mix(in_srgb,var(--app-theme-toolbar-border)_65%,transparent)]",
        "dark:[html[data-theme-id]:not([data-theme-id=t3-chat])_&]:[--chat-composer-highlight:color-mix(in_srgb,var(--app-theme-input)_12%,transparent)] dark:[html[data-theme-id]:not([data-theme-id=t3-chat])_&]:[--chat-composer-outline:color-mix(in_srgb,var(--app-theme-input)_16%,var(--background))]",
        "dark:[html[data-theme-id=t3-chat]_&]:[--chat-composer-highlight:color-mix(in_srgb,#432d48_12%,transparent)] dark:[html[data-theme-id=t3-chat]_&]:[--chat-composer-outline:#241e28]",
        "before:pointer-events-none before:absolute before:inset-0 before:z-0 before:rounded-(--chat-composer-radius) before:bg-(--chat-composer-glass-surface)/(--glass-opacity) before:backdrop-blur-(--glass-blur) before:backdrop-saturate-(--glass-saturation)",
        "not-supports-[((backdrop-filter:blur(1px))_or_(-webkit-backdrop-filter:blur(1px)))]:before:bg-(--chat-composer-glass-surface)",
        "not-data-framed:has-data-[composer-banner-surface=attached]:before:hidden",
        // Framed shells form an opaque sculpted tray (solid bg-background + subtle before tint) so scrolled messages never bleed through.
        "data-framed:rounded-(--chat-composer-radius) data-framed:border data-framed:border-border/85 data-framed:bg-background data-framed:p-1.5 data-framed:shadow-composer data-framed:inset-shadow-2xs data-framed:inset-shadow-white/90",
        "data-framed:before:rounded-(--chat-composer-tray-inner-radius) data-framed:before:bg-foreground/[0.055] data-framed:before:backdrop-blur-none data-framed:before:backdrop-saturate-100",
        "dark:data-framed:border-white/[0.08] dark:data-framed:bg-background dark:data-framed:shadow-composer-dark dark:data-framed:inset-shadow-2xs dark:data-framed:inset-shadow-white/[0.04] dark:data-framed:before:bg-black/22",
        className,
      )}
      {...props}
    />
  );
}

const outlineClasses =
  "after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:border after:border-(--chat-composer-contrast-outline) dark:after:inset-shadow-2xs dark:after:inset-shadow-(color:--chat-composer-highlight)";

function Host({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="composer-host"
      className={cn(
        "relative z-10 w-full rounded-(--chat-composer-input-radius) shadow-composer transition-[border-color,box-shadow] duration-200 after:z-1 dark:shadow-composer-dark",
        "group-[:not([data-framed])]/composer-surface:not-has-data-[composer-banner-surface=attached]:has-[[contenteditable=true]:focus]:ring-1 group-[:not([data-framed])]/composer-surface:not-has-data-[composer-banner-surface=attached]:has-[[contenteditable=true]:focus]:ring-inset group-[:not([data-framed])]/composer-surface:not-has-data-[composer-banner-surface=attached]:has-[[contenteditable=true]:focus]:ring-primary/25 dark:group-[:not([data-framed])]/composer-surface:not-has-data-[composer-banner-surface=attached]:has-[[contenteditable=true]:focus]:ring-primary/30",
        "group-data-framed/composer-surface:border group-data-framed/composer-surface:border-border/80 group-data-framed/composer-surface:bg-card group-data-framed/composer-surface:shadow-composer-card group-data-framed/composer-surface:hover:border-foreground/15",
        "dark:group-data-framed/composer-surface:border-white/[0.09] dark:group-data-framed/composer-surface:bg-card dark:group-data-framed/composer-surface:shadow-composer-card-dark dark:group-data-framed/composer-surface:hover:border-white/[0.15]",
        "group-data-framed/composer-surface:not-has-data-[composer-banner-surface=attached]:has-[[contenteditable=true]:focus]:border-primary/35 dark:group-data-framed/composer-surface:not-has-data-[composer-banner-surface=attached]:has-[[contenteditable=true]:focus]:border-primary/42 group-data-framed/composer-surface:not-has-data-[composer-banner-surface=attached]:has-[[contenteditable=true]:focus]:shadow-composer-card-focus dark:group-data-framed/composer-surface:not-has-data-[composer-banner-surface=attached]:has-[[contenteditable=true]:focus]:shadow-composer-card-focus-dark",
        outlineClasses,
        "group-data-framed/composer-surface:after:hidden",
        // When an attached banner sits above the composer, Host becomes a transparent layout wrapper so the banner isn't boxed inside a second card.
        "group-has-data-[composer-banner-surface=attached]/composer-surface:border-0 group-has-data-[composer-banner-surface=attached]/composer-surface:bg-transparent group-has-data-[composer-banner-surface=attached]/composer-surface:shadow-none group-has-data-[composer-banner-surface=attached]/composer-surface:inset-shadow-none group-has-data-[composer-banner-surface=attached]/composer-surface:before:hidden group-has-data-[composer-banner-surface=attached]/composer-surface:after:hidden",
        "dark:group-has-data-[composer-banner-surface=attached]/composer-surface:border-0 dark:group-has-data-[composer-banner-surface=attached]/composer-surface:bg-transparent dark:group-has-data-[composer-banner-surface=attached]/composer-surface:shadow-none dark:group-has-data-[composer-banner-surface=attached]/composer-surface:inset-shadow-none",
        className,
      )}
      {...props}
    />
  );
}

export function composerMainSurfaceClassName(className?: string) {
  return cn(
    "group relative z-10 rounded-(--chat-composer-input-radius) p-px transition-[border-color,box-shadow] duration-200 group-data-framed/composer-surface:p-0",
    outlineClasses,
    "after:z-20 after:hidden group-has-data-[composer-banner-surface=attached]/composer-surface:after:block group-data-framed/composer-surface:after:hidden",
    "group-has-data-[composer-banner-surface=attached]/composer-surface:bg-(--chat-composer-glass-surface)/(--glass-opacity) group-has-data-[composer-banner-surface=attached]/composer-surface:backdrop-blur-(--glass-blur) group-has-data-[composer-banner-surface=attached]/composer-surface:backdrop-saturate-(--glass-saturation)",
    "group-has-data-[composer-banner-surface=attached]/composer-surface:shadow-composer dark:group-has-data-[composer-banner-surface=attached]/composer-surface:shadow-composer-dark",
    "group-has-data-[composer-banner-surface=attached]/composer-surface:group-data-framed/composer-surface:border group-has-data-[composer-banner-surface=attached]/composer-surface:group-data-framed/composer-surface:border-border/80 group-has-data-[composer-banner-surface=attached]/composer-surface:group-data-framed/composer-surface:bg-card group-has-data-[composer-banner-surface=attached]/composer-surface:group-data-framed/composer-surface:shadow-composer-card",
    "dark:group-has-data-[composer-banner-surface=attached]/composer-surface:group-data-framed/composer-surface:border-white/[0.09] dark:group-has-data-[composer-banner-surface=attached]/composer-surface:group-data-framed/composer-surface:bg-card dark:group-has-data-[composer-banner-surface=attached]/composer-surface:group-data-framed/composer-surface:shadow-composer-card-dark",
    "group-[:not([data-framed])]/composer-surface:group-has-data-[composer-banner-surface=attached]/composer-surface:has-[[contenteditable=true]:focus]:ring-1 group-[:not([data-framed])]/composer-surface:group-has-data-[composer-banner-surface=attached]/composer-surface:has-[[contenteditable=true]:focus]:ring-inset group-[:not([data-framed])]/composer-surface:group-has-data-[composer-banner-surface=attached]/composer-surface:has-[[contenteditable=true]:focus]:ring-primary/25 dark:group-[:not([data-framed])]/composer-surface:group-has-data-[composer-banner-surface=attached]/composer-surface:has-[[contenteditable=true]:focus]:ring-primary/30",
    "group-has-data-[composer-banner-surface=attached]/composer-surface:group-data-framed/composer-surface:has-[[contenteditable=true]:focus]:border-primary/35 dark:group-has-data-[composer-banner-surface=attached]/composer-surface:group-data-framed/composer-surface:has-[[contenteditable=true]:focus]:border-primary/42 group-has-data-[composer-banner-surface=attached]/composer-surface:group-data-framed/composer-surface:has-[[contenteditable=true]:focus]:shadow-composer-card-focus dark:group-has-data-[composer-banner-surface=attached]/composer-surface:group-data-framed/composer-surface:has-[[contenteditable=true]:focus]:shadow-composer-card-focus-dark",
    "not-supports-[((backdrop-filter:blur(1px))_or_(-webkit-backdrop-filter:blur(1px)))]:group-has-data-[composer-banner-surface=attached]/composer-surface:bg-(--chat-composer-glass-surface)",
    "group-has-data-[composer-banner-surface=attached]/composer-surface:**:data-[chat-composer-mobile-collapsed=true]:min-h-[calc(1rem+1px)]",
    className,
  );
}

/** A top shelf inside the composer tray (environment, worktree, branch, permissions). */
function ContextStrip({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="composer-context-strip"
      className={cn(
        "group/composer-context relative z-10 flex w-full items-center gap-1.5 overflow-x-clip px-2.5 pt-0.5 pb-1.5 text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

export const ComposerSurface = { Shell, Host, ContextStrip };
