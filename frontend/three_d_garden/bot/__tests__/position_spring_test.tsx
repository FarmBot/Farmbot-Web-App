import { act, renderHook } from "@testing-library/react";
import { addEffect, useFrame } from "@react-three/fiber";
import {
  BOT_POSITION_SPRING,
  createBotPositionSnapshotStore,
  MechanicalPositionState,
  stepMechanicalAxis,
  stepMechanicalPosition,
  useBotPositionSpring,
} from "../position_spring";
import { PositionConfig } from "../../config";

describe("bot position spring", () => {
  it("caps each axis independently using its speed percentage", () => {
    const next = stepMechanicalPosition({
      position: { x: 0, y: 0, z: 0 },
      velocity: { x: 800, y: 800, z: 800 },
    }, { x: 10000, y: 10000, z: 10000 }, 1 / 60,
    { x: 50, y: 25, z: 100 });
    expect(next.velocity).toEqual({ x: 400, y: 200, z: 800 });
    expect(stepMechanicalAxis({ position: 0, velocity: 0 }, 1000, 1 / 60, 50))
      .toEqual(stepMechanicalAxis({ position: 0, velocity: 0 }, 1000, 1 / 60));
  });

  it.each([1, 25, 50, 100])(
    "settles at %s percent without overshoot or exceeding its speed cap", speed => {
      let state = { position: 0, velocity: 0 };
      for (let frame = 0; frame < 2000; frame++) {
        state = stepMechanicalAxis(state, 100, 1 / 60, speed);
        expect(state.position).toBeLessThanOrEqual(100);
        expect(state.velocity).toBeLessThanOrEqual(800 * speed / 100);
      }
      expect(state).toEqual({ position: 100, velocity: 0 });
    });

  it("smoothly accelerates without exceeding its top speed", () => {
    const accelerated = stepMechanicalAxis(
      { position: 0, velocity: 0 },
      1000,
      1 / 30,
    );
    expect(accelerated.position).toBeGreaterThan(0);
    expect(accelerated.velocity).toBeGreaterThan(0);
    expect(accelerated.velocity).toBeLessThan(
      BOT_POSITION_SPRING.maxSpeed,
    );

    const capped = stepMechanicalAxis(
      { position: 100, velocity: BOT_POSITION_SPRING.maxSpeed - 1 },
      1000,
      1,
    );
    expect(capped.velocity).toEqual(BOT_POSITION_SPRING.maxSpeed);
  });

  it("smoothly decelerates and stops at the target without overshoot", () => {
    const decelerating = stepMechanicalAxis(
      { position: 900, velocity: BOT_POSITION_SPRING.maxSpeed },
      1000,
      1 / 30,
    );
    expect(decelerating.velocity).toBeLessThan(
      BOT_POSITION_SPRING.maxSpeed,
    );

    const stopped = stepMechanicalAxis(
      { position: 999, velocity: BOT_POSITION_SPRING.maxSpeed },
      1000,
      1 / 30,
    );
    expect(stopped).toEqual({ position: 1000, velocity: 0 });
  });

  it("settles at its target without bouncing", () => {
    const target = 1000;
    let state = { position: 0, velocity: 0 };
    let furthestPosition = state.position;
    for (let step = 0; step < 1000; step++) {
      state = stepMechanicalAxis(state, target, 1 / 60);
      furthestPosition = Math.max(furthestPosition, state.position);
    }
    expect(furthestPosition).toBeLessThanOrEqual(target);
    expect(state).toEqual({ position: target, velocity: 0 });
  });

  it("preserves velocity when retargeted during motion", () => {
    const moving = stepMechanicalAxis(
      { position: 0, velocity: 0 },
      1000,
      1 / 30,
    );
    const retargeted = stepMechanicalAxis(moving, -1000, 1 / 60);
    expect(retargeted.velocity).toBeGreaterThan(0);
    expect(retargeted.velocity).toBeLessThan(moving.velocity);
    expect(retargeted.position).toBeGreaterThan(moving.position);
  });

  it("advances all axes and ignores non-positive time steps", () => {
    const state: MechanicalPositionState = {
      position: { x: 0, y: 10, z: -10 },
      velocity: { x: 0, y: 0, z: 0 },
    };
    const target = { x: 100, y: 110, z: 90 };
    const next = stepMechanicalPosition(state, target, 1 / 60);
    expect(next.position.x).toBeGreaterThan(state.position.x);
    expect(next.position.y).toBeGreaterThan(state.position.y);
    expect(next.position.z).toBeGreaterThan(state.position.z);
    expect(stepMechanicalAxis(
      { position: 1, velocity: 2 },
      10,
      0,
    )).toEqual({ position: 1, velocity: 2 });
  });

  it("finishes as soon as the rounded coordinate reaches the target", () => {
    expect(stepMechanicalAxis(
      { position: 9.5, velocity: 100 },
      10,
      1 / 60,
    )).toEqual({ position: 10, velocity: 0 });
  });
});

describe("useBotPositionSpring()", () => {
  let frameCallback: Parameters<typeof useFrame>[0];

  const runFrame = (deltaSeconds = 1 / 60) => {
    expect(frameCallback).toBeTruthy();
    act(() => frameCallback({} as never, deltaSeconds));
  };

  beforeEach(() => {
    (useFrame as jest.Mock).mockImplementation(callback => {
      frameCallback = callback;
      return undefined;
    });
  });

  it("paces travel by display time and falls back when the clock stalls", () => {
    const unsubscribe = jest.fn();
    (addEffect as jest.Mock).mockReturnValueOnce(unsubscribe);
    const { result, rerender, unmount } = renderHook(
      (x: number) => useBotPositionSpring({ x, y: 0, z: 0 }, true),
      { initialProps: 0 },
    );
    const [[tick]] = (addEffect as jest.Mock).mock.calls.slice(-1);
    const x = () => result.current.currentPosition.current.x;
    tick(0);
    runFrame();
    rerender(1000);
    // At 2000 mm/s², the first 20 and 40 ms cover 0.4 and 1.6 mm.
    tick(20);
    runFrame(0.03);
    expect(x()).toBeCloseTo(0.4);
    tick(40);
    runFrame(0.01);
    expect(x()).toBeCloseTo(1.6);
    runFrame(0.01);
    expect(x()).toBeCloseTo(2.5);
    tick(40);
    runFrame(0.01);
    expect(x()).toBeCloseTo(3.6);
    tick(70);
    runFrame(0.01);
    expect(x()).toBeCloseTo(4.9);
    tick(80);
    runFrame(0.03);
    expect(x()).toBeCloseTo(6.4);
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("reads movement speed every frame without a React rerender", () => {
    let speed = { x: 100, y: 100, z: 100 };
    const getSpeed = jest.fn(() => speed);
    const { result, rerender } = renderHook(
      ({ target }: { target: PositionConfig }) =>
        useBotPositionSpring(target, true, {}, 0, undefined, getSpeed),
      { initialProps: { target: { x: 0, y: 0, z: 0 } } },
    );
    rerender({ target: { x: 10000, y: 10000, z: 10000 } });
    for (let frame = 0; frame < 60; frame++) { runFrame(); }
    const previous = { ...result.current.currentPosition.current };
    speed = { x: 50, y: 25, z: 100 };
    runFrame();
    const capped = { ...result.current.currentPosition.current };
    runFrame();
    const next = result.current.currentPosition.current;
    expect(next.x - capped.x).toBeCloseTo(400 / 60);
    expect(next.y - capped.y).toBeCloseTo(200 / 60);
    expect(next.z - capped.z).toBeCloseTo(800 / 60);
    expect(capped.x).toBeGreaterThan(previous.x);
    expect(getSpeed).toHaveBeenCalledTimes(62);
  });

  it("advances rigid motion every frame and retargets in flight", () => {
    const initial = { x: 0, y: 0, z: 0 };
    const onChange = jest.fn();
    const { result, rerender } = renderHook(
      ({ target }: { target: PositionConfig }) =>
        useBotPositionSpring(target, true, { onChange }),
      { initialProps: { target: initial } },
    );
    onChange.mockClear();

    rerender({ target: { x: 100, y: 200, z: -100 } });
    runFrame();
    expect(result.current.currentPosition.current.x).toBeGreaterThan(0);
    expect(result.current.currentPosition.current.y).toBeGreaterThan(0);
    expect(result.current.currentPosition.current.z).toBeLessThan(0);
    expect(result.current.snapshotStore.getSnapshot().x).toBeGreaterThan(0);
    expect(onChange).toHaveBeenCalledTimes(1);

    runFrame();
    const firstPosition = {
      ...result.current.currentPosition.current,
    };
    expect(result.current.snapshotStore.getSnapshot().x).toBeGreaterThan(0);

    rerender({ target: { x: 200, y: 300, z: -200 } });
    runFrame();
    expect(result.current.currentPosition.current.x)
      .toBeGreaterThan(firstPosition.x);
    expect(result.current.currentPosition.current.y)
      .toBeGreaterThan(firstPosition.y);
    expect(result.current.currentPosition.current.z)
      .toBeLessThan(firstPosition.z);
  });

  it("publishes every moving frame, including sub-mm motion", () => {
    const initial = { x: 0, y: 0, z: 0 };
    const { result, rerender } = renderHook(
      ({ target }: { target: PositionConfig }) =>
        useBotPositionSpring(target, true),
      { initialProps: { target: initial } },
    );
    rerender({ target: { x: 100, y: 0, z: 0 } });
    expect(useFrame).toHaveBeenCalledWith(expect.any(Function), -1);

    runFrame(1 / 240);
    const firstSnapshot = result.current.snapshotStore.getSnapshot();
    expect(firstSnapshot.x).toBeGreaterThan(0);
    expect(firstSnapshot.x).toBeLessThan(0.1);

    runFrame(1 / 240);
    expect(result.current.snapshotStore.getSnapshot()).not.toBe(firstSnapshot);
  });

  it("publishes animated positions to a shared snapshot store", () => {
    const initial = { x: 0, y: 0, z: 0 };
    const sharedStore = createBotPositionSnapshotStore(initial);
    const listener = jest.fn();
    sharedStore.subscribe(listener);
    const { result, rerender } = renderHook(
      ({ target }: { target: PositionConfig }) =>
        useBotPositionSpring(target, true, {}, 0, sharedStore),
      { initialProps: { target: initial } },
    );

    rerender({ target: { x: 100, y: 0, z: 0 } });
    runFrame();

    expect(result.current.snapshotStore).toBe(sharedStore);
    expect(sharedStore.getSnapshot().x).toBeGreaterThan(0);
    expect(sharedStore.getSnapshot().x).toBeLessThan(100);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("synchronizes a shared store when the bot mounts at a new position", () => {
    const sharedStore = createBotPositionSnapshotStore({ x: 0, y: 0, z: 0 });
    const target = { x: 100, y: 200, z: -50 };
    const { result } = renderHook(() =>
      useBotPositionSpring(target, true, {}, 0, sharedStore));

    expect(result.current.snapshotStore).toBe(sharedStore);
    expect(sharedStore.getSnapshot()).toEqual(target);
  });

  it("clears velocity immediately when reset", () => {
    const initial = { x: 0, y: 0, z: 0 };
    const { result, rerender } = renderHook(
      ({ target, resetKey }: {
        target: PositionConfig;
        resetKey: number;
      }) => useBotPositionSpring(target, true, {}, resetKey),
      { initialProps: { target: initial, resetKey: 0 } },
    );
    rerender({ target: { x: 100, y: 0, z: 0 }, resetKey: 0 });
    for (let frame = 0; frame < 5; frame++) {
      runFrame();
    }
    const movingPosition = result.current.currentPosition.current;
    expect(movingPosition.x).toBeGreaterThan(0);
    const stoppedPosition = {
      ...movingPosition,
      x: movingPosition.x - 2,
    };

    rerender({ target: stoppedPosition, resetKey: 1 });
    expect(result.current.snapshotStore.getSnapshot()).toEqual(stoppedPosition);
    expect(result.current.currentPosition.current).toEqual(stoppedPosition);
    runFrame();
    expect(result.current.currentPosition.current).toEqual(stoppedPosition);
  });

  it("applies updates immediately when animation is disabled", () => {
    const onChange = jest.fn();
    const onRest = jest.fn();
    const { result, rerender } = renderHook(
      ({ target, enabled }: {
        target: PositionConfig;
        enabled: boolean;
      }) => useBotPositionSpring(target, enabled, { onChange, onRest }),
      {
        initialProps: {
          target: { x: 0, y: 0, z: 0 },
          enabled: true,
        },
      },
    );
    const target = { x: 100, y: 200, z: 300 };
    rerender({ target, enabled: false });
    expect(result.current.snapshotStore.getSnapshot()).toEqual(target);
    expect(result.current.currentPosition.current).toEqual(target);
    expect(onChange).toHaveBeenLastCalledWith(target);
    expect(onRest).toHaveBeenLastCalledWith(target);
  });

  it("finishes on the exact target when the spring comes to rest", () => {
    const initial = { x: 0, y: 0, z: 0 };
    const onChange = jest.fn();
    const onRest = jest.fn();
    const { result, rerender } = renderHook(
      ({ target }: { target: PositionConfig }) =>
        useBotPositionSpring(target, true, { onChange, onRest }),
      { initialProps: { target: initial } },
    );
    onChange.mockClear();
    onRest.mockClear();
    const target = { x: 1, y: 0, z: 0 };
    rerender({ target });
    let frameCount = 0;
    while (onRest.mock.calls.length == 0 && frameCount < 500) {
      frameCount++;
      runFrame();
    }
    expect(frameCount).toBeGreaterThan(1);
    expect(result.current.snapshotStore.getSnapshot()).toEqual(target);
    expect(result.current.currentPosition.current).toEqual(target);
    expect(onChange).toHaveBeenCalled();
    expect(onRest).toHaveBeenCalledTimes(1);
    expect(onRest).toHaveBeenCalledWith(target);
  });
});

describe("bot position snapshot store", () => {
  it("notifies subscribers without requiring parent React state", () => {
    const initial = { x: 0, y: 0, z: 0 };
    const store = createBotPositionSnapshotStore(initial);
    const listener = jest.fn();
    const unsubscribe = store.subscribe(listener);
    const next = { x: 1, y: 2, z: 3 };

    store.publish(next);
    expect(store.getSnapshot()).toEqual(next);
    expect(store.getSnapshot()).not.toBe(next);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    store.publish({ x: 4, y: 5, z: 6 });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
