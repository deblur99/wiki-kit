import {
  CompletionItem as LspCompletionItem,
  CompletionItemKind as LspCompletionItemKind,
  Diagnostic as LspDiagnostic,
  DiagnosticSeverity as LspDiagSeverity,
  Hover as LspHover,
  Location as LspLocation,
  MarkupContent,
  MarkupKind,
  TextEdit as LspTextEdit,
  CodeAction as LspCodeAction,
  CodeActionKind,
  Color as LspColor,
  ColorInformation as LspColorInformation,
  ColorPresentation as LspColorPresentation,
  SemanticTokens,
  Range as LspRange,
  Position as LspPosition,
} from "vscode-languageserver";
import {
  CodeAction,
  Color,
  ColorInformation,
  ColorPresentation,
  CompletionItem,
  Diagnostic,
  DiagnosticSeverity,
  Hover,
  MarkdownString,
  Range,
  SnippetString,
  TextEdit,
  WorkspaceEdit,
} from "./vscodeShim";

const kindMap: Record<number, LspCompletionItemKind> = {
  0: LspCompletionItemKind.Text,
  1: LspCompletionItemKind.Method,
  2: LspCompletionItemKind.Function,
  3: LspCompletionItemKind.Constructor,
  4: LspCompletionItemKind.Field,
  5: LspCompletionItemKind.Variable,
  6: LspCompletionItemKind.Class,
  7: LspCompletionItemKind.Interface,
  8: LspCompletionItemKind.Module,
  9: LspCompletionItemKind.Property,
  10: LspCompletionItemKind.Unit,
  11: LspCompletionItemKind.Value,
  12: LspCompletionItemKind.Enum,
  13: LspCompletionItemKind.Keyword,
  14: LspCompletionItemKind.Snippet,
  15: LspCompletionItemKind.Color,
  16: LspCompletionItemKind.File,
  17: LspCompletionItemKind.Reference,
  18: LspCompletionItemKind.Folder,
  19: LspCompletionItemKind.EnumMember,
  20: LspCompletionItemKind.Constant,
  21: LspCompletionItemKind.Struct,
  22: LspCompletionItemKind.Event,
  23: LspCompletionItemKind.Operator,
  24: LspCompletionItemKind.TypeParameter,
};

function toLspRange(r: Range): LspRange {
  return LspRange.create(
    LspPosition.create(r.start.line, r.start.character),
    LspPosition.create(r.end.line, r.end.character)
  );
}

function docText(d: string | MarkdownString | undefined): string | undefined {
  if (!d) return undefined;
  if (typeof d === "string") return d;
  return d.value;
}

export function toLspCompletionItems(
  items: CompletionItem[],
  docUri: string
): LspCompletionItem[] {
  const out: LspCompletionItem[] = [];
  for (const item of items) {
    if (item.command?.command === "editor.action.triggerSuggest") continue;
    const lsp: LspCompletionItem = {
      label: item.label,
      kind: item.kind !== undefined ? kindMap[item.kind] : undefined,
      detail: item.detail,
      documentation: docText(item.documentation),
      filterText: item.filterText,
      sortText: item.sortText,
      data: { uri: docUri },
    };
  if (item.insertText instanceof SnippetString) {
    lsp.insertTextFormat = 2;
    lsp.insertText = item.insertText.value;
  } else if (item.insertText !== undefined) {
    lsp.insertText = item.insertText;
  }
    if (item.range) {
      lsp.textEdit = {
        range: toLspRange(item.range),
        newText: String(lsp.insertText ?? item.label),
      };
    }
    out.push(lsp);
  }
  return out;
}

export function toLspDiagnostics(diags: Diagnostic[]): LspDiagnostic[] {
  return diags.map((d) => {
    const severity =
      d.severity === DiagnosticSeverity.Warning
        ? LspDiagSeverity.Warning
        : d.severity === DiagnosticSeverity.Hint
          ? LspDiagSeverity.Hint
          : d.severity === DiagnosticSeverity.Information
            ? LspDiagSeverity.Information
            : LspDiagSeverity.Error;
    return {
      range: toLspRange(d.range),
      message: d.message,
      severity,
      code: d.code,
      source: d.source ?? "nwiki",
    };
  });
}

export function toLspHover(h: Hover | undefined): LspHover | null {
  if (!h) return null;
  const raw = h.contents;
  let value = "";
  if (typeof raw === "string") value = raw;
  else if (Array.isArray(raw)) {
    value = raw.map((c) => (typeof c === "string" ? c : c.value)).join("\n\n");
  } else value = raw.value;
  value = value.replace(/<span[^>]*><\/span>/g, "").trim();
  return {
    contents: { kind: MarkupKind.Markdown, value },
    range: h.range ? toLspRange(h.range) : undefined,
  };
}

export function toLspLocation(
  loc: { uri: { toString(): string }; range: Range } | undefined
): LspLocation | null {
  if (!loc) return null;
  return LspLocation.create(loc.uri.toString(), toLspRange(loc.range));
}

export function toLspTextEdits(edits: TextEdit[]): LspTextEdit[] {
  return edits.map((e) => LspTextEdit.replace(toLspRange(e.range), e.newText));
}

export function toLspColors(
  infos: ColorInformation[]
): LspColorInformation[] {
  return infos.map((i) => ({
    range: toLspRange(i.range),
    color: toLspColor(i.color),
  }));
}

function toLspColor(c: Color): LspColor {
  return {
    red: c.red,
    green: c.green,
    blue: c.blue,
    alpha: c.alpha,
  };
}

export function fromLspColor(c: LspColor): Color {
  return new Color(c.red, c.green, c.blue, c.alpha);
}

export function toLspColorPresentations(
  items: ColorPresentation[]
): LspColorPresentation[] {
  return items.map((p) => ({ label: p.label }));
}

export function toLspSemanticTokens(data: Uint32Array): SemanticTokens {
  return { data: Array.from(data) };
}

export function workspaceEditToLsp(edit: WorkspaceEdit): LspCodeAction["edit"] {
  const changes: Record<string, LspTextEdit[]> = {};
  for (const [uri, edits] of edit.getChanges()) {
    changes[uri] = edits.map((e) =>
      LspTextEdit.replace(toLspRange(e.range), e.newText)
    );
  }
  return { changes };
}

export function toLspCodeActions(actions: CodeAction[]): LspCodeAction[] {
  return actions.map((a) => {
    const lsp: LspCodeAction = {
      title: a.title,
      kind: CodeActionKind.QuickFix,
      diagnostics: a.diagnostics?.map((d) => ({
        range: toLspRange(d.range),
        message: d.message,
        severity: LspDiagSeverity.Error,
        source: d.source,
        code: d.code,
      })),
      isPreferred: a.isPreferred,
      edit: a.edit ? workspaceEditToLsp(a.edit) : undefined,
    };
    if (a.command) {
      lsp.command = {
        title: a.command.title,
        command: a.command.command,
        arguments: a.command.arguments,
      };
    }
    return lsp;
  });
}