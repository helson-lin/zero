import type * as DesktopIconsModule from "./desktopIcons";

export type DesktopIcons = typeof DesktopIconsModule;

let registeredDesktopIcons: DesktopIcons | undefined;

export function registerDesktopIcons(icons: DesktopIcons): void {
  registeredDesktopIcons = icons;
}

export function getDesktopIcons(): DesktopIcons | undefined {
  return registeredDesktopIcons;
}
