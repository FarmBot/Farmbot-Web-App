import {
  designerStateEqual, mapStateToProps, getPlants, getPlantInventory,
  getWeedInventory, botSize,
} from "../state_to_props";
import { fakeState } from "../../__test_support__/fake_state";
import { fakePercentJob } from "../../__test_support__/fake_bot_data";
import {
  buildResourceIndex, fakeDevice,
} from "../../__test_support__/resource_index_builder";
import {
  fakeLog,
  fakePlant,
  fakePlantTemplate,
  fakeSavedGarden,
  fakeWebAppConfig,
  fakeFarmwareEnv,
  fakeSensorReading,
  fakeFirmwareConfig,
  fakeWeed,
  fakeTool,
  fakeToolSlot,
  fakePeripheral,
  fakeSequence,
} from "../../__test_support__/fake_state/resources";
import { resourceReducer } from "../../resources/reducer";
import { BooleanSetting } from "../../session_keys";
import { Actions } from "../../constants";
import { generateUuid } from "../../resources/util";
import { SpecialStatus } from "farmbot";

describe("designerStateEqual()", () => {
  it("leaves location updates to the 3D scene and forwards other changes", () => {
    const state = fakeState();
    const config = fakeWebAppConfig();
    config.body.three_d_garden = true;
    state.resources = buildResourceIndex([config]);
    const moved = {
      ...state,
      bot: {
        ...state.bot,
        hardware: {
          ...state.bot.hardware,
          location_data: {
            ...state.bot.hardware.location_data,
            position: { x: 123, y: 456, z: -100 },
          },
        },
      },
    };
    expect(designerStateEqual(state, state)).toBe(true);
    expect(designerStateEqual(moved, state)).toBe(true);
    moved.bot.demoQueueLength = 10;
    moved.bot.hardware.jobs = { update: fakePercentJob() };
    expect(designerStateEqual(moved, state)).toBe(true);
    expect(designerStateEqual({ ...moved, resources: fakeState().resources },
      state)).toBe(false);
    moved.bot.hardware.pins = { ...moved.bot.hardware.pins };
    expect(designerStateEqual(moved, state)).toBe(false);
  });

  it("forwards location changes when the 3D garden is disabled", () => {
    const state = fakeState();
    const config = fakeWebAppConfig();
    config.body.three_d_garden = false;
    state.resources = buildResourceIndex([config]);
    const hardware = {
      ...state.bot.hardware,
      location_data: { ...state.bot.hardware.location_data },
    };
    expect(designerStateEqual({
      ...state, bot: { ...state.bot, hardware },
    }, state)).toBe(false);
  });
});

describe("mapStateToProps()", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("hovered plantUUID is undefined", () => {
    const state = fakeState();
    state.resources.consumers.farm_designer.hoveredPlant = {
      plantUUID: "x"
    };
    expect(mapStateToProps(state).hoveredPlant).toBeFalsy();
    expect(mapStateToProps(state).resources).toBe(state.resources.index);
  });

  it("shares the config reader until the settings change", () => {
    const state = fakeState();
    const config = fakeWebAppConfig();
    config.body.three_d_garden = true;
    state.resources = buildResourceIndex([fakeDevice(), config]);
    const read = mapStateToProps(state).getConfigValue;
    expect(read(BooleanSetting.three_d_garden)).toBe(true);
    state.resources = resourceReducer(state.resources, {
      type: Actions.INIT_RESOURCE, payload: fakeLog(),
    });
    expect(mapStateToProps(state).getConfigValue).toBe(read);
    state.resources = resourceReducer(state.resources, {
      type: Actions.SAVE_RESOURCE_OK,
      payload: { ...config, body: { ...config.body, three_d_garden: false } },
    });
    expect(mapStateToProps(state).getConfigValue(BooleanSetting.three_d_garden))
      .toBe(false);
  });

  it("keeps garden lists stable as logs arrive and reflects plant edits", () => {
    const state = fakeState();
    const plant = fakePlant();
    state.resources = buildResourceIndex([
      fakeDevice(), plant, fakeWeed(), fakeToolSlot(),
    ]);
    const first = mapStateToProps(state);
    const plantList = getPlantInventory(state.resources);
    expect(plantList.allPoints).toBe(first.allPoints);
    expect(plantList.plants).toBe(first.plants);
    expect(plantList.getConfigValue).toBe(first.getConfigValue);
    const inventory = getWeedInventory(state.resources.index);
    expect(inventory.allPoints).toBe(first.allPoints);
    expect(inventory.getConfigValue).toBe(first.getConfigValue);
    state.resources = resourceReducer(state.resources, {
      type: Actions.INIT_RESOURCE, payload: fakeLog(),
    });
    const next = mapStateToProps(state);
    expect(next.logs).toHaveLength(1);
    expect(next.plants).toBe(first.plants);
    expect(next.weeds).toBe(first.weeds);
    expect(next.allPoints).toBe(first.allPoints);
    expect(getPlantInventory(state.resources).allPoints).toBe(first.allPoints);
    expect(next.toolSlots).toHaveLength(1);
    expect(next.toolSlots).toBe(first.toolSlots);
    state.resources = resourceReducer(state.resources, {
      type: Actions.SAVE_RESOURCE_OK,
      payload: { ...plant, body: { ...plant.body, x: 515 } },
    });
    const moved = mapStateToProps(state);
    expect(moved.plants[0].body.x).toEqual(515);
    expect(moved.weeds).toBe(first.weeds);
  });

  it("tracks saving tools and points and hides pending deletions", () => {
    const state = fakeState();
    const plant = fakePlant();
    const tool = fakeTool();
    tool.body.id = 1;
    const slot = fakeToolSlot();
    slot.body.tool_id = tool.body.id;
    state.resources = buildResourceIndex([fakeDevice(), plant, tool, slot]);
    const first = mapStateToProps(state);
    state.resources = resourceReducer(state.resources, {
      type: Actions.SAVE_RESOURCE_START, payload: tool,
    });
    const saving = mapStateToProps(state);
    expect(saving.toolSlots[0].tool?.specialStatus).toBe(SpecialStatus.SAVING);
    expect(saving.plants).toBe(first.plants);
    state.resources = resourceReducer(state.resources, {
      type: Actions.SAVE_RESOURCE_START, payload: plant,
    });
    expect(mapStateToProps(state).plants[0].specialStatus)
      .toBe(SpecialStatus.SAVING);
    state.resources = resourceReducer(state.resources, {
      type: Actions.DELETE_POINT_START, payload: [plant.uuid],
    });
    expect(mapStateToProps(state).plants).toEqual([]);
    state.resources = resourceReducer(state.resources, {
      type: Actions.DELETE_POINT_OK,
      payload: { pending: [plant.uuid], deleted: [] },
    });
    expect(mapStateToProps(state).plants[0].uuid).toBe(plant.uuid);
  });

  it("reuses resource array props across bot-only updates", () => {
    const state = fakeState();
    const first = mapStateToProps(state);
    const nextState = {
      ...state,
      bot: {
        ...state.bot,
        hardware: {
          ...state.bot.hardware,
          location_data: {
            ...state.bot.hardware.location_data,
            position: { x: 1, y: 2, z: 3 },
          },
          pins: { ...state.bot.hardware.pins },
        },
      },
    };
    const second = mapStateToProps(nextState);
    expect(second.getConfigValue).toBe(first.getConfigValue);
    expect(second.plants).toBe(first.plants);
    expect(second.genericPoints).toBe(first.genericPoints);
    expect(second.weeds).toBe(first.weeds);
    expect(second.allPoints).toBe(first.allPoints);
    expect(second.tools).toBe(first.tools);
    expect(second.toolSlots).toBe(first.toolSlots);
    expect(second.latestImages).toBe(first.latestImages);
    expect(second.sensorReadings).toBe(first.sensorReadings);
    expect(second.sensors).toBe(first.sensors);
    expect(second.groups).toBe(first.groups);
    expect(second.logs).toBe(first.logs);
    expect(second.farmwareEnvs).toBe(first.farmwareEnvs);
    expect(second.curves).toBe(first.curves);
    expect(second.peripheralValues).toBe(first.peripheralValues);
  });

  it("peripherals pins have correct states", () => {
    const state = fakeState();
    const peripheral1 = fakePeripheral();
    peripheral1.body.pin = 13;
    peripheral1.body.label = "LED";
    peripheral1.body.type = "lighting";
    const peripheral2 = fakePeripheral();
    peripheral2.body.pin = undefined;
    peripheral2.body.label = "none";
    const peripheral3 = fakePeripheral();
    peripheral3.body.pin = 0;
    peripheral3.body.label = "zero";
    state.resources = buildResourceIndex([
      fakeDevice(), peripheral1, peripheral2, peripheral3,
    ]);
    function checkValue(input: number, value: boolean) {
      state.bot.hardware.pins = { 13: { value: input, mode: 0 } };
      const peripheralPin = mapStateToProps(state).peripheralValues[0];
      expect(peripheralPin.uuid).toEqual(peripheral1.uuid);
      expect(peripheralPin.type).toEqual("lighting");
      expect(peripheralPin.value).toEqual(value);
    }
    checkValue(0, false);
    checkValue(-1, false);
    checkValue(1, true);
    checkValue(2, true);
    expect(mapStateToProps(state).peripheralValues[1])
      .toEqual({
        uuid: peripheral2.uuid, type: "none", pin: undefined, value: false,
      });
    state.bot.hardware.pins[0] = { value: 1, mode: 0 };
    expect(mapStateToProps(state).peripheralValues[2])
      .toEqual({ uuid: peripheral3.uuid, type: "none", pin: 0, value: true });
  });

  it("returns selected plant", () => {
    const state = fakeState();
    state.resources = buildResourceIndex([fakePlant(), fakeDevice()]);
    const plantUuid = Object.keys(state.resources.index.byKind["Point"])[0];
    state.resources.consumers.farm_designer.selectedPoints = [plantUuid];
    expect(mapStateToProps(state).selectedPlant).toEqual(
      expect.objectContaining({ uuid: plantUuid }));
  });

  it("returns all weeds", () => {
    const state = fakeState();
    const webAppConfig = fakeWebAppConfig();
    webAppConfig.body.show_historic_points = true;
    const point1 = fakeWeed();
    const point2 = fakeWeed();
    point2.body.plant_stage = "removed";
    const point3 = fakeWeed();
    point3.body.plant_stage = "removed";
    state.resources = buildResourceIndex([
      webAppConfig, point1, point2, point3, fakeDevice(),
    ]);
    expect(mapStateToProps(state).weeds.length).toEqual(3);
  });

  it("returns active weeds", () => {
    const state = fakeState();
    const webAppConfig = fakeWebAppConfig();
    webAppConfig.body.show_historic_points = false;
    const point1 = fakeWeed();
    const point2 = fakeWeed();
    point2.body.plant_stage = "removed";
    const point3 = fakeWeed();
    point3.body.plant_stage = "removed";
    state.resources = buildResourceIndex([
      webAppConfig, point1, point2, point3, fakeDevice(),
    ]);
    expect(mapStateToProps(state).weeds.length).toEqual(1);
  });

  it("returns sensor readings", () => {
    const state = fakeState();
    const sr1 = fakeSensorReading();
    sr1.body.created_at = "2018-01-14T20:20:38.362Z";
    const sr2 = fakeSensorReading();
    sr2.body.created_at = "2018-01-11T20:20:38.362Z";
    state.resources = buildResourceIndex([sr1, sr2, fakeDevice()]);
    const uuid1 = Object.keys(state.resources.index.byKind["SensorReading"])[0];
    const uuid2 = Object.keys(state.resources.index.byKind["SensorReading"])[1];
    expect(mapStateToProps(state).sensorReadings).toEqual([
      expect.objectContaining({ uuid: uuid2 }),
      expect.objectContaining({ uuid: uuid1 }),
    ]);
  });

  it("returns mounted tool info", () => {
    const state = fakeState();
    const slot = fakeToolSlot();
    const tool = fakeTool();
    const device = fakeDevice();
    tool.body.id = 1;
    tool.body.name = "tool";
    slot.body.tool_id = tool.body.id;
    slot.body.pullout_direction = 1;
    device.body.mounted_tool_id = tool.body.id;
    state.resources = buildResourceIndex([tool, slot, device]);
    const props = mapStateToProps(state);
    expect(props.mountedToolInfo.id).toEqual(1);
    expect(props.mountedToolInfo.name).toEqual("tool");
    expect(props.mountedToolInfo.type).toEqual("seeder");
    expect(props.mountedToolInfo.pulloutDirection).toEqual(1);

    state.bot.hardware.location_data.position.x = 123;
    const moved = mapStateToProps(state);
    expect(moved.toolSlots).toBe(props.toolSlots);
    expect(moved.botLocationData.position.x).toEqual(123);

    const otherSlot = fakeToolSlot();
    otherSlot.body.tool_id = tool.body.id;
    otherSlot.body.pullout_direction = 2;
    state.resources = buildResourceIndex([tool, otherSlot, device]);
    expect(mapStateToProps(state).mountedToolInfo.pulloutDirection).toEqual(2);
  });

  it("returns visualized sequence body", () => {
    const state = fakeState();
    const sequence = fakeSequence();
    sequence.body.body = [{ kind: "power_off", args: {} }];
    state.resources = buildResourceIndex([sequence, fakeDevice()]);
    state.resources.consumers.farm_designer.visualizedSequence = sequence.uuid;
    const props = mapStateToProps(state);
    expect(props.visualizedSequenceBody).toEqual([
      expect.objectContaining({ kind: "power_off", args: {} }),
    ]);
  });

  it("returns empty visualized sequence body", () => {
    const state = fakeState();
    const sequence = fakeSequence();
    sequence.body.body = undefined;
    state.resources.consumers.farm_designer.visualizedSequence = sequence.uuid;
    state.resources = buildResourceIndex([sequence, fakeDevice()]);
    const props = mapStateToProps(state);
    expect(props.visualizedSequenceBody).toEqual([]);
  });
});

describe("getPlants()", () => {
  const fakeResources = () => {
    const savedGarden = fakeSavedGarden();
    savedGarden.uuid = generateUuid(1, "SavedGarden");
    savedGarden.body.id = 1;
    const plant1 = fakePlant();
    const plant2 = fakePlant();
    const template1 = fakePlantTemplate();
    template1.body.saved_garden_id = 1;
    const template2 = fakePlantTemplate();
    template2.body.saved_garden_id = 2;
    return buildResourceIndex([
      savedGarden, plant1, plant2, template1, template2, fakeDevice(),
    ]);
  };
  it("returns plants", () => {
    expect(getPlants(fakeResources()).length).toEqual(2);
  });

  it("reuses plants across consumer updates and reads a new index", () => {
    const resources = fakeResources();
    const plants = getPlants(resources);
    expect(getPlants({ ...resources })).toBe(plants);
    expect(getPlants(buildResourceIndex([fakePlant()]))).toHaveLength(1);
  });

  it("returns plant templates", () => {
    const resources = fakeResources();
    const savedGardenId = 1;
    resources.consumers.farm_designer.openedSavedGarden = savedGardenId;
    expect(getPlants(resources).length).toEqual(1);
    const inventory = getPlantInventory(resources);
    expect(inventory.plants).toBe(getPlants(resources));
    expect(inventory.plantPointerCount).toEqual(2);
  });

  it("returns API farmware env", () => {
    const state = fakeState();
    state.bot.hardware.user_env = {};
    const fwEnv = fakeFarmwareEnv();
    fwEnv.body.key = "CAMERA_CALIBRATION_total_rotation_angle";
    fwEnv.body.value = 15;
    state.resources = buildResourceIndex([fwEnv, fakeDevice()]);
    const props = mapStateToProps(state);
    expect(props.cameraCalibrationData).toEqual(
      expect.objectContaining({ rotation: "15" }));
  });
});

describe("botSize()", () => {
  it("returns default bot size", () => {
    const state = fakeState();
    expect(botSize(state)).toEqual({
      x: { value: 2900, isDefault: true },
      y: { value: 1230, isDefault: true },
      z: { value: 400, isDefault: true },
    });
  });

  it("returns map setting bot size", () => {
    const state = fakeState();
    const webAppConfig = fakeWebAppConfig();
    webAppConfig.body.map_size_x = 1000;
    webAppConfig.body.map_size_y = 1000;
    state.resources = buildResourceIndex([fakeDevice(), webAppConfig]);
    expect(botSize(state)).toEqual({
      x: { value: 1000, isDefault: true },
      y: { value: 1000, isDefault: true },
      z: { value: 400, isDefault: true },
    });
  });

  it("returns axis length setting bot size", () => {
    const state = fakeState();
    const firmwareConfig = fakeFirmwareConfig();
    firmwareConfig.body.movement_step_per_mm_x = 2;
    firmwareConfig.body.movement_step_per_mm_y = 4;
    firmwareConfig.body.movement_stop_at_max_x = 1;
    firmwareConfig.body.movement_stop_at_max_y = 1;
    firmwareConfig.body.movement_axis_nr_steps_x = 100;
    firmwareConfig.body.movement_axis_nr_steps_y = 100;
    const webAppConfig = fakeWebAppConfig();
    webAppConfig.body.map_size_x = 1000;
    webAppConfig.body.map_size_y = 1000;
    state.resources = buildResourceIndex([
      fakeDevice(), firmwareConfig, webAppConfig]);
    expect(mapStateToProps(state).botSize).toEqual({
      x: { value: 50, isDefault: false },
      y: { value: 25, isDefault: false },
      z: { value: 400, isDefault: true },
    });
  });
});
