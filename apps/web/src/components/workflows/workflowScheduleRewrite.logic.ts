export type WorkflowEditableSchedule =
  | { readonly type: "interval"; readonly everyMs: number }
  | {
      readonly type: "fixed_time";
      readonly timeOfDay: string;
      readonly weekdays?: ReadonlyArray<number> | undefined;
    };

export type WorkflowScheduleRewriteFailureReason =
  | "not_found"
  | "multiple_triggers"
  | "non_schedule_trigger"
  | "complex_triggers";

export type WorkflowScheduleRewritePlan =
  | {
      readonly editable: true;
      readonly apply: (triggerExpression: string | null) => string;
    }
  | {
      readonly editable: false;
      readonly reason: WorkflowScheduleRewriteFailureReason;
    };

interface Token {
  readonly kind:
    | "ident"
    | "number"
    | "string"
    | "template"
    | "regex"
    | "punct"
    | "tplStart"
    | "tplMid"
    | "tplEnd";
  readonly raw: string;
  readonly value?: string;
  readonly start: number;
  readonly end: number;
}

const REGEX_PRECEDING_KEYWORDS = new Set([
  "return",
  "throw",
  "case",
  "default",
  "typeof",
  "void",
  "delete",
  "in",
  "instanceof",
  "new",
  "await",
  "yield",
  "else",
  "do",
  "of",
]);

const REGEX_PRECEDING_PUNCT = new Set([
  "(",
  "[",
  "{",
  ",",
  ";",
  ":",
  "?",
  "=",
  "!",
  "&",
  "|",
  "^",
  "~",
  "+",
  "-",
  "*",
  "%",
  "/",
  "<",
  ">",
  "=>",
]);

function isRegexAllowed(prev: Token | undefined): boolean {
  if (prev === undefined) return true;
  if (prev.kind === "tplStart" || prev.kind === "tplMid") return true;
  if (prev.kind === "ident") return REGEX_PRECEDING_KEYWORDS.has(prev.raw);
  if (prev.kind === "punct") return REGEX_PRECEDING_PUNCT.has(prev.raw);
  return false;
}

function decodeQuotedString(rawInner: string): string {
  let out = "";
  for (let i = 0; i < rawInner.length; i += 1) {
    const ch = rawInner[i]!;
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    i += 1;
    if (i >= rawInner.length) break;
    const esc = rawInner[i]!;
    switch (esc) {
      case "n":
        out += "\n";
        break;
      case "r":
        out += "\r";
        break;
      case "t":
        out += "\t";
        break;
      case "b":
        out += "\b";
        break;
      case "f":
        out += "\f";
        break;
      case "v":
        out += "\v";
        break;
      case "0":
        out += "\0";
        break;
      case "\n":
        break;
      case "\r":
        if (rawInner[i + 1] === "\n") i += 1;
        break;
      case "x": {
        const hex = rawInner.slice(i + 1, i + 3);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          out += String.fromCharCode(Number.parseInt(hex, 16));
          i += 2;
        } else {
          out += esc;
        }
        break;
      }
      case "u": {
        if (rawInner[i + 1] === "{") {
          const close = rawInner.indexOf("}", i + 2);
          if (close !== -1) {
            const hex = rawInner.slice(i + 2, close);
            const code = Number.parseInt(hex, 16);
            if (/^[0-9a-fA-F]+$/.test(hex) && code <= 0x10ffff) {
              out += String.fromCodePoint(code);
              i = close;
              break;
            }
          }
        }
        const hex = rawInner.slice(i + 1, i + 5);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          out += String.fromCharCode(Number.parseInt(hex, 16));
          i += 4;
        } else {
          out += esc;
        }
        break;
      }
      default:
        out += esc;
    }
  }
  return out;
}

