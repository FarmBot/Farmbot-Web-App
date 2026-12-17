import { fakePoint, fakeTool } from "../../__test_support__/fake_state/resources";
import { buildResourceIndex } from "../../__test_support__/resource_index_builder";
import { findAll } from "../find_all";

describe("findAll()", () => {
  it("returns all", () => {
    const point = fakePoint();
    expect(findAll(buildResourceIndex([point]).index, "Tool")).toEqual([]);
  });

  it("reports malformed resources and skips invalid references", () => {
    const point = fakePoint();
    const { index } = buildResourceIndex([point]);
    const malformed = { ...fakePoint(), body: undefined };
    Object.assign(index.byKind.Point, {
      missing: "missing", wrong: "wrong", malformed: "malformed",
    });
    Object.assign(index.references, { wrong: fakeTool(), malformed });
    const log = jest.spyOn(console, "error").mockImplementation(jest.fn());
    try {
      expect(findAll(index, "Point", "GenericPointer")).toEqual([point]);
      expect(log).toHaveBeenCalledWith(JSON.stringify(malformed));
    } finally {
      log.mockRestore();
    }
  });
});
