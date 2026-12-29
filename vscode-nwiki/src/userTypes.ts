/** Project `types.nwiki` + in-file `type { }` declarations for IDE. */

import * as fs from "fs";
import * as path from "path";
import { type PropInfo, parseTypeDecls } from "./propsSyntax";

export function findNwikiProjectRoot(filePath: string): string | undefined {
  let cur = path.dirname(filePath);
  for (let i = 0; i < 12; i++) {
    if (fs.existsSync(path.join(cur, "nwiki.json"))) return cur;
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return undefined;
}

/** `types.nwiki` next to `nwiki.json`, merged with `type` blocks in `source`. */
export function loadMergedTypeDecls(
  filePath: string,
  source: string
): Map<string, PropInfo> {
  const merged = new Map<string, PropInfo>();
  const root = findNwikiProjectRoot(filePath);
  if (root) {
    const typesPath = path.join(root, "types.nwiki");
    if (fs.existsSync(typesPath)) {
      try {
        for (const [k, v] of parseTypeDecls(
          fs.readFileSync(typesPath, "utf8")
        )) {
          merged.set(k, v);
        }
      } catch {
        /* ignore */
      }
    }
  }
  for (const [k, v] of parseTypeDecls(source)) merged.set(k, v);
  return merged;
}

export function userTypeNames(filePath: string, source: string): string[] {
  return [...loadMergedTypeDecls(filePath, source).keys()].sort();
}