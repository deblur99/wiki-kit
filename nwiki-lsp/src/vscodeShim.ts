/**
 * Minimal vscode API for running vscode-nwiki providers under nwiki-lsp.
 */
import * as path from "path";
import { pathToFileURL, fileURLToPath } from "url";

export class Position {
  constructor(
    public readonly line: number,
    public readonly character: number
  ) {}
  isBefore(other: Position): boolean {
    return (
      this.line < other.line ||
      (this.line === other.line && this.character < other.character)
    );
  }
  isAfter(other: Position): boolean {
    return other.isBefore(this);
  }
  isEqual(other: Position): boolean {
    return this.line === other.line && this.character === other.character;
  }
  translate(lineDelta = 0, charDelta = 0): Position {
    return new Position(this.line + lineDelta, this.character + charDelta);
  }
  with(line?: number, character?: number): Position {
    return new Position(line ?? this.line, character ?? this.character);
  }
  compareTo(other: Position): number {
    if (this.isBefore(other)) return -1;
    if (this.isEqual(other)) return 0;
    return 1;
  }
}

export class Range {
  readonly start: Position;
  readonly end: Position;
  constructor(
    startOrLine: Position | number,
    endOrChar?: Position | number,
    endLine?: number,
    endChar?: number
  ) {
    if (typeof startOrLine === "number") {
      this.start = new Position(startOrLine, endOrChar as number);
      this.end = new Position(endLine as number, endChar as number);
    } else {
      this.start = startOrLine;
      this.end = endOrChar as Position;
    }
  }
  contains(pos: Position): boolean {
    return !pos.isBefore(this.start) && !pos.isAfter(this.end);
  }
  isEmpty(): boolean {
    return this.start.isEqual(this.end);
  }
  intersection(other: Range): Range | undefined {
    const start = this.start.isAfter(other.start) ? this.start : other.start;
    const end = this.end.isBefore(other.end) ? this.end : other.end;
    if (start.isAfter(end)) return undefined;
    return new Range(start, end);
  }
}

export class Location {
  readonly uri: Uri;
  readonly range: Range;
  constructor(uri: Uri, rangeOrPosition: Range | Position) {
    this.uri = uri;
    if (rangeOrPosition instanceof Position) {
      this.range = new Range(rangeOrPosition, rangeOrPosition);
    } else {
      this.range = rangeOrPosition;
    }
  }
}

export class Uri {
  static file(fsPath: string): Uri {
    return new Uri(fsPath);
  }
  static parse(value: string): Uri {
    if (value.startsWith("file://")) {
      return new Uri(fileURLToPath(value));
    }
    return new Uri(value);
  }
  constructor(public readonly fsPath: string) {}
  toString(): string {
    return pathToFileURL(this.fsPath).href;
  }
}

export class Selection extends Range {
  constructor(
    public readonly anchor: Position,
    public readonly active: Position
  ) {
    super(anchor, active);
  }
}

export interface TextDocument {
  readonly uri: Uri;
  readonly languageId: string;
  getText(range?: Range): string;
  positionAt(offset: number): Position;
  offsetAt(position: Position): number;
  lineAt(lineOrPosition: number | Position): TextLine;
  getWordRangeAtPosition(
    position: Position,
    regex?: RegExp
  ): Range | undefined;
}

export interface TextLine {
  readonly text: string;
  readonly range: Range;
  readonly lineNumber: number;
  readonly firstNonWhitespaceCharacterIndex: number;
}

export class SnippetString {
  constructor(public value: string) {}
  appendText(text: string): this {
    this.value += text;
    return this;
  }
}

export const CompletionItemKind = {
  Text: 0,
  Method: 1,
  Function: 2,
  Constructor: 3,
  Field: 4,
  Variable: 5,
  Class: 6,
  Interface: 7,
  Module: 8,
  Property: 9,
  Unit: 10,
  Value: 11,
  Enum: 12,
  Keyword: 13,
  Snippet: 14,
  Color: 15,
  File: 16,
  Reference: 17,
  Folder: 18,
  EnumMember: 19,
  Constant: 20,
  Struct: 21,
  Event: 22,
  Operator: 23,
  TypeParameter: 24,
} as const;

