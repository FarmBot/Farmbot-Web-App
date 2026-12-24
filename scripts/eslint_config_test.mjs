import { describe, expect, it } from "bun:test";
import { Linter } from "eslint";
import config from "../eslint.config.mjs";

const { rules, plugins } = config.find(entry => entry.plugins);
const lint = code => new Linter().verify(code, {
  plugins: { "no-null": plugins["no-null"] },
  rules: {
    "no-null/no-null": rules["no-null/no-null"],
    "no-restricted-syntax": rules["no-restricted-syntax"],
  },
}).map(({ line, ruleId }) => [line, ruleId]);

describe("frontend lint rules", () => {
  it("flags allocations and clones inside frame callbacks", () => {
    expect(lint(`
      const position = new Vector3();
      const saved = position.clone();
      useFrame(() => {
        const point = new Vector3();
        return saved.clone();
      });
    `)).toEqual([[5, "no-restricted-syntax"], [6, "no-restricted-syntax"]]);
  });

  it("allows targeted exceptions to the null literal rule", () => {
    expect(lint(`
      const label = "null";
      const first = null;
      // eslint-disable-next-line no-null/no-null
      const second = null;
    `)).toEqual([[3, "no-null/no-null"]]);
  });
});
