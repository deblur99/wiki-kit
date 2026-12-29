import * as fs from "fs";
import * as path from "path";
import {
  createConnection,
  TextDocuments,
  ProposedFeatures,
  InitializeParams,
  DidChangeConfigurationParams,
  CompletionParams,
  HoverParams,
  DefinitionParams,
  DocumentFormattingParams,
  DocumentColorParams,
  CodeActionParams,
  SemanticTokensParams,
  ExecuteCommandParams,
  TextDocumentSyncKind,
} from "vscode-languageserver/node";
import { TextDocument as LspDocument } from "vscode-languageserver-textdocument";
import { NwikiCompletionProvider } from "../../vscode-nwiki/src/completion";
import { NwikiDefinitionProvider } from "../../vscode-nwiki/src/definition";
import { NwikiFormattingProvider } from "../../vscode-nwiki/src/format";
import { NwikiHoverProvider } from "../../vscode-nwiki/src/hover";
import { NwikiColorProvider } from "../../vscode-nwiki/src/colors";
import { NwikiSemanticTokensProvider } from "../../vscode-nwiki/src/semanticTokens";
import { NwikiQuickFixProvider } from "../../vscode-nwiki/src/quickFix";
import {
  collection,
  diagnose,
  scheduleDiagnose,
  clearDiagnostics,
} from "../../vscode-nwiki/src/diagnostics";
import { buildNwikiFile, openBuildOutput } from "../../vscode-nwiki/src/build";
import { setExtensionPath, findWikiKitRoot } from "../../vscode-nwiki/src/paths";
import { formatTagMultilineAtOffset } from "../../vscode-nwiki/src/formatTagMultiline";
import {
  frameTemplate,
  profileTableTemplate,
  articleTemplate,
} from "../../vscode-nwiki/src/starterTemplates";
import {
  titleFromFolder,
  titleFromNwikiJson,
  titleFromSource,
} from "../../vscode-nwiki/src/docTitle";
import {
  wrapBlock,
  wrapInner,
  commentInsertMarkup,
  commentTextCursorOffset,
} from "../../vscode-nwiki/src/wrapEditCore";
import { createComponent, createMissingJson } from "./scaffoldLsp";
import { toShimDocument, uriFromLsp } from "./documentAdapter";
import {
  Diagnostic as ShimDiagnostic,
  Position,
  Range,
  setConfiguration,
  setShowDocumentHandler,
  setWorkspaceDocuments,
  setWorkspaceFolders,
} from "./vscodeShim";
import { URI } from "vscode-uri";
import {
  toLspCodeActions,
  toLspColorPresentations,
  toLspColors,
  toLspCompletionItems,
  toLspDiagnostics,
  toLspHover,
  toLspLocation,
  toLspSemanticTokens,
  toLspTextEdits,
  fromLspColor,
} from "./lspConvert";

const PKG_ROOT = path.resolve(__dirname, "..", "..", "..");
setExtensionPath(PKG_ROOT);

const connection = createConnection(ProposedFeatures.all);
const documents = new TextDocuments(LspDocument);

const completion = new NwikiCompletionProvider();
const hover = new NwikiHoverProvider();
const definition = new NwikiDefinitionProvider();
const format = new NwikiFormattingProvider();
const colors = new NwikiColorProvider();
const semantic = new NwikiSemanticTokensProvider();
const quickFix = new NwikiQuickFixProvider();

setShowDocumentHandler((req) => {
  connection.sendNotification("window/showDocument", {
    external: req.external ?? false,
    uri: req.uri,
  });
});

let buildOnSave = true;
let openOutputAfterBuild = false;

