import type { BlockContent, DefinitionContent, List, ListItem, Nodes, Table } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

const parser = unified().use(remarkParse).use(remarkGfm);

function renderInline(node: Nodes): string {
  switch (node.type) {
    case "text":
    case "inlineCode":
      return node.value;
    case "emphasis":
    case "strong":
    case "delete":
      return node.children.map(renderInline).join("");
    case "link": {
      const label = node.children.map(renderInline).join("");
      if (label.length === 0) return node.url;
      if (label === node.url) return label;
      if (/^https?:\/\//i.test(node.url)) return `${label} (${node.url})`;
      return label;
    }
    case "image":
      return node.alt ?? "";
    case "break":
      return "\n";
    case "html":
      if (/^<br\s*\/?>$/i.test(node.value.trim())) return "\n";
      return node.value.replace(/<[^>]+>/g, "");
    default:
      if ("children" in node) return node.children.map(renderInline).join("");
      return "";
  }
}

function renderListItem(item: ListItem, prefix: string): string {
  const parts: string[] = [];
  for (let index = 0; index < item.children.length; index += 1) {
    const child = item.children[index]!;
    const rendered = renderBlock(child);
    if (rendered.length === 0) continue;
    if (parts.length > 0) {
      const previous = item.children[index - 1]!;
      const tight = item.spread !== true && (child.type === "list" || previous.type === "list");
      parts.push(tight ? "\n" : "\n\n");
    }
    parts.push(rendered);
  }
  const renderedBlocks = parts.join("");
  const lines = renderedBlocks.length > 0 ? renderedBlocks.split("\n") : [""];
  const [first = "", ...rest] = lines;
  const continuation = rest.map((line) => (line.length > 0 ? `  ${line}` : "")).join("\n");
  return continuation.length > 0 ? `${prefix}${first}\n${continuation}` : `${prefix}${first}`;
}

function renderList(list: List): string {
  const start = list.start ?? 1;
  return list.children
    .map((item, index) => {
      const bullet = list.ordered ? `${start + index}. ` : "- ";
      const taskPrefix = typeof item.checked === "boolean" ? (item.checked ? "[x] " : "[ ] ") : "";
      return renderListItem(item, `${bullet}${taskPrefix}`);
    })
    .join("\n");
}

function renderTable(table: Table): string {
  return table.children
    .map((row) =>
      row.children.map((cell) => cell.children.map(renderInline).join("").trim()).join(" | "),
    )
    .join("\n");
}

function renderBlock(node: BlockContent | DefinitionContent): string {
  switch (node.type) {
    case "heading":
    case "paragraph":
      return node.children.map(renderInline).join("");
    case "code":
      return node.value.replace(/\n+$/, "");
    case "thematicBreak":
      return "---";
    case "blockquote": {
      const inner = renderBlocks(node.children);
      if (inner.length === 0) return "";
      return inner
        .split("\n")
        .map((line) => (line.length > 0 ? `> ${line}` : ">"))
        .join("\n");
    }
    case "list":
      return renderList(node);
    case "table":
      return renderTable(node);
    case "html":
      if (/^<br\s*\/?>$/i.test(node.value.trim())) return "\n";
      return node.value.replace(/<[^>]+>/g, "");
    case "definition":
    case "footnoteDefinition":
      return "";
    default:
      return "";
  }
}

function renderBlocks(nodes: ReadonlyArray<BlockContent | DefinitionContent>): string {
  return nodes
    .map(renderBlock)
    .filter((block) => block.length > 0)
    .join("\n\n");
}

export function markdownToPlainText(markdown: string): string {
  if (markdown.trim().length === 0) return "";
  const tree = parser.parse(markdown);
  const rendered = renderBlocks(tree.children as ReadonlyArray<BlockContent | DefinitionContent>);
  return rendered.replace(/\n{3,}/g, "\n\n").trim();
}
