#!/usr/bin/env node
/**
 * Assemble a Zed dev extension under .dev/extension (gitignored).
 * - Commits tree-sitter grammar to a throwaway git repo (Zed fetches grammars by rev).
 * - Copies language config, snippets, and built extension.wasm when present.
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(extRoot, "../..");
const devRoot = path.join(extRoot, ".dev");
const grammarGit = path.join(devRoot, "nwiki-grammar-git");
const outExt = path.join(devRoot, "extension");
const grammarSrc = path.join(extRoot, "tree-sitter-nwiki");
const lspScript = path.join(extRoot, "..", "nwiki-lsp", "bin", "nwiki-lsp.js");

function rmrf(p) {
  fs.rmSync(p, { recursive: true, force: true });
}

function cp(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
}

const tsBin = path.join(grammarSrc, "node_modules", ".bin", "tree-sitter");
if (fs.existsSync(tsBin)) {
  execSync(`"${tsBin}" generate`, { cwd: grammarSrc, stdio: "inherit" });
} else {
  console.warn("run: cd tree-sitter-nwiki && npm install");
}

rmrf(grammarGit);
fs.mkdirSync(grammarGit, { recursive: true });
for (const name of fs.readdirSync(grammarSrc)) {
  if (name === "node_modules" || name === "target") continue;
  cp(path.join(grammarSrc, name), path.join(grammarGit, name));
}

execSync("git init", { cwd: grammarGit, stdio: "ignore" });
execSync('git config user.email "dev@local"', { cwd: grammarGit, stdio: "ignore" });
execSync('git config user.name "dev"', { cwd: grammarGit, stdio: "ignore" });
execSync("git add -A", { cwd: grammarGit, stdio: "ignore" });
execSync('git commit -m "grammar"', { cwd: grammarGit, stdio: "ignore" });
const rev = execSync("git rev-parse HEAD", { cwd: grammarGit, encoding: "utf8" }).trim();
const grammarUrl = `file://${grammarGit}`;

rmrf(outExt);
fs.mkdirSync(outExt, { recursive: true });

let manifest = fs.readFileSync(path.join(extRoot, "extension.toml"), "utf8");
manifest = manifest
  .replace("file://GRAMMAR_REPO_PLACEHOLDER", grammarUrl)
  .replace("GRAMMAR_REV_PLACEHOLDER", rev);
fs.writeFileSync(path.join(outExt, "extension.toml"), manifest);

cp(path.join(extRoot, "languages"), path.join(outExt, "languages"));
cp(
  path.join(extRoot, "..", "vscode-nwiki", "snippets", "nwiki.json"),
  path.join(outExt, "snippets", "nwiki.json")
);

const wasmRelease = path.join(
  extRoot,
  "target",
  "wasm32-wasip2",
  "release",
  "zed_nwiki.wasm"
);
const wasmDebug = path.join(
  extRoot,
  "target",
  "wasm32-wasip2",
  "debug",
  "zed_nwiki.wasm"
);
const wasmSrc = fs.existsSync(wasmRelease)
  ? wasmRelease
  : fs.existsSync(wasmDebug)
    ? wasmDebug
    : undefined;

if (wasmSrc) {
  fs.copyFileSync(wasmSrc, path.join(outExt, "extension.wasm"));
  console.log(`copied ${wasmSrc} → extension.wasm`);
} else {
  console.warn(
    "extension.wasm missing — run: cd zed-nwiki && rustup target add wasm32-wasip2 && npm run build:wasm"
  );
}

fs.mkdirSync(devRoot, { recursive: true });
fs.writeFileSync(path.join(devRoot, "lsp-path.txt"), lspScript + "\n");
try {
  execSync(`cd "${path.join(extRoot, "..", "nwiki-lsp")}" && npm run build`, {
    stdio: "inherit",
  });
} catch {
  console.warn("nwiki-lsp build failed");
}

console.log(`\nDev extension ready: ${outExt}`);
console.log("Zed → Extensions → Install Dev Extension → select that folder");
console.log(`Grammar: ${grammarUrl} @ ${rev.slice(0, 8)}`);
console.log(`LSP pin: ${lspScript}`);