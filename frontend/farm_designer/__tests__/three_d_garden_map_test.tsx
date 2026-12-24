import React from "react";
import {
  ThreeDGardenMapProps, ThreeDGardenMap, convertPlants, lastImageCaptureTime,
  latestCameraOperation,
} from "../three_d_garden_map";
import { fakeMapTransformProps } from "../../__test_support__/map_transform_props";
import { fakeDesignerState } from "../../__test_support__/fake_designer_state";
import {
  fakeFarmwareEnv, fakeFbosConfig, fakeLog, fakePlant, fakePlantTemplate,
  fakePoint, fakeSensor, fakeSensorReading, fakeWeed,
} from "../../__test_support__/fake_state/resources";
import { render } from "@testing-library/react";
import { clone, cloneDeep } from "lodash";
import {
  CAMERA_OPERATION_RPI_DURATION_MS, Config,
  DEMO_CAMERA_OPERATION_DURATION_MS, INITIAL, SurfaceDebugOption,
} from "../../three_d_garden/config";
import { ANALOG, FirmwareHardware } from "farmbot";
import { CROPS } from "../../crops/constants";
import {
  buildResourceIndex, fakeDevice,
} from "../../__test_support__/resource_index_builder";
import { fakeCameraCalibrationData } from "../../__test_support__/fake_camera_data";
import * as threeDGarden from "../../three_d_garden";
import * as SunCalc from "suncalc";
import { BooleanSetting, NumericSetting, StringSetting } from "../../session_keys";
import { namespace3D } from "../../settings/three_d_settings";
import { bot as fakeBot } from "../../__test_support__/fake_state/bot";
import { tagAsSoilHeight } from "../../points/soil_height_helpers";

let threeDGardenSpy: jest.SpyInstance;
let getPositionSpy: jest.SpyInstance;

beforeEach(() => {
  window.localStorage.clear();
  delete window.__fbPerf;
  threeDGardenSpy = jest.spyOn(threeDGarden, "ThreeDGarden")
    .mockImplementation(jest.fn(() => <div />) as never);
  getPositionSpy = jest.spyOn(SunCalc, "getPosition").mockReturnValue({
    altitude: 0.5,
    azimuth: 1.0,
  });
});

afterEach(() => {
  window.localStorage.clear();
  delete window.__fbPerf;
  threeDGardenSpy.mockRestore();
  getPositionSpy.mockRestore();
});

const EMPTY_PROPS = {
  mapPoints: [],
  weeds: [],
  allPoints: [],
  groups: [],
  images: [],
  sensors: [],
  sensorReadings: [],
};

const cameraLog = (localId: number, id?: number) => {
  const log = fakeLog();
  log.uuid = `Log.${id || 0}.${localId}`;
  log.body.id = id;
  log.body.message = "Taking photo";
  return log;
};

const otherLog = (localId: number) => {
  const log = fakeLog();
  log.uuid = `Log.0.${localId}`;
  log.body.id = undefined;
  log.body.message = "Moving";
  return log;
};

const operationLog = (localId: number, message: string, id?: number) => {
  const log = otherLog(localId);
  log.body.id = id;
  log.body.message = message;
  return log;
};

const fake3DConfigValues = () =>
  (Object.keys(INITIAL) as (keyof Config)[]).map(key => {
    const env = fakeFarmwareEnv();
    env.body.key = namespace3D(key);
    env.body.value = "1";
    return env;
  });

describe("<ThreeDGardenMap />", () => {
  const lastThreeDGardenProps = () => {
    const calls = (threeDGarden.ThreeDGarden as unknown as jest.Mock)
      .mock.calls;
    return calls[calls.length - 1]?.[0];
  };

  const fakeProps = (): ThreeDGardenMapProps => ({
    gardenSize: fakeMapTransformProps().gridSize,
    resources: buildResourceIndex().index,
    device: fakeDevice().body,
    firmwareHardware: 0,
    bot: fakeBot,
    firmwareSettings: fakeBot.hardware.mcu_params,
    gantryHeight: 0,
    soilHeight: 0,
    designer: fakeDesignerState(),
    plants: [fakePlant()],
    dispatch: jest.fn(),
    getWebAppConfigValue: () => 0,
    curves: [],
    mapPoints: [],
    weeds: [],
    negativeZ: false,
    mountedToolId: undefined,
    mountedToolType: undefined,
    peripheralValues: [],
    allPoints: [],
    groups: [],
    images: [],
    sensors: [],
    sensorReadings: [],
    sceneObjects: [],
    cameraCalibrationData: fakeCameraCalibrationData(),
    env: {},
    farmwareEnvs: fake3DConfigValues(),
    logs: [],
  });

  it("previews pending grids in their gardens until saved", () => {
    const p = fakeProps();
    p.plants = [];
    const plant = fakePlant();
    const template = fakePlantTemplate();
    template.body.saved_garden_id = 42;
    template.body.name = "Mint template";
    const point = fakePoint();
    p.resources.savingGrids = {
      plants: [plant], points: [point], templates: [template],
    };
    const { rerender } = render(<ThreeDGardenMap {...p}
      resources={buildResourceIndex().index} />);
    rerender(<ThreeDGardenMap {...p} />);
    const scene = lastThreeDGardenProps();
    expect(scene.mapPoints).toEqual([point]);
    expect(scene.plants).toEqual([]);
    expect(scene.threeDPlants).toEqual([
      expect.objectContaining({ label: plant.body.name }),
    ]);
    rerender(<ThreeDGardenMap {...p}
      designer={{ ...p.designer, openedSavedGarden: 42 }} />);
    expect(lastThreeDGardenProps().threeDPlants).toEqual([
      expect.objectContaining({ label: "Mint template" }),
    ]);
  });

  it("loads, updates, and clears the saved extrusion color string", () => {
    const p = fakeProps();
    p.farmwareEnvs = [];
    const { rerender } = render(<ThreeDGardenMap {...p} />);
    expect(lastThreeDGardenProps().config.extrusionColor).toEqual("");
    ["#123456", "white", "#333", ""].forEach(value => {
      const env = fakeFarmwareEnv();
      env.body.key = namespace3D("extrusionColor");
      env.body.value = value;
      rerender(<ThreeDGardenMap {...p} farmwareEnvs={[env]} />);
      expect(lastThreeDGardenProps().config.extrusionColor).toEqual(value);
    });
    rerender(<ThreeDGardenMap {...p} farmwareEnvs={[]} />);
    expect(lastThreeDGardenProps().config.extrusionColor).toEqual("");
  });

  it("updates tool debug when its saved setting changes", () => {
    const p = fakeProps();
    p.farmwareEnvs = [];
    const { rerender } = render(<ThreeDGardenMap {...p} />);
    expect(lastThreeDGardenProps().config.toolDebug).toBeFalsy();

    const debug = fakeFarmwareEnv();
    debug.body.key = namespace3D("toolDebug");
    debug.body.value = "1";
    rerender(<ThreeDGardenMap {...p} farmwareEnvs={[debug]} />);
    expect(lastThreeDGardenProps().config.toolDebug).toBeTruthy();

    rerender(<ThreeDGardenMap {...p} farmwareEnvs={[]} />);
    expect(lastThreeDGardenProps().config.toolDebug).toBeFalsy();
  });

  it.each([[0, 0], [150, -150], [-150, -150]])(
    "converts configured safe height %s to %s", (height, expected) => {
      const p = fakeProps();
      p.fbosConfig = fakeFbosConfig();
      p.fbosConfig.body.safe_height = height;

      render(<ThreeDGardenMap {...p} />);

      expect(lastThreeDGardenProps().config.safeHeight).toEqual(expected);
    });

  it("converts props", () => {
    const p = fakeProps();
    render(<ThreeDGardenMap {...p} />);
    const expectedConfig = clone(INITIAL);
    expectedConfig.bedWallThickness = 1;
    expectedConfig.bedHeight = 1;
    expectedConfig.bedLengthOuter = 3280;
    expectedConfig.bedWidthOuter = 1660;
    expectedConfig.botSizeX = 3000;
    expectedConfig.botSizeY = 1500;
    expectedConfig.ccSupportSize = 1;
    expectedConfig.beamLength = 1;
    expectedConfig.columnLength = 1;
    expectedConfig.zAxisLength = 1;
    expectedConfig.bedXOffset = 1;
    expectedConfig.bedYOffset = 1;
    expectedConfig.bedZOffset = 1;
    expectedConfig.legSize = 1;
    expectedConfig.extraLegsY = 1;
    expectedConfig.bounds = true;
    expectedConfig.grid = true;
    expectedConfig.pan = true;
    expectedConfig.zoom = true;
    expectedConfig.soilHeight = 0;
    expectedConfig.minSoilZ = 0;
    expectedConfig.maxSoilZ = 0;
    expectedConfig.zGantryOffset = 0;
    expectedConfig.zoomBeacons = false;
    expectedConfig.waterFlow = false;
    expectedConfig.animate = true;
    expectedConfig.ambient = 1;
    expectedConfig.sun = 1;
    expectedConfig.bedBrightness = 1;
    expectedConfig.extrusionColor = "1";
    expectedConfig.soilBrightness = 1;
    expectedConfig.cableDebug = true;
    expectedConfig.toolDebug = true;
    expectedConfig.constellations = true;
    expectedConfig.constellationsDebug = true;
    expectedConfig.eventDebug = true;
    expectedConfig.lightsDebug = true;
    expectedConfig.moistureDebug = true;
    expectedConfig.cameraFitDebug = true;
    expectedConfig.viewCube = true;
    expectedConfig.surfaceDebug = SurfaceDebugOption.normals;
    expectedConfig.lowDetail = true;
    expectedConfig.solar = true;
    expectedConfig.stats = true;
    expectedConfig.heading = 1;
    expectedConfig.north = true;
    expectedConfig.laser = true;
    expectedConfig.threeAxes = true;
    expectedConfig.sunAzimuth = 90;
    expectedConfig.sunInclination = 0.5;
    expectedConfig.scene = "Outdoor";
    expectedConfig.groundTexture = "bricks";
    expectedConfig.plants = "";
    expectedConfig.axes = true;
    expectedConfig.people = true;
    expectedConfig.xyDimensions = true;
    expectedConfig.zDimension = true;
    expectedConfig.sceneObjects = false;
    expectedConfig.controlsOverlay = false;
    expectedConfig.urlCameraPos = true;
    expectedConfig.imgScale = 0.6;
    expectedConfig.imgCenterX = 0;
    expectedConfig.imgCenterY = 0;
    expectedConfig.mirrorX = true;
    expectedConfig.mirrorY = true;
    expectedConfig.negativeZ = false;
    expectedConfig.cropImages = false;
    expectedConfig.clipImages = false;
    expectedConfig.viewpointHeading = 0;
    expectedConfig.kitVersion = "v1.7";

    const call = lastThreeDGardenProps();
    expect(call).toEqual(expect.objectContaining({
      config: expectedConfig,
      panelCameraStore: expect.objectContaining({
        getSnapshot: expect.any(Function),
        setOpen: expect.any(Function),
        subscribe: expect.any(Function),
      }),
      threeDPlants: [{
        id: expect.any(Number),
        icon: expect.any(String),
        key: "",
        label: "Strawberry Plant 1",
        seed: 0,
        size: 50,
        spread: 30,
        x: 100,
        y: 200,
      }],
      addPlantProps: expect.any(Object),
      firmwareSettings: fakeBot.hardware.mcu_params,
      encoderVisibility: { raw: false, scaled: false },
      ...EMPTY_PROPS,
    }));
  });

  it("passes encoder display settings to the 3D garden", () => {
    const p = fakeProps();
    p.getWebAppConfigValue = setting =>
      setting == BooleanSetting.raw_encoders
      || setting == BooleanSetting.scaled_encoders;
    render(<ThreeDGardenMap {...p} />);

    expect(lastThreeDGardenProps().encoderVisibility)
      .toEqual({ raw: true, scaled: true });
  });

  it("uses measured soil height extrema", () => {
    const p = fakeProps();
    const low = fakePoint();
    low.body.z = -550;
    tagAsSoilHeight(low);
    const high = fakePoint();
    high.body.z = -450;
    tagAsSoilHeight(high);
    p.mapPoints = [low, high];
    render(<ThreeDGardenMap {...p} />);
    expect(lastThreeDGardenProps().config).toEqual(expect.objectContaining({
      minSoilZ: -550,
      maxSoilZ: -450,
    }));
  });

  it("uses the selected calibration card face", () => {
    const p = fakeProps();
    p.env.CAMERA_CALIBRATION_easy_calibration = "\"FALSE\"";
    render(<ThreeDGardenMap {...p} />);
    expect(lastThreeDGardenProps().config.calibrationCardGrid).toEqual(false);
  });

  it("applies constellation custom settings", () => {
    const p = fakeProps();
    const constellation = p.farmwareEnvs.find(env =>
      env.body.key == namespace3D("constellations"));
    if (constellation) { constellation.body.value = "0"; }
    render(<ThreeDGardenMap {...p} />);
    expect(lastThreeDGardenProps().config).toEqual(expect.objectContaining({
      constellations: false,
      constellationsDebug: true,
    }));
  });

  it("counts benchmark renders", () => {
    window.localStorage.setItem("FB_PERF_BENCHMARK", "true");
    render(<ThreeDGardenMap {...fakeProps()} />);
    expect(window.__fbPerf?.counts["render.ThreeDGardenMap"]).toEqual(1);
    expect(window.__fbPerf?.marks.three_d_map_mounted.length).toEqual(1);
  });

  it("keeps the scene stable for unrelated configuration changes", () => {
    const p = fakeProps();
    const { rerender } = render(<ThreeDGardenMap {...p}
      getWebAppConfigValue={() => false} />);
    rerender(<ThreeDGardenMap {...p}
      getWebAppConfigValue={key => key == NumericSetting.info_log ? 2 : false} />);
    expect(threeDGardenSpy).toHaveBeenCalledTimes(1);
  });

  it.each([
    [BooleanSetting.show_controls_overlay, false, true],
    [BooleanSetting.show_spread, true, false],
    [BooleanSetting.enable_3d_electronics_box_top, false, true],
    [StringSetting.photo_filter_begin, "2026-01-01", "2026-02-01"],
    [NumericSetting.default_plant_depth, 5, 10],
  ] as const)("passes updated %s to the scene", (setting, initial, next) => {
    const p = fakeProps();
    const { rerender } = render(<ThreeDGardenMap {...p}
      getWebAppConfigValue={key => key == setting ? initial : undefined} />);
    rerender(<ThreeDGardenMap {...p}
      getWebAppConfigValue={key => key == setting ? next : undefined} />);
    expect(lastThreeDGardenProps().addPlantProps.getConfigValue(setting))
      .toBe(next);
  });

  it("keeps the scene stable while the section moves", () => {
    const p = fakeProps();
    p.designer.threeDSectionOpen = true;
    const { rerender } = render(<ThreeDGardenMap {...p} />);
    const designer = {
      ...p.designer, threeDSectionWidth: 450, threeDSectionCenter: { x: 9, y: 4 },
    };
    rerender(<ThreeDGardenMap {...p} designer={designer} />);
    expect(threeDGardenSpy).toHaveBeenCalledTimes(1);
    rerender(<ThreeDGardenMap {...p}
      designer={{ ...designer, threeDSectionOpen: false }} />);
    expect(lastThreeDGardenProps().addPlantProps.designer.threeDSectionOpen)
      .toBe(false);
  });

  it("keeps visible layers stable when hovering inventory rows", () => {
    const p = fakeProps();
    p.getWebAppConfigValue = key => key == BooleanSetting.show_plants
      || key == BooleanSetting.show_points || key == BooleanSetting.show_weeds;
    p.mapPoints = [fakePoint()];
    const { rerender } = render(<ThreeDGardenMap {...p} />);
    const designer = {
      ...p.designer, hoveredPlant: { plantUUID: "plant" },
      hoveredPoint: p.mapPoints[0].uuid, hoveredToolSlot: "tool",
      hoveredPlantListItem: "item",
    };
    rerender(<ThreeDGardenMap {...p} designer={designer} />);
    expect(threeDGardenSpy).toHaveBeenCalledTimes(1);
  });

  it("reveals hovered members of hidden grids and soil readings", () => {
    const p = fakeProps();
    p.getWebAppConfigValue = key => key == BooleanSetting.show_points
      || key == BooleanSetting.show_weeds;
    const soil = tagAsSoilHeight(fakePoint());
    const grid = fakePoint();
    grid.body.meta.gridId = "grid";
    p.mapPoints = [soil, grid];
    p.designer.soilHeightLabels = false;
    p.designer.gridIds = ["grid"];
    p.designer.hoveredPoint = soil.uuid;
    const { rerender } = render(<ThreeDGardenMap {...p} />);
    const hovered = () =>
      lastThreeDGardenProps().addPlantProps.designer.hoveredPoint;
    expect(hovered()).toEqual(soil.uuid);
    const designer = { ...p.designer, hoveredPoint: grid.uuid };
    rerender(<ThreeDGardenMap {...p} designer={designer} />);
    expect(hovered()).toEqual(grid.uuid);
  });

  it.each([BooleanSetting.show_points, BooleanSetting.show_weeds])(
    "reveals hovered resources when %s is off", setting => {
      const p = fakeProps();
      const visible = setting == BooleanSetting.show_points
        ? BooleanSetting.show_weeds
        : BooleanSetting.show_points;
      p.getWebAppConfigValue = key => key == visible;
      p.mapPoints = [fakePoint()];
      p.weeds = [fakeWeed()];
      const hoveredPoint = setting == BooleanSetting.show_points
        ? p.mapPoints[0].uuid
        : p.weeds[0].uuid;
      p.designer.hoveredPlant = { plantUUID: "plant" };
      p.designer.hoveredPoint = hoveredPoint;
      render(<ThreeDGardenMap {...p} />);
      expect(lastThreeDGardenProps().addPlantProps.designer).toMatchObject({
        hoveredPlant: { plantUUID: "plant" }, hoveredPoint,
      });
    });

  it("preserves inventory priority when a scene object is also hovered", () => {
    const p = fakeProps();
    p.getWebAppConfigValue = key => key == BooleanSetting.show_plants;
    p.designer.hoveredPlant = { plantUUID: "plant" };
    p.designer.hoveredSceneObject = "object";
    render(<ThreeDGardenMap {...p} />);
    expect(lastThreeDGardenProps().addPlantProps.designer).toMatchObject({
      hoveredPlant: { plantUUID: "plant" }, hoveredSceneObject: "object",
    });
  });

  it("isolates panel updates from the garden scene", () => {
    window.localStorage.setItem("FB_PERF_BENCHMARK", "true");
    const p = fakeProps();
    const { rerender } = render(<ThreeDGardenMap {...p} />);
    const firstGardenProps = lastThreeDGardenProps();
    expect(firstGardenProps.panelCameraStore.getSnapshot()).toBeTruthy();
    expect(firstGardenProps.addPlantProps.designer)
      .not.toHaveProperty("panelOpen");

    rerender(<ThreeDGardenMap {...p}
      resources={buildResourceIndex([fakeDevice()]).index} />);
    let equivalentProps = cloneDeep(p);
    for (let cycle = 0; cycle < 10; cycle++) {
      equivalentProps = cloneDeep(equivalentProps);
      equivalentProps.designer.panelOpen = false;
      rerender(<ThreeDGardenMap {...equivalentProps} />);
      equivalentProps = cloneDeep(equivalentProps);
      equivalentProps.designer.panelOpen = true;
      rerender(<ThreeDGardenMap {...equivalentProps} />);
    }

    expect(firstGardenProps.panelCameraStore.getSnapshot()).toBeTruthy();
    expect(threeDGardenSpy).toHaveBeenCalledTimes(1);
    expect(window.__fbPerf?.counts["render.ThreeDGardenMap"]).toEqual(1);

    equivalentProps.designer = {
      ...equivalentProps.designer,
      threeDExaggeratedZ:
        !equivalentProps.designer.threeDExaggeratedZ,
    };
    rerender(<ThreeDGardenMap {...equivalentProps} />);

    expect(threeDGardenSpy).toHaveBeenCalledTimes(2);
    expect(window.__fbPerf?.counts["render.ThreeDGardenMap"]).toEqual(2);
  });

  it("exits grid planting when the panel closes", () => {
    const p = fakeProps();
    p.designer.gridPlanting = {
      token: "grid",
      gridId: "grid",
      gridType: "plant",
      cropSlug: "mint",
      itemName: "Mint",
      defaultSpacing: 100,
    };
    const { rerender } = render(<ThreeDGardenMap {...p} />);
    p.designer = { ...p.designer, panelOpen: false };
    rerender(<ThreeDGardenMap {...p} />);
    expect(p.dispatch).toHaveBeenCalledWith({
      type: "SET_GRID_PLANTING",
      payload: undefined,
    });
  });

  it("reuses equivalent plants across scene updates and picks up new edits", () => {
    const p = fakeProps();
    const { rerender } = render(<ThreeDGardenMap {...p} />);
    const initial = lastThreeDGardenProps();
    const plants = cloneDeep(p.plants);
    const readName = jest.fn(() => p.plants[0].body.name);
    Object.defineProperty(plants[0].body, "name", { get: readName });
    const resize = (x: number) => rerender(<ThreeDGardenMap {...p}
      plants={plants} gardenSize={{ ...p.gardenSize, x }} />);
    resize(3100);
    expect(lastThreeDGardenProps().plants).toBe(initial.plants);
    readName.mockClear();
    resize(3200);
    expect(readName).not.toHaveBeenCalled();
    expect(lastThreeDGardenProps().threeDPlants).toBe(initial.threeDPlants);

    const edited = cloneDeep(plants);
    edited[0].body.name = "New label";
    rerender(<ThreeDGardenMap {...p} plants={edited} />);
    expect(lastThreeDGardenProps().threeDPlants[0].label).toEqual("New label");
  });

  it("preserves perspective and enables rotation in section view", () => {
    const p = fakeProps();
    p.designer.threeDSectionOpen = true;
    render(<ThreeDGardenMap {...p} />);
    expect(lastThreeDGardenProps().config).toEqual(expect.objectContaining({
      perspective: true,
      rotate: true,
    }));
  });

  it("loads a saved top-down camera with perspective on", () => {
    const p = fakeProps();
    p.designer.threeDPerspective = undefined;
    p.getWebAppConfigValue = setting =>
      setting == BooleanSetting.top_down_view;
    render(<ThreeDGardenMap {...p} />);
    expect(lastThreeDGardenProps().config).toEqual(expect.objectContaining({
      perspective: true,
      rotate: true,
    }));
  });

  it("converts props: negative z", () => {
    const p = fakeProps();
    p.negativeZ = true;
    p.plants = [];
    render(<ThreeDGardenMap {...p} />);
    const call = lastThreeDGardenProps();
    expect(call).toEqual(expect.objectContaining({
      config: expect.objectContaining({ negativeZ: true }),
      threeDPlants: [],
      addPlantProps: expect.any(Object),
      ...EMPTY_PROPS,
    }));
  });

  it("converts props: real time", () => {
    const p = fakeProps();
    p.designer.threeDTime = undefined;
    p.device.lat = 1;
    p.device.lng = 2;
    p.plants = [];
    render(<ThreeDGardenMap {...p} />);
    const callArgs = lastThreeDGardenProps();
    expect(callArgs).toEqual(expect.objectContaining({
      config: expect.objectContaining({
        sunInclination: expect.any(Number),
        sunAzimuth: expect.any(Number),
        sun: 1,
      }),
      threeDPlants: [],
      addPlantProps: expect.any(Object),
      ...EMPTY_PROPS,
    }));
    expect(callArgs).toBeTruthy();
    if (!callArgs) { return; }
    expect(callArgs.config.sunInclination).not.toEqual(-1);
    expect(callArgs.config.sunAzimuth).not.toEqual(-1);
    expect(callArgs.config.sunInclination).toBeGreaterThanOrEqual(-90);
    expect(callArgs.config.sunInclination).toBeLessThanOrEqual(90);
    expect(callArgs.config.sunAzimuth).toBeGreaterThanOrEqual(0);
    expect(callArgs.config.sunAzimuth).toBeLessThanOrEqual(360);
  });

  it("uses fallback coordinates when device location is unavailable", () => {
    const p = fakeProps();
    p.device.lat = undefined;
    p.device.lng = undefined;
    render(<ThreeDGardenMap {...p} />);
    expect(getPositionSpy).toHaveBeenCalledWith(
      expect.any(Date), 35, -120);
  });

  it("converts props: logs", () => {
    const p = fakeProps();
    p.logs = [
      cameraLog(123, 0),
      operationLog(456, "Executing Measure Soil Height"),
    ];
    p.plants = [];
    render(<ThreeDGardenMap {...p} />);
    const call = lastThreeDGardenProps();
    expect(call).toEqual(expect.objectContaining({
      config: expect.objectContaining({
        lastImageCapture: 123,
        cameraOperation: "soil-height",
        lastCameraOperation: 456,
      }),
      threeDPlants: [],
      addPlantProps: expect.any(Object),
      ...EMPTY_PROPS,
    }));
  });

  it("uses the production camera-operation duration on an rpi", () => {
    const p = fakeProps();
    p.bot = cloneDeep(fakeBot);
    p.bot.hardware.informational_settings.target = "rpi";
    render(<ThreeDGardenMap {...p} />);
    expect(lastThreeDGardenProps().config.cameraOperationDurationMs)
      .toEqual(CAMERA_OPERATION_RPI_DURATION_MS);
  });

  it("uses the three-second camera-operation duration in demo accounts", () => {
    localStorage.setItem("myBotIs", "online");
    const p = fakeProps();
    p.logs = [operationLog(456, "Running weed detector")];
    render(<ThreeDGardenMap {...p} />);
    expect(lastThreeDGardenProps().config.cameraOperationDurationMs)
      .toEqual(DEMO_CAMERA_OPERATION_DURATION_MS);
  });

  it("finds the latest unsaved camera operation log", () => {
    expect(latestCameraOperation([
      operationLog(100, "Calibrating camera"),
      operationLog(999, "Running weed detector", 12),
      otherLog(1000),
      operationLog(300, "Executing Measure Soil Height"),
      operationLog(200, "Running weed detector"),
    ])).toEqual({ type: "soil-height", startedAt: 300 });
    expect(latestCameraOperation([
      operationLog(100, "Calibrating camera"),
    ])).toEqual({ type: "calibration", startedAt: 100 });
    expect(latestCameraOperation([
      operationLog(100, "Running weed detector"),
    ])).toEqual({ type: "weeds", startedAt: 100 });
    expect(latestCameraOperation([otherLog(123)]))
      .toEqual({ type: "", startedAt: 0 });
  });

  it("finds the latest unsaved camera capture log", () => {
    const savedCapture = cameraLog(999, 12);

    expect(lastImageCaptureTime([
      cameraLog(123),
      otherLog(1500),
      savedCapture,
      cameraLog(456),
    ])).toEqual(456);
  });

  it("uses the local UUID id for unsaved camera captures", () => {
    const capture = cameraLog(1234);
    capture.uuid = "Log.0.9876";

    expect(lastImageCaptureTime([capture])).toEqual(9876);
  });

  it("falls back when no unsaved camera capture logs exist", () => {
    expect(lastImageCaptureTime([
      otherLog(789),
      cameraLog(123, 12),
    ])).toEqual(0);
  });

  it.each<[FirmwareHardware, string]>([
    ["arduino", "v1.2"],
    ["farmduino", "v1.3"],
    ["farmduino_k14", "v1.7"],
    ["farmduino_k15", "v1.7"],
    ["farmduino_k16", "v1.7"],
    ["farmduino_k17", "v1.7"],
    ["farmduino_k18", "v1.8"],
  ])("converts props: kitVersion", (firmwareHardware, kitVersion) => {
    const p = fakeProps();
    p.plants = [];
    p.firmwareHardware = firmwareHardware;
    render(<ThreeDGardenMap {...p} />);
    const call = lastThreeDGardenProps();
    expect(call).toEqual(expect.objectContaining({
      config: expect.objectContaining({ kitVersion }),
      threeDPlants: [],
      addPlantProps: expect.any(Object),
      ...EMPTY_PROPS,
    }));
  });

  it("renders moisture sensors, active outputs and lights in the scene", () => {
    const p = fakeProps();
    const moisture = fakeSensor();
    moisture.body.type = "soil_moisture";
    const load = fakeSensor();
    load.body.type = "current";
    const other = fakeSensor();
    other.body.type = "soil_moisture";
    other.body.pin = 6;
    p.sensors = [moisture, load, other];
    const reading = fakeSensorReading();
    reading.body.mode = ANALOG;
    moisture.body.pin = reading.body.pin;
    p.sensorReadings = [reading];
    p.peripheralValues = [
      { uuid: "p1", type: "water", pin: 8, value: false },
      { uuid: "p2", type: "lighting", pin: 7, value: false },
    ];
    const view = render(<ThreeDGardenMap {...p} />);
    const scene = lastThreeDGardenProps();
    expect(scene.sensors).toEqual([moisture]);
    expect(scene.peripheralValues).toEqual([p.peripheralValues[1]]);
    view.rerender(<ThreeDGardenMap {...p}
      sensors={[moisture]}
      peripheralValues={[p.peripheralValues[1]]} />);
    expect(lastThreeDGardenProps()).toBe(scene);
    view.rerender(<ThreeDGardenMap {...p} sensorReadings={[]} />);
    expect(lastThreeDGardenProps().sensors).toEqual([]);
    view.rerender(<ThreeDGardenMap {...p}
      peripheralValues={[{ ...p.peripheralValues[0], value: true }]} />);
    expect(lastThreeDGardenProps().config.waterFlow).toBeTruthy();
  });

  it("shows active peripherals", () => {
    const p = fakeProps();
    p.peripheralValues = [{
      uuid: "Peripheral.1.1", type: "water", pin: 8, value: true,
    }];
    p.plants = [];
    render(<ThreeDGardenMap {...p} />);
    const call = lastThreeDGardenProps();
    expect(call).toEqual(expect.objectContaining({
      config: expect.objectContaining({ waterFlow: true }),
      peripheralValues: p.peripheralValues,
      threeDPlants: [],
      addPlantProps: expect.any(Object),
      ...EMPTY_PROPS,
    }));
  });

  it.each<[boolean, boolean, number]>([
    [false, false, 0],
    [true, false, 1],
    [false, true, -1],
    [true, true, 0],
  ])("shows rotary tool state: first: %s second: %s", (first, second, exp) => {
    const p = fakeProps();
    p.peripheralValues = [
      { uuid: "Peripheral.1.1", type: "rotary_tool", pin: 2, value: first },
      { uuid: "Peripheral.2.2", type: "rotary_tool", pin: 3, value: second },
    ];
    p.plants = [];
    render(<ThreeDGardenMap {...p} />);
    const call = lastThreeDGardenProps();
    expect(call).toEqual(expect.objectContaining({
      config: expect.objectContaining({ rotary: exp }),
      threeDPlants: [],
      addPlantProps: expect.any(Object),
      ...EMPTY_PROPS,
    }));
  });
});

describe("convertPlants()", () => {
  it("converts plants", () => {
    const config = clone(INITIAL);
    config.bedXOffset = 10;
    config.bedYOffset = 1;

    const plant0 = fakePlant();
    plant0.body.name = "Spinach";
    plant0.body.openfarm_slug = "spinach";
    plant0.body.x = 100;
    plant0.body.y = 200;

    const plant1 = fakePlant();
    plant1.body.name = "Unknown";
    plant1.body.openfarm_slug = "not-set";
    plant1.body.x = 1000;
    plant1.body.y = 2000;

    const plants = [plant0, plant1];

    const convertedPlants = convertPlants(config, plants);

    expect(convertedPlants).toEqual([{
      icon: CROPS.spinach.icon,
      id: expect.any(Number),
      key: "",
      label: "Spinach",
      seed: 0,
      size: 50,
      spread: 20,
      x: 100,
      y: 200,
    },
    {
      icon: CROPS["generic-plant"].icon,
      id: expect.any(Number),
      key: "",
      label: "Unknown",
      seed: 0,
      size: 50,
      spread: 0,
      x: 1000,
      y: 2000,
    },
    ]);
  });

  it("converts repeated crop slugs", () => {
    const plant0 = fakePlant();
    plant0.body.openfarm_slug = "spinach";
    const plant1 = fakePlant();
    plant1.body.openfarm_slug = "spinach";

    const convertedPlants = convertPlants(INITIAL, [plant0, plant1]);

    expect(convertedPlants.map(plant => plant.icon)).toEqual([
      CROPS.spinach.icon,
      CROPS.spinach.icon,
    ]);
    expect(convertedPlants.map(plant => plant.spread)).toEqual([20, 20]);
  });
});
