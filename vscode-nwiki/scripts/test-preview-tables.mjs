import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Module = require("module");
const orig = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === "vscode") return {};
  return orig.apply(this, arguments);
};

const { namuwikiToApproxHtml } = require("../out/preview.js");

const raw =
  "||<|2><width=85><(><bgcolor=#eaf3ec> {{{#3f3228,#d9c4ae '''학력'''}}} ||<(><bgcolor=#ddd> [[단국대학교|단국대학교]] ||\n" +
  "||<(><bgcolor=#ddd> [[단국대학교/학부#s-3.10.3|예술대학 뉴뮤직과]][* 21학번] ||";

const html = namuwikiToApproxHtml(raw);
const table = html.match(/<table[\s\S]*?<\/table>/)?.[0] ?? "";
assert.match(table, /rowspan="2"/);

const trs = table.split("<tr>").slice(1).map((r) => r.split("</tr>")[0]);
assert.equal(trs.length, 2);

const row0Cells = trs[0].split("<td").slice(1);
const row1Cells = trs[1].split("<td").slice(1);
assert.equal(row0Cells.length, 2);
assert.equal(row1Cells.length, 1);

assert.match(table, /width:85px/);
assert.doesNotMatch(table, /width:85[^p]/);
assert.doesNotMatch(table, /<s>wiki-color-light/);

console.log("test-preview-tables: ok");