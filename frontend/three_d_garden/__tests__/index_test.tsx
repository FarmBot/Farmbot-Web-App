import { GardenHidden } from "../visibility";
import React from "react";
import { act, render as renderUI } from "@testing-library/react";
import { Provider } from "react-redux";
import { createStore } from "redux";
import {
  applyViewRequest, consumeViewRequest, ThreeDGardenProps, ThreeDGarden,
} from "../index";
import { VIEW_PRISM_VIEWPORT_SIZE } from "../garden_model";
import * as garden from "../garden_model";
import { fakePlant } from "../../__test_support__/fake_state/resources";
import { convertPlants } from "../../farm_designer/three_d_garden_map";
import * as reactThreeFiber from "@react-three/fiber";
import { INITIAL } from "../config";
import { clone, last } from "lodash";
import { fakeAddPlantProps } from "../../__test_support__/fake_props";
import { createPanelCameraStore } from "../panel_camera";
import * as preview from "../tool_scene_preview";
import { filterSectionIntersections } from "../section";
import * as selection from "../selection/layer";
import { Path } from "../../internal_urls";
import { fakeDesignerState } from "../../__test_support__/fake_designer_state";
import { Actions } from "../../constants";
import { bot } from "../../__test_support__/fake_state/bot";

beforeEach(() => {
  console.log = jest.fn();
  window.localStorage.clear();
  delete window.__fbPerf;
});

afterEach(() => {
  window.localStorage.clear();
  delete window.__fbPerf;
  jest.restoreAllMocks();
});

describe("<ThreeDGarden />", () => {
  const render = (ui: React.ReactElement) => {
    const designer = fakeDesignerState();
    type Section = Pick<typeof designer, "threeDSectionCenter"
      | "threeDSectionWidth">;
    const stateFor = (currentBot: typeof bot, plantUUID?: string,
      section?: Section) => ({
      bot: currentBot,
      resources: { consumers: { farm_designer: {
        ...designer, ...section, hoveredPlant: { plantUUID },
      } } },
    });
    const store = createStore((state: ReturnType<typeof stateFor> = stateFor(bot),
      action: { type: string, bot?: typeof bot, uuid?: string,
        section?: Section }) =>
      stateFor(action.bot || state.bot, action.uuid, action.section));
    return {
      ...renderUI(ui, {
        wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
      }),
      store,
    };
  };

  const fakeProps = (): ThreeDGardenProps => ({
    config: { ...clone(INITIAL), viewCube: true },
    bot,
    firmwareSettings: bot.hardware.mcu_params,
    panelCameraStore: createPanelCameraStore(true),
    addPlantProps: fakeAddPlantProps(),
    mapPoints: [],
    weeds: [],
    threeDPlants: [],
    sceneObjects: [],
  });

  it("applies palette camera requests through the view prism bridge", () => {
    const selectDirection = jest.fn();
    const resetView = jest.fn();
    const bridgeRef = { current: { selectDirection, resetView } };
    expect(applyViewRequest(
      bridgeRef, { direction: [1, 0, 1], nonce: 1 })).toEqual(true);
    expect(selectDirection).toHaveBeenCalledWith([1, 0, 1]);
    expect(applyViewRequest(
      bridgeRef, { reset: true, nonce: 2 })).toEqual(true);
    expect(resetView).toHaveBeenCalledTimes(1);
    expect(applyViewRequest(bridgeRef, undefined)).toEqual(false);
    expect(applyViewRequest({ current: {} }, {
      direction: [1, 0, 1], nonce: 2,
    })).toEqual(false);
    expect(applyViewRequest(
      { current: { selectDirection } },
      { reset: true, nonce: 3 },
    )).toEqual(false);
    expect(selectDirection).toHaveBeenCalledTimes(1);
  });

  it("clears palette camera requests after applying them", () => {
    const dispatch = jest.fn();
    const selectDirection = jest.fn();
    const bridgeRef = { current: { selectDirection } };
    expect(consumeViewRequest(bridgeRef, {
      direction: [-1, 1, 1], nonce: 1,
    }, dispatch)).toEqual(true);
    expect(selectDirection).toHaveBeenCalledWith([-1, 1, 1]);
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.SET_3D_VIEW,
      payload: undefined,
    });
    expect(consumeViewRequest(bridgeRef, undefined, dispatch)).toEqual(false);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it("takes over drawing while the editor covers the garden", () => {
    const frame = jest.spyOn(reactThreeFiber, "useFrame");
    const props = fakeProps();
    const view = (hidden: boolean) => <GardenHidden.Provider value={hidden}>
      <ThreeDGarden {...props} />
    </GardenHidden.Provider>;
    const { rerender } = render(view(true));
    expect(frame).toHaveBeenCalledWith(expect.any(Function), 1);
    frame.mockClear();
    rerender(view(false));
    expect(frame).not.toHaveBeenCalledWith(expect.any(Function), 1);
  });

  it("renders", () => {
    const canvasSpy = jest.spyOn(reactThreeFiber, "Canvas");
    const { container } = render(<ThreeDGarden {...fakeProps()} />);
    expect(container).toContainHTML("three-d-garden");
    const viewport = container.querySelector(".view-prism-viewport");
    expect(viewport).toHaveStyle({
      width: `${VIEW_PRISM_VIEWPORT_SIZE}px`,
      height: `${VIEW_PRISM_VIEWPORT_SIZE}px`,
    });
    expect(canvasSpy).toHaveBeenCalledTimes(2);
    expect(canvasSpy.mock.calls[0][0].events).toEqual(expect.any(Function));
    const store = {} as never;
    expect(canvasSpy.mock.calls[0][0].events?.(store)).toEqual({
      enabled: true,
      filter: filterSectionIntersections,
    });
    expect(reactThreeFiber.events).toHaveBeenCalledWith(store);
    expect(canvasSpy.mock.calls[0][0]).toEqual(expect.objectContaining({
      gl: { alpha: true },
      style: { backgroundColor: "#2c362f" },
    }));
    expect(canvasSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        frameloop: "demand",
        gl: { alpha: true },
        camera: expect.objectContaining({
          position: [0, 0, expect.any(Number)],
          fov: 40,
        }),
      }),
      undefined,
    );
  });

  it.each([
    [{}, false],
    [{ waterFlow: true }, true],
    [{ rotary: -1 }, true],
    [{ vacuum: true }, true],
  ] as const)("updates tool previews for %o", (config, animated) => {
    const renderer = jest.spyOn(preview, "ToolScenePreviewRenderer");
    const p = fakeProps();
    const bridge = {};
    render(<preview.ToolScenePreviewContext.Provider value={bridge}>
      <ThreeDGarden {...p} config={{ ...p.config, ...config }} />
    </preview.ToolScenePreviewContext.Provider>);
    expect(renderer).toHaveBeenCalledWith({ bridge, animated }, undefined);
  });

  it("applies live section dimensions to the clipping layer", () => {
    const layer = jest.spyOn(garden, "GardenSectionLayer").mockReturnValue(<div />);
    const p = fakeProps();
    p.addPlantProps.designer.threeDSectionOpen = true;
    const { store } = render(<ThreeDGarden {...p} />);
    const section = {
      threeDSectionCenter: { x: 777, y: 120 }, threeDSectionWidth: 560,
    };
    act(() => { store.dispatch({ type: "drag", section }); });
    expect(last(layer.mock.calls)?.[0].designer).toMatchObject({
      ...section, threeDSectionOpen: true,
    });
    layer.mockClear();
    act(() => {
      store.dispatch({ type: "drag", section: {
        ...section, threeDSectionCenter: { ...section.threeDSectionCenter },
      } });
    });
    expect(layer).not.toHaveBeenCalled();
  });

  it("highlights inventory rows and restores the open panel on leave", () => {
    const plant = fakePlant();
    plant.body.id = 17;
    const route = { kind: "plant", id: 23 };
    const layer = jest.spyOn(selection, "ThreeDObjectSelectionLayer")
      .mockReturnValue(<div />);
    const previousPath = location.pathname;
    location.pathname = Path.mock(Path.plants(23));
    const { store } = render(<ThreeDGarden {...fakeProps()} plants={[plant]} />);
    location.pathname = previousPath;
    const selected = () => last(layer.mock.calls)?.[0].panelSelection;
    expect(selected()).toEqual(route);
    act(() => { store.dispatch({ type: "hover", uuid: plant.uuid }); });
    expect(selected()).toEqual({ kind: "plant", id: 17 });
    act(() => { store.dispatch({ type: "hover" }); });
    expect(selected()).toEqual(route);
  });

  it("disables canvas shadows in low-detail mode", () => {
    const canvasSpy = jest.spyOn(reactThreeFiber, "Canvas");
    const p = fakeProps();
    p.config.lowDetail = true;
    render(<ThreeDGarden {...p} />);
    expect(canvasSpy).toHaveBeenCalledWith(
      expect.objectContaining({ shadows: false }),
      undefined);
    canvasSpy.mockRestore();
  });

  it("hides the product view prism when disabled", () => {
    const canvasSpy = jest.spyOn(reactThreeFiber, "Canvas");
    const p = fakeProps();
    p.config.viewCube = false;
    const { container } = render(<ThreeDGarden {...p} />);
    expect(container.querySelector(".view-prism-viewport")).toBeFalsy();
    expect(canvasSpy).toHaveBeenCalledTimes(1);
  });

  it("counts benchmark renders", () => {
    window.localStorage.setItem("FB_PERF_BENCHMARK", "true");
    render(<ThreeDGarden {...fakeProps()} />);
    expect(window.__fbPerf?.counts["render.ThreeDGarden"]).toEqual(1);
    expect(window.__fbPerf?.marks.three_d_garden_mounted.length).toEqual(1);
  });

  it("keeps plants visible until the next crop texture is ready", async () => {
    const p = fakeProps();
    const records = [fakePlant(), fakePlant()];
    const plants = convertPlants(p.config, records);
    let finish: () => void;
    const loading = new Promise<void>(resolve => { finish = resolve; });
    let ready = false;
    jest.spyOn(garden, "GardenModel").mockImplementation(props => {
      const { threeDPlants } = props;
      if (threeDPlants.length == 2 && !ready) {
        // eslint-disable-next-line @typescript-eslint/only-throw-error
        throw loading;
      }
      return <span>
        Icons {threeDPlants.length}, records {props.plants?.length}
      </span>;
    });
    const view = (count: number) => <React.Suspense fallback={"loading"}>
      <ThreeDGarden {...p} plants={records.slice(0, count)}
        threeDPlants={plants.slice(0, count)} />
    </React.Suspense>;
    const { getByText, rerender } = render(view(1));
    rerender(view(2));
    expect(getByText("Icons 1, records 1")).toBeVisible();
    await act(async () => {
      ready = true;
      finish();
      await loading;
    });
    expect(getByText("Icons 2, records 2")).toBeVisible();
  });

  it("tracks live positions inside the canvas with mirrored axes", () => {
    const canvas = jest.spyOn(reactThreeFiber, "Canvas");
    const model = jest.spyOn(garden, "GardenModel").mockReturnValue(<div />);
    const p = fakeProps();
    Object.assign(p.config, {
      mirrorX: true, mirrorY: true, botSizeX: 3000, botSizeY: 1500,
    });
    const { store } = render(<ThreeDGarden {...p} />);
    const frame = () => last(model.mock.calls)?.[0];
    expect(frame()?.configPosition).toEqual({ x: 3000, y: 1500, z: 0 });
    const position = { x: 10, y: 20, z: -30 };
    const location_data = { ...bot.hardware.location_data, position };
    const next = { ...bot, hardware: { ...bot.hardware, location_data } };
    canvas.mockClear();
    act(() => { store.dispatch({ type: "move", bot: next }); });
    expect(frame()?.bot).toEqual(next);
    expect(frame()?.currentBotLocation).toEqual(position);
    expect(frame()?.configPosition).toEqual({ x: 2990, y: 1480, z: -30 });
    expect(canvas).not.toHaveBeenCalled();
  });

  it("applies pin changes with the scene and keeps live coordinates", () => {
    const model = jest.spyOn(garden, "GardenModel").mockReturnValue(<div />);
    const p = fakeProps();
    const { store, rerender } = render(<ThreeDGarden {...p} />);
    const position = { x: 30, y: 10, z: -5 };
    const location_data = { ...bot.hardware.location_data, position };
    const moved = { ...bot, hardware: { ...bot.hardware, location_data } };
    act(() => { store.dispatch({ type: "move", bot: moved }); });
    const pins = { 8: { mode: 0, value: 1 } };
    const watering = { ...moved, hardware: { ...moved.hardware, pins } };
    model.mockClear();
    act(() => { store.dispatch({ type: "water", bot: watering }); });
    expect(model).not.toHaveBeenCalled();
    rerender(<ThreeDGarden {...p}
      bot={{ ...bot, hardware: { ...bot.hardware, pins } }} />);
    expect(last(model.mock.calls)?.[0].bot).toEqual(watering);
  });

  it("skips rerenders when canvas props are unchanged", () => {
    window.localStorage.setItem("FB_PERF_BENCHMARK", "true");
    const p = fakeProps();
    const { rerender } = render(<ThreeDGarden {...p} />);
    rerender(<ThreeDGarden {...p} />);
    expect(window.__fbPerf?.counts["render.ThreeDGarden"]).toEqual(1);
  });

  it("isolates panel camera store updates", () => {
    window.localStorage.setItem("FB_PERF_BENCHMARK", "true");
    const p = fakeProps();
    render(<ThreeDGarden {...p} />);

    act(() => p.panelCameraStore.setOpen(false));

    expect(p.panelCameraStore.getSnapshot()).toBeFalsy();
    expect(window.__fbPerf?.counts["render.ThreeDGarden"]).toEqual(1);
  });
});
