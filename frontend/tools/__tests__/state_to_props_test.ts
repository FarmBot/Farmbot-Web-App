import { fakeState } from "../../__test_support__/fake_state";
import {
  fakePeripheral, fakeTool, fakeToolSlot,
} from "../../__test_support__/fake_state/resources";
import {
  buildResourceIndex, fakeDevice,
} from "../../__test_support__/resource_index_builder";
import { mapStateToProps } from "../state_to_props";

beforeEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
});

describe("mapStateToProps()", () => {
  it("returns props", () => {
    const state = fakeState();
    const toolSlot = fakeToolSlot();
    toolSlot.body.tool_id = 42;
    state.resources = buildResourceIndex([
      fakeDevice(), toolSlot,
    ]);
    const props = mapStateToProps(state);
    expect(props.isActive(undefined)).toBeFalsy();
    expect(props.isActive(42)).toBeTruthy();
  });

  it("finds a tool by its id", () => {
    const state = fakeState();
    const tool = fakeTool();
    tool.body.id = 1;
    state.resources = buildResourceIndex([tool, fakeDevice()]);
    const props = mapStateToProps(state);
    expect(props.findTool(tool.body.id)).toEqual(tool);
  });

  it("shares inventory across pin changes and refreshes slot assignments", () => {
    const state = fakeState();
    const slot = fakeToolSlot();
    slot.body.tool_id = 42;
    const peripheral = fakePeripheral();
    peripheral.body.pin = 8;
    const device = fakeDevice();
    state.resources = buildResourceIndex([device, peripheral, slot]);
    const first = mapStateToProps(state);
    state.bot.hardware.pins = { 8: { value: 1, mode: 0 } };
    const next = mapStateToProps(state);
    expect(next.toolSlots).toBe(first.toolSlots);
    expect(next.allPoints).toBe(first.allPoints);
    expect(next.peripheralValues[0].value).toBeTruthy();
    expect(next.isActive(42)).toBeTruthy();

    state.resources = buildResourceIndex([device, peripheral]);
    const empty = mapStateToProps(state);
    expect(empty.toolSlots).toEqual([]);
    expect(empty.isActive(42)).toBeFalsy();
  });
});