connection.onInitialize((params: InitializeParams) => {
  const folders = params.workspaceFolders ?? [];
  setWorkspaceFolders(
    folders.map((f) => ({
      fsPath: URI.parse(f.uri).fsPath,
      name: f.name,
    }))
  );
  applySettings(params.initializationOptions);
  return {
    capabilities: {
      textDocumentSync: TextDocumentSyncKind.Incremental,
      completionProvider: {
        triggerCharacters: ["<", "/", "=", ".", '"', "'", " "],
      },
      hoverProvider: true,
      definitionProvider: true,
      documentFormattingProvider: true,
      documentColorProvider: { colorPresentation: { formats: ["hex"] } },
      semanticTokensProvider: {
        legend: {
          tokenTypes: ["nwikiReserved", "nwikiImport", "nwikiUserType"],
          tokenModifiers: [],
        },
        full: true,
      },
      codeActionProvider: {
        codeActionKinds: ["quickfix"],
      },
      executeCommandProvider: {
        commands: [
          "nwiki.build",
          "nwiki.openOutput",
          "nwiki.openSpecGuide",
          "nwiki.showDiagnosticHelp",
          "nwiki.createMissingJson",
          "nwiki.newComponent",
          "nwiki.formatTagMultiline",
          "nwiki.insertFrameTemplate",
          "nwiki.insertProfileTableTemplate",
          "nwiki.insertArticleTemplate",
          "nwiki.wrapLinkExternal",
          "nwiki.wrapWithBox",
          "nwiki.insertComment",
        ],
      },
    },
  };
});

function applySettings(raw: unknown): void {
  if (!raw || typeof raw !== "object") return;
  const o = raw as Record<string, unknown>;
  if (typeof o.pythonPath === "string") {
    setConfiguration("nwiki.pythonPath", o.pythonPath);
  }
  if (typeof o.buildOnSave === "boolean") {
    buildOnSave = o.buildOnSave;
    setConfiguration("nwiki.buildOnSave", o.buildOnSave);
  }
  if (typeof o.openOutputAfterBuild === "boolean") {
    openOutputAfterBuild = o.openOutputAfterBuild;
    setConfiguration("nwiki.openOutputAfterBuild", o.openOutputAfterBuild);
  }
  if (typeof o.formatOnSave === "boolean") {
    setConfiguration("nwiki.formatOnSave", o.formatOnSave);
  }
}

connection.onDidChangeConfiguration((change: DidChangeConfigurationParams) => {
  applySettings(change.settings);
});

function shimDoc(uri: string): ReturnType<typeof toShimDocument> | undefined {
  const doc = documents.get(uri);
  if (!doc) return undefined;
  return toShimDocument(doc);
}

function syncWorkspaceDocs(): void {
  setWorkspaceDocuments(
    documents.all().map((d) => toShimDocument(d))
  );
}

documents.onDidOpen((e) => {
  syncWorkspaceDocs();
  const shim = toShimDocument(e.document);
  scheduleDiagnose(shim);
});

documents.onDidChangeContent((e) => {
  syncWorkspaceDocs();
  scheduleDiagnose(toShimDocument(e.document));
});

documents.onDidClose((e) => {
  clearDiagnostics(uriFromLsp(e.document.uri));
  syncWorkspaceDocs();
});

documents.onDidSave(async (e) => {
  const shim = toShimDocument(e.document);
  await diagnose(shim);
  publishDiagnostics(e.document.uri);
  if (!buildOnSave) return;
  const fp = uriFromLsp(e.document.uri).fsPath;
  const result = await buildNwikiFile(fp);
  if (!result.ok) {
    connection.window.showErrorMessage(
      `nwiki build failed: ${result.stderr.slice(0, 200)}`
    );
    return;
  }
  if (openOutputAfterBuild) {
    await openBuildOutput(fp);
  }
});

function publishDiagnostics(uri: string): void {
  const stored = collection.get(uriFromLsp(uri));
  connection.sendDiagnostics({
    uri,
    diagnostics: stored ? toLspDiagnostics(stored) : [],
  });
}

// Poll diagnostics after debounced diagnose
setInterval(() => {
  for (const doc of documents.all()) {
    const uri = doc.uri;
    const diags = collection.get(uriFromLsp(uri));
    if (diags) {
      connection.sendDiagnostics({ uri, diagnostics: toLspDiagnostics(diags) });
    }
  }
}, 400);

