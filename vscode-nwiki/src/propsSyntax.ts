/** Pure props/type helpers (no vscode) — formatCore + componentProps + diagnostics. */

export interface PropInfo {
  name: string;
  optional: boolean;
  kind?: "string" | "list" | "object";
  fields?: PropInfo[];
  typeRef?: string;
  elementRef?: string;
}

const IDENT_RE = /^[A-Za-z_][\w]*/;
const LEGACY = new Set(["required", "list", "map"]);

/** Parse `props { name: string, album: Album, age: string? }` body. */
export function parsePropsBody(body: string): PropInfo[] {
  const { props } = parsePropsDecls(body, 0);
  return props;
}

function skipWs(s: string, i: number): number {
  while (i < s.length && /\s/.test(s[i]!)) i += 1;
  return i;
}

function parseIdentAt(
  s: string,
  i: number
): { name: string; next: number } | undefined {
  const m = IDENT_RE.exec(s.slice(i));
  if (!m) return undefined;
  return { name: m[0], next: i + m[0].length };
}

function matchBraced(s: string, open: number): number {
  let depth = 0;
  let inDq = false;
  let inSq = false;
  for (let i = open; i < s.length; i++) {
    const ch = s[i]!;
    if (inDq) {
      if (ch === "\\" && i + 1 < s.length) {
        i += 1;
        continue;
      }
      if (ch === '"') inDq = false;
      continue;
    }
    if (inSq) {
      if (ch === "\\" && i + 1 < s.length) {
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
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

function parseTypeRhs(
  body: string,
  i: number,
  name: string
): { prop: PropInfo; next: number } | undefined {
  i = skipWs(body, i);
  if (i >= body.length) return undefined;

  if (body[i] === "{") {
    const end = matchBraced(body, i);
    if (end < 0) return undefined;
    const inner = body.slice(i + 1, end - 1);
    const fields = parsePropsDecls(inner, 0).props;
    return {
      prop: { name, optional: false, kind: "object", fields },
      next: end,
    };
  }

  if (body[i] === "[") {
    i = skipWs(body, i + 1);
    const id = parseIdentAt(body, i);
    if (!id) return undefined;
    i = skipWs(body, id.next);
    if (body[i] !== "]") return undefined;
    i += 1;
    if (id.name === "string") {
      return { prop: { name, optional: false, kind: "list" }, next: i };
    }
    if (LEGACY.has(id.name)) return undefined;
    return {
      prop: {
        name,
        optional: false,
        kind: "list",
        elementRef: id.name,
      },
      next: i,
    };
  }

  const id = parseIdentAt(body, i);
  if (!id) return undefined;
  i = id.next;
  if (LEGACY.has(id.name)) return undefined;

  if (body[i] === "?") {
    if (id.name !== "string") return undefined;
    return {
      prop: { name, optional: true, kind: "string" },
      next: i + 1,
    };
  }

  if (id.name === "string") {
    return { prop: { name, optional: false, kind: "string" }, next: i };
  }

  if (id.name === "bool") {
    return {
      prop: {
        name,
        optional: false,
        kind: "object",
        typeRef: "bool",
      },
      next: i,
    };
  }

  return {
    prop: {
      name,
      optional: false,
      kind: "object",
      typeRef: id.name,
    },
    next: i,
  };
}

function parsePropsDecls(
  body: string,
  start: number
): { props: PropInfo[]; next: number } {
  const props: PropInfo[] = [];
  let i = start;
  while (true) {
    i = skipWs(body, i);
    if (i >= body.length) break;
    if (body[i] === "}" || body[i] === "]" || body[i] === ")") break;
    const id = parseIdentAt(body, i);
    if (!id) break;
    i = skipWs(body, id.next);
    if (body[i] !== ":") break;
    const rhs = parseTypeRhs(body, i + 1, id.name);
    if (!rhs) break;
    props.push(rhs.prop);
    i = skipWs(body, rhs.next);
    if (i >= body.length) break;
    if (body[i] === "}" || body[i] === "]" || body[i] === ")") break;
    if (body[i] === ",") {
      i += 1;
      continue;
    }
    // Missing comma between fields — stop (strict, matches engine).
    break;
  }
  return { props, next: i };
}

export function sortPropsRequiredFirst(props: PropInfo[]): PropInfo[] {
  const required = props.filter((p) => !p.optional);
  const optional = props.filter((p) => p.optional);
  return [...required, ...optional];
}

export function formatPropItem(p: PropInfo): string {
  if (p.optional) return `${p.name}: string?`;
  if (p.kind === "list") {
    if (p.elementRef) return `${p.name}: [${p.elementRef}]`;
    return `${p.name}: [string]`;
  }
  if (p.kind === "object") {
    if (p.typeRef) return `${p.name}: ${p.typeRef}`;
    if (p.fields && p.fields.length > 0) {
      const inner = sortPropsRequiredFirst(p.fields)
        .map(formatPropItem)
        .join(", ");
      return `${p.name}: { ${inner} }`;
    }
  }
  return `${p.name}: string`;
}

export function formatPropItemsMultiline(
  props: PropInfo[],
  indentUnit = "  "
): string[] {
  const lines: string[] = [];
  const walk = (items: PropInfo[], depth: number) => {
    const sorted = sortPropsRequiredFirst(items);
    sorted.forEach((p, idx) => {
      const pad = indentUnit.repeat(depth);
      if (p.kind === "object" && p.fields && p.fields.length > 0 && !p.typeRef) {
        lines.push(`${pad}${p.name}: {`);
        walk(p.fields, depth + 1);
        lines.push(`${pad}},`);
      } else {
        lines.push(`${pad}${formatPropItem(p)},`);
      }
    });
  };
  walk(props, 0);
  return lines;
}

/** Parse `type Name { … }` blocks from source. */
export function parseTypeDecls(source: string): Map<string, PropInfo> {
  const out = new Map<string, PropInfo>();
  const re = /\btype\s+([A-Za-z_][\w]*)\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) {
    const name = m[1]!;
    const open = m.index + m[0].length - 1;
    const end = matchBraced(source, open);
    if (end < 0) continue;
    const fields = parsePropsBody(source.slice(open + 1, end - 1));
    out.set(name, {
      name,
      optional: false,
      kind: "object",
      fields,
    });
  }
  return out;
}
