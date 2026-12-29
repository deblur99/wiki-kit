/**
 * nwiki formatter: tag-tree indent, props / stub braces outside <template>,
 * and region-aware comment style (HTML comments inside template; // and block
 * comments outside).
 */

import {
  formatPropItemsMultiline,
  parsePropsBody,
} from "./propsSyntax";
import { formatStubBlock, parseStubBody } from "./stubSyntax";

const SHAPE_OPEN_RE = /^(props|type\s+[A-Za-z_][\w]*)\s*\{(.*)$/;
const STUB_OPEN_RE = /^stub\s*\{(.*)$/;

/** Format props body text with required-first order + nested shapes. */
function formatPropsBodyText(body: string): string[] | undefined {
  const parsed = parsePropsBody(body);
  if (parsed.length === 0 && body.trim()) return undefined;
  return formatPropItemsMultiline(parsed);
}

export function formatNwiki(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let depth = 0;
  let inTemplate = false;
  let inScript = false;
  let inCBlock = false; // /* … */ spanning lines
  let inHtmlBlock = false; // <!-- … --> spanning lines
  let htmlBlockBuf: string[] = [];
  let cBlockBuf: string[] = [];
  /** Collecting a (possibly nested) top-level `props { … }` block. */
  let propsMode: null | { depth: number; buf: string[] } = null;
  /** Collecting a (possibly nested) top-level `stub { … }` block. */
  let stubMode: null | { depth: number; buf: string[] } = null;

  const flushHtmlBlock = () => {
    const body = htmlBlockBuf.join("\n");
    htmlBlockBuf = [];
    inHtmlBlock = false;
    const inner = body
      .replace(/^<!--/, "")
      .replace(/-->$/, "")
      .trim();
    if (inTemplate) {
      out.push(indent(depth) + `<!-- ${inner.replace(/\n/g, "\n" + indent(depth) + "     ")} -->`);
    } else {
      const parts = inner.split("\n");
      out.push(indent(0) + "/*");
      for (const p of parts) {
        out.push(indent(0) + "  " + p.trim());
      }
      out.push(indent(0) + "*/");
    }
  };

  const flushCBlock = () => {
    const body = cBlockBuf.join("\n");
    cBlockBuf = [];
    inCBlock = false;
    const inner = body
      .replace(/^\/\*/, "")
      .replace(/\*\/$/, "")
      .trim();
    if (inTemplate) {
      out.push(
        indent(depth) +
          `<!-- ${inner.replace(/\n/g, "\n" + indent(depth) + "     ")} -->`
      );
    } else {
      const parts = inner.split("\n");
      out.push("/*");
      for (const p of parts) {
        out.push("  " + p.trim());
      }
      out.push("*/");
    }
  };

  const emitNormalizedLineComment = (trimmed: string, base: number) => {
    // /// doc comments: never rewrite
    if (/^\/\/\//.test(trimmed)) {
      out.push(indent(base) + trimmed);
      return;
    }
    if (/^\/\//.test(trimmed)) {
      const body = trimmed.replace(/^\/\/\s?/, "");
      if (inTemplate) {
        out.push(indent(base) + `<!-- ${body} -->`);
      } else {
        out.push(indent(base) + `// ${body}`);
      }
      return;
    }
    if (/^<!--/.test(trimmed) && /-->$/.test(trimmed)) {
      const body = trimmed.replace(/^<!--\s?/, "").replace(/\s?-->$/, "");
      if (inTemplate) {
        out.push(indent(base) + `<!-- ${body} -->`);
      } else {
        out.push(indent(base) + `// ${body}`);
      }
      return;
    }
    if (/^\/\*/.test(trimmed) && /\*\/$/.test(trimmed) && trimmed !== "/*" && trimmed !== "*/") {
      const body = trimmed.replace(/^\/\*\s?/, "").replace(/\s?\*\/$/, "");
      if (inTemplate) {
        out.push(indent(base) + `<!-- ${body} -->`);
      } else {
        out.push(indent(base) + `/* ${body} */`);
      }
      return;
    }
  };

  for (let li = 0; li < lines.length; li++) {
    const raw = lines[li];
    const trimmed = raw.trim();

    // ---- multi-line HTML comment gather ----
    if (inHtmlBlock) {
      htmlBlockBuf.push(raw);
      if (trimmed.includes("-->")) flushHtmlBlock();
      continue;
    }
    if (inCBlock) {
      cBlockBuf.push(raw);
      if (trimmed.includes("*/")) flushCBlock();
      continue;
    }

    // Start multi-line HTML comment
    if (trimmed.startsWith("<!--") && !trimmed.includes("-->")) {
      inHtmlBlock = true;
      htmlBlockBuf = [raw];
      continue;
    }
    // Start multi-line /* */
    if (trimmed.startsWith("/*") && !trimmed.includes("*/")) {
      inCBlock = true;
      cBlockBuf = [raw];
      continue;
    }

    // ---- script passthrough (legacy) ----
    if (/^<script\b/i.test(trimmed)) {
      inScript = true;
      out.push(indent(depth) + trimmed);
      continue;
    }
    if (/^<\/script>/i.test(trimmed)) {
      out.push(indent(depth) + trimmed);
      inScript = false;
      continue;
    }
    if (inScript) {
      out.push(raw);
      continue;
    }

    // ---- stub { … } outside template (nested objects keep indent) ----
    if (stubMode) {
      stubMode.buf.push(trimmed);
      stubMode.depth += braceDelta(trimmed);
      if (stubMode.depth <= 0) {
        out.push(...formatCollectedStub(stubMode.buf.join("\n")));
        stubMode = null;
      }
      continue;
    }

    // ---- props { … } outside template (nested shapes keep brace depth) ----
    if (propsMode) {
      propsMode.buf.push(trimmed);
      propsMode.depth += braceDelta(trimmed);
      if (propsMode.depth <= 0) {
        out.push(...formatCollectedProps(propsMode.buf.join("\n")));
        propsMode = null;
      }
      continue;
    }

    if (!trimmed) {
      out.push("");
      continue;
    }

    // One-line or opening props / stub outside template
    if (!inTemplate) {
      const sm = STUB_OPEN_RE.exec(trimmed);
      if (sm) {
        const delta = braceDelta(trimmed);
        if (delta <= 0) {
          out.push(...formatCollectedStub(trimmed));
          continue;
        }
        stubMode = { depth: delta, buf: [trimmed] };
        continue;
      }

      const bm = SHAPE_OPEN_RE.exec(trimmed);
      if (bm) {
        const delta = braceDelta(trimmed);
        if (delta <= 0) {
          out.push(...formatCollectedProps(trimmed));
          continue;
        }
        propsMode = { depth: delta, buf: [trimmed] };
        continue;
      }
    }

    // Template boundary — children start at depth 1
    if (/^<template\b/i.test(trimmed)) {
      inTemplate = true;
      out.push(trimmed);
      depth = 1;
      continue;
    }
    if (/^<\/template>/i.test(trimmed)) {
      inTemplate = false;
      out.push(trimmed);
      depth = 0;
      continue;
    }

    // Single-line comment / doc / block on one line
    if (
      /^\/\/\//.test(trimmed) ||
      /^\/\//.test(trimmed) ||
      (/^<!--/.test(trimmed) && /-->$/.test(trimmed)) ||
      (/^\/\*/.test(trimmed) && /\*\/$/.test(trimmed))
    ) {
      emitNormalizedLineComment(trimmed, inTemplate ? depth : 0);
      continue;
    }

    if (!inTemplate) {
      // top-level calls / other lines: keep trimmed at column 0
      out.push(trimmed);
      continue;
    }

    // Inside template: tag tree
    for (const part of explodeGluedTags(trimmed)) {
      depth = emitTagLine(out, part, depth);
    }
  }

  // Unclosed gathers — emit raw-ish
  if (inHtmlBlock && htmlBlockBuf.length) {
    for (const l of htmlBlockBuf) out.push(l);
  }
  if (inCBlock && cBlockBuf.length) {
    for (const l of cBlockBuf) out.push(l);
  }
  if (propsMode) {
    out.push(...formatCollectedProps(propsMode.buf.join("\n")));
  }
  if (stubMode) {
    out.push(...formatCollectedStub(stubMode.buf.join("\n")));
  }

  return (
    out.join("\n").replace(/\n{3,}/g, "\n\n") + (text.endsWith("\n") ? "\n" : "")
  );
}

/** Net `{`/`}` delta on a line (string-aware). */
function braceDelta(line: string): number {
  let d = 0;
  let inDq = false;
  let inSq = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (inDq) {
      if (ch === "\\" && i + 1 < line.length) {
        i += 1;
        continue;
      }
      if (ch === '"') inDq = false;
      continue;
    }
    if (inSq) {
      if (ch === "\\" && i + 1 < line.length) {
        i += 1;
        continue;
      }
      if (ch === "'") inSq = false;
      continue;
    }
    if (ch === '"') {
      inDq = true;
      continue;
    }
    if (ch === "'") {
      inSq = true;
      continue;
    }
    if (ch === "{") d += 1;
    else if (ch === "}") d -= 1;
  }
  return d;
}

/** Pretty-print a full `stub { … }` chunk; fall back to brace-depth indent. */
function formatCollectedStub(text: string): string[] {
  const trimmed = text.trim();
  const m = /^stub\s*\{([\s\S]*)\}\s*$/.exec(trimmed);
  if (m) {
    const data = parseStubBody(m[1]);
    if (data !== undefined) {
      return formatStubBlock(data).replace(/\n$/, "").split("\n");
    }
  }
  return indentStubByBraces(trimmed);
}

/** Structural indent when stub body is not fully parseable. */
function indentStubByBraces(text: string): string[] {
  const lines = text.split("\n");
  const out: string[] = [];
  let depth = 0;
  for (const raw of lines) {
    const t = raw.trim();
    if (!t) {
      out.push("");
      continue;
    }
    const closes = /^}/.test(t) ? 1 : 0;
    const lineDepth = Math.max(0, depth - closes);
    out.push(indent(lineDepth) + t);
    depth += braceDelta(t);
    if (depth < 0) depth = 0;
  }
  return out;
}

