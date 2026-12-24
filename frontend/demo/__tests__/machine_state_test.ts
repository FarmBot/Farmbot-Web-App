import { restoreDemoMachine, saveDemoMachine } from "../machine_state";
import { fakeDevice } from "../../__test_support__/resource_index_builder";
import { fakeTool, fakeUser } from "../../__test_support__/fake_state/resources";

const position = { x: 153.75, y: 0, z: -20 };

const demo = () => ({
  User: [{ ...fakeUser().body, email: "demo@farmbot.guest" }],
  Device: fakeDevice({ mounted_tool_id: 12 }).body,
  Tool: [{ ...fakeTool().body, id: 12 }],
});

describe("demo machine state", () => {
  beforeEach(() => localStorage.setItem("session", "{}"));

  it("keeps an explicit dismount even before the first move", () => {
    const data = demo();
    saveDemoMachine({ ...data.Device, mounted_tool_id: 0 },
      { x: undefined, y: undefined, z: undefined });
    expect(restoreDemoMachine(data)).toBeUndefined();
    expect(data.Device.mounted_tool_id).toBeUndefined();
  });

  it("uses the current tool selection if the cached tool was deleted", () => {
    const data = demo();
    saveDemoMachine({ ...data.Device, mounted_tool_id: 42 }, position);
    expect(restoreDemoMachine(data)).toEqual(position);
    expect(data.Device.mounted_tool_id).toEqual(12);
  });

  it("isolates demos and leaves real devices alone", () => {
    const data = demo();
    saveDemoMachine({ ...data.Device, mounted_tool_id: undefined }, position);
    const other = { ...data, Device: fakeDevice({ id: 999 }).body };
    expect(restoreDemoMachine(other)).toBeUndefined();
    localStorage.setItem("myBotIs", "online");
    expect(restoreDemoMachine({ ...data, User: [fakeUser().body] }))
      .toBeUndefined();
    expect(data.Device.mounted_tool_id).toEqual(12);
  });

  it("leaves storage empty after sign-out", () => {
    const data = demo();
    localStorage.removeItem("session");
    saveDemoMachine(data.Device, position);
    expect(restoreDemoMachine(data)).toBeUndefined();
  });

  it("ignores invalid coordinates and malformed cache entries", () => {
    const data = demo();
    saveDemoMachine(data.Device, { ...position, x: Infinity });
    expect(restoreDemoMachine(data)).toBeUndefined();
    jest.spyOn(localStorage, "getItem")
      .mockReturnValueOnce("{}").mockReturnValueOnce("{");
    expect(restoreDemoMachine(data)).toBeUndefined();
    expect(restoreDemoMachine(data)).toBeUndefined();
    expect(data.Device.mounted_tool_id).toEqual(12);
  });

  it("allows the demo to continue if storage is full", () => {
    const data = demo();
    jest.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("Quota exceeded");
    });
    expect(() => saveDemoMachine(data.Device, position)).not.toThrow();
    expect(restoreDemoMachine(data)).toBeUndefined();
  });
});
