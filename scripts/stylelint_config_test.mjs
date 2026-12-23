import { describe, expect, it } from "bun:test";
import stylelint from "stylelint";

const lint = async code => {
  const { results } = await stylelint.lint({
    code,
    codeFilename: "frontend/css/example.scss",
  });
  return results[0].warnings.map(warning => warning.rule);
};

describe("SCSS lint rules", () => {
  it("rejects IDs in selectors", async () => {
    expect(await lint(".panel:not(#preview) { display: block; }"))
      .toEqual(["selector-max-id"]);
  });

  it("rejects debugging and warning directives", async () => {
    for (const directive of ["debug", "warn"]) {
      expect(await lint(`@${directive} "message";`))
        .toEqual(["at-rule-disallowed-list"]);
    }
  });

  it("requires text colors to use variables or allowed keywords", async () => {
    for (const value of ["$dark_gray", "var(--text-color)", "inherit"]) {
      expect(await lint(`.panel { color: ${value}; }`)).toEqual([]);
    }
    expect(await lint(".panel { color: red; }"))
      .toEqual(["declaration-property-value-allowed-list"]);
  });
});
