import { page, userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import "~/index.css";

import { act, render, stubGlobal } from "../../test/render";
import {
  SidebarFooter,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "./ui/sidebar";
import { __setClientSettingsForTests } from "../hooks/useSettings";

vi.mock(import("../state/server"), async (original) => {
  const actual = await original();
  const { Atom } = await import("effect/reactivity");
  const { compileResolvedKeybindingsConfig } = await import("@t3tools/shared/keybindings");
  const keybindings = compileResolvedKeybindingsConfig([
    { key: "mod+b", command: "sidebar.toggle", when: "!terminalFocus" },
  ]);
  return { ...actual, primaryServerKeybindingsAtom: Atom.make(keybindings) };
});
// The thread list needs live environments; the shortcut lives in the shell around it.
vi.mock(import("./Sidebar"), () => ({ default: (() => null) as never }));

import { AppSidebarLayout } from "./AppSidebarLayout";

describe("sidebar toggle shortcut", () => {
  it("leaves the key to a focused terminal when its rule excludes terminalFocus", async () => {
    await page.viewport(1280, 800);
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
    await using screen = await render(
      <AppSidebarLayout>
        <div data-terminal-owner="drawer">
          <textarea aria-label="Terminal input" />
        </div>
        <button type="button">Outside</button>
      </AppSidebarLayout>,
    );
    const wrapper = screen.container.querySelector('[data-slot="sidebar-wrapper"]')!;

    await userEvent.click(screen.getByRole("textbox", { name: "Terminal input" }));
    await userEvent.keyboard("{Control>}b{/Control}");
    expect(wrapper.getAttribute("data-sidebar-state")).toBe("expanded");

    await userEvent.click(screen.getByRole("button", { name: "Outside" }));
    await userEvent.keyboard("{Control>}b{/Control}");
    await vi.waitFor(() => expect(wrapper.getAttribute("data-sidebar-state")).toBe("collapsed"));
  });

  it("aligns the sidebar toggle icon with the sidebar icon column on Linux", async () => {
    await page.viewport(1280, 800);
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
    document.documentElement.classList.add("wco");
    const previousFontSize = document.documentElement.style.fontSize;
    try {
      await using screen = await render(
        <AppSidebarLayout>
          <div className="fixed bottom-0 left-0 w-64">
            <SidebarFooter>
              <SidebarMenu className="flex-row items-center">
                <SidebarMenuItem>
                  <SidebarMenuButton aria-label="Settings" size="icon">
                    <svg className="size-4" data-testid="footer-icon" />
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarFooter>
          </div>
        </AppSidebarLayout>,
      );

      const triggerIcon = screen.container.querySelector<SVGElement>(
        '[data-sidebar="trigger"] svg',
      )!;
      const footerIcon = screen.container.querySelector<SVGElement>('[data-testid="footer-icon"]')!;

      for (const fontSize of [16, 18]) {
        document.documentElement.style.fontSize = `${fontSize}px`;
        await vi.waitFor(() => {
          const triggerRect = triggerIcon.getBoundingClientRect();
          const footerRect = footerIcon.getBoundingClientRect();
          expect(triggerRect.left + triggerRect.width / 2).toBeCloseTo(
            footerRect.left + footerRect.width / 2,
            1,
          );
        });
      }

      document.documentElement.style.fontSize = "16px";
      await page.viewport(375, 800);
      await vi.waitFor(() => {
        const mobileTriggerRect = triggerIcon.getBoundingClientRect();
        const mobileFooterRect = footerIcon.getBoundingClientRect();
        expect(mobileTriggerRect.left + mobileTriggerRect.width / 2).toBeCloseTo(
          mobileFooterRect.left + mobileFooterRect.width / 2,
          1,
        );
      });
    } finally {
      document.documentElement.classList.remove("wco");
      document.documentElement.style.fontSize = previousFontSize;
    }
  });

  it("keeps the inset canvas flush and aligns the header with the sidebar toggle under WCO", async () => {
    await page.viewport(1280, 800);
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Win32");
    localStorage.removeItem("chat_thread_sidebar_open");
    document.documentElement.classList.add("wco");
    const previousTopbarHeight = document.documentElement.style.getPropertyValue(
      "--workspace-window-topbar-height",
    );
    document.documentElement.style.setProperty("--workspace-window-topbar-height", "40px");
    try {
      await using screen = await render(
        <AppSidebarLayout>
          <SidebarInset>
            <header data-testid="header" className="h-[var(--workspace-topbar-height)]" />
          </SidebarInset>
        </AppSidebarLayout>,
      );

      const wrapper = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-wrapper"]')!;
      const inset = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')!;
      const header = screen.container.querySelector<HTMLElement>('[data-testid="header"]')!;
      const trigger = screen.container.querySelector<HTMLElement>('[data-sidebar="trigger"]')!;

      await vi.waitFor(() => {
        expect(wrapper.getAttribute("data-sidebar-state")).toBe("expanded");
        const style = getComputedStyle(inset);
        expect(style.marginTop).toBe("0px");
        expect(style.marginRight).toBe("0px");
        expect(style.marginBottom).toBe("0px");
        expect(style.marginLeft).toBe("0px");
        expect(style.borderTopLeftRadius).toBe("0px");
        expect(style.borderTopWidth).toBe("0px");
        expect(style.borderRightWidth).toBe("0px");
        expect(style.borderBottomWidth).toBe("0px");
        expect(style.borderLeftWidth).toBe("1px");
        expect(
          style.boxShadow === "none" ||
            style.boxShadow
              .split(/,(?![^(]*\))/)
              .every((layer) => layer.trim() === "rgba(0, 0, 0, 0) 0px 0px 0px 0px"),
        ).toBe(true);

        const insetRect = inset.getBoundingClientRect();
        const headerRect = header.getBoundingClientRect();
        const triggerRect = trigger.getBoundingClientRect();
        expect(headerRect.height).toBeCloseTo(40, 1);
        expect(triggerRect.top + triggerRect.height / 2).toBeCloseTo(
          headerRect.top + headerRect.height / 2,
          1,
        );
        expect(triggerRect.top).toBeGreaterThanOrEqual(insetRect.top);
        expect(triggerRect.bottom).toBeLessThanOrEqual(headerRect.bottom);
      });

      await userEvent.click(trigger);

      await vi.waitFor(() => {
        expect(wrapper.getAttribute("data-sidebar-state")).toBe("collapsed");
        const style = getComputedStyle(inset);
        expect(style.marginLeft).toBe("0px");
        expect(style.borderLeftWidth).toBe("0px");

        const insetRect = inset.getBoundingClientRect();
        const headerRect = header.getBoundingClientRect();
        const triggerRect = trigger.getBoundingClientRect();
        expect(triggerRect.top + triggerRect.height / 2).toBeCloseTo(
          headerRect.top + headerRect.height / 2,
          1,
        );
        expect(triggerRect.top).toBeGreaterThanOrEqual(insetRect.top);
        expect(triggerRect.bottom).toBeLessThanOrEqual(headerRect.bottom);
      });

      document.documentElement.classList.remove("wco");
      document.documentElement.style.removeProperty("--workspace-window-topbar-height");

      await vi.waitFor(() => {
        const style = getComputedStyle(inset);
        expect(style.marginTop).toBe("8px");
        expect(style.borderTopWidth).toBe("1px");
        expect(Number.parseFloat(style.borderTopLeftRadius)).toBeGreaterThan(0);
        expect(header.getBoundingClientRect().height).toBeCloseTo(34, 1);
      });
    } finally {
      document.documentElement.classList.remove("wco");
      localStorage.removeItem("chat_thread_sidebar_open");
      if (previousTopbarHeight) {
        document.documentElement.style.setProperty(
          "--workspace-window-topbar-height",
          previousTopbarHeight,
        );
      } else {
        document.documentElement.style.removeProperty("--workspace-window-topbar-height");
      }
    }
  });
});

// regression: #19079
it("disables macOS window dragging in native fullscreen and restores it on exit", async () => {
  using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
  let setFullscreen: (fullscreen: boolean) => void;
  using _bridge = stubGlobal("desktopBridge", {
    getWindowFullscreenState: () => true,
    onWindowFullscreenStateChange: (listener: (fullscreen: boolean) => void) => {
      setFullscreen = listener;
      return () => {};
    },
    onMenuAction: () => () => {},
  });
  await using screen = await render(
    <AppSidebarLayout>
      <header className="drag-region" />
    </AppSidebarLayout>,
  );
  const titlebar = screen.getByRole("banner").element();
  const region = () => getComputedStyle(titlebar).getPropertyValue("-webkit-app-region");
  expect(region()).not.toBe("drag");
  await act(() => setFullscreen(false));
  expect(region()).toBe("drag");
});
