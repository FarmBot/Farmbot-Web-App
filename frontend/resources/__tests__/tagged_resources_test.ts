import { fakeLog, fakeTool } from "../../__test_support__/fake_state/resources";
import {
  getArrayStatus, isTaggedPoint, isTaggedResource, sanityCheck,
} from "../tagged_resources";
import { SpecialStatus } from "farmbot";

describe("getArrayStatus()", () => {
  const toolArray = () => [fakeTool(), fakeTool(), fakeTool()];
  it("picks SAVING above all else", () => {
    const arr = toolArray();
    arr[0].specialStatus = SpecialStatus.SAVED;
    arr[1].specialStatus = SpecialStatus.DIRTY;
    arr[2].specialStatus = SpecialStatus.SAVING;
    expect(getArrayStatus(arr)).toBe(SpecialStatus.SAVING);
  });

  it("picks DIRTY over undefined", () => {
    const arr = toolArray();
    arr[0].specialStatus = SpecialStatus.SAVED;
    arr[1].specialStatus = SpecialStatus.DIRTY;
    arr[2].specialStatus = SpecialStatus.SAVED;
    expect(getArrayStatus(arr)).toBe(SpecialStatus.DIRTY);
  });

  it("picks undefined as a last resort", () => {
    const arr = toolArray();
    arr[0].specialStatus = SpecialStatus.SAVED;
    arr[1].specialStatus = SpecialStatus.SAVED;
    arr[2].specialStatus = SpecialStatus.SAVED;
    expect(getArrayStatus(arr)).toBe(SpecialStatus.SAVED);
  });
});

describe("isTaggedResource()", () => {
  it("accepts a resource with a kind, UUID and body", () => {
    expect(isTaggedResource(fakeTool())).toBeTruthy();
  });

  it("reports malformed resources", () => {
    const log = jest.spyOn(console, "error").mockImplementation(jest.fn());
    const invalid = [
      { kind: 42 }, { kind: undefined }, { uuid: 42 }, { uuid: undefined },
      { kind: Object("Tool") }, { uuid: Object("Tool.1.1") },
      { body: "invalid" }, { body: undefined },
      // eslint-disable-next-line no-null/no-null
      { body: null },
    ];
    invalid.forEach(field => {
      const resource = { ...fakeTool(), ...field };
      expect(isTaggedResource(resource)).toBeFalsy();
      expect(log).toHaveBeenCalledWith(JSON.stringify(resource));
    });
    log.mockRestore();
  });
});

describe("sanityCheck", () => {
  it("crashes on malformed TaggedResources", () => {
    console.error = jest.fn();
    expect(() => sanityCheck({})).toThrow("Bad kind, uuid, or body: {}");
    expect(console.error).toHaveBeenCalledWith("{}");
  });
});

describe("isTaggedPoint()", () => {
  it("throws error", () => {
    expect(() => isTaggedPoint(fakeLog())).toThrow("Possible bad index");
  });
});
