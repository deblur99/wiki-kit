#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.join(__dirname, "..", "bin", "nwiki-lsp.js");
const sample = path.resolve(__dirname, "..", "..", "examples", "optional_if_let.nwiki");
const sampleUri = `file://${sample}`;
const text = fs.readFileSync(sample, "utf8");

/** @type {Buffer[]} */
const chunks = [];
let contentLength = -1;

function send(proc, msg) {
  const body = JSON.stringify(msg);
  proc.stdin.write(`Content-Length: ${Buffer.byteLength(body, "utf8")}\r\n\r\n${body}`);
}

function tryParseMessages() {
  const out = [];
  while (true) {
    let buf = Buffer.concat(chunks);
    let sep = buf.indexOf("\r\n\r\n");
    if (sep < 0) break;
    const header = buf.slice(0, sep).toString("utf8");
    const m = /Content-Length:\s*(\d+)/i.exec(header);
    if (!m) break;
    const len = Number(m[1]);
    const start = sep + 4;
    if (buf.length < start + len) break;
    const body = buf.slice(start, start + len).toString("utf8");
    chunks.length = 0;
    chunks.push(buf.slice(start + len));
    out.push(JSON.parse(body));
  }
  return out;
}

const proc = spawn(process.execPath, [serverPath, "--stdio"], {
  stdio: ["pipe", "pipe", "inherit"],
});

proc.stdout.on("data", (d) => {
  chunks.push(d);
});

async function request(id, method, params) {
  send(proc, { jsonrpc: "2.0", id, method, params });
  for (let i = 0; i < 50; i++) {
    await new Promise((r) => setTimeout(r, 50));
    const msgs = tryParseMessages();
    for (const m of msgs) {
      if (m.id === id) {
        if (m.error) throw new Error(m.error.message);
        return m.result;
      }
    }
  }
  throw new Error(`timeout waiting for ${method}`);
}

const init = await request(1, "initialize", {
  processId: process.pid,
  rootUri: `file://${path.dirname(sample)}`,
  capabilities: {},
  initializationOptions: { buildOnSave: false },
  workspaceFolders: [
    {
      uri: `file://${path.resolve(__dirname, "..", "..")}`,
      name: "wiki-kit",
    },
  ],
});
send(proc, { jsonrpc: "2.0", method: "initialized", params: {} });
assert.ok(init.capabilities.completionProvider);

send(proc, {
  jsonrpc: "2.0",
  method: "textDocument/didOpen",
  params: {
    textDocument: {
      uri: sampleUri,
      languageId: "nwiki",
      version: 1,
      text,
    },
  },
});

await new Promise((r) => setTimeout(r, 800));

const completions = await request(2, "textDocument/completion", {
  textDocument: { uri: sampleUri },
  position: { line: 10, character: 3 },
});
assert.ok(
  (Array.isArray(completions) && completions.length > 0) ||
    (completions?.items?.length > 0)
);

const profileUri = `file://${path.resolve(__dirname, "..", "..", "examples", "ProfileTable.nwiki")}`;
const profileText = fs.readFileSync(
  path.resolve(__dirname, "..", "..", "examples", "ProfileTable.nwiki"),
  "utf8"
);
send(proc, {
  jsonrpc: "2.0",
  method: "textDocument/didOpen",
  params: {
    textDocument: {
      uri: profileUri,
      languageId: "nwiki",
      version: 1,
      text: profileText,
    },
  },
});
const hexLine = profileText.split("\n").findIndex((l) => l.includes("HexColor"));
const hover = await request(3, "textDocument/hover", {
  textDocument: { uri: profileUri },
  position: { line: hexLine, character: 20 },
});
assert.ok(hover?.contents?.value?.length || hover?.contents?.length);

const format = await request(4, "textDocument/formatting", {
  textDocument: { uri: sampleUri },
  options: { tabSize: 2, insertSpaces: true },
});
assert.ok(Array.isArray(format));

proc.kill();
console.log("test-lsp: ok");