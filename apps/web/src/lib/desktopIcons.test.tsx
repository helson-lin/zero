// oxlint-disable-next-line eslint/no-restricted-imports -- Verifies desktop icon classes match the lucide-react exports they replace.
import * as lucide from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import * as desktopIcons from "./desktopIcons";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  CheckIcon,
  FoldVerticalIcon,
  HomeIcon,
  MoreHorizontalIcon,
  MoveUpRightIcon,
  SquareArrowOutUpRightIcon,
  StopIcon,
  UnfoldVerticalIcon,
  XCircleIcon,
} from "./desktopIcons";

function parseTagAttrs(tagMarkup: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const match of tagMarkup.matchAll(/([a-zA-Z0-9:-]+)="([^"]*)"/g)) {
    attrs[match[1]!] = match[2]!;
  }
  return attrs;
}

function parseSvgElements(svgMarkup: string) {
  const tags = [...svgMarkup.matchAll(/<([a-zA-Z0-9]+)([^>]*)>/g)];
  const [root, ...children] = tags;
  return {
    root: root ? parseTagAttrs(root[2]!) : {},
    children: children.map((match) => ({
      tag: match[1]!,
      attrs: parseTagAttrs(match[2]!),
    })),
  };
}

describe("desktopIcons", () => {
  it("keeps stroke attributes on root svg so Tailwind stroke-* and theme CSS inherit", () => {
    const html = renderToStaticMarkup(<CheckIcon className="stroke-primary-foreground" />);
    const parsed = parseSvgElements(html);

    expect(parsed.root["stroke"]).toBe("currentColor");
    expect(parsed.root["stroke-width"]).toBe("2");
    expect(parsed.root["stroke-linecap"]).toBe("round");
    expect(parsed.root["stroke-linejoin"]).toBe("round");
    expect(parsed.root["fill"]).toBe("none");
    expect(parsed.root["class"]).toContain("lucide lucide-check stroke-primary-foreground");
    expect(parsed.children.length).toBeGreaterThan(0);

    for (const child of parsed.children) {
      expect(child.attrs["stroke"]).toBeUndefined();
      expect(child.attrs["stroke-width"]).toBeUndefined();
      expect(child.attrs["stroke-linecap"]).toBeUndefined();
      expect(child.attrs["stroke-linejoin"]).toBeUndefined();
    }

    const customStroke = parseSvgElements(
      renderToStaticMarkup(<CheckIcon size={16} strokeWidth={2.6} />),
    );
    expect(customStroke.root["width"]).toBe("16");
    expect(customStroke.root["height"]).toBe("16");
    expect(customStroke.root["stroke-width"]).toBe("2.6");

    const absoluteStroke = parseSvgElements(
      renderToStaticMarkup(<CheckIcon size={12} strokeWidth={2} absoluteStrokeWidth />),
    );
    expect(absoluteStroke.root["stroke-width"]).toBe("4");

    const filledRoot = parseSvgElements(
      renderToStaticMarkup(<StopIcon size={16} fill="currentColor" />),
    );
    expect(filledRoot.root["fill"]).toBe("currentColor");
    expect(filledRoot.root["class"]).toContain("lucide lucide-stop");
  });

  it("keeps fill-only expanded-outline paths unstroked", () => {
    for (const Icon of [
      SquareArrowOutUpRightIcon,
      MoveUpRightIcon,
      FoldVerticalIcon,
      UnfoldVerticalIcon,
    ]) {
      const parsed = parseSvgElements(renderToStaticMarkup(<Icon />));
      const fillOnlyChildren = parsed.children.filter(
        (child) => child.attrs["fill"] === "currentColor",
      );
      const strokedChildren = parsed.children.filter((child) => child.attrs["fill"] === undefined);

      expect(fillOnlyChildren.length).toBeGreaterThan(0);
      expect(strokedChildren.length).toBeGreaterThan(0);

      for (const child of fillOnlyChildren) {
        expect(child.attrs["stroke"]).toBe("none");
        expect(child.attrs["stroke-width"]).toBeUndefined();
      }
      for (const child of strokedChildren) {
        expect(child.attrs["stroke"]).toBeUndefined();
        expect(child.attrs["stroke-width"]).toBeUndefined();
      }
    }

    const colored = parseSvgElements(
      renderToStaticMarkup(<SquareArrowOutUpRightIcon color="var(--primary)" />),
    );
    expect(colored.root["stroke"]).toBe("var(--primary)");
    const fillChild = colored.children.find((child) => child.attrs["stroke"] === "none");
    expect(fillChild?.attrs["fill"]).toBe("var(--primary)");
  });

  it("matches lucide aria-hidden semantics", () => {
    expect(parseSvgElements(renderToStaticMarkup(<CheckIcon />)).root["aria-hidden"]).toBe("true");
    expect(
      parseSvgElements(renderToStaticMarkup(<CheckIcon aria-label="Done" />)).root["aria-hidden"],
    ).toBeUndefined();
    expect(
      parseSvgElements(renderToStaticMarkup(<CheckIcon aria-labelledby="id" />)).root[
        "aria-hidden"
      ],
    ).toBeUndefined();
    expect(
      parseSvgElements(renderToStaticMarkup(<CheckIcon role="status" />)).root["aria-hidden"],
    ).toBeUndefined();
    expect(
      parseSvgElements(
        renderToStaticMarkup(
          <CheckIcon>
            <title>Done</title>
          </CheckIcon>,
        ),
      ).root["aria-hidden"],
    ).toBeUndefined();
    expect(
      parseSvgElements(renderToStaticMarkup(<CheckIcon aria-hidden={false} />)).root["aria-hidden"],
    ).toBe("false");
  });

  it("emits canonical lucide-* classes matching lucide-react", () => {
    expect(parseSvgElements(renderToStaticMarkup(<AlertTriangleIcon />)).root["class"]).toBe(
      "lucide lucide-triangle-alert",
    );
    expect(parseSvgElements(renderToStaticMarkup(<CheckCircle2Icon />)).root["class"]).toBe(
      "lucide lucide-circle-check",
    );
    expect(parseSvgElements(renderToStaticMarkup(<HomeIcon />)).root["class"]).toBe(
      "lucide lucide-house",
    );
    expect(parseSvgElements(renderToStaticMarkup(<MoreHorizontalIcon />)).root["class"]).toBe(
      "lucide lucide-ellipsis",
    );
    expect(parseSvgElements(renderToStaticMarkup(<XCircleIcon />)).root["class"]).toBe(
      "lucide lucide-circle-x",
    );

    const lucideMap = lucide as unknown as Record<string, desktopIcons.AppIcon>;
    let matchedCount = 0;
    for (const [name, DesktopIcon] of Object.entries(desktopIcons)) {
      const LucideIcon = lucideMap[name];
      if (!LucideIcon) continue;
      matchedCount += 1;
      const desktopClasses = (
        parseSvgElements(renderToStaticMarkup(<DesktopIcon />)).root["class"] ?? ""
      )
        .split(" ")
        .filter((token) => token !== "lucide");
      const lucideClasses = new Set(
        (parseSvgElements(renderToStaticMarkup(<LucideIcon />)).root["class"] ?? "").split(" "),
      );
      expect(desktopClasses, `${name} class mismatch`).toHaveLength(1);
      expect(lucideClasses.has(desktopClasses[0]!), `${name}: ${desktopClasses[0]}`).toBe(true);
    }
    expect(matchedCount).toBeGreaterThan(250);
  });
});