export class CompletionItem {
  label: string;
  kind?: number;
  detail?: string;
  documentation?: string | MarkdownString;
  insertText?: string | SnippetString;
  filterText?: string;
  sortText?: string;
  range?: Range;
  command?: { command: string; title: string; arguments?: unknown[] };
  constructor(label: string, kind?: number) {
    this.label = label;
    this.kind = kind;
  }
}

export const DiagnosticSeverity = {
  Error: 0,
  Warning: 1,
  Information: 2,
  Hint: 3,
} as const;

export class Diagnostic {
  constructor(
    public range: Range,
    public message: string,
    public severity: number = DiagnosticSeverity.Error
  ) {}
  code?: string | number;
  source?: string;
  relatedInformation?: unknown[];
}

export class Hover {
  constructor(
    public contents: string | MarkdownString | Array<string | MarkdownString>,
    public range?: Range
  ) {}
}

export class MarkdownString {
  value = "";
  isTrusted = false;
  supportHtml = false;
  constructor(value?: string) {
    if (value) this.value = value;
  }
  appendMarkdown(text: string): void {
    this.value += text;
  }
}

export class Color {
  constructor(
    public readonly red: number,
    public readonly green: number,
    public readonly blue: number,
    public readonly alpha: number
  ) {}
}

export class ColorInformation {
  constructor(
    public range: Range,
    public color: Color
  ) {}
}

export class ColorPresentation {
  constructor(public label: string) {}
}

export class SemanticTokensLegend {
  constructor(public readonly tokenTypes: string[]) {}
}

export class SemanticTokensBuilder {
  private data: number[] = [];
  private lastLine = 0;
  private lastChar = 0;
  constructor(private readonly legend: SemanticTokensLegend) {}
  push(line: number, char: number, length: number, typeIndex: number): void {
    const deltaLine = line - this.lastLine;
    const deltaChar =
      deltaLine === 0 ? char - this.lastChar : char;
    this.data.push(deltaLine, deltaChar, length, typeIndex, 0);
    this.lastLine = line;
    this.lastChar = char;
  }
  build(): { data: Uint32Array } {
    return { data: Uint32Array.from(this.data) };
  }
}

export class TextEdit {
  constructor(public range: Range, public newText: string) {}
  static replace(range: Range, newText: string): TextEdit {
    return new TextEdit(range, newText);
  }
}

export class WorkspaceEdit {
  private edits = new Map<string, TextEdit[]>();
  private inserts = new Map<string, { pos: Position; text: string }[]>();
  replace(uri: Uri, range: Range, newText: string): void {
    const key = uri.toString();
    const list = this.edits.get(key) ?? [];
    list.push(new TextEdit(range, newText));
    this.edits.set(key, list);
  }
  insert(uri: Uri, position: Position, text: string): void {
    const key = uri.toString();
    const list = this.inserts.get(key) ?? [];
    list.push({ pos: position, text });
    this.inserts.set(key, list);
  }
  getChanges(): Map<string, TextEdit[]> {
    for (const [key, ins] of this.inserts) {
      const list = this.edits.get(key) ?? [];
      for (const { pos, text } of ins) {
        list.push(new TextEdit(new Range(pos, pos), text));
      }
      this.edits.set(key, list);
    }
    return this.edits;
  }
}

export class CodeAction {
  constructor(
    public title: string,
    public kind?: { value: string }
  ) {}
  diagnostics?: Diagnostic[];
  isPreferred?: boolean;
  edit?: WorkspaceEdit;
  command?: { command: string; title: string; arguments?: unknown[] };
}

export const CodeActionKind = {
  QuickFix: { value: "quickfix" },
  Refactor: { value: "refactor" },
};

export type ProviderResult<T> = T | undefined | Promise<T | undefined>;
export type CancellationToken = { isCancellationRequested: boolean };

export interface OutputChannel {
  appendLine(s: string): void;
  append(s: string): void;
  show(preserveFocus?: boolean): void;
  clear(): void;
}