connection.onCompletion((params: CompletionParams) => {
  const doc = shimDoc(params.textDocument.uri);
  if (!doc) return [];
  const pos = doc.positionAt(
    documents.get(params.textDocument.uri)!.offsetAt(params.position)
  );
  const ctx = {
    triggerKind: params.context?.triggerKind ?? 1,
    triggerCharacter: params.context?.triggerCharacter,
  };
  const items = completion.provideCompletionItems(doc, pos, { isCancellationRequested: false }, ctx as never);
  return toLspCompletionItems(items, params.textDocument.uri);
});

connection.onHover((params: HoverParams) => {
  const doc = shimDoc(params.textDocument.uri);
  if (!doc) return null;
  const pos = doc.positionAt(
    documents.get(params.textDocument.uri)!.offsetAt(params.position)
  );
  return toLspHover(hover.provideHover(doc, pos));
});

connection.onDefinition((params: DefinitionParams) => {
  const doc = shimDoc(params.textDocument.uri);
  if (!doc) return null;
  const pos = doc.positionAt(
    documents.get(params.textDocument.uri)!.offsetAt(params.position)
  );
  const def = definition.provideDefinition(doc, pos);
  if (Array.isArray(def)) {
    const first = def[0];
    return first ? toLspLocation(first as never) : null;
  }
  return toLspLocation(def as never);
});

connection.onDocumentFormatting((params: DocumentFormattingParams) => {
  const doc = shimDoc(params.textDocument.uri);
  if (!doc) return [];
  return toLspTextEdits(format.provideDocumentFormattingEdits(doc));
});

connection.onDocumentColor((params: DocumentColorParams) => {
  const doc = shimDoc(params.textDocument.uri);
  if (!doc) return [];
  return toLspColors(colors.provideDocumentColors(doc));
});

connection.onColorPresentation((params) => {
  const doc = shimDoc(params.textDocument.uri);
  if (!doc) return [];
  const shimRange = {
    start: doc.positionAt(
      documents.get(params.textDocument.uri)!.offsetAt(params.range.start)
    ),
    end: doc.positionAt(
      documents.get(params.textDocument.uri)!.offsetAt(params.range.end)
    ),
  };
  return toLspColorPresentations(
    colors.provideColorPresentations(fromLspColor(params.color), {
      document: doc,
      range: shimRange as never,
    })
  );
});

connection.languages.semanticTokens.on((params: SemanticTokensParams) => {
  const doc = shimDoc(params.textDocument.uri);
  if (!doc) return { data: [] };
  const tokens = semantic.provideDocumentSemanticTokens(doc);
  if (!tokens || !("data" in tokens)) return { data: [] };
  return toLspSemanticTokens(tokens.data as Uint32Array);
});

connection.onCodeAction((params: CodeActionParams) => {
  const doc = shimDoc(params.textDocument.uri);
  if (!doc) return [];
  const range = new Range(
    new Position(params.range.start.line, params.range.start.character),
    new Position(params.range.end.line, params.range.end.character)
  );
  const shimDiags = params.context.diagnostics.map((d) => {
    const r = new Range(
      new Position(d.range.start.line, d.range.start.character),
      new Position(d.range.end.line, d.range.end.character)
    );
    const diag = new ShimDiagnostic(r, d.message, d.severity ?? 0);
    diag.code = d.code;
    diag.source = d.source;
    return diag;
  });
  const actions = quickFix.provideCodeActions(doc, range as never, {
    diagnostics: shimDiags,
    only: params.context.only,
  } as never);
  return toLspCodeActions(actions);
});

function resolveTitle(fsPath: string, text: string): string | undefined {
  return (
    titleFromNwikiJson(fsPath) ??
    titleFromSource(text) ??
    titleFromFolder(fsPath)
  );
}

