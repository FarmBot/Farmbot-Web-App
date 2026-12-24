import { Actions } from "../../../constants";
import { store } from "../../../redux/store";
import {
  cancelDemoMovement,
  DEMO_POSITION_PUBLISH_INTERVAL_MS,
  demoMovementActive,
  getDemoMovementPosition,
  getDemoMovementTarget,
  getDemoMovementSpeed,
  registerDemoMovementDriver,
  reportDemoMovementComplete,
  reportDemoMovementPosition,
  startDemoMovement,
} from "../movement";

const originalDispatch = store.dispatch;
const originalGetState = store.getState;
const mockDispatch = jest.fn();
const mockGetState = () => ({
  bot: {
    hardware: {
      location_data: { position: { x: 0, y: 0, z: 0 } },
    },
  },
});

describe("demo movement coordinator", () => {
  let unregisterMovementDriver: (() => void) | undefined;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(0);
    jest.clearAllMocks();
    (store as unknown as { dispatch: Function }).dispatch = mockDispatch;
    (store as unknown as { getState: Function }).getState = mockGetState;
    cancelDemoMovement();
    const clearPosition = registerDemoMovementDriver();
    clearPosition();
    unregisterMovementDriver = undefined;
  });

  afterEach(() => {
    unregisterMovementDriver?.();
    cancelDemoMovement();
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  afterAll(() => {
    (store as unknown as { dispatch: Function }).dispatch = originalDispatch;
    (store as unknown as { getState: Function }).getState = originalGetState;
  });

  it("normalizes and copies speed, and clears it on cancellation", () => {
    unregisterMovementDriver = registerDemoMovementDriver();
    const speed = { x: 50, y: 0, z: Infinity };
    const cancel = startDemoMovement({ x: 100, y: 0, z: 0 }, jest.fn(), speed);
    speed.x = 75;
    const snapshot = getDemoMovementSpeed();
    expect(snapshot).toEqual({ x: 50, y: 1, z: 100 });
    if (snapshot) { snapshot.x = 25; }
    expect(getDemoMovementSpeed()?.x).toEqual(50);
    cancel();
    expect(getDemoMovementSpeed()).toBeUndefined();
    startDemoMovement({ x: 100, y: 0, z: 0 }, jest.fn());
    expect(getDemoMovementSpeed()).toEqual({ x: 100, y: 100, z: 100 });
    cancelDemoMovement();
    expect(getDemoMovementSpeed()).toBeUndefined();
  });

  it("uses the next move's speed when completion starts it synchronously", () => {
    unregisterMovementDriver = registerDemoMovementDriver();
    const nextSpeed = { x: 25, y: 50, z: 75 };
    startDemoMovement({ x: 100, y: 0, z: 0 }, () => {
      expect(getDemoMovementSpeed()).toBeUndefined();
      startDemoMovement({ x: 200, y: 0, z: 0 }, jest.fn(), nextSpeed);
    }, { x: 50, y: 50, z: 50 });
    reportDemoMovementComplete({ x: 100, y: 0, z: 0 });
    expect(getDemoMovementSpeed()).toEqual(nextSpeed);
    reportDemoMovementComplete({ x: 200, y: 0, z: 0 });
    expect(getDemoMovementSpeed()).toBeUndefined();
  });

  it("completes asynchronously when no animation driver is mounted", () => {
    const onTargetReached = jest.fn();
    startDemoMovement({ x: 100, y: 200, z: 300 }, onTargetReached,
      { x: 50, y: 25, z: 75 });
    expect(getDemoMovementSpeed()).toEqual({ x: 50, y: 25, z: 75 });

    expect(mockDispatch).toHaveBeenCalledWith({
      type: Actions.DEMO_SET_POSITION,
      payload: { x: 0, y: 0, z: 0 },
    });
    expect(onTargetReached).not.toHaveBeenCalled();
    jest.runAllTimers();
    expect(mockDispatch).toHaveBeenCalledWith({
      type: Actions.DEMO_SET_POSITION,
      payload: { x: 100, y: 200, z: 300 },
    });
    expect(onTargetReached).toHaveBeenCalledTimes(1);
    expect(demoMovementActive()).toBeFalsy();
    expect(getDemoMovementSpeed()).toBeUndefined();
  });

  it("cancels the pending fallback completion", () => {
    const onTargetReached = jest.fn();
    const target = { x: 100, y: 200, z: 300 };
    startDemoMovement(target, onTargetReached);

    expect(demoMovementActive()).toBeTruthy();
    expect(cancelDemoMovement()).toEqual({ x: 0, y: 0, z: 0 });
    jest.runAllTimers();

    expect(demoMovementActive()).toBeFalsy();
    expect(onTargetReached).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalledWith({
      type: Actions.DEMO_SET_POSITION, payload: target,
    });
  });

  it("waits for a mounted driver to report the matching target", () => {
    unregisterMovementDriver = registerDemoMovementDriver();
    const onTargetReached = jest.fn();
    startDemoMovement({ x: 100, y: 0, z: 0 }, onTargetReached);

    jest.runAllTimers();
    reportDemoMovementComplete({ x: 99, y: 0, z: 0 });
    expect(onTargetReached).not.toHaveBeenCalled();
    reportDemoMovementComplete({ x: 100, y: 0, z: 0 });
    expect(onTargetReached).toHaveBeenCalledTimes(1);
  });

  it("notifies mounted drivers when a move needs animation", () => {
    const first = jest.fn();
    const second = jest.fn();
    const detach = registerDemoMovementDriver(first);
    unregisterMovementDriver = registerDemoMovementDriver(second);
    const target = { x: 100, y: 20, z: -10 };
    const reached = jest.fn();
    startDemoMovement(target, reached);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    detach();
    detach();
    jest.runAllTimers();
    expect(reached).not.toHaveBeenCalled();
    reportDemoMovementComplete(target);
    expect(reached).toHaveBeenCalledTimes(1);
    startDemoMovement({ ...target, x: 200 }, jest.fn());
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);
  });

  it("publishes progress without replacing the commanded target", () => {
    unregisterMovementDriver = registerDemoMovementDriver();
    const onTargetReached = jest.fn();
    const target = { x: 100, y: 200, z: 300 };
    startDemoMovement(target, onTargetReached);

    jest.advanceTimersByTime(Math.ceil(DEMO_POSITION_PUBLISH_INTERVAL_MS));
    reportDemoMovementPosition({ x: 40, y: 50, z: 60 });
    expect(mockDispatch).toHaveBeenCalledWith({
      type: Actions.DEMO_SET_POSITION,
      payload: { x: 40, y: 50, z: 60 },
    });
    expect(getDemoMovementTarget()).toEqual(target);
    expect(onTargetReached).not.toHaveBeenCalled();

    reportDemoMovementComplete(target);
    expect(getDemoMovementTarget()).toBeUndefined();
    expect(onTargetReached).toHaveBeenCalledTimes(1);
  });

  it("samples progress at 10 Hz while tracking each frame and exact arrival", () => {
    unregisterMovementDriver = registerDemoMovementDriver();
    const target = { x: 100, y: 200, z: 300 };
    startDemoMovement(target, jest.fn());
    mockDispatch.mockClear();

    reportDemoMovementPosition({ x: 10, y: 20, z: 30 });
    jest.setSystemTime(99);
    reportDemoMovementPosition({ x: 20, y: 30, z: 40 });
    expect(mockDispatch).not.toHaveBeenCalled();

    expect(getDemoMovementPosition()).toEqual({ x: 20, y: 30, z: 40 });

    jest.setSystemTime(100);
    reportDemoMovementPosition({ x: 30, y: 40, z: 50 });
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenLastCalledWith({
      type: Actions.DEMO_SET_POSITION,
      payload: { x: 30, y: 40, z: 50 },
    });

    reportDemoMovementComplete(target);
    expect(mockDispatch).toHaveBeenCalledTimes(2);
    expect(mockDispatch).toHaveBeenLastCalledWith({
      type: Actions.DEMO_SET_POSITION,
      payload: target,
    });
  });

  it("shares a waypoint sample and records departure after a dwell", () => {
    const target = { x: 20, y: 40, z: -60 };
    const reached = jest.fn();
    const state = mockGetState();
    (store as unknown as { getState: Function }).getState = () => state;
    unregisterMovementDriver = registerDemoMovementDriver();
    startDemoMovement(target, reached);
    jest.advanceTimersByTime(Math.ceil(DEMO_POSITION_PUBLISH_INTERVAL_MS));
    reportDemoMovementPosition(target);
    state.bot.hardware.location_data.position = target;
    mockDispatch.mockClear();
    reportDemoMovementComplete(target);
    startDemoMovement(target, reached);
    jest.runAllTimers();
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(reached).toHaveBeenCalledTimes(2);
    expect(demoMovementActive()).toBeFalsy();

    jest.advanceTimersByTime(2000);
    startDemoMovement({ ...target, x: 30 }, reached);
    expect(mockDispatch).toHaveBeenCalledWith({
      type: Actions.DEMO_SET_POSITION, payload: target,
    });
  });

  it("publishes an exact target even within the completion tolerance", () => {
    const target = { x: 0, y: 0.005, z: 0 };
    const reached = jest.fn();
    startDemoMovement(target, reached);
    jest.runAllTimers();
    expect(mockDispatch).toHaveBeenLastCalledWith({
      type: Actions.DEMO_SET_POSITION, payload: target,
    });
    expect(reached).toHaveBeenCalledTimes(1);
  });

  it("completes a zero-distance movement without waiting for a rerender", () => {
    const onStart = jest.fn();
    unregisterMovementDriver = registerDemoMovementDriver(onStart);
    const onTargetReached = jest.fn();
    reportDemoMovementPosition({ x: 100, y: 0, z: 0 });
    startDemoMovement({ x: 100, y: 0, z: 0 }, onTargetReached);

    expect(onStart).not.toHaveBeenCalled();
    jest.runAllTimers();
    expect(onTargetReached).toHaveBeenCalledTimes(1);
  });

  it("completes when the last animation driver unmounts", () => {
    unregisterMovementDriver = registerDemoMovementDriver();
    const onTargetReached = jest.fn();
    startDemoMovement({ x: 100, y: 0, z: 0 }, onTargetReached);

    unregisterMovementDriver();
    unregisterMovementDriver = undefined;
    jest.runAllTimers();
    expect(onTargetReached).toHaveBeenCalledTimes(1);
  });

  it("cancels a movement and ignores its stale completion", () => {
    unregisterMovementDriver = registerDemoMovementDriver();
    const onTargetReached = jest.fn();
    const cancel = startDemoMovement(
      { x: 100, y: 0, z: 0 },
      onTargetReached,
    );
    reportDemoMovementPosition({ x: 40, y: 0, z: 0 });

    cancel();
    expect(cancelDemoMovement()).toEqual({ x: 40, y: 0, z: 0 });
    reportDemoMovementComplete({ x: 100, y: 0, z: 0 });
    expect(onTargetReached).not.toHaveBeenCalled();
  });
});