export interface CompletionContext {
  triggerKind: number;
  triggerCharacter?: string;
}

export interface CompletionItemProvider {
  provideCompletionItems(
    document: TextDocument,
    position: Position,
    token: CancellationToken,
    context: CompletionContext
  ): ProviderResult<CompletionItem[]>;
}

export interface HoverProvider {
  provideHover(
    document: TextDocument,
    position: Position,
    token?: CancellationToken
  ): ProviderResult<Hover>;
}

export type Definition = Location | Location[];

export interface DefinitionProvider {
  provideDefinition(
    document: TextDocument,
    position: Position,
    token?: CancellationToken
  ): ProviderResult<Definition>;
}

export interface DocumentFormattingEditProvider {
  provideDocumentFormattingEdits(
    document: TextDocument
  ): TextEdit[];
}

export interface DocumentColorProvider {
  provideDocumentColors(document: TextDocument): ColorInformation[];
  provideColorPresentations(
    color: Color,
    context: { document: TextDocument; range: Range }
  ): ColorPresentation[];
}

export interface SemanticTokens {
  data: Uint32Array;
}

export interface DocumentSemanticTokensProvider {
  provideDocumentSemanticTokens(
    document: TextDocument
  ): ProviderResult<SemanticTokens>;
}

export interface CodeActionContext {
  diagnostics: Diagnostic[];
  only?: unknown;
}

export interface CodeActionProvider {
  provideCodeActions(
    document: TextDocument,
    range: Range,
    context: CodeActionContext
  ): CodeAction[];
  readonly providedCodeActionKinds?: { value: string }[];
}

export interface TextEditorEdit {
  replace(range: Range, text: string): void;
  insert(position: Position, text: string): void;
}

export interface TextEditor {
  readonly document: TextDocument;
  selection: Selection;
  edit(
    callback: (builder: TextEditorEdit) => void | Promise<void>
  ): Promise<boolean>;
}

export interface ExtensionContext {
  subscriptions: { dispose: () => void }[];
}

const diagnosticCollections = new Map<
  string,
  { get: (uri: Uri) => Diagnostic[] | undefined; set: (uri: Uri, d: Diagnostic[]) => void }
>();

let lastDiagnosticStore: Map<string, Diagnostic[]> | undefined;

export function getDiagnosticsForUri(uri: string): Diagnostic[] {
  return lastDiagnosticStore?.get(uri) ?? [];
}

class ShimDiagnosticCollection {
  private byUri = new Map<string, Diagnostic[]>();
  constructor(private name: string) {
    lastDiagnosticStore = this.byUri;
    diagnosticCollections.set(name, this);
  }
  set(uri: Uri, diagnostics: Diagnostic[]): void {
    this.byUri.set(uri.toString(), diagnostics);
  }
  delete(uri: Uri): void {
    this.byUri.delete(uri.toString());
  }
  dispose(): void {
    this.byUri.clear();
  }
  get(uri: Uri): Diagnostic[] | undefined {
    return this.byUri.get(uri.toString());
  }
}

type WorkspaceFolder = { uri: Uri; name: string; index: number };

let workspaceFolders: WorkspaceFolder[] = [];
let workspaceDocuments: TextDocument[] = [];

export function setWorkspaceFolders(folders: { fsPath: string; name?: string }[]): void {
  workspaceFolders = folders.map((f, i) => ({
    uri: Uri.file(f.fsPath),
    name: f.name ?? path.basename(f.fsPath),
    index: i,
  }));
}

export function setWorkspaceDocuments(docs: TextDocument[]): void {
  workspaceDocuments = docs;
}

const configuration = new Map<string, unknown>([
  ["nwiki.pythonPath", "python3"],
  ["nwiki.buildOnSave", true],
  ["nwiki.openOutputAfterBuild", false],
  ["nwiki.previewAfterBuild", false],
  ["nwiki.formatOnSave", true],
]);

export function setConfiguration(key: string, value: unknown): void {
  configuration.set(key, value);
}

export function getConfigurationMap(): Map<string, unknown> {
  return configuration;
}

let outputChannel: OutputChannel = {
  appendLine: () => {},
  append: () => {},
  show: () => {},
  clear: () => {},
};

export type ShowDocumentRequest = { uri: string; external?: boolean };
let onShowDocument: (req: ShowDocumentRequest) => void = () => {};
export function setShowDocumentHandler(h: (req: ShowDocumentRequest) => void): void {
  onShowDocument = h;
}

export const languages = {
  createDiagnosticCollection(name: string): ShimDiagnosticCollection {
    return new ShimDiagnosticCollection(name);
  },
  registerCompletionItemProvider: () => ({ dispose: () => {} }),
  registerHoverProvider: () => ({ dispose: () => {} }),
  registerDocumentSemanticTokensProvider: (
    _selector: unknown,
    _provider: unknown,
    _legend?: unknown
  ) => ({ dispose: () => {} }),
  registerDocumentFormattingEditProvider: () => ({ dispose: () => {} }),
  registerDefinitionProvider: () => ({ dispose: () => {} }),
  registerColorProvider: () => ({ dispose: () => {} }),
  registerCodeActionsProvider: () => ({ dispose: () => {} }),
};

export const workspace = {
  get workspaceFolders(): WorkspaceFolder[] | undefined {
    return workspaceFolders.length ? workspaceFolders : undefined;
  },
  getConfiguration(section?: string) {
    return {
      get<T>(key: string, defaultValue?: T): T {
        const full = section ? `${section}.${key}` : key;
        if (configuration.has(full)) {
          return configuration.get(full) as T;
        }
        if (section && configuration.has(key)) {
          return configuration.get(key) as T;
        }
        return defaultValue as T;
      },
    };
  },
  get textDocuments(): TextDocument[] {
    return workspaceDocuments;
  },
  async openTextDocument(uri: Uri): Promise<TextDocument> {
    return {
      uri,
      languageId: "nwiki",
      getText: () => "",
      positionAt: () => new Position(0, 0),
      offsetAt: () => 0,
      lineAt: () => ({
        text: "",
        range: new Range(new Position(0, 0), new Position(0, 0)),
        lineNumber: 0,
        firstNonWhitespaceCharacterIndex: 0,
      }),
      getWordRangeAtPosition: () => undefined,
    };
  },
  onDidOpenTextDocument: () => ({ dispose: () => {} }),
  onDidChangeTextDocument: () => ({ dispose: () => {} }),
  onDidCloseTextDocument: () => ({ dispose: () => {} }),
  onDidSaveTextDocument: () => ({ dispose: () => {} }),
  onWillSaveTextDocument: () => ({ dispose: () => {} }),
};

export const window = {
  activeTextEditor: undefined as
    | { document: TextDocument; selection: Selection; edit: (cb: (b: { replace: (r: Range, t: string) => void }) => void) => Promise<boolean> }
    | undefined,
  createOutputChannel(_name?: string): OutputChannel {
    return outputChannel;
  },
  async showTextDocument(
    doc: TextDocument,
    _opts?: unknown
  ): Promise<TextEditor> {
    onShowDocument({ uri: doc.uri.fsPath });
    return {
      document: doc,
      selection: new Selection(new Position(0, 0), new Position(0, 0)),
      edit: async () => true,
    };
  },
  showInformationMessage: async (_msg?: string) => undefined,
  showWarningMessage: async (_msg?: string) => undefined,
  showErrorMessage: async (_msg?: string) => undefined,
  showInputBox: async (_opts?: unknown): Promise<string | undefined> =>
    undefined,
  showOpenDialog: async (_opts?: unknown) => undefined,
  onDidChangeTextEditorSelection: () => ({ dispose: () => {} }),
  createWebviewPanel: () => ({ dispose: () => {} }),
};

export const commands = {
  registerCommand: () => ({ dispose: () => {} }),
  registerTextEditorCommand: () => ({ dispose: () => {} }),
  executeCommand: async () => undefined,
};

export const ViewColumn = { Beside: 2 };

export const TextEditorSelectionChangeKind = { Mouse: 1, Keyboard: 2 };

export const TextDocument = {};