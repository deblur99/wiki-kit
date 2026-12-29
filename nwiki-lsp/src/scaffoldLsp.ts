import * as fs from "fs";
import * as path from "path";

const COMPONENT_SKELETON = `props {
}

<template>
</template>
`;

const IDENT_RE = /^[A-Za-z_][\w]*$/;

export function createMissingJson(targetPath: string): string {
  const filePath = path.resolve(targetPath);
  if (!/\.json$/i.test(filePath)) {
    throw new Error("path must end with .json");
  }
  if (!fs.existsSync(filePath)) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, "{}\n", "utf8");
  }
  return filePath;
}

export function createComponent(targetPath: string): string {
  let filePath = path.resolve(targetPath);
  if (!/\.nwiki$/i.test(filePath)) {
    filePath = `${filePath}.nwiki`;
  }
  const name = path.basename(filePath, path.extname(filePath));
  if (!IDENT_RE.test(name)) {
    throw new Error(`invalid component name: ${name}`);
  }
  if (!fs.existsSync(filePath)) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, COMPONENT_SKELETON, "utf8");
  }
  return filePath;
}