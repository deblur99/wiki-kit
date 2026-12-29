import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import {
  formatPropItem,
  parsePropsBody,
  PropInfo,
  sortPropsRequiredFirst,
} from "./propsSyntax";
import { findPropsBlock } from "./stubSyntax";

export type { PropInfo };
export { formatPropItem, parsePropsBody, sortPropsRequiredFirst };

const IMPORT_NWIKI_FROM_RE =
  /\bimport\s+([A-Za-z_][\w]*)\s+from\s+(?:"([^"]+\.nwiki)"|'([^']+\.nwiki)')/gi;
const IMPORT_LEGACY_RE =
  /\bimport\s*\(\s*(?:([A-Za-z_][\w]*)|"([^"]+)"|'([^']+)')\s*\)/g;

/** Tag name → props from imported component files. */
export function loadImportedComponentProps(
  document: vscode.TextDocument
): Map<string, PropInfo[]> {
  const text = document.getText();
  const baseDir = path.dirname(document.uri.fsPath);
  const out = new Map<string, PropInfo[]>();

  const addFromFile = (tag: string, filePath: string) => {
    if (out.has(tag)) return;
    try {
      if (!fs.existsSync(filePath)) return;
      const src = fs.readFileSync(filePath, "utf8");
      out.set(tag, parsePropsBlock(src));
    } catch {
      /* ignore */
    }
  };

  let m: RegExpExecArray | null;
  IMPORT_NWIKI_FROM_RE.lastIndex = 0;
  while ((m = IMPORT_NWIKI_FROM_RE.exec(text))) {
    const tag = m[1];
    const rel = m[2] || m[3];
    if (!tag || !rel) continue;
    const resolved = path.isAbsolute(rel) ? rel : path.resolve(baseDir, rel);
    addFromFile(tag, resolved);
  }

  IMPORT_LEGACY_RE.lastIndex = 0;
  while ((m = IMPORT_LEGACY_RE.exec(text))) {
    const name = m[1] || m[2] || m[3];
    if (!name || name.toLowerCase().endsWith(".json")) continue;
    if (name.toLowerCase().endsWith(".nwiki")) {
      const resolved = path.isAbsolute(name)
        ? name
        : path.resolve(baseDir, name);
      addFromFile(path.basename(name, ".nwiki"), resolved);
      continue;
    }
    for (const dir of [
      baseDir,
      path.join(baseDir, "components"),
      path.join(path.dirname(baseDir), "components"),
    ]) {
      const candidate = path.join(dir, `${name}.nwiki`);
      if (fs.existsSync(candidate)) {
        addFromFile(name, candidate);
        break;
      }
    }
  }

  return out;
}

/** Parse `props { name: string, album: Album, note: string? }` entries (order preserved). */
export function parsePropsBlock(source: string): PropInfo[] {
  const block = findPropsBlock(source);
  if (!block) return [];
  return parsePropsBody(block.body);
}

export function componentPropCompletions(
  props: PropInfo[],
  present: Set<string>
): vscode.CompletionItem[] {
  return props
    .filter((p) => !present.has(p.name))
    .map((p) => {
      const item = new vscode.CompletionItem(
        p.name,
        vscode.CompletionItemKind.Property
      );
      const kindLabel =
        p.kind === "list"
          ? p.elementRef
            ? `[${p.elementRef}]`
            : "[string]"
          : p.kind === "object"
            ? p.typeRef || "object"
            : "string";
      item.detail = p.optional ? `string?` : kindLabel;
      item.insertText =
        p.kind === "list" || p.kind === "object"
          ? new vscode.SnippetString(`${p.name}=$1`)
          : new vscode.SnippetString(`${p.name}="$1"`);
      item.sortText = p.optional ? `1_${p.name}` : `0_${p.name}`;
      return item;
    });
}

/** Completions while editing inside a `props { … }` / `type Name { … }` block. */
export function propsBlockCompletions(
  linePrefix: string,
  userTypes: string[] = []
): vscode.CompletionItem[] {
  const afterColon = /:\s*([A-Za-z_\[\]\{]*)?$/.exec(linePrefix);
  if (afterColon) {
    const markers: Array<{
      label: string;
      detail: string;
      docs: string;
      insert?: string;
    }> = [
      {
        label: "string",
        detail: "required string",
        docs: "필수 문자열 (`name: string`).",
      },
      {
        label: "string?",
        detail: "optional string",
        docs: "선택 문자열 (`name: string?`).",
      },
      {
        label: "bool",
        detail: "boolean",
        docs: "불리언 (`hasTrackList: bool`).",
      },
      {
        label: "[string]",
        detail: "string list",
        docs: "문자열 배열 (`name: [string]`).",
      },
      {
        label: "[Type]",
        detail: "typed list",
        docs: "`tracks: [Track]` — types.nwiki 타입 참조.",
        insert: "[${1:Track}]",
      },
      {
        label: "{ … }",
        detail: "inline object",
        docs: "`album: { title: string, note: string? }`.",
        insert: "{\n  ${1:title}: string\n}",
      },
    ];
    const items = markers.map((m, i) => {
      const item = new vscode.CompletionItem(
        m.label,
        vscode.CompletionItemKind.Keyword
      );
      item.detail = m.detail;
      item.insertText = m.insert
        ? new vscode.SnippetString(m.insert)
        : m.label;
      item.documentation = new vscode.MarkdownString(m.docs);
      item.sortText = `0_${i}_${m.label}`;
      return item;
    });

    const partial = afterColon[1] ?? "";
    const inList = partial.startsWith("[");
    const typePrefix = inList
      ? partial.slice(1).replace(/\]$/, "")
      : partial.replace(/\{.*$/, "");

    let ti = 0;
    for (const name of userTypes) {
      if (typePrefix && !name.startsWith(typePrefix)) continue;
      const label = inList ? `[${name}]` : name;
      const item = new vscode.CompletionItem(
        label,
        vscode.CompletionItemKind.Class
      );
      item.detail = inList ? `${name} list` : `type ${name}`;
      item.insertText = inList ? `[${name}]` : name;
      item.documentation = new vscode.MarkdownString(
        inList ? `\`[${name}]\`` : `\`${name}\` (types.nwiki)`
      );
      item.sortText = `1_${ti++}_${name}`;
      items.push(item);
    }
    return items;
  }
  if (
    /[A-Za-z_][\w]*$/.test(linePrefix) ||
    /\{\s*$/.test(linePrefix) ||
    /,\s*$/.test(linePrefix)
  ) {
    const req = new vscode.CompletionItem(
      "name: string",
      vscode.CompletionItemKind.Snippet
    );
    req.insertText = new vscode.SnippetString("${1:name}: string");
    req.detail = "required string";
    req.sortText = "0_string";

    const opt = new vscode.CompletionItem(
      "name: string?",
      vscode.CompletionItemKind.Snippet
    );
    opt.insertText = new vscode.SnippetString("${1:note}: string?");
    opt.detail = "optional string";
    opt.sortText = "1_optional";

    const shape = new vscode.CompletionItem(
      "name: Type",
      vscode.CompletionItemKind.Snippet
    );
    shape.insertText = new vscode.SnippetString("${1:album}: ${2:Album}");
    shape.detail = "named type";
    shape.sortText = "0_type";
    return [req, shape, opt];
  }
  return [];
}
