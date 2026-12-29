import assert from "node:assert/strict";
import {
  footnoteToHtml,
  replaceFootnotes,
} from "../out/previewFootnotes.js";

const esc = (s) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

assert.match(
  footnoteToHtml("", "15학번", esc),
  /<span class="footnote" title="15학번">\[\*\]<\/span>/
);
assert.match(
  footnoteToHtml("첫단독", "설명", esc),
  /<span class="footnote" title="첫단독 설명">\[\*첫단독\]<\/span>/
);

const html = replaceFootnotes("x[*첫단독 설명]y", esc);
assert.match(html, /\[*첫단독\]/);
assert.doesNotMatch(html, /^\[\*\]$/);

console.log("test-preview-footnotes: ok");