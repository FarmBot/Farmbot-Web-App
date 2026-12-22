import { fakePoint, fakeTool } from "../../__test_support__/fake_state/resources";
import { buildResourceIndex } from "../../__test_support__/resource_index_builder";
import { indexRemove, indexUpdate, indexUpsert } from "../reducer_support";
import { findAll } from "../find_all";

describe("findAll()", () => {
  it("returns all", () => {
    const point = fakePoint();
    expect(findAll(buildResourceIndex([point]).index, "Tool")).toEqual([]);
  });

  it("returns sorted, independent results throughout a point update", () => {
    const a = fakePoint();
    const b = fakePoint();
    a.body.id = 2;
    b.body.id = 1;
    const { index } = buildResourceIndex([a]);
    expect(findAll(index, "Point")).toEqual([a]);
    indexUpsert(index, [b], "ongoing");
    findAll(index, "Point").reverse();
    expect(findAll(index, "Point")).toEqual([b, a]);
    index.deletingPoints = { [a.uuid]: true };
    expect(findAll(index, "Point", "GenericPointer")).toEqual([b]);
    index.deletingPoints = undefined;
    const edited = { ...a, body: { ...a.body, x: 110 } };
    indexUpdate(index, edited);
    expect(findAll(index, "Point")).toEqual([b, edited]);
    indexRemove(index, b);
    expect(findAll(index, "Point")).toEqual([edited]);
  });

  it("reports malformed resources and skips invalid references", () => {
    const point = fakePoint();
    const { index } = buildResourceIndex([point]);
    const malformed = { ...fakePoint(), body: undefined };
    index.byKind.Point = {
      ...index.byKind.Point,
      missing: "missing", wrong: "wrong", malformed: "malformed",
    };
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
