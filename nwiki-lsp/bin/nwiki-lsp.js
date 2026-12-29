#!/usr/bin/env node
const path = require("path");
const Module = require("module");

if (!process.argv.includes("--stdio")) {
  process.argv.push("--stdio");
}

const pkgRoot = path.join(__dirname, "..");
const shimPath = path.join(pkgRoot, "out", "nwiki-lsp", "src", "vscodeShim");
const serverPath = path.join(pkgRoot, "out", "nwiki-lsp", "src", "server.js");

const originalRequire = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === "vscode") {
    return require(shimPath);
  }
  return originalRequire.apply(this, arguments);
};

require(serverPath);