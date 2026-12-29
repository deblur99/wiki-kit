import { TextDocument as LspDocument } from "vscode-languageserver-textdocument";
import {
  Position,
  Range,
  TextDocument,
  TextLine,
  Uri,
} from "./vscodeShim";

export function uriFromLsp(uriString: string): Uri {
  return Uri.parse(uriString);
}

export function toShimDocument(doc: LspDocument): TextDocument {
  const uri = uriFromLsp(doc.uri);
  return {
    uri,
    languageId: "nwiki",
    getText(range?: Range): string {
      if (!range) return doc.getText();
      return doc.getText({
        start: {
          line: range.start.line,
          character: range.start.character,
        },
        end: {
          line: range.end.line,
          character: range.end.character,
        },
      });
    },
    positionAt(offset: number): Position {
      const p = doc.positionAt(offset);
      return new Position(p.line, p.character);
    },
    offsetAt(position: Position): number {
      return doc.offsetAt({ line: position.line, character: position.character });
    },
    lineAt(lineOrPosition: number | Position): TextLine {
      const line =
        typeof lineOrPosition === "number"
          ? lineOrPosition
          : lineOrPosition.line;
      const lineText = doc
        .getText({
          start: { line, character: 0 },
          end: { line: line + 1, character: 0 },
        })
        .replace(/\n$/, "");
      const first = lineText.search(/\S/);
      const start = new Position(line, 0);
      const end = new Position(line, lineText.length);
      return {
        text: lineText,
        range: new Range(start, end),
        lineNumber: line,
        firstNonWhitespaceCharacterIndex: first < 0 ? 0 : first,
      };
    },
    getWordRangeAtPosition(
      position: Position,
      regex = /[A-Za-z_][\w-]*/
    ): Range | undefined {
      const line = this.lineAt(position.line).text;
      const before = line.slice(0, position.character);
      const after = line.slice(position.character);
      const left = before.match(/[A-Za-z_][\w-]*$/);
      const right = after.match(/^[A-Za-z_][\w-]*/);
      if (!left && !right) return undefined;
      const start = position.character - (left?.[0].length ?? 0);
      const end = position.character + (right?.[0].length ?? 0);
      return new Range(
        new Position(position.line, start),
        new Position(position.line, end)
      );
    },
  };
}