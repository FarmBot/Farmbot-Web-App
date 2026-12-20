import {
  buildResourceIndex,
} from "../../../__test_support__/resource_index_builder";
import {
  fakeFbosConfig,
  fakeFarmwareEnv,
  fakeFirmwareConfig,
  fakeWebAppConfig,
} from "../../../__test_support__/fake_state/resources";
let mockResources = buildResourceIndex([]);
let mockLocked = false;
let mockBotPosition = { x: 0, y: 0, z: 0 };

import { TOAST_OPTIONS } from "../../../toast/constants";
import { Actions } from "../../../constants";
import { error, info } from "../../../toast/toast";
import { store } from "../../../redux/store";
import {
  eStop, expandActions, getPinValuesAfterActions, getPositionAfterActions,
  runActions,
  runDemoMovementCommand, setCurrent,
} from "../actions";
import * as lodash from "lodash";
import * as crud from "../../../api/crud";
import { TaggedLog } from "farmbot";
import {
  getDemoMovementTarget,
  getDemoMovementSpeed,
  getDemoMovementStopVersion,
  registerDemoMovementDriver,
  reportDemoMovementComplete,
  reportDemoMovementPosition,
  startDemoMovement,
} from "../movement";

const originalDispatch = store.dispatch;
const originalGetState = store.getState;
const mockDispatch = jest.fn();
let randomSpy: jest.SpyInstance;
const mockGetState = () => ({
  resources: mockResources,
  bot: {
    hardware: {
      location_data: { position: mockBotPosition },
      informational_settings: { locked: mockLocked },
    },
  },
});

describe("runActions()", () => {
  let unregisterMovementDriver: (() => void) | undefined;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
    randomSpy = jest.spyOn(lodash, "random").mockReturnValue(0);
    console.log = jest.fn();
    mockLocked = false;
    mockBotPosition = { x: 0, y: 0, z: 0 };
    mockResources = buildResourceIndex([
      fakeFirmwareConfig(),
      fakeFbosConfig(),
      fakeWebAppConfig(),
    ]);
    sessionStorage.removeItem("soilSurfaceTriangles");
    (store as unknown as { dispatch: Function }).dispatch = mockDispatch;
    (store as unknown as { getState: Function }).getState = mockGetState;
    eStop();
    mockDispatch.mockClear();
    unregisterMovementDriver = undefined;
  });

  afterEach(() => {
    unregisterMovementDriver?.();
    eStop();
    randomSpy.mockRestore();
  });

  it("runs actions", () => {
    jest.useFakeTimers();
    runActions(
      [
        { type: "send_message", args: ["info", "Hello, world!", "toast", "{}"] },
      ],
    );
    jest.runAllTimers();
    expect(info).toHaveBeenCalledWith("Hello, world!", TOAST_OPTIONS().info);
  });

  const logBatches = (): TaggedLog[][] =>
    mockDispatch.mock.calls
      .filter(([action]) => action?.type == Actions.BATCH_INIT)
      .map(([action]) => action.payload);

  it("saves logs in order and continues after a failure", async () => {
    jest.useFakeTimers();
    const save = jest.spyOn(crud, "save");
    try {
      const position = JSON.stringify({ x: 1, y: 2, z: 3 });
      runActions([
        { type: "send_message", args: ["info", "X={{x}}", "", position] },
        { type: "send_message", args: ["success", "Done", "toast", position, 2] },
        { type: "wait_ms", args: [500] },
        { type: "send_message", args: ["warn", "Next", "", position] },
      ]);
      jest.runOnlyPendingTimers();
      jest.advanceTimersByTime(499);
      expect(logBatches()).toHaveLength(1);
      const [first, second] = logBatches()[0];
      expect(first.body).toMatchObject({ message: "X=1", x: 1, y: 2, z: 3 });
      expect(second.body).toMatchObject({
        type: "success", message: "Done", channels: ["toast"], verbosity: 2,
      });
      expect(info).toHaveBeenCalledWith("Done", TOAST_OPTIONS().success);
      jest.advanceTimersByTime(1);
      const third = logBatches()[1][0];
      expect(third.body.message).toEqual("Next");
      mockResources = buildResourceIndex([first, second, third]);
      expect(save).not.toHaveBeenCalled();
      const firstSave = Promise.withResolvers<void>();
      mockDispatch.mockReturnValueOnce(firstSave.promise);
      jest.advanceTimersByTime(19500);
      expect(save.mock.calls).toEqual([[first.uuid]]);
      jest.advanceTimersByTime(500);
      expect(save).toHaveBeenCalledTimes(1);
      firstSave.reject(Error("offline"));
      await Promise.resolve();
      jest.runOnlyPendingTimers();
      expect(save.mock.calls).toEqual([[first.uuid], [second.uuid]]);
      await Promise.resolve();
      jest.runOnlyPendingTimers();
      expect(save).toHaveBeenLastCalledWith(third.uuid);
      expect(save).toHaveBeenCalledTimes(3);
      await Promise.resolve();
    } finally {
      save.mockRestore();
    }
  });

  it("keeps distinct log IDs and skips saves for replaced logs", async () => {
    jest.useFakeTimers();
    const save = jest.spyOn(crud, "save");
    try {
      runActions([
        { type: "send_message", args: ["info", "Ready", "toast", "{}"] },
        { type: "send_message", args: ["info", "Ready", "toast", "{}"] },
      ]);
      jest.runOnlyPendingTimers();
      const [a, b] = logBatches()[0];
      expect(a.uuid).not.toBe(b.uuid);
      mockResources = buildResourceIndex([b]);
      jest.runAllTimers();
      expect(save.mock.calls).toEqual([[b.uuid]]);
      await Promise.resolve();
    } finally {
      save.mockRestore();
    }
  });

  it("yields to emergency stop during a burst of messages", () => {
    jest.useFakeTimers();
    runActions(lodash.range(50).map(i => ({
      type: "send_message", args: ["info", "Sample " + i, "", "{}"],
    })));
    jest.runOnlyPendingTimers();
    eStop();
    jest.runAllTimers();
    expect(logBatches()).toHaveLength(1);
    expect(logBatches()[0].length).toBeLessThan(50);
  });

  it("shows an error for invalid message types", () => {
    jest.useFakeTimers();
    runActions(
      [
        { type: "send_message", args: ["nope", "Hello, world!", "toast", "{}"] },
      ],
    );
    jest.runAllTimers();
    expect(error).toHaveBeenCalledWith("Invalid message type: nope");
    expect(info).not.toHaveBeenCalled();
  });

  it("runs actions: missing", () => {
    jest.useFakeTimers();
    runActions(
      [
        { type: "wait_ms", args: [10000] },
        { type: "send_message", args: ["info", "Hello, world!", "toast", "{}"] },
      ],
    );
    eStop();
    jest.runAllTimers();
    expect(info).not.toHaveBeenCalled();
  });

  it("runs actions: eStop only notifies once", () => {
    mockLocked = true;
    jest.useFakeTimers();
    runActions(
      [
        { type: "wait_ms", args: [1000] },
        { type: "wait_ms", args: [1000] },
        { type: "wait_ms", args: [1000] },
      ],
    );
    jest.runAllTimers();
    expect(info).toHaveBeenCalledTimes(1);
  });

  it("executes queued moves with their own speed percentages", () => {
    jest.useFakeTimers();
    unregisterMovementDriver = registerDemoMovementDriver();
    reportDemoMovementPosition({ x: 0, y: 0, z: 0 });
    setCurrent({ x: 0, y: 0, z: 0 });
    runActions(expandActions([
      { type: "move_absolute", args: [100, 0, 0, 50] },
      { type: "move_relative", args: [100, 0, 0, 25] },
      { type: "move_absolute", args: [300, 0, 0] },
    ], []));
    jest.runAllTimers();
    expect(getDemoMovementSpeed()).toEqual({ x: 50, y: 50, z: 50 });
    reportDemoMovementComplete({ x: 100, y: 0, z: 0 });
    jest.runAllTimers();
    expect(getDemoMovementSpeed()).toEqual({ x: 25, y: 25, z: 25 });
    reportDemoMovementComplete({ x: 200, y: 0, z: 0 });
    jest.runAllTimers();
    expect(getDemoMovementSpeed()).toEqual({ x: 100, y: 100, z: 100 });
    reportDemoMovementComplete({ x: 300, y: 0, z: 0 });
    jest.runAllTimers();
    expect(getDemoMovementSpeed()).toBeUndefined();
  });

  it("waits for the movement callback before continuing", () => {
    jest.useFakeTimers();
    unregisterMovementDriver = registerDemoMovementDriver();
    reportDemoMovementPosition({ x: 0, y: 0, z: 0 });
    runActions([
      { type: "busy", args: [1] },
      { type: "animated_move_absolute", args: [100, 0, 0] },
      { type: "busy", args: [0] },
    ]);

    jest.runAllTimers();
    expect(getDemoMovementTarget()).toEqual({ x: 100, y: 0, z: 0 });
    expect(mockDispatch).not.toHaveBeenCalledWith({
      type: Actions.DEMO_SET_BUSY,
      payload: false,
    });

    reportDemoMovementComplete({ x: 100, y: 0, z: 0 });
    jest.runAllTimers();
    expect(mockDispatch).toHaveBeenCalledWith({
      type: Actions.DEMO_SET_BUSY,
      payload: false,
    });
  });

  it("runs direct movement commands through the existing queue", () => {
    jest.useFakeTimers();
    unregisterMovementDriver = registerDemoMovementDriver();
    reportDemoMovementPosition({ x: 0, y: 0, z: 0 });

    runDemoMovementCommand({
      type: "move_relative",
      position: { x: 100, y: 0, z: 0 },
    });
    jest.runAllTimers();

    expect(getDemoMovementTarget()).toEqual({ x: 100, y: 0, z: 0 });
    expect(mockDispatch).toHaveBeenCalledWith({
      type: Actions.DEMO_SET_BUSY,
      payload: true,
    });
    expect(mockDispatch).not.toHaveBeenCalledWith({
      type: Actions.DEMO_SET_BUSY,
      payload: false,
    });

    reportDemoMovementComplete({ x: 100, y: 0, z: 0 });
    jest.runAllTimers();
    expect(mockDispatch).toHaveBeenCalledWith({
      type: Actions.DEMO_SET_BUSY,
      payload: false,
    });
  });

  it("serializes direct movement commands with queued actions", () => {
    jest.useFakeTimers();
    unregisterMovementDriver = registerDemoMovementDriver();
    reportDemoMovementPosition({ x: 0, y: 0, z: 0 });
    runActions([
      { type: "animated_move_absolute", args: [100, 0, 0] },
    ]);
    runDemoMovementCommand({
      type: "move_absolute",
      position: { x: 200, y: 0, z: 0 },
    });

    jest.runAllTimers();
    expect(getDemoMovementTarget()).toEqual({ x: 100, y: 0, z: 0 });
    reportDemoMovementComplete({ x: 100, y: 0, z: 0 });
    jest.runAllTimers();
    expect(getDemoMovementTarget()).toEqual({ x: 200, y: 0, z: 0 });
    reportDemoMovementComplete({ x: 200, y: 0, z: 0 });
    jest.runAllTimers();
  });

  it("runs direct all-axis homing in Z, Y, X order", () => {
    jest.useFakeTimers();
    unregisterMovementDriver = registerDemoMovementDriver();
    mockBotPosition = { x: 100, y: 200, z: 300 };
    reportDemoMovementPosition(mockBotPosition);

    runDemoMovementCommand({ type: "find_home", axis: "all" });
    jest.runAllTimers();

    expect(getDemoMovementTarget()).toEqual({ x: 100, y: 200, z: 0 });
    reportDemoMovementComplete({ x: 100, y: 200, z: 0 });
    jest.runAllTimers();
    expect(getDemoMovementTarget()).toEqual({ x: 100, y: 0, z: 0 });
    reportDemoMovementComplete({ x: 100, y: 0, z: 0 });
    jest.runAllTimers();
    expect(getDemoMovementTarget()).toEqual({ x: 0, y: 0, z: 0 });
    reportDemoMovementComplete({ x: 0, y: 0, z: 0 });
    jest.runAllTimers();

    expect(mockDispatch).toHaveBeenCalledWith({
      type: Actions.DEMO_SET_BUSY,
      payload: false,
    });
  });

  it("runs a direct single-axis Go Home command", () => {
    jest.useFakeTimers();
    unregisterMovementDriver = registerDemoMovementDriver();
    mockBotPosition = { x: 100, y: 200, z: 300 };
    reportDemoMovementPosition(mockBotPosition);

    runDemoMovementCommand({ type: "go_to_home", axis: "y" });
    jest.runAllTimers();

    expect(getDemoMovementTarget()).toEqual({ x: 100, y: 0, z: 300 });
    reportDemoMovementComplete({ x: 100, y: 0, z: 300 });
    jest.runAllTimers();
  });

  it("cancels remaining direct homing targets on E-stop", () => {
    jest.useFakeTimers();
    unregisterMovementDriver = registerDemoMovementDriver();
    mockBotPosition = { x: 100, y: 200, z: 300 };
    reportDemoMovementPosition(mockBotPosition);
    runDemoMovementCommand({ type: "go_to_home", axis: "all" });
    jest.runAllTimers();

    expect(getDemoMovementTarget()).toEqual({ x: 100, y: 200, z: 0 });
    reportDemoMovementPosition({ x: 100, y: 200, z: 150 });
    eStop();
    reportDemoMovementComplete({ x: 100, y: 200, z: 0 });
    jest.runAllTimers();

    expect(getDemoMovementTarget()).toBeUndefined();
    expect(mockDispatch).toHaveBeenCalledWith({
      type: Actions.DEMO_SET_POSITION,
      payload: { x: 100, y: 200, z: 150 },
    });
  });

  it("runs semantic movement targets one at a time", () => {
    jest.useFakeTimers();
    unregisterMovementDriver = registerDemoMovementDriver();
    reportDemoMovementPosition({ x: 0, y: 0, z: 0 });
    runActions([
      { type: "animated_move_absolute", args: [100, 0, 0] },
      { type: "animated_move_absolute", args: [200, 0, 0] },
    ]);

    jest.runAllTimers();
    expect(mockDispatch).not.toHaveBeenCalledWith({
      type: Actions.DEMO_SET_POSITION,
      payload: { x: 200, y: 0, z: 0 },
    });
    reportDemoMovementComplete({ x: 100, y: 0, z: 0 });
    jest.runAllTimers();
    expect(getDemoMovementTarget()).toEqual({ x: 200, y: 0, z: 0 });
    expect(mockDispatch).not.toHaveBeenCalledWith({
      type: Actions.DEMO_SET_POSITION,
      payload: { x: 200, y: 0, z: 0 },
    });
    reportDemoMovementComplete({ x: 200, y: 0, z: 0 });
  });

  it("starts a wait only after the movement reaches its target", () => {
    jest.useFakeTimers();
    unregisterMovementDriver = registerDemoMovementDriver();
    reportDemoMovementPosition({ x: 0, y: 0, z: 0 });
    runActions([
      { type: "animated_move_absolute", args: [100, 0, 0] },
      { type: "wait_ms", args: [1000] },
      { type: "busy", args: [0] },
    ]);
    jest.runAllTimers();

    reportDemoMovementComplete({ x: 100, y: 0, z: 0 });
    jest.advanceTimersByTime(999);
    expect(mockDispatch).not.toHaveBeenCalledWith({
      type: Actions.DEMO_SET_BUSY,
      payload: false,
    });
    jest.advanceTimersByTime(1);
    expect(mockDispatch).toHaveBeenCalledWith({
      type: Actions.DEMO_SET_BUSY,
      payload: false,
    });
  });

  it("uses the live position during travel unless given a starting point", () => {
    unregisterMovementDriver = registerDemoMovementDriver();
    const target = { x: 100, y: 0, z: 0 };
    startDemoMovement(target, jest.fn());
    const position = { x: 40, y: 0, z: 0 };
    reportDemoMovementPosition(position);
    expect(getPositionAfterActions([], [])).toEqual(position);
    expect(getPositionAfterActions([], [], mockBotPosition))
      .toEqual(mockBotPosition);
    reportDemoMovementComplete(target);
  });

  it("freezes at the rendered position on emergency stop", () => {
    jest.useFakeTimers();
    unregisterMovementDriver = registerDemoMovementDriver();
    reportDemoMovementPosition({ x: 0, y: 0, z: 0 });
    runActions([
      { type: "animated_move_absolute", args: [100, 0, 0] },
      { type: "busy", args: [0] },
    ]);
    jest.runAllTimers();
    reportDemoMovementPosition({ x: 40, y: 0, z: 0 });
    const previousStopVersion = getDemoMovementStopVersion();

    eStop();
    expect(getDemoMovementStopVersion()).toEqual(previousStopVersion + 1);
    reportDemoMovementComplete({ x: 100, y: 0, z: 0 });
    jest.runAllTimers();
    expect(mockDispatch).toHaveBeenCalledWith({
      type: Actions.DEMO_SET_POSITION,
      payload: { x: 40, y: 0, z: 0 },
    });
    expect(mockDispatch).not.toHaveBeenCalledWith({
      type: Actions.DEMO_SET_BUSY,
      payload: false,
    });
  });
});

describe("getPinValuesAfterActions()", () => {
  let getStateMock: jest.Mock;
  let pins: Record<number, { value: number; mode: number } | undefined>
    | undefined;

  beforeEach(() => {
    pins = { 9: { value: 1, mode: 0 }, 5: undefined };
    getStateMock = jest.fn(() => ({
      ...mockGetState(),
      bot: { hardware: { ...mockGetState().bot.hardware, pins } },
    }));
    (store as unknown as { getState: Function }).getState = getStateMock;
  });

  afterEach(() => {
    (store as unknown as { getState: Function }).getState = originalGetState;
  });

  it("copies persisted values and defaults missing entries to zero", () => {
    const values = getPinValuesAfterActions([]);
    expect(values).toEqual({ 9: 1, 5: 0 });
    values[9] = 0;
    expect(pins?.[9]?.value).toEqual(1);
  });

  it("handles missing persisted pins", () => {
    pins = undefined;
    expect(getPinValuesAfterActions([])).toEqual({});
  });

  it("replays writes and toggles in order without changing the snapshot", () => {
    const snapshot = { 9: 1 };
    expect(getPinValuesAfterActions([
      { type: "write_pin", args: [9, "digital", 0] },
      { type: "toggle_pin", args: [9] },
      { type: "toggle_pin", args: [9] },
      { type: "write_pin", args: [5, "analog", 120] },
      { type: "toggle_pin", args: [99] },
      { type: "read_pin", args: [9, "digital"] },
    ], snapshot)).toEqual({ 9: 0, 5: 120, 99: 1 });
    expect(snapshot).toEqual({ 9: 1 });
    expect(getStateMock).not.toHaveBeenCalled();
  });
});

describe("expandActions()", () => {
  const defaultMove = (x: number, y = 0, z = 0) => ({
    type: "animated_move_absolute",
    args: [x, y, z],
  });
  const defaultXAxisMovement = (target: number) => {
    return [
      { type: "busy", args: [1] },
      defaultMove(target),
      { type: "busy", args: [0] },
    ];
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
    randomSpy = jest.spyOn(lodash, "random").mockReturnValue(0);
    setCurrent({ x: 0, y: 0, z: 0 });
    console.log = jest.fn();
    mockResources = buildResourceIndex([
      fakeFirmwareConfig(),
      fakeFbosConfig(),
      fakeWebAppConfig(),
    ]);
    mockLocked = false;
    (store as unknown as { dispatch: Function }).dispatch = mockDispatch;
    (store as unknown as { getState: Function }).getState = mockGetState;
  });

  afterEach(() => {
    randomSpy.mockRestore();
    sessionStorage.removeItem("soilSurfaceTriangles");
    (store as unknown as { getState: Function }).getState = originalGetState;
  });

  it("predicts position without expanding nonmovement actions", () => {
    mockBotPosition = { x: 10, y: 20, z: 0 };
    expect(getPositionAfterActions([
      { type: "move_relative", args: [5, 10, 0] },
      { type: "detect_weeds", args: [] },
      { type: "read_pin", args: [5] },
    ], [])).toEqual({ x: 15, y: 30, z: 0 });
    expect(randomSpy).not.toHaveBeenCalled();
    expect(mockBotPosition).toEqual({ x: 10, y: 20, z: 0 });
  });

  it("predicts position from the supplied starting position", () => {
    expect(getPositionAfterActions([
      { type: "animated_move_absolute", args: [10, 20, 0] },
      { type: "move_relative", args: [5, 10, 0] },
    ], undefined, { x: 100, y: 200, z: 0 }))
      .toEqual({ x: 15, y: 30, z: 0 });
    expect(getPositionAfterActions([], [], { x: 100, y: 200, z: 0 }))
      .toEqual({ x: 100, y: 200, z: 0 });
  });

  it.each(["x", "y", "z"])(
    "requires homing when %s is unknown", axis => {
      const position = { x: 0, y: 0, z: 0, [axis]: undefined };
      const state = mockGetState();
      (store as unknown as { getState: Function }).getState = () => ({
        ...state,
        bot: {
          ...state.bot,
          hardware: {
            ...state.bot.hardware,
            location_data: { position },
          },
        },
      });
      expect(getPositionAfterActions([], [])).toBeUndefined();
      expect(getPositionAfterActions([
        { type: "find_home", args: ["z"] },
        { type: "find_home", args: ["all"] },
        { type: "move_relative", args: [10, 20, 0] },
      ], [])).toEqual({ x: 10, y: 20, z: 0 });
    });

  it.each(["move_absolute", "move_relative"] as const)(
    "preserves %s speed through repeated expansion", type => {
      const actions = expandActions([{ type, args: [100, 0, 0, 50] }], []);
      const movement = actions.find(a => a.type == "animated_move_absolute");
      expect(movement?.speed).toEqual({ x: 50, y: 50, z: 50 });
      expect(expandActions(actions, []).find(a =>
        a.type == "animated_move_absolute")?.speed).toEqual(movement?.speed);
    });

  it.each(["safe_z", "axis_order"])(
    "propagates per-axis speed to every %s segment", kind => {
      const routing = { kind, args: {} };
      if (kind == "axis_order") {
        Object.assign(routing.args, { grouping: "x,y,z", route: "in_order" });
      }
      const actions = expandActions([{
        type: "_move",
        args: [JSON.stringify([
          { kind: "axis_overwrite", args: {
            axis: "all", axis_operand: { kind: "numeric", args: { number: 100 } },
          } },
          { kind: "speed_overwrite", args: {
            axis: "x", speed_setting: { kind: "numeric", args: { number: 25 } },
          } },
          routing,
        ])],
      }], []).filter(action => action.type == "animated_move_absolute");
      expect(actions).toHaveLength(3);
      actions.map(action =>
        expect(action.speed).toEqual({ x: 25, y: 100, z: 100 }));
    });

  it("preserves the fourth speed argument of internal animated moves", () => {
    expect(expandActions([
      { type: "animated_move_absolute", args: [100, 0, 0, 50] },
    ], [])).toEqual([{
      ...defaultMove(100), speed: { x: 50, y: 50, z: 50 },
    }]);
  });

  it("expands an absolute movement to one target", () => {
    expect(expandActions([
      { type: "move_absolute", args: [300, 0, 0] },
    ], [])).toEqual(defaultXAxisMovement(300));
  });

  it("retains an already resolved animated movement", () => {
    expect(expandActions([
      { type: "animated_move_absolute", args: [100, 200, 0] },
    ], [])).toEqual([
      { type: "animated_move_absolute", args: [100, 200, 0] },
    ]);
  });

  it("does not expand a digital read into a pin write", () => {
    expect(expandActions([
      { type: "read_pin", args: [9, "digital"] },
    ], [])).toEqual([]);
    expect(randomSpy).not.toHaveBeenCalled();
  });

  it("expands an analog pin read", () => {
    randomSpy.mockReturnValue(1024);
    expect(expandActions([
      { type: "read_pin", args: [5] },
    ], [])).toEqual([
      { type: "sensor_reading", args: [5, 0, 0, 0] },
      { type: "write_pin", args: [5, "analog", 1024] },
    ]);
    expect(randomSpy).toHaveBeenCalledWith(0, 1024);
  });

  it("expands a relative movement to one target", () => {
    setCurrent({ x: 100, y: 200, z: 0 });
    expect(expandActions([
      { type: "move_relative", args: [25, 25, 0] },
    ], [])).toEqual([
      { type: "busy", args: [1] },
      defaultMove(125, 225, 0),
      { type: "busy", args: [0] },
    ]);
  });

  it("preserves ordered homing targets", () => {
    setCurrent({ x: 100, y: 200, z: 300 });
    expect(expandActions([
      { type: "find_home", args: ["all"] },
    ], [])).toEqual([
      { type: "busy", args: [1] },
      defaultMove(100, 200, 0),
      defaultMove(100, 0, 0),
      defaultMove(0, 0, 0),
      { type: "busy", args: [0] },
    ]);
  });

  it("preserves computed axis-order submoves", () => {
    const moveItems = JSON.stringify([
      {
        kind: "axis_overwrite",
        args: {
          axis: "all",
          axis_operand: {
            kind: "coordinate",
            args: { x: 100, y: 200, z: -300 },
          },
        },
      },
      {
        kind: "axis_order",
        args: { grouping: "x,y,z", route: "in_order" },
      },
    ]);
    expect(expandActions([
      { type: "_move", args: [moveItems] },
    ], [])).toEqual([
      { type: "busy", args: [1] },
      defaultMove(100, 0, 0),
      defaultMove(100, 200, 0),
      defaultMove(100, 200, -300),
      { type: "busy", args: [0] },
    ]);
  });

  it("expands a move with its captured variables", () => {
    const moveItems = JSON.stringify([{
      kind: "axis_overwrite",
      args: {
        axis: "all",
        axis_operand: {
          kind: "identifier",
          args: { label: "Location" },
        },
      },
    }]);
    expect(expandActions([{
      type: "_move",
      args: [moveItems],
      variables: [{
        kind: "parameter_application",
        args: {
          label: "Location",
          data_value: {
            kind: "coordinate",
            args: { x: 100, y: 200, z: -300 },
          },
        },
      }],
    }], [])).toEqual([
      { type: "busy", args: [1] },
      defaultMove(100, 200, -300),
      { type: "busy", args: [0] },
    ]);
  });

  it("expands movement warnings", () => {
    expect(expandActions([
      { type: "_move", args: [JSON.stringify([{ kind: "foo", args: {} }])] },
    ], [])).toEqual([
      {
        type: "send_message",
        args: [
          "warn",
          "not yet supported: item kind: foo",
          "",
          "{\"x\":0,\"y\":0,\"z\":0}",
        ],
      },
      { type: "busy", args: [1] },
      { type: "animated_move_absolute", args: [0, 0, 0] },
      { type: "busy", args: [0] },
    ]);
  });

  it("expands take_photo", () => {
    expect(expandActions([
      { type: "take_photo", args: [] },
    ], [])).toEqual([
      {
        type: "send_message",
        args: [
          "info",
          "Taking photo",
          "",
          "{\"x\":0,\"y\":0,\"z\":0}",
          3,
        ],
      },
      { type: "wait_ms", args: [2000] },
      { type: "take_photo", args: [0, 0, 0] },
      {
        type: "send_message",
        args: [
          "info",
          "Uploaded image:",
          "",
          "{\"x\":0,\"y\":0,\"z\":0}",
          3,
        ],
      },
    ]);
  });

  it("doesn't re-expand take_photo", () => {
    const expanded = expandActions([
      { type: "take_photo", args: [] },
    ], []);
    expect(expandActions(expanded, [])).toEqual(expanded);
  });

  it("doesn't replace resolved message positions", () => {
    setCurrent({ x: 0, y: 0, z: 0 });
    const expanded = expandActions([
      { type: "send_message", args: ["info", "message", "toast"] },
      { type: "move_absolute", args: [100, 0, 0] },
    ], []);
    setCurrent({ x: 100, y: 0, z: 0 });
    expect(expandActions(expanded, [])).toEqual(expanded);
  });

  it("replaces invalid resolved message positions", () => {
    setCurrent({ x: 1, y: 2, z: 3 });
    expect(expandActions([{
      type: "send_message",
      args: ["info", "message", "toast", "{"],
    }], [])).toEqual([{
      type: "send_message",
      args: ["info", "message", "toast", "{\"x\":1,\"y\":2,\"z\":3}"],
    }]);
  });

  it("expands calibrate_camera", () => {
    expect(expandActions([
      { type: "calibrate_camera", args: [] },
    ], [])).toEqual([
      {
        type: "send_message",
        args: [
          "info",
          "Calibrating camera",
          "",
          "{\"x\":0,\"y\":0,\"z\":0}",
          3,
        ],
      },
      { type: "wait_ms", args: [3000] },
      {
        type: "send_message",
        args: [
          "success",
          "Camera calibration complete.",
          "toast",
          "{\"x\":0,\"y\":0,\"z\":0}",
          3,
        ],
      },
    ]);
  });

  it("expands detect_weeds", () => {
    const useBounds = fakeFarmwareEnv();
    useBounds.body.key = "WEED_DETECTOR_use_bounds";
    useBounds.body.value = "\"FALSE\"";
    mockResources = buildResourceIndex([
      fakeFirmwareConfig(),
      fakeFbosConfig(),
      fakeWebAppConfig(),
      useBounds,
    ]);
    randomSpy.mockReset()
      .mockReturnValueOnce(2)
      .mockReturnValueOnce(-240)
      .mockReturnValueOnce(-320)
      .mockReturnValueOnce(10)
      .mockReturnValueOnce(240)
      .mockReturnValueOnce(320)
      .mockReturnValueOnce(30);
    expect(expandActions([
      { type: "detect_weeds", args: [] },
    ], [])).toEqual([
      {
        type: "send_message",
        args: [
          "info",
          "Running weed detector",
          "",
          "{\"x\":0,\"y\":0,\"z\":0}",
          3,
        ],
      },
      { type: "wait_ms", args: [3000] },
      {
        type: "camera_points",
        args: [JSON.stringify({
          name: "Weed",
          pointer_type: "Weed",
          x: -240,
          y: -320,
          z: -500,
          meta: { color: "red", created_by: "plant-detection" },
          radius: 10,
          plant_stage: "pending",
        }), JSON.stringify({
          name: "Weed",
          pointer_type: "Weed",
          x: 240,
          y: 320,
          z: -500,
          meta: { color: "red", created_by: "plant-detection" },
          radius: 30,
          plant_stage: "pending",
        })],
      },
    ]);
    expect(randomSpy.mock.calls).toEqual([
      [2, 5],
      [-240, 240],
      [-320, 320],
      [10, 30],
      [-240, 240],
      [-320, 320],
      [10, 30],
    ]);
  });

  it.each([
    [-425.4, -425],
    [-425.6, -426],
  ])("rounds detected weed Z from %s to %s", (soilHeight, expectedZ) => {
    sessionStorage.setItem("soilSurfaceTriangles", JSON.stringify([
      [0, 0, soilHeight, 100, 0, soilHeight, 0, 100, soilHeight],
    ]));
    randomSpy.mockReset()
      .mockReturnValueOnce(2)
      .mockReturnValue(10);
    const weeds = expandActions([
      { type: "detect_weeds", args: [] },
    ], []).find(a => a.type == "camera_points")?.args;
    expect(weeds).toHaveLength(2);
    expect(weeds?.map(weed => JSON.parse("" + weed).z))
      .toEqual([expectedZ, expectedZ]);
  });

  it("keeps detected weeds inside garden bounds when configured", () => {
    randomSpy.mockReset()
      .mockReturnValueOnce(2)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(10)
      .mockReturnValueOnce(240)
      .mockReturnValueOnce(320)
      .mockReturnValueOnce(30);
    const weeds = expandActions([
      { type: "detect_weeds", args: [] },
    ], []).find(a => a.type == "camera_points")?.args;
    expect(weeds?.map(weed => JSON.parse("" + weed)))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ x: 0, y: 0 }),
        expect.objectContaining({ x: 240, y: 320 }),
      ]));
    expect(randomSpy.mock.calls).toEqual([
      [2, 5],
      [0, 240],
      [0, 320],
      [10, 30],
      [0, 240],
      [0, 320],
      [10, 30],
    ]);
  });

  it("saves camera results in a garden with room", () => {
    jest.useFakeTimers();
    const actions = expandActions([{ type: "measure_soil_height", args: [] }], []);
    runActions(actions.filter(a => a.type == "camera_points"));
    jest.runAllTimers();
    expect(mockDispatch).toHaveBeenCalledWith(expect.any(Function));
  });

  it("previews camera results when the garden fills before execution", () => {
    jest.useFakeTimers();
    const actions = expandActions([{ type: "measure_soil_height", args: [] }], []);
    lodash.range(1000).forEach(i => {
      mockResources.index.byKind.Point["point" + i] = "point" + i;
    });
    expect(actions.map(a => a.type)).toEqual([
      "send_message", "wait_ms", "camera_points",
    ]);
    runActions(actions);
    jest.runAllTimers();
    expect(info).toHaveBeenCalledWith(
      "Point limit reached. Camera results will last until reload.");
    expect(mockDispatch).toHaveBeenCalledWith({
      type: Actions.BATCH_INIT,
      payload: [expect.objectContaining({
        kind: "Point", body: expect.objectContaining({ name: "Soil Height" }),
      })],
    });
  });

  it("expands measure_soil_height", () => {
    const fbosConfig = fakeFbosConfig();
    fbosConfig.body.soil_height = -425;
    mockResources = buildResourceIndex([fbosConfig]);
    randomSpy.mockReturnValue(50);
    expect(expandActions([
      { type: "measure_soil_height", args: [] },
    ], [])).toEqual([
      {
        type: "send_message",
        args: [
          "info",
          "Executing Measure Soil Height",
          "",
          "{\"x\":0,\"y\":0,\"z\":0}",
          3,
        ],
      },
      { type: "wait_ms", args: [3000] },
      {
        type: "camera_points",
        args: [JSON.stringify({
          name: "Soil Height",
          pointer_type: "GenericPointer",
          x: 0,
          y: 0,
          z: -375,
          meta: { at_soil_level: "true" },
          radius: 0,
        })],
      },
    ]);
    expect(randomSpy).toHaveBeenCalledWith(-50, 50);

    fbosConfig.body.soil_height = undefined;
    mockResources = buildResourceIndex([fbosConfig]);
    randomSpy.mockReturnValue(0);
    const fallback = expandActions([
      { type: "measure_soil_height", args: [] },
    ], []).find(action => action.type == "camera_points");
    expect(JSON.parse("" + fallback?.args[0]).z).toEqual(-500);
  });
});

afterAll(() => {
  (store as unknown as { dispatch: Function }).dispatch = originalDispatch;
  (store as unknown as { getState: Function }).getState = originalGetState;
});