const IDENT_START = /[$_\p{ID_Start}]/u;
const IDENT_CONT = /[$_\u200C\u200D\p{ID_Continue}]/u;

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const templateBraceDepths: number[] = [];
  let braceDepth = 0;
  let i = 0;

  const scanTemplateSegment = (start: number, isHead: boolean) => {
    let cursor = start;
    while (cursor < source.length) {
      const ch = source[cursor]!;
      if (ch === "\\") {
        cursor += 2;
        continue;
      }
      if (ch === "`") {
        const end = cursor + 1;
        const innerStart = start;
        const raw = source.slice(start - 1, end);
        if (isHead) {
          tokens.push({
            kind: "template",
            raw,
            value: decodeQuotedString(source.slice(innerStart, cursor)),
            start: start - 1,
            end,
          });
        } else {
          tokens.push({
            kind: "tplEnd",
            raw,
            start: start - 1,
            end,
          });
        }
        i = end;
        return;
      }
      if (ch === "$" && source[cursor + 1] === "{") {
        const end = cursor + 2;
        tokens.push({
          kind: isHead ? "tplStart" : "tplMid",
          raw: source.slice(start - 1, end),
          start: start - 1,
          end,
        });
        braceDepth += 1;
        templateBraceDepths.push(braceDepth);
        i = end;
        return;
      }
      cursor += 1;
    }
    i = source.length;
  };

  while (i < source.length) {
    const ch = source[i]!;
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === "/" && source[i + 1] === "/") {
      const nl = source.indexOf("\n", i + 2);
      i = nl === -1 ? source.length : nl + 1;
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      const close = source.indexOf("*/", i + 2);
      i = close === -1 ? source.length : close + 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const start = i;
      i += 1;
      while (i < source.length) {
        const c = source[i]!;
        if (c === "\\") {
          i += 2;
          continue;
        }
        if (c === ch) {
          i += 1;
          break;
        }
        i += 1;
      }
      const raw = source.slice(start, i);
      const inner = raw.endsWith(ch) && raw.length >= 2 ? raw.slice(1, -1) : raw.slice(1);
      tokens.push({ kind: "string", raw, value: decodeQuotedString(inner), start, end: i });
      continue;
    }
    if (ch === "`") {
      scanTemplateSegment(i + 1, true);
      continue;
    }
    if (ch === "/" && isRegexAllowed(tokens.at(-1))) {
      const start = i;
      i += 1;
      let inClass = false;
      while (i < source.length) {
        const c = source[i]!;
        if (c === "\\") {
          i += 2;
          continue;
        }
        if (c === "[") inClass = true;
        else if (c === "]" && inClass) inClass = false;
        else if (c === "/" && !inClass) {
          i += 1;
          while (i < source.length && /[A-Za-z]/.test(source[i]!)) i += 1;
          break;
        } else if (c === "\n" || c === "\r") {
          break;
        }
        i += 1;
      }
      tokens.push({ kind: "regex", raw: source.slice(start, i), start, end: i });
      continue;
    }
    if (ch === "}" && templateBraceDepths.at(-1) === braceDepth) {
      braceDepth -= 1;
      templateBraceDepths.pop();
      scanTemplateSegment(i + 1, false);
      continue;
    }
    if (ch === "{") {
      braceDepth += 1;
      tokens.push({ kind: "punct", raw: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }
    if (ch === "}") {
      braceDepth = Math.max(0, braceDepth - 1);
      tokens.push({ kind: "punct", raw: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }
    if (source.startsWith("...", i)) {
      tokens.push({ kind: "punct", raw: "...", start: i, end: i + 3 });
      i += 3;
      continue;
    }
    if (source.startsWith("=>", i)) {
      tokens.push({ kind: "punct", raw: "=>", start: i, end: i + 2 });
      i += 2;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(source[i + 1] ?? ""))) {
      const start = i;
      if (ch === "0" && /[xXbBoO]/.test(source[i + 1] ?? "")) {
        i += 2;
        while (i < source.length && /[0-9a-fA-F_]/.test(source[i]!)) i += 1;
      } else {
        while (i < source.length && /[0-9._]/.test(source[i]!)) i += 1;
        if (source[i] === "e" || source[i] === "E") {
          i += 1;
          if (source[i] === "+" || source[i] === "-") i += 1;
          while (i < source.length && /[0-9_]/.test(source[i]!)) i += 1;
        }
      }
      if (source[i] === "n") i += 1;
      tokens.push({ kind: "number", raw: source.slice(start, i), start, end: i });
      continue;
    }
    if (IDENT_START.test(ch)) {
      const start = i;
      i += 1;
      while (i < source.length && IDENT_CONT.test(source[i]!)) i += 1;
      tokens.push({ kind: "ident", raw: source.slice(start, i), start, end: i });
      continue;
    }
    tokens.push({ kind: "punct", raw: ch, start: i, end: i + 1 });
    i += 1;
  }
  return tokens;
}

const PAIRS: Readonly<Record<string, string>> = {
  "(": ")",
  "{": "}",
  "[": "]",
};

function findMatchingClose(tokens: ReadonlyArray<Token>, openIndex: number): number {
  const open = tokens[openIndex];
  if (open === undefined || open.kind !== "punct") return -1;
  const closeRaw = PAIRS[open.raw];
  if (closeRaw === undefined) return -1;
  let depth = 0;
  for (let i = openIndex; i < tokens.length; i += 1) {
    const tok = tokens[i]!;
    if (tok.kind === "punct" && tok.raw === open.raw) depth += 1;
    else if (tok.kind === "punct" && tok.raw === closeRaw) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Splits `tokens[start..end]` by top-level commas, omitting a trailing empty slice. */
function splitTopLevelCommas(
  tokens: ReadonlyArray<Token>,
  start: number,
  end: number,
): Array<ReadonlyArray<Token>> {
  const parts: Array<ReadonlyArray<Token>> = [];
  let paren = 0;
  let brace = 0;
  let bracket = 0;
  let sliceStart = start;
  for (let i = start; i < end; i += 1) {
    const tok = tokens[i]!;
    if (tok.kind === "punct") {
      if (tok.raw === "(") paren += 1;
      else if (tok.raw === ")") paren -= 1;
      else if (tok.raw === "{") brace += 1;
      else if (tok.raw === "}") brace -= 1;
      else if (tok.raw === "[") bracket += 1;
      else if (tok.raw === "]") bracket -= 1;
      else if (tok.raw === "," && paren === 0 && brace === 0 && bracket === 0) {
        parts.push(tokens.slice(sliceStart, i));
        sliceStart = i + 1;
      }
    }
  }
  if (sliceStart < end) {
    parts.push(tokens.slice(sliceStart, end));
  }
  return parts;
}

function classifySingleTriggerElement(
  tokens: ReadonlyArray<Token>,
): "schedule" | "non_schedule" | "complex" {
  if (tokens.length === 0) return "complex";
  const last = tokens.at(-1)!;
  if (last.kind !== "punct" || last.raw !== ")") return "complex";
  // Walk back to the opening '(' of the trailing call and verify nothing precedes the callee dot chain.
  let openParen = -1;
  let depth = 0;
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const tok = tokens[i]!;
    if (tok.kind === "punct" && tok.raw === ")") depth += 1;
    else if (tok.kind === "punct" && tok.raw === "(") {
      depth -= 1;
      if (depth === 0) {
        openParen = i;
        break;
      }
    }
  }
  if (openParen <= 0) return "complex";
  const calleeTokens = tokens.slice(0, openParen);
  if (
    !calleeTokens.every((tok, idx) =>
      idx % 2 === 0 ? tok.kind === "ident" : tok.kind === "punct" && tok.raw === ".",
    ) ||
    calleeTokens.length % 2 === 0
  ) {
    return "complex";
  }
  const callee = calleeTokens.map((tok) => tok.raw).join("");
  if (callee === "T3.daily" || callee === "daily" || callee === "T3.every" || callee === "every") {
    return "schedule";
  }
  if (
    callee === "T3.webhook" ||
    callee === "webhook" ||
    callee === "T3.issues.opened" ||
    callee === "issues.opened" ||
    callee === "T3.pullRequests.opened" ||
    callee === "pullRequests.opened"
  ) {
    return "non_schedule";
  }
  return "complex";
}

function parseProperty(tokens: ReadonlyArray<Token>): {
  readonly kind: "prop" | "spread" | "computed";
  readonly key?: string;
  readonly valueTokens?: ReadonlyArray<Token>;
} {
  const first = tokens[0];
  if (first === undefined) return { kind: "spread" };
  if (first.kind === "punct" && first.raw === "...") return { kind: "spread" };
  if (first.kind === "punct" && first.raw === "[") return { kind: "computed" };
  if (first.kind !== "ident" && first.kind !== "string") return { kind: "computed" };
  const key = first.kind === "string" ? (first.value ?? "") : first.raw;
  const second = tokens[1];
  if (second === undefined) {
    // Shorthand object property such as `{ payload }`
    return { kind: "prop", key, valueTokens: [] };
  }
  if (second.kind === "punct" && second.raw === ":") {
    return { kind: "prop", key, valueTokens: tokens.slice(2) };
  }
  // Method definition such as `foo() {}`
  return { kind: "computed" };
}

function lineIndentationAt(source: string, index: number): string {
  const lineStart = source.lastIndexOf("\n", Math.max(0, index - 1)) + 1;
  const linePrefix = source.slice(lineStart, index);
  const match = /^([ \t]*)/.exec(linePrefix);
  return match?.[1] ?? "";
}

function insertTriggersProperty(
  source: string,
  optionsOpen: Token,
  optionsClose: Token,
  lastBodyToken: Token,
  expr: string,
): string {
  const objectText = source.slice(optionsOpen.start, optionsClose.end);
  if (!objectText.includes("\n")) {
    const trailingComma = lastBodyToken.kind === "punct" && lastBodyToken.raw === ",";
    const insertion = trailingComma ? ` triggers: [${expr}],` : `, triggers: [${expr}]`;
    return source.slice(0, lastBodyToken.end) + insertion + source.slice(lastBodyToken.end);
  }
  const closeLineStart = source.lastIndexOf("\n", optionsClose.start) + 1;
  const closeIndent = lineIndentationAt(source, optionsClose.start);
  const bodySlice = source.slice(optionsOpen.end, optionsClose.start);
  const firstPropIndentMatch = /\n([ \t]+)\S/.exec(bodySlice);
  const propIndent = firstPropIndentMatch?.[1] ?? `${closeIndent}  `;
  const hasTrailingComma = lastBodyToken.kind === "punct" && lastBodyToken.raw === ",";
  const beforeCloseLine = source.slice(0, closeLineStart);
  const insertLine = `${propIndent}triggers: [${expr}],\n`;
  if (hasTrailingComma || closeLineStart <= optionsOpen.end) {
    return beforeCloseLine + insertLine + source.slice(closeLineStart);
  }
  // Place the comma right on the previous property token so trailing comments stay valid.
  return (
    source.slice(0, lastBodyToken.end) +
    "," +
    source.slice(lastBodyToken.end, closeLineStart) +
    insertLine +
    source.slice(closeLineStart)
  );
}

/**
 * Formats a schedule back into a canonical `T3.daily` / `T3.every` trigger call.
 * Always qualifies with `T3.` because `T3` is guaranteed global even when only
 * `{ workflow }` was destructured from `T3`.
 */
export function formatTriggerExpression(schedule: WorkflowEditableSchedule | null): string | null {
  if (schedule === null) return null;
  if (schedule.type === "interval") {
    const totalMinutes = Math.max(1, Math.round(schedule.everyMs / 60_000));
    if (totalMinutes >= 60 && totalMinutes % 60 === 0) {
      const hours = totalMinutes / 60;
      return `T3.every(${JSON.stringify(`${hours} ${hours === 1 ? "hour" : "hours"}`)})`;
    }
    return `T3.every(${JSON.stringify(`${totalMinutes} ${totalMinutes === 1 ? "minute" : "minutes"}`)})`;
  }
  const weekdays = [...new Set(schedule.weekdays ?? [])]
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    .toSorted((a, b) => a - b);
  if (weekdays.length === 0 || weekdays.length === 7) {
    return `T3.daily(${JSON.stringify(schedule.timeOfDay)})`;
  }
  return `T3.daily(${JSON.stringify(schedule.timeOfDay)}, { weekdays: [${weekdays.join(", ")}] })`;
}

/**
 * Locates a literal `T3.workflow(...)` or `workflow(...)` declaration matching
 * `workflow.name` and `workflow.version` and produces a safe source rewrite plan
 * for editing its schedule trigger.
 */
export function locateWorkflowScheduleRewrite(
  source: string,
  workflow: { readonly name: string; readonly version: number },
): WorkflowScheduleRewritePlan {
  const tokens = tokenize(source);
  let braceDepth = 0;
  let parenDepth = 0;
  let fallbackFailure: WorkflowScheduleRewriteFailureReason = "not_found";

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]!;
    if (tok.kind === "punct") {
      if (tok.raw === "{") braceDepth += 1;
      else if (tok.raw === "}") braceDepth = Math.max(0, braceDepth - 1);
      else if (tok.raw === "(") parenDepth += 1;
      else if (tok.raw === ")") parenDepth = Math.max(0, parenDepth - 1);
      continue;
    }

    if (braceDepth !== 0 || parenDepth !== 0) continue;

    let openParenIdx = -1;
    const prev = tokens[i - 1];
    if (
      tok.kind === "ident" &&
      tok.raw === "T3" &&
      !(prev?.kind === "punct" && prev.raw === ".") &&
      tokens[i + 1]?.kind === "punct" &&
      tokens[i + 1]?.raw === "." &&
      tokens[i + 2]?.kind === "ident" &&
      tokens[i + 2]?.raw === "workflow" &&
      tokens[i + 3]?.kind === "punct" &&
      tokens[i + 3]?.raw === "("
    ) {
      openParenIdx = i + 3;
    } else if (
      tok.kind === "ident" &&
      tok.raw === "workflow" &&
      !(prev?.kind === "punct" && prev.raw === ".") &&
      tokens[i + 1]?.kind === "punct" &&
      tokens[i + 1]?.raw === "("
    ) {
      openParenIdx = i + 1;
    }

    if (openParenIdx === -1) continue;
    const closeParenIdx = findMatchingClose(tokens, openParenIdx);
    if (closeParenIdx === -1) continue;

    const args = splitTopLevelCommas(tokens, openParenIdx + 1, closeParenIdx);
    const nameArg = args[0];
    const optionsArg = args[1];
    if (nameArg === undefined || nameArg.length !== 1) continue;
    const nameTok = nameArg[0]!;
    if (
      (nameTok.kind !== "string" && nameTok.kind !== "template") ||
      nameTok.value !== workflow.name
    ) {
      continue;
    }
    if (optionsArg === undefined || optionsArg.length < 2) {
      fallbackFailure = "complex_triggers";
      continue;
    }
    const optionsOpen = optionsArg[0]!;
    const optionsClose = optionsArg.at(-1)!;
    if (
      optionsOpen.kind !== "punct" ||
      optionsOpen.raw !== "{" ||
      optionsClose.kind !== "punct" ||
      optionsClose.raw !== "}"
    ) {
      fallbackFailure = "complex_triggers";
      continue;
    }
    const optionsBody = optionsArg.slice(1, -1);
    const propSlices = splitTopLevelCommas(optionsBody, 0, optionsBody.length);
    const parsedProps = propSlices.map(parseProperty);

    const versionProp = parsedProps.find((prop) => prop.kind === "prop" && prop.key === "version");
    const versionTokens = versionProp?.valueTokens;
    const versionTok = versionTokens?.length === 1 ? versionTokens[0] : undefined;
    if (versionTok?.kind !== "number" || Number(versionTok.raw) !== workflow.version) {
      continue;
    }

    if (parsedProps.some((prop) => prop.kind !== "prop")) {
      return { editable: false, reason: "complex_triggers" };
    }

    const triggersProp = parsedProps.find(
      (prop) => prop.kind === "prop" && prop.key === "triggers",
    );
    if (triggersProp === undefined) {
      const lastBodyToken = optionsBody.at(-1);
      if (lastBodyToken === undefined) {
        return { editable: false, reason: "complex_triggers" };
      }
      return {
        editable: true,
        apply: (expr) =>
          expr === null
            ? source
            : insertTriggersProperty(source, optionsOpen, optionsClose, lastBodyToken, expr),
      };
    }

    const triggerVal = triggersProp.valueTokens ?? [];
    if (
      triggerVal.length < 2 ||
      triggerVal[0]?.kind !== "punct" ||
      triggerVal[0]?.raw !== "[" ||
      findMatchingClose(triggerVal, 0) !== triggerVal.length - 1
    ) {
      return { editable: false, reason: "complex_triggers" };
    }

    const arrOpen = triggerVal[0]!;
    const arrClose = triggerVal.at(-1)!;
    const elements = splitTopLevelCommas(triggerVal, 1, triggerVal.length - 1);
    if (elements.length > 1) {
      return { editable: false, reason: "multiple_triggers" };
    }
    if (elements.length === 0) {
      return {
        editable: true,
        apply: (expr) =>
          expr === null
            ? source.slice(0, arrOpen.end) + source.slice(arrClose.start)
            : source.slice(0, arrOpen.end) + expr + source.slice(arrClose.start),
      };
    }

    const element = elements[0]!;
    const kind = classifySingleTriggerElement(element);
    if (kind === "non_schedule") {
      return { editable: false, reason: "non_schedule_trigger" };
    }
    if (kind === "complex") {
      return { editable: false, reason: "complex_triggers" };
    }

    const elStart = element[0]!.start;
    const elEnd = element.at(-1)!.end;
    return {
      editable: true,
      apply: (expr) =>
        expr === null
          ? source.slice(0, arrOpen.end) + source.slice(arrClose.start)
          : source.slice(0, elStart) + expr + source.slice(elEnd),
    };
  }

  return { editable: false, reason: fallbackFailure };
}