connection.onExecuteCommand(async (params: ExecuteCommandParams) => {
  const uri = params.arguments?.[0] as string | undefined;
  const docUri = typeof uri === "string" && uri.startsWith("file") ? uri : undefined;
  const doc = docUri ? documents.get(docUri) : documents.all()[0];
  const fsPath = doc ? uriFromLsp(doc.uri).fsPath : undefined;
  const text = doc?.getText() ?? "";

  switch (params.command) {
    case "nwiki.showDiagnosticHelp": {
      const msg =
        (params.arguments?.[1] as string) ??
        "See wiki-kit/docs/SPEC.nwiki for grammar rules.";
      connection.window.showInformationMessage(msg);
      return;
    }
    case "nwiki.createMissingJson": {
      const p = params.arguments?.[0] as string;
      if (p) {
        const created = createMissingJson(p);
        connection.window.showDocument({ uri: `file://${created}` });
      }
      return;
    }
    case "nwiki.newComponent": {
      const p = params.arguments?.[0] as string;
      if (p) {
        const created = createComponent(p);
        connection.window.showDocument({ uri: `file://${created}` });
      }
      return;
    }
    case "nwiki.build": {
      if (fsPath) await buildNwikiFile(fsPath);
      return;
    }
    case "nwiki.openOutput": {
      if (fsPath) await openBuildOutput(fsPath);
      return;
    }
    case "nwiki.openSpecGuide": {
      const root = findWikiKitRoot(fsPath);
      const spec = root
        ? path.join(root, "docs", "SPEC.nwiki")
        : path.join(PKG_ROOT, "..", "docs", "SPEC.nwiki");
      if (fs.existsSync(spec)) {
        connection.window.showDocument({ uri: `file://${spec}` });
      }
      return;
    }
    case "nwiki.formatTagMultiline": {
      if (!doc) return;
      const posArg = params.arguments?.[1] as {
        line: number;
        character: number;
      };
      const offset = documents.get(doc.uri)!.offsetAt(posArg);
      const edit = formatTagMultilineAtOffset(text, offset);
      if (!edit) return;
      return connection.workspace.applyEdit({
        documentChanges: [
          {
            textDocument: { uri: doc.uri, version: doc.version },
            edits: [
              {
                range: {
                  start: doc.positionAt(edit.start),
                  end: doc.positionAt(edit.end),
                },
                newText: edit.newText,
              },
            ],
          },
        ],
      });
    }
    case "nwiki.insertFrameTemplate":
    case "nwiki.insertProfileTableTemplate":
    case "nwiki.insertArticleTemplate": {
      if (!doc || !fsPath) return;
      const title = resolveTitle(fsPath, text);
      if (!title) {
        connection.window.showWarningMessage(
          "nwiki: document title not found (nwiki.json / document())"
        );
        return;
      }
      let body = "";
      if (params.command === "nwiki.insertFrameTemplate") {
        body = frameTemplate(title, fsPath);
      } else if (params.command === "nwiki.insertProfileTableTemplate") {
        body = profileTableTemplate(title);
      } else {
        body = articleTemplate(title, fsPath);
      }
      const pos = params.arguments?.[1] as { line: number; character: number };
      return connection.workspace.applyEdit({
        documentChanges: [
          {
            textDocument: { uri: doc.uri, version: doc.version },
            edits: [
              {
                range: { start: pos, end: pos },
                newText: body,
              },
            ],
          },
        ],
      });
    }
    case "nwiki.wrapLinkExternal":
    case "nwiki.wrapWithBox":
    case "nwiki.insertComment": {
      if (!doc) return;
      const rangeArg = params.arguments?.[1] as {
        start: { line: number; character: number };
        end: { line: number; character: number };
      };
      const startOff = documents.get(doc.uri)!.offsetAt(rangeArg.start);
      const endOff = documents.get(doc.uri)!.offsetAt(rangeArg.end);
      const selected = text.slice(startOff, endOff);
      let newText = "";
      if (params.command === "nwiki.insertComment") {
        newText = commentInsertMarkup();
      } else {
        const kind =
          params.command === "nwiki.wrapLinkExternal"
            ? "linkExternal"
            : "box";
        newText =
          selected.includes("\n")
            ? wrapBlock(kind, selected, "\t")
            : wrapInner(kind, selected);
      }
      return connection.workspace.applyEdit({
        documentChanges: [
          {
            textDocument: { uri: doc.uri, version: doc.version },
            edits: [
              {
                range: { start: rangeArg.start, end: rangeArg.end },
                newText,
              },
            ],
          },
        ],
      });
    }
    default:
      return;
  }
});

documents.listen(connection);
connection.listen();