import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("coverage-functions", () => {
  const run = (source: string, test: string) => {
    const dir = mkdtempSync(join(tmpdir(), "coverage-test-"));
    try {
      const file = join(dir, "example.tsx");
      const spec = join(dir, "example_test.ts");
      writeFileSync(file, source);
      writeFileSync(spec, test);
      return spawnSync(process.execPath, [
        "run", "coverage-functions", file, spec,
      ], { encoding: "utf8" });
    } finally {
      rmSync(dir, { recursive: true });
    }
  };

  it("locates uncalled functions even when their lines execute", () => {
    const result = run([
      "export const one = () => 1, two = () => 2;",
      "export function callbacks() { return [() => 3]; }",
    ].join("\n"), `
      import { one, callbacks } from "./example";
      it("calls one twice", () => {
        expect(one() + one()).toBe(2);
        expect(callbacks().length).toBe(1);
      });
    `);
    expect(result.status).toEqual(2);
    expect(result.stdout).toContain("Covered: 2/4");
    expect(result.stdout).toMatch(/- two at .*example.tsx:1:35/);
    expect(result.stdout).toMatch(/- \(anonymous\) at .*example.tsx:2:39/);
  });

  it("combines calls from separate imports and preserves return values", () => {
    const result = run(`
      export const add = (a: number) => (b: number) => a + b;
      export class Counter {
        count = 0;
        increment() { "use strict"; return ++this.count; }
      }
    `, `
      import { add } from "./example";
      it("adds and increments", async () => {
        const { Counter } = await import("./example?test=0.1");
        expect(add(2)(3)).toBe(5);
        expect(new Counter().increment()).toBe(1);
      });
    `);
    expect(result.status).toEqual(0);
    expect(result.stdout).toContain("Covered: 3/3");
    expect(result.stdout).toContain("All functions covered.");
  });

  it("reports a source file the selected tests did not load", () => {
    const result = run("export const f = () => 0;", 'it("runs", () => {});');
    expect(result.status).toEqual(1);
    expect(result.stderr).toContain("Tests did not load");
  });
});