/** Pretty-print a full `props { … }` / `type Name { … }` chunk; fall back to brace-depth indent. */
function formatCollectedProps(text: string): string[] {
  const trimmed = text.trim();
  const m = /^(props|type\s+[A-Za-z_][\w]*)\s*\{([\s\S]*)\}\s*$/.exec(
    trimmed
  );
  if (m) {
    const head = m[1]!;
    const formatted = formatPropsBodyText(m[2]!);
    if (formatted) {
      const out = [`${head} {`];
      for (const line of formatted) {
        out.push(indent(1) + line);
      }
      out.push("}");
      return out;
    }
  }
  return indentStubByBraces(trimmed);
}

/**
 * Split `/> <Tag` / `></Tag` / `</A><B` glued on one line (quotes respected).
 */
export function explodeGluedTags(line: string): string[] {
  const parts: string[] = [];
  let buf = "";
  let inDq = false;
  let inSq = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inDq) {
      buf += ch;
      if (ch === '"' && line[i - 1] !== "\\") inDq = false;
      continue;
    }
    if (inSq) {
      buf += ch;
      if (ch === "'" && line[i - 1] !== "\\") inSq = false;
      continue;
    }
    if (ch === '"') {
      inDq = true;
      buf += ch;
      continue;
    }
    if (ch === "'") {
      inSq = true;
      buf += ch;
      continue;
    }

    buf += ch;
    if (ch === ">") {
      let j = i + 1;
      while (j < line.length && /\s/.test(line[j])) j++;
      if (j < line.length && line[j] === "<") {
        const t = buf.trim();
        if (t) parts.push(t);
        buf = "";
        i = j - 1;
      }
    }
  }
  const rest = buf.trim();
  if (rest) parts.push(rest);
  return parts.length ? parts : [line];
}

function emitTagLine(out: string[], trimmed: string, depth: number): number {
  const isClose = /^<\//.test(trimmed);
  const isSelfCloseEnd = /^\/>$/.test(trimmed);
  const isOpenAngleEnd = /^>$/.test(trimmed);
  const isSelfOneLine =
    /^<[A-Za-z_]/.test(trimmed) && /\/>$/.test(trimmed);
  const isVoidTag = /^<(br|Space)\b/i.test(trimmed);
  const opensNest =
    /^<[A-Za-z_]/.test(trimmed) &&
    !isClose &&
    !isSelfOneLine &&
    !isVoidTag &&
    !/>.*<\//.test(trimmed);

  if (isClose || isSelfCloseEnd || isOpenAngleEnd) {
    depth = Math.max(0, depth - 1);
  }

  // if let / else `{` `}` (string-aware via braceDelta)
  const braceCloses = /^}/.test(trimmed) ? 1 : 0;
  const printDepth = Math.max(0, depth - braceCloses);
  out.push(indent(printDepth) + trimmed);

  if (opensNest) depth += 1;
  if (isOpenAngleEnd) depth += 1;
  depth += braceDelta(trimmed);
  if (depth < 0) depth = 0;
  return depth;
}

function indent(depth: number): string {
  return "  ".repeat(depth);
}
