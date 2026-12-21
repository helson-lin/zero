import { describe, expect, it } from "vite-plus/test";

import { markdownToPlainText } from "./markdownPlainText.ts";

describe("markdownToPlainText", () => {
  it("returns an empty string for empty or whitespace input", () => {
    expect(markdownToPlainText("")).toBe("");
    expect(markdownToPlainText("   \n\t  ")).toBe("");
  });

  it("unwraps headings, emphasis, strong, strikethrough, and inline code", () => {
    const input = ["# Heading", "", "This is **bold**, *italic*, ~~struck~~, and `code`."].join(
      "\n",
    );

    expect(markdownToPlainText(input)).toBe("Heading\n\nThis is bold, italic, struck, and code.");
  });

  it("keeps fenced code block contents without fences", () => {
    const input = "Example:\n\n```ts\nconst x = 1;\nconsole.log(x);\n```\n";

    expect(markdownToPlainText(input)).toBe("Example:\n\nconst x = 1;\nconsole.log(x);");
  });

  it("formats ordered, unordered, nested, and task lists", () => {
    const input = [
      "- one",
      "  - nested a",
      "  - nested b",
      "- [x] done",
      "- [ ] todo",
      "",
      "3. third",
      "4. fourth",
    ].join("\n");

    expect(markdownToPlainText(input)).toBe(
      [
        "- one",
        "  - nested a",
        "  - nested b",
        "- [x] done",
        "- [ ] todo",
        "",
        "3. third",
        "4. fourth",
      ].join("\n"),
    );
  });

  it("formats http links with URL, unwraps file/relative links, and avoids duplicating identical URLs", () => {
    const input = [
      "Visit [Docs](https://example.com/docs),",
      "[https://example.com](https://example.com),",
      "[file](file:///tmp/a.ts),",
      "and [notes](./notes.md).",
    ].join(" ");

    expect(markdownToPlainText(input)).toBe(
      "Visit Docs (https://example.com/docs), https://example.com, file, and notes.",
    );
  });

  it("extracts image alt text, blockquotes, thematic breaks, and tables", () => {
    const input = [
      "![Architecture diagram](https://example.com/diagram.png)",
      "",
      "> Quoted line one",
      ">",
      "> Quoted line two",
      "",
      "---",
      "",
      "| Name | Role |",
      "| --- | --- |",
      "| Alice | Dev |",
      "| Bob | QA |",
    ].join("\n");

    expect(markdownToPlainText(input)).toBe(
      [
        "Architecture diagram",
        "",
        "> Quoted line one",
        ">",
        "> Quoted line two",
        "",
        "---",
        "",
        "Name | Role",
        "Alice | Dev",
        "Bob | QA",
      ].join("\n"),
    );
  });

  it("handles br and strips inline html tags", () => {
    const input = "Line one<br/>Line two <span>tag</span>";
    expect(markdownToPlainText(input)).toBe("Line one\nLine two tag");
  });
});
