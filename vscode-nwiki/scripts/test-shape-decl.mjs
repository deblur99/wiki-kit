import assert from "node:assert/strict";
import {
  isInsideShapeDeclBlock,
  findEnclosingShapeDeclOpen,
} from "../out/stubSyntax.js";
import { parseTypeDecls } from "../out/propsSyntax.js";
import { userTypeNames } from "../out/userTypes.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const typesSrc = `
type TrackLink {
url: string,
label: string,
}

type Track {
no: string,
name: string,
links: [TrackLink],
}
`;

const types = parseTypeDecls(typesSrc);
assert.ok(types.has("Track"));
assert.ok(types.has("TrackLink"));
assert.equal(types.get("Track").fields?.length, 3);

const componentSrc = `
import AlbumReleaseTable from "./components/AlbumReleaseTable.nwiki"

type Local {
  note: string,
}

props {
  album: AlbumRelease,
}

<template>
  <AlbumReleaseTable album=stub.album />
</template>
`;

const propsStart = componentSrc.indexOf("props {");
const offsetInProps = componentSrc.indexOf("AlbumRelease", propsStart);
assert.ok(
  isInsideShapeDeclBlock(componentSrc, offsetInProps),
  "props block"
);
assert.ok(
  !isInsideShapeDeclBlock(componentSrc, componentSrc.indexOf("<template")),
  "not in template"
);

const __dir = path.dirname(fileURLToPath(import.meta.url));
const extRoot = path.resolve(__dir, "..");
const fixtureRoot = path.resolve(extRoot, "../fixtures/shape-decl-project");
const names = userTypeNames(
  path.join(fixtureRoot, "components/AlbumReleaseTable.nwiki"),
  "props { album: AlbumRelease }"
);
assert.ok(names.includes("AlbumRelease"), "project types.nwiki loaded");

console.log("test-shape-decl: ok");