import React from "react";
import { act, fireEvent, render } from "@testing-library/react";
import { useFrame } from "@react-three/fiber";
import { Extrude, Tube, useGLTF } from "@react-three/drei";
import { ToolTrail } from "../components/tool_trail";
import {
  Bot, clearBotShapeCache, FarmbotModelProps,
  applyBotKinematicFrame,
  getBotSpringTarget, getDemoMovementSpringCallbacks,
  getUnmirroredBotPosition,
} from "../bot";
import { INITIAL, INITIAL_POSITION } from "../../config";
import { clone, findLast } from "lodash";
import { mockToShapes } from "../../../__test_support__/three_d_mocks";
import { Object3D, Texture, TextureLoader } from "three";
import { ASSETS } from "../../constants";
import { Actions } from "../../../constants";
import { Path } from "../../../internal_urls";
import * as mapUtil from "../../../farm_designer/map/util";
import { Mode } from "../../../farm_designer/map/interfaces";
import {
  actRenderer,
  createRenderer,
  unmountRenderer,
} from "../../../__test_support__/test_renderer";
import {
  CableCarrierSupportHorizontal,
  CableCarrierSupportVertical,
  CableCarrierX,
  CableCarrierY,
  CableCarrierZ,
} from "../components/cable_carriers";
import { Bounds } from "../components/bounds";
import { WaterFlowTextureProvider } from "../components/water_stream";
import * as demoMovement from "../../../demo/lua_runner/movement";
import * as positionSpring from "../position_spring";
import { getBotKinematics } from "../kinematics";
import { HighlightProvider } from "../../elements";
import { bot as fakeBot } from
  "../../../__test_support__/fake_state/bot";
import {
  NativeJogControlPair, NativeJogCurrentUtmShadow,
  NativeJogDragPreview, NativeJogWorldPreview,
} from "../native_jog_controls";
import { Tools } from "../components/tools";

describe("<Bot />", () => {
  beforeEach(() => {
    clearBotShapeCache();
    mockToShapes.mockClear();
    localStorage.removeItem("FB_PERF_BENCHMARK");
    delete window.__threeDBotBenchmark;
    demoMovement.cancelDemoMovement();
  });

  afterEach(() => {
    jest.useRealTimers();
    localStorage.removeItem("FB_PERF_BENCHMARK");
    delete window.__threeDBotBenchmark;
    demoMovement.cancelDemoMovement();
  });

  const fakeProps = (): FarmbotModelProps => {
    const config = clone(INITIAL);
    config.bot = true;
    config.tracks = true;
    config.cableCarriers = true;
    config.controlsOverlay = true;
    return {
      config,
      configPosition: clone(INITIAL_POSITION),
      activeFocus: "",
      getZ: jest.fn(),
    };
  };

  it("converts mirrored render positions back to garden coordinates", () => {
    const config = clone(INITIAL);
    config.mirrorX = true;
    config.mirrorY = true;
    expect(getUnmirroredBotPosition(config, { x: 100, y: 200, z: 300 }))
      .toEqual({
        x: config.botSizeX - 100,
        y: config.botSizeY - 200,
        z: 300,
      });
    config.mirrorX = false;
    config.mirrorY = false;
    expect(getUnmirroredBotPosition(config, { x: 100, y: 200, z: 300 }))
      .toEqual({ x: 100, y: 200, z: 300 });
  });

  it("reports raw spring positions to the demo movement coordinator", () => {
    const changeSpy = jest.spyOn(demoMovement, "reportDemoMovementPosition");
    const restSpy = jest.spyOn(demoMovement, "reportDemoMovementComplete");
    const config = clone(INITIAL);
    config.mirrorX = true;
    config.mirrorY = true;
    const callbacks = getDemoMovementSpringCallbacks(config);
    callbacks.onChange({ x: 100, y: 200, z: 300 });
    callbacks.onRest({ x: 100, y: 200, z: 300 });
    const rawPosition = {
      x: config.botSizeX - 100,
      y: config.botSizeY - 200,
      z: 300,
    };
    expect(changeSpy).toHaveBeenCalledWith(rawPosition);
    expect(restSpy).toHaveBeenCalledWith(rawPosition);
    changeSpy.mockRestore();
    restSpy.mockRestore();
  });

  it("keeps the demo target while Redux reports spring progress", () => {
    const config = clone(INITIAL);
    config.mirrorX = true;
    config.mirrorY = true;
    expect(getBotSpringTarget(
      config,
      { x: 40, y: 50, z: 60 },
      { x: 100, y: 200, z: 300 },
    )).toEqual({
      x: config.botSizeX - 100,
      y: config.botSizeY - 200,
      z: 300,
    });
    expect(getBotSpringTarget(
      config,
      { x: 40, y: 50, z: 60 },
      undefined,
    )).toEqual({ x: 40, y: 50, z: 60 });
  });

  it.each(["v1.7", "v1.9"])(
    "applies mirrored %s kinematics directly to object frames",
    kitVersion => {
      const config = clone(INITIAL);
      config.kitVersion = kitVersion;
      config.mirrorX = true;
      config.mirrorY = true;
      config.negativeZ = true;
      const gardenPosition = { x: 100, y: 200, z: -250 };
      const position = getUnmirroredBotPosition(config, gardenPosition);
      const kinematics = getBotKinematics(config, position);
      const gantry = new Object3D();
      const crossSlide = new Object3D();
      const zAxis = new Object3D();
      const trailTarget = new Object3D();

      applyBotKinematicFrame({
        gantry,
        crossSlide,
        zAxis,
        trailTarget,
      }, kinematics);

      expect(gantry.position.toArray()).toEqual([
        config.botSizeX - gardenPosition.x,
        0,
        0,
      ]);
      expect(crossSlide.position.y).toEqual(
        config.botSizeY - gardenPosition.y +
        (kitVersion == "v1.9" ? 45 : 5),
      );
      expect(zAxis.position.y).toEqual(
        kitVersion == "v1.9" ? -45 : -5,
      );
      expect(zAxis.position.z).toEqual(kinematics.zAxisPosition[2]);
      expect(trailTarget.position.toArray())
        .toEqual(kinematics.anchors.utm.worldPosition);
    },
  );

  it("doesn't register an animation driver when animations are disabled", () => {
    const registerSpy = jest.spyOn(
      demoMovement,
      "registerDemoMovementDriver",
    );
    const p = fakeProps();
    p.config.animate = false;
    render(<Bot {...p} />);
    expect(registerSpy).not.toHaveBeenCalled();
    registerSpy.mockRestore();
  });

  it("starts the spring at the requested demo target with fixed props", () => {
    const spring = jest.spyOn(positionSpring, "useBotPositionSpring");
    const p = fakeProps();
    p.config.animate = true;
    p.config.mirrorX = true;
    p.config.mirrorY = false;
    render(<Bot {...p} />);
    const target = { x: 120, y: 200, z: -40 };
    act(() => { demoMovement.startDemoMovement(target, jest.fn()); });
    expect(spring.mock.calls.slice(-1)[0][0]).toEqual({
      ...target, x: p.config.botSizeX - target.x,
    });
    spring.mockRestore();
  });

  it("starts the trail at the first reported position and animates later moves",
    () => {
      const p = fakeProps();
      p.config.animate = p.config.trail = true;
      p.configPosition = { x: 0, y: 0, z: 0 };
      const store = positionSpring.createBotPositionSnapshotStore(p.configPosition);
      p.positionStore = store;
      const { container, rerender } = render(<Bot {...p} positionPending={true} />);
      const trail = () => container.querySelector("[name=tool-trail]");
      expect(trail()).toBeFalsy();

      const first = { x: 1300, y: 460, z: -120 };
      rerender(<Bot {...p} configPosition={first} positionPending={false} />);
      expect(store.getSnapshot()).toEqual(first);
      expect(trail()).toBeTruthy();

      const next = { ...first, x: 2300 };
      rerender(<Bot {...p} configPosition={next} positionPending={false} />);
      expect(store.getSnapshot()).toEqual(first);
      const [step] = findLast((useFrame as jest.Mock).mock.calls,
        ([, priority]) => priority === -1);
      act(() => step({}, 1 / 60));
      expect(store.getSnapshot().x).toBeGreaterThan(first.x);
      expect(store.getSnapshot().x).toBeLessThan(next.x);
    });

  it("exposes movement controls only for performance benchmarks", async () => {
    localStorage.setItem("FB_PERF_BENCHMARK", "true");
    const p = fakeProps();
    p.config.trail = true;
    p.dispatch = jest.fn();
    const result = render(<Bot {...p} />);
    const benchmark = window.__threeDBotBenchmark;
    expect(benchmark?.config()).toEqual({
      cableCarriers: true,
      trail: true,
      waterFlow: false,
    });
    benchmark?.setWater(true);
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.DEMO_WRITE_PIN,
      payload: { pin: 8, mode: "digital", value: 1 },
    });

    const target = { x: 100, y: 200, z: -300 };
    let movement: Promise<void> | undefined;
    act(() => { movement = benchmark?.moveTo(target); });
    expect(benchmark?.active()).toBeTruthy();
    demoMovement.reportDemoMovementComplete(target);
    await movement;
    expect(benchmark?.active()).toBeFalsy();
    expect(benchmark?.position()).toEqual(target);

    result.unmount();
    expect(window.__threeDBotBenchmark).toBeUndefined();
  });

  it("renders", () => {
    const p = fakeProps();
    p.config.sizePreset = "Genesis";
    p.config.tracks = true;
    p.config.trail = true;
    p.config.kitVersion = "v1.n";
    const { container } = render(<Bot {...p} />);
    expect(container).toContainHTML("bot");
    expect(container).toContainHTML("water-tube");
    expect(container.querySelector("[name='bot-static']")).toBeTruthy();
    expect(container.querySelector("[name='bot-gantry']")
      ?.getAttribute("position")).toContain("300,0,0");
    expect(container.querySelector("[name='bot-cross-slide']"))
      .toBeTruthy();
    expect(container.querySelector("[name='bot-z-axis']")).toBeTruthy();
    expect(container.querySelector("[name='bot-routing']")).toBeTruthy();
    expect(container.querySelector("[name='bot-effects']")).toBeTruthy();
    expect(container.querySelector("[name='zBelt']")).toBeTruthy();
    expect(container.querySelector(
      "[name='bot-static'] [name='powerSupply']",
    )).toBeTruthy();
    expect(container.querySelector(
      "[name='bot-static'] [name='powerPlug']",
    )).toBeTruthy();
    expect(container.querySelector(
      "[name='bot-routing'] [name='powerCable']",
    )).toBeTruthy();
    expect(container.querySelector(
      "[name='bot-static'] [name='powerCable']",
    )).toBeNull();
  });

  it("keeps mirrored gantry tools subscribed to movement snapshots", () => {
    const p = fakeProps();
    p.config.mirrorX = true;
    const { container } = render(<Bot {...p} />);

    expect(container.querySelector("[name='bot-gantry']"))
      .toBeTruthy();
  });

  it("renders: Jr", () => {
    const p = fakeProps();
    p.config.sizePreset = "Jr";
    p.config.tracks = false;
    p.config.trail = false;
    const { container } = render(<Bot {...p} />);
    expect(container).toContainHTML("bot");
    expect(container.querySelectorAll("[name='tracks']")).toHaveLength(0);
    expect(container.querySelector("[name='bot-gantry']")).toBeTruthy();
  });

  it("renders: v1.7", () => {
    const p = fakeProps();
    p.config.kitVersion = "v1.7";
    const { container } = render(<Bot {...p} />);
    expect(container.querySelector("[name='button-housings']")
      ?.getAttribute("args")).toContain("5");
    expect(container.querySelectorAll("[name='leftMotor']")).toHaveLength(1);
    expect(container.querySelector("[name='zMotor']")).toBeTruthy();
    expect(container.querySelector("[name='zBelt']")).toBeNull();
    expect(container.querySelector("[name='yIdlerPulley']")).toBeNull();
  });

  it("renders: v1.8", () => {
    const p = fakeProps();
    p.config.kitVersion = "v1.8";
    const { container } = render(<Bot {...p} />);
    expect(container.querySelector("[name='button-housings']")
      ?.getAttribute("args")).toContain("3");
    expect(container.querySelector("[name='zMotor']")).toBeTruthy();
    expect(container.querySelector("[name='zBelt']")).toBeNull();
  });

  it("renders the v1.9 belt-driven structure", () => {
    const p = fakeProps();
    const { container } = render(<Bot {...p} />);
    expect(container.querySelector("[name='leftMotor']")).toBeNull();
    expect(container.querySelector("[name='zMotor']")).toBeNull();
    expect(container.querySelector("[name='zBelt']")).toBeTruthy();
    expect(container.querySelector("[name='yIdlerPulley']")).toBeTruthy();
  });

  it("only loads v1.9 gantry and Z-axis model variants", () => {
    const useGltfMock = useGLTF as unknown as jest.Mock;
    useGltfMock.mockClear();
    const p = fakeProps();
    p.config.kitVersion = "v1.9";
    render(<Bot {...p} />);
    const urls = useGltfMock.mock.calls.map(([url]) => url);

    expect(urls).toContain(ASSETS.models.leftBracketV19);
    expect(urls).toContain(ASSETS.models.rightBracketV19);
    expect(urls).toContain(ASSETS.models.mountedIdlerPulleyGantry);
    expect(urls).not.toContain(ASSETS.models.leftBracket);
    expect(urls).not.toContain(ASSETS.models.rightBracket);
    expect(urls).not.toContain(ASSETS.models.housingVertical);
    expect(urls).not.toContain(ASSETS.models.zAxisMotorMount);
    expect(urls).not.toContain(ASSETS.models.cameraMountHalf);
  });

  it("doesn't load v1.9-only models for a legacy FarmBot", () => {
    const useGltfMock = useGLTF as unknown as jest.Mock;
    useGltfMock.mockClear();
    const p = fakeProps();
    p.config.kitVersion = "v1.7";
    render(<Bot {...p} />);
    const urls = useGltfMock.mock.calls.map(([url]) => url);

    expect(urls).toContain(ASSETS.models.leftBracket);
    expect(urls).toContain(ASSETS.models.rightBracket);
    expect(urls).toContain(ASSETS.models.housingVertical);
    expect(urls).toContain(ASSETS.models.zAxisMotorMount);
    expect(urls).toContain(ASSETS.models.cameraMountHalf);
    expect(urls).not.toContain(ASSETS.models.leftBracketV19);
    expect(urls).not.toContain(ASSETS.models.rightBracketV19);
    expect(urls).not.toContain(ASSETS.models.mountedIdlerPulleyGantry);
  });

  it.each([
    ["v1.7", 500],
    ["v1.8", 500],
    ["v1.9", 450],
  ])("renders %s columns at the section length", (kitVersion, depth) => {
    const p = fakeProps();
    p.config.kitVersion = kitVersion;
    const wrapper = createRenderer(<Bot {...p} />);
    const columns = wrapper.root
      .findAll(node => node.props.name == "columns");
    expect(columns).toHaveLength(2);
    expect(columns[0].props.args[1].depth).toEqual(depth);
    unmountRenderer(wrapper);
  });

  it.each([
    ["v1.2", "#333"],
    ["v1.9", "white"],
  ])("overrides and restores all %s extrusion colors", (kitVersion, color) => {
    const p = fakeProps();
    p.config.kitVersion = kitVersion;
    const { container, rerender } = render(<Bot {...p} />);
    const materials = () => container.querySelectorAll([
      "[data-extrude-name='tracks'] > [color]",
      "[data-extrude-name='columns'] > [color]",
      "[data-extrude-name='gantry-beam-extrusion'] > [color]",
      "[data-extrude-name='z-axis'] > [color]",
    ].join(", "));
    expect(materials()).toHaveLength(6);
    materials().forEach(material =>
      expect(material).toHaveAttribute("color", color));
    rerender(<Bot {...p}
      config={{ ...p.config, extrusionColor: "#123456" }} />);
    materials().forEach(material =>
      expect(material).toHaveAttribute("color", "#123456"));
    rerender(<Bot {...p} />);
    materials().forEach(material =>
      expect(material).toHaveAttribute("color", color));
  });

  it("preserves the Jr column length adjustment", () => {
    const p = fakeProps();
    p.config.kitVersion = "v1.9";
    p.config.columnLength = 300;
    const wrapper = createRenderer(<Bot {...p} />);
    const columns = wrapper.root
      .findAll(node => node.props.name == "columns");
    expect(columns[0].props.args[1].depth).toEqual(250);
    unmountRenderer(wrapper);
  });

  it("uses local kinematic frame positions", () => {
    const { container } = render(<Bot {...fakeProps()} />);
    expect(container.querySelector("[name='bot-machine']")
      ?.getAttribute("position")).toContain("-1350,-660,0");
    expect(container.querySelector("[name='bot-cross-slide']")
      ?.getAttribute("position")).toContain("-12.5,745,597");
    expect(container.querySelector("[name='bot-z-axis']")
      ?.getAttribute("position")).toContain("12.5,-45,-397");
    expect(container.querySelector("[name='bot-static'] [name='slot']"))
      .toBeTruthy();
    expect(container.querySelector("[name='bot-z-axis'] [name='utm-tool']"))
      .toBeTruthy();
  });

  it("mounts native jog controls in their moving frames", () => {
    const p = fakeProps();
    p.configPosition.x = 1038;
    p.axisActions = {
      arduinoBusy: false,
      botPosition: { x: 1038, y: 0, z: 0 },
      botOnline: true,
      dispatch: jest.fn(),
      firmwareSettings: fakeBot.hardware.mcu_params,
      locked: false,
      stepSize: 100,
    };
    const { container, getByTitle, queryByRole } = render(<Bot {...p} />);
    const control = (name: string) =>
      container.querySelector(`[name='${name}']`);

    expect(control("bot-jog-x-near")?.parentElement)
      .toHaveAttribute("name", "bot-gantry");
    expect(control("bot-jog-x-near"))
      .toHaveAttribute("position", "0,-120,0");
    expect(control("bot-jog-x-far"))
      .toHaveAttribute("position", "0,1440,0");
    expect(control("bot-jog-y")?.parentElement)
      .toHaveAttribute("name", "bot-cross-slide");
    expect(control("bot-jog-y"))
      .toHaveAttribute("position", "-26.5,-45,103");
    expect(control("bot-gantry")
      ?.querySelector(":scope > [name^='bot-jog-y']"))
      .not.toBeInTheDocument();
    expect(control("bot-jog-z")?.parentElement)
      .toHaveAttribute("name", "bot-z-axis");
    expect(control("bot-jog-z"))
      .toHaveAttribute("position", "60,0,220");

    fireEvent.click(control("bot-jog-x-near-control") as Element);
    expect(queryByRole("heading", { name: "X: 1038" }))
      .toBeInTheDocument();
    fireEvent.keyDown(window, { key: "a" });
    expect(queryByRole("heading", { name: "X: 1038" }))
      .toBeInTheDocument();
    fireEvent.click(getByTitle("More options"));
    expect(queryByRole("heading", { name: "More options" }))
      .toBeInTheDocument();
    expect(fireEvent.keyDown(window, {
      key: "Escape",
      cancelable: true,
    })).toBeFalsy();
    expect(queryByRole("heading"))
      .not.toBeInTheDocument();
    fireEvent.click(control("bot-jog-x-near-control") as Element);
    expect(queryByRole("heading", { name: "X: 1038" }))
      .toBeInTheDocument();
  });

  it("removes jog controls and previews when the overlay is disabled", () => {
    jest.useFakeTimers();
    const p = fakeProps();
    p.configPosition.x = 1038;
    p.axisActions = {
      arduinoBusy: false,
      botPosition: { x: 1038, y: 0, z: 0 },
      botOnline: true,
      dispatch: jest.fn(),
      firmwareSettings: fakeBot.hardware.mcu_params,
      locked: false,
      stepSize: 100,
    };
    const view = render(<Bot {...p} />);
    const control = () => view.container.querySelector(
      "[name='bot-jog-x-near-control']",
    );

    fireEvent.click(control() as Element);
    fireEvent.pointerEnter(view.getByRole("button", { name: "Jog +X" }));
    expect(view.container.querySelector("[name='bot-jog-x-ghost']"))
      .toBeInTheDocument();

    p.config = { ...p.config, controlsOverlay: false };
    view.rerender(<Bot {...p} />);
    expect(control()).not.toBeInTheDocument();
    expect(view.container.querySelector("[name='bot-jog-x-world-preview']"))
      .not.toBeInTheDocument();
    expect(view.queryByRole("heading")).not.toBeInTheDocument();
    expect(view.container.querySelector(
      "[name='native-jog-current-utm-shadow']",
    )).not.toBeInTheDocument();

    act(() => jest.runOnlyPendingTimers());
    p.config = { ...p.config, controlsOverlay: true };
    view.rerender(<Bot {...p} />);
    expect(control()).toBeInTheDocument();
    expect(view.container.querySelector(
      "[name='native-jog-current-utm-shadow']",
    )).toBeInTheDocument();
    expect(view.container.querySelector("[name='bot-jog-x-ghost']"))
      .not.toBeInTheDocument();
    expect(view.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("shares one world-space preview across both X controls", () => {
    const p = fakeProps();
    p.axisActions = {
      arduinoBusy: false,
      botPosition: { x: 100, y: 200, z: -50 },
      botOnline: true,
      dispatch: jest.fn(),
      firmwareSettings: fakeBot.hardware.mcu_params,
      locked: false,
    };
    const wrapper = createRenderer(<Bot {...p} />);
    const xControls = wrapper.root.findAllByType(NativeJogControlPair)
      .filter(node => node.props.axis == "x");

    expect(xControls).toHaveLength(2);
    expect(xControls[0].props.previewState.setPreview)
      .toBe(xControls[1].props.previewState.setPreview);
    expect(xControls[0].props.previewState.world().controlPositions)
      .toHaveLength(2);
    expect(xControls[0].props.managePreviewLifecycle).toBeTruthy();
    expect(xControls[1].props.managePreviewLifecycle).toBeFalsy();
    const yControl = wrapper.root.findAllByType(NativeJogControlPair)
      .find(node => node.props.axis == "y");
    const zControl = wrapper.root.findAllByType(NativeJogControlPair)
      .find(node => node.props.axis == "z");
    expect(yControl?.props.previewState.world().controlPositions)
      .toHaveLength(1);
    expect(zControl?.props.previewState.world().controlPositions)
      .toHaveLength(1);
    expect(yControl?.props.previewState.world().utmPosition)
      .toEqual(zControl?.props.previewState.world().utmPosition);
    expect(xControls[0].props.previewState.world().gardenPosition)
      .toEqual(p.configPosition);
    const currentShadow = wrapper.root.findByType(
      NativeJogCurrentUtmShadow,
    );
    expect(currentShadow.props).toMatchObject({
      config: p.config,
      getZ: p.getZ,
    });
    unmountRenderer(wrapper);
  });

  it("renders the mounted tool in a retained jog preview", () => {
    const p = fakeProps();
    p.axisActions = {
      arduinoBusy: false,
      botPosition: { x: 100, y: 200, z: -50 },
      botOnline: true,
      dispatch: jest.fn(),
      firmwareSettings: fakeBot.hardware.mcu_params,
      locked: false,
    };
    p.mountedToolId = 1;
    p.mountedToolType = "seeder";
    p.toolSlots = [];
    const wrapper = createRenderer(<Bot {...p} />);
    const xControl = wrapper.root.findAllByType(NativeJogControlPair)
      .find(node => node.props.axis == "x");
    if (!xControl) { throw new Error("Expected X jog control"); }

    actRenderer(() => xControl.props.previewState.setPreview({
      distance: 100,
      pending: true,
      sawBusy: false,
      start: 100,
      world: {
        controlPositions: [[0, 0, 0], [0, 1, 0]],
        gardenPosition: { x: 100, y: 200, z: -50 },
        utmPosition: [100, 200, -50],
      },
    }));

    const preview = wrapper.root.findByType(NativeJogWorldPreview);
    expect(preview.props.axis).toEqual("x");
    expect(preview.props.getZ).toBe(p.getZ);
    expect(preview.props.ghost.type).toBe(Tools);
    expect(preview.props.ghost.props).toMatchObject({
      config: p.config,
      configPosition: p.configPosition,
      frame: "z-axis",
      getZ: p.getZ,
      mountedToolId: 1,
      mountedToolType: "seeder",
      toolSlots: [],
    });

    const otherAxes = wrapper.root.findAllByType(NativeJogControlPair)
      .filter(node => node.props.axis != "x");
    const states = otherAxes.map(node => node.props.previewState);
    const { setPreview } = xControl.props.previewState;
    actRenderer(() => setPreview((current: NativeJogDragPreview) => ({
      ...current, distance: 70,
    })));
    actRenderer(() => setPreview((current: NativeJogDragPreview) => current));
    expect(preview.props.preview.distance).toEqual(70);
    otherAxes.forEach((node, i) =>
      expect(node.props.previewState).toBe(states[i]));
    const controls = wrapper.root.findAllByType(NativeJogControlPair);
    controls.forEach(node =>
      expect(node.props.previewState.preview).toBe(
        node.props.axis == "x" ? preview.props.preview : undefined));
    actRenderer(() => setPreview(undefined));
    expect(wrapper.root.findAllByType(NativeJogWorldPreview)).toEqual([]);
    unmountRenderer(wrapper);
  });

  it("doesn't activate native jog controls without axis actions", () => {
    const p = fakeProps();
    const { container, queryByRole } = render(<Bot {...p} />);

    fireEvent.click(container.querySelector(
      "[name='bot-jog-x-near-control']",
    ) as Element);

    expect(queryByRole("heading")).not.toBeInTheDocument();
  });

  it("keeps disabled controls open and closes when actions disappear", () => {
    jest.useFakeTimers();
    const p = fakeProps();
    p.axisActions = {
      arduinoBusy: false,
      botPosition: { x: 100, y: 200, z: -50 },
      botOnline: true,
      dispatch: jest.fn(),
      firmwareSettings: fakeBot.hardware.mcu_params,
      locked: false,
      stepSize: 100,
    };
    const result = render(<Bot {...p} />);
    const control = () => result.container.querySelector(
      "[name='bot-jog-x-near-control']",
    ) as Element;
    fireEvent.click(control());
    expect(result.queryByRole("heading", { name: "X: 100" }))
      .toBeInTheDocument();

    p.axisActions = { ...p.axisActions, locked: true };
    result.rerender(<Bot {...p} />);
    expect(result.queryByRole("heading", { name: "X: 100" }))
      .toBeInTheDocument();
    expect(result.getByRole("button", { name: "Jog +X" }))
      .toBeDisabled();
    fireEvent.click(result.getByTitle("close"));
    expect(result.queryByRole("heading", { name: "X: 100" }))
      .not.toBeInTheDocument();
    fireEvent.click(control());
    expect(result.queryByRole("heading", { name: "X: 100" }))
      .toBeInTheDocument();

    p.axisActions = undefined;
    result.rerender(<Bot {...p} />);
    act(() => jest.runOnlyPendingTimers());

    expect(result.queryByRole("heading", { name: "X: 100" }))
      .not.toBeInTheDocument();
  });

  it("highlights all clickable FarmBot objects", () => {
    const p = fakeProps();
    p.config.bounds = true;
    const wrapper = createRenderer(
      <HighlightProvider highlighted3DObject={"all"}>
        <Bot {...p} />
      </HighlightProvider>,
    );
    const named = (name: string) => wrapper.root.findAll(node =>
      typeof node.type == "string" && node.props.name == name);
    expect(named("jog-controls-highlight")).toHaveLength(4);
    expect(named("utm-highlight").length).toBeGreaterThanOrEqual(2);
    expect(named("safe-height-highlight")).toHaveLength(1);
    expect(named("soil-height-highlight")).toHaveLength(2);
    unmountRenderer(wrapper);
  });

  it("selects the UTM", () => {
    location.pathname = Path.mock(Path.designer());
    const p = fakeProps();
    p.onSelectObject = jest.fn();
    p.onHoverObject = jest.fn();
    const { container } = render(<Bot {...p} />);
    const utm = container.querySelector("group[name='UTM'] mesh");
    utm && fireEvent.pointerOver(utm);
    utm && fireEvent.pointerOut(utm);
    utm && fireEvent.click(utm);
    expect(p.onHoverObject).toHaveBeenCalledWith(true);
    expect(p.onHoverObject).toHaveBeenCalledWith(false);
    expect(p.onSelectObject).toHaveBeenCalledWith({ kind: "utm", id: 0 });
  });

  it.each(["v1.7", "v1.9"])("selects the %s camera", kitVersion => {
    location.pathname = Path.mock(Path.designer());
    const p = fakeProps();
    p.config.kitVersion = kitVersion;
    p.onSelectObject = jest.fn();
    p.onHoverObject = jest.fn();
    const { container } = render(<Bot {...p} />);
    const camera = container.querySelector("group[name='camera']");
    camera && fireEvent.pointerOver(camera);
    camera && fireEvent.pointerOut(camera);
    camera && fireEvent.click(camera);
    expect(p.onHoverObject).toHaveBeenCalledWith(true);
    expect(p.onHoverObject).toHaveBeenCalledWith(false);
    expect(p.onSelectObject).toHaveBeenCalledWith({ kind: "camera", id: 0 });
  });

  it.each(["v1.7", "v1.9"])(
    "doesn't select the %s camera in camera selection mode",
    kitVersion => {
      const getModeSpy = jest.spyOn(mapUtil, "getMode")
        .mockReturnValue(Mode.cameraSelection);
      location.pathname = Path.mock(Path.designer());
      const p = fakeProps();
      p.config.kitVersion = kitVersion;
      p.onSelectObject = jest.fn();
      const { container } = render(<Bot {...p} />);
      const utm = container.querySelector("group[name='UTM'] mesh");
      const camera = container.querySelector("group[name='camera']");
      utm && fireEvent.click(utm);
      camera && fireEvent.click(camera);
      expect(p.onSelectObject).not.toHaveBeenCalled();
      getModeSpy.mockRestore();
    },
  );

  it("hides FarmBot in Planter bed focus", () => {
    const p = fakeProps();
    p.activeFocus = "Planter bed";
    const wrapper = createRenderer(<Bot {...p} />);
    const bot = wrapper.root.findAll(node => node.props.name == "bot")[0];
    expect(bot.props.visible).toEqual(false);
    unmountRenderer(wrapper);
  });

  it("skips disabled FarmBot model work", () => {
    const useGltfMock = useGLTF as unknown as jest.Mock;
    useGltfMock.mockClear();
    const p = fakeProps();
    p.config.bot = false;
    const { container } = render(<Bot {...p} />);

    expect(container.querySelector("[name='bot']")).toBeNull();
    expect(mockToShapes).not.toHaveBeenCalled();
    expect(useGltfMock).not.toHaveBeenCalled();
  });

  it("renders watering animation", () => {
    const p = fakeProps();
    p.config.waterFlow = true;
    p.config.tool = "watering_nozzle";
    jest.useFakeTimers();
    const { container, rerender } = render(<Bot {...p} />);
    jest.runAllTimers();
    rerender(<Bot {...p} />);
    expect(container).toContainHTML("watering-animations");
  });

  it("shares water texture across Bot water effects", () => {
    const p = fakeProps();
    p.config.waterFlow = true;
    const loadTextureSpy = jest.spyOn(TextureLoader.prototype, "load")
      .mockImplementation(() => new Texture());
    render(<Bot {...p} />);
    expect(loadTextureSpy).toHaveBeenCalledTimes(1);
    loadTextureSpy.mockRestore();
  });

  it("keeps water texture provider mounted when water is disabled", () => {
    const p = fakeProps();
    p.config.waterFlow = false;
    const wrapper = createRenderer(<Bot {...p} />);
    expect(wrapper.root.findAllByType(WaterFlowTextureProvider))
      .toHaveLength(1);
    unmountRenderer(wrapper);
  });

  it("mounts enabled water texture provider", () => {
    const p = fakeProps();
    p.config.waterFlow = true;
    const wrapper = createRenderer(<Bot {...p} />);
    expect(wrapper.root.findAllByType(WaterFlowTextureProvider))
      .toHaveLength(1);
    unmountRenderer(wrapper);
  });

  it("keeps trail mounted while toggling watering animation", () => {
    const p = fakeProps();
    p.config.trail = true;
    p.config.waterFlow = false;
    const wrapper = createRenderer(<Bot {...p} />);
    const trail = wrapper.root.findByType(ToolTrail);

    actRenderer(() => {
      wrapper.update(<Bot
        {...p}
        config={{ ...p.config, waterFlow: true }} />);
    });

    expect(wrapper.root.findByType(ToolTrail)).toBe(trail);
    unmountRenderer(wrapper);
  });

  it("seeds the trail at the UTM world position", () => {
    const p = fakeProps();
    p.config.trail = true;
    const wrapper = createRenderer(<Bot {...p} />);
    const trail = wrapper.root.findByType(ToolTrail);
    const expectedPosition = getBotKinematics(
      p.config,
      p.configPosition,
    ).anchors.utm.worldPosition;

    expect(trail.props.target.current.position.toArray())
      .toEqual(expectedPosition);
    unmountRenderer(wrapper);
  });

  it("colors the trail by motor load when enabled", () => {
    const p = fakeProps();
    p.config.trail = true;
    p.config.motorLoad = true;
    p.encoderData = {
      load: { x: 25, y: 55, z: 10 },
      raw_encoders: { x: undefined, y: undefined, z: undefined },
      scaled_encoders: { x: undefined, y: undefined, z: undefined },
    };
    const wrapper = createRenderer(<Bot {...p} />);
    expect(wrapper.root.findByType(ToolTrail).props.color).toEqual("yellow");
    unmountRenderer(wrapper);
  });

  it("mounts the v1.9 pump and housing on the gantry column", () => {
    const p = fakeProps();
    p.config.kitVersion = "v1.9";
    const { container } = render(<Bot {...p} />);
    expect(container.querySelector(
      "[name='bot-gantry'] [name='column-vacuum-pump']",
    )).toBeTruthy();
    expect(container.querySelectorAll("[name='vacuumPump']")).toHaveLength(1);
    expect(container.querySelectorAll("[name='vacuumPumpHousing']"))
      .toHaveLength(1);
  });

  it("loads shapes", () => {
    const p = fakeProps();
    render(<Bot {...p} />);
    expect(mockToShapes).toHaveBeenCalledTimes(16);
  });

  it("skips track shape loading when tracks are disabled", () => {
    const p = fakeProps();
    p.config.tracks = false;
    render(<Bot {...p} />);
    expect(mockToShapes).toHaveBeenCalledTimes(11);
  });

  it("skips X-axis carrier mount model when carriers are disabled", () => {
    const useGltfMock = useGLTF as unknown as jest.Mock;
    useGltfMock.mockClear();
    const p = fakeProps();
    p.config.cableCarriers = false;
    const { container } = render(<Bot {...p} />);
    expect(container.querySelectorAll("[name='xCCMount']").length).toEqual(0);
    expect(useGltfMock.mock.calls
      .filter(([url]) => url == ASSETS.models.xAxisCCMount)).toHaveLength(0);
  });

  it("skips disabled cable carrier and bounds component mounts", () => {
    const p = fakeProps();
    p.config.cableCarriers = false;
    p.config.bounds = false;
    p.config.zDimension = false;
    p.config.distanceIndicator = "";
    const wrapper = createRenderer(<Bot {...p} />);
    expect(wrapper.root.findAllByType(CableCarrierX)).toHaveLength(0);
    expect(wrapper.root.findAllByType(CableCarrierY)).toHaveLength(0);
    expect(wrapper.root.findAllByType(CableCarrierZ)).toHaveLength(0);
    expect(wrapper.root.findAllByType(CableCarrierSupportHorizontal))
      .toHaveLength(0);
    expect(wrapper.root.findAllByType(CableCarrierSupportVertical))
      .toHaveLength(0);
    expect(wrapper.root.findAllByType(Bounds)).toHaveLength(0);
    unmountRenderer(wrapper);
  });

  it("mounts enabled cable carrier and bounds components", () => {
    const p = fakeProps();
    p.config.cableCarriers = true;
    p.config.bounds = true;
    const wrapper = createRenderer(<Bot {...p} />);
    expect(wrapper.root.findAllByType(CableCarrierX)).toHaveLength(1);
    expect(wrapper.root.findAllByType(CableCarrierY)).toHaveLength(1);
    expect(wrapper.root.findAllByType(CableCarrierZ)).toHaveLength(1);
    expect(wrapper.root.findAllByType(CableCarrierSupportHorizontal))
      .toHaveLength(1);
    expect(wrapper.root.findAllByType(CableCarrierSupportVertical))
      .toHaveLength(1);
    expect(wrapper.root.findAllByType(Bounds)).toHaveLength(1);
    unmountRenderer(wrapper);
  });

  it("moves the Z frame without rerendering rigid models", () => {
    const useGltfMock = useGLTF as unknown as jest.Mock;
    const p = fakeProps();
    const wrapper = createRenderer(<Bot {...p} />);
    useGltfMock.mockClear();

    actRenderer(() => {
      wrapper.update(<Bot
        {...p}
        configPosition={{
          ...p.configPosition,
          z: p.configPosition.z + 10,
        }} />);
    });

    const urls = useGltfMock.mock.calls.map(([url]) => url);
    expect(urls).not.toContain(ASSETS.models.gantryWheelPlate);
    expect(urls).not.toContain(ASSETS.models.leftBracket);
    expect(urls).not.toContain(ASSETS.models.rightBracket);
    expect(urls).not.toContain(ASSETS.models.crossSlide);
    expect(urls).not.toContain(ASSETS.models.horizontalMotorHousing);
    expect(urls).not.toContain(ASSETS.models.xAxisCCMount);
    expect(urls).not.toContain(ASSETS.models.beltClip);
    expect(urls).toHaveLength(0);
    unmountRenderer(wrapper);
  });

  it("skips frame and gantry model hooks during unrelated config rerenders", () => {
    const useGltfMock = useGLTF as unknown as jest.Mock;
    const p = fakeProps();
    const wrapper = createRenderer(<Bot {...p} />);
    useGltfMock.mockClear();

    actRenderer(() => {
      wrapper.update(<Bot
        {...p}
        config={{
          ...p.config,
          sun: p.config.sun + 1,
        }} />);
    });

    const urls = useGltfMock.mock.calls.map(([url]) => url);
    expect(urls).not.toContain(ASSETS.models.gantryWheelPlate);
    expect(urls).not.toContain(ASSETS.models.leftBracket);
    expect(urls).not.toContain(ASSETS.models.rightBracket);
    expect(urls).not.toContain(ASSETS.models.crossSlide);
    expect(urls).not.toContain(ASSETS.models.horizontalMotorHousing);
    expect(urls).not.toContain(ASSETS.models.xAxisCCMount);
    expect(urls).not.toContain(ASSETS.models.beltClip);
    expect(urls).not.toContain(ASSETS.models.zStop);
    expect(urls).not.toContain(ASSETS.models.utm);
    expect(urls).not.toContain(ASSETS.models.housingVertical);
    expect(urls).not.toContain(ASSETS.models.zAxisMotorMount);
    expect(urls).not.toContain(ASSETS.models.vacuumPumpCover);
    expect(urls).not.toContain(ASSETS.models.cameraMountHalf);
    unmountRenderer(wrapper);
  });

  it("moves the gantry frame without rerendering rigid models", () => {
    const useGltfMock = useGLTF as unknown as jest.Mock;
    const p = fakeProps();
    const wrapper = createRenderer(<Bot {...p} />);
    useGltfMock.mockClear();

    actRenderer(() => {
      wrapper.update(<Bot
        {...p}
        configPosition={{
          ...p.configPosition,
          x: p.configPosition.x + 10,
        }} />);
    });

    const urls = useGltfMock.mock.calls.map(([url]) => url);
    expect(urls).toHaveLength(0);
    unmountRenderer(wrapper);
  });

  it("keeps wheel plates mounted when gantry appearance changes", () => {
    const p = fakeProps();
    const { container, rerender } = render(<Bot {...p} />);
    const plates = () => [...container.querySelectorAll("[name='gantryWheelPlate']")];
    const initialPlates = plates();
    rerender(<Bot {...p} config={{ ...p.config, extrusionColor: "black" }} />);

    expect(plates()).toHaveLength(2);
    plates().forEach((plate, index) => expect(plate).toBe(initialPlates[index]));
  });

  it("keeps extrusion and camera cable inputs stable during appearance changes",
    () => {
      const p = fakeProps();
      const wrapper = createRenderer(<Bot {...p} />);
      const extrusionNames = ["columns", "gantry-beam-extrusion", "z-axis"];
      const extrusionOptions = () => wrapper.root.findAllByType(Extrude)
        .filter(node => extrusionNames.some(name => name === node.props.name))
        .map(node => node.props.args[1]);
      const cablePath = () => wrapper.root.findAllByType(Tube)
        .find(node => node.props.name == "cameraCable")?.props.args[0];
      const initialOptions = extrusionOptions();
      const initialCablePath = cablePath();

      actRenderer(() => wrapper.update(<Bot {...p}
        config={{ ...p.config, extrusionColor: "black" }} />));

      expect(initialCablePath).toBeDefined();
      expect(cablePath()).toBe(initialCablePath);
      expect(extrusionOptions()).toHaveLength(4);
      extrusionOptions().forEach((options, index) =>
        expect(options).toBe(initialOptions[index]));

      const zAxisLength = p.config.zAxisLength + 100;
      actRenderer(() => wrapper.update(<Bot {...p}
        config={{ ...p.config, zAxisLength }} />));
      expect(wrapper.root.findAllByType(Extrude)
        .find(node => node.props.name == "z-axis")?.props.args[1].depth)
        .toEqual(zAxisLength);
      unmountRenderer(wrapper);
    });

  it("reuses parsed shapes across remounts", () => {
    const p = fakeProps();
    const first = render(<Bot {...p} />);
    first.unmount();
    const second = render(<Bot {...p} />);
    second.unmount();

    expect(mockToShapes).toHaveBeenCalledTimes(16);
  });
});
