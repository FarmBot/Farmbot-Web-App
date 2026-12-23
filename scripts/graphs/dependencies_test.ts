import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dependencyGraph } from "./dependencies";

describe("dependencyGraph", () => {
  let dir: string;
  let root: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "frontend-graph-"));
    root = join(dir, "garden");
    mkdirSync(join(root, "plants"), { recursive: true });
  });

  afterEach(() => rmSync(dir, { recursive: true }));

  it("resolves relative imports, cycles, re-exports and assets", () => {
    writeFileSync(join(root, "view.tsx"), [
      'import React from "react";',
      'import { Plant } from "./plants";',
      'import type { Crop } from "./plants/index";',
      'import data from "./data.bin";',
      'import missing from "./missing";',
    ].join("\n"));
    writeFileSync(join(root, "plants/index.ts"), 'export * from "../view";');
    writeFileSync(join(root, "data.bin"), new Uint8Array([0, 1]));

    expect(dependencyGraph(root)).toEqual({
      "data.bin": [],
      "plants/index.ts": ["view.tsx"],
      "view.tsx": ["data.bin", "plants/index.ts"],
    });
  });

  it("shows reachable files beyond an excluded module", () => {
    writeFileSync(join(root, "entry.ts"), 'import "./helpers";');
    writeFileSync(join(root, "helpers.ts"), 'import "../shared";');
    writeFileSync(join(dir, "shared.ts"), "");
    expect(dependencyGraph(root)).toEqual({
      "../shared.ts": [],
      "entry.ts": [],
    });
  });
});
