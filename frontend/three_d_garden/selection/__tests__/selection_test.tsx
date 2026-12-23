import React from "react";
import { Provider } from "react-redux";
import { createStore } from "redux";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import * as threeFiber from "@react-three/fiber";
import { clone, cloneDeep } from "lodash";
import { MountStage } from "farmbot/dist/resources/api_resources";
import {
  fakeFbosConfig, fakePinBinding, fakePlant, fakePoint, fakeSequence, fakeTool,
  fakeToolSlot, fakeWeed, fakeSceneObject, fakePeripheral, fakeSensor,
} from "../../../__test_support__/fake_state/resources";
import {
  buildResourceIndex, fakeDevice,
} from "../../../__test_support__/resource_index_builder";
import { fakeMovementState } from "../../../__test_support__/fake_bot_data";
import { fakeTimeSettings } from "../../../__test_support__/fake_time_settings";
import { fakeDesignerState } from
  "../../../__test_support__/fake_designer_state";
import { INITIAL, INITIAL_POSITION } from "../../config";
import { createBotPositionSnapshotStore } from "../../bot/position_spring";
import {
  ThreeDLocationSelection, ThreeDObjectSelection,
} from "../../selection_types";
import {
  createSelectionLookup, hoverSelectionFromDesigner, pathForThreeDSelection,
  pointTypeForSelectionKind, routeLocationSelectionFromPath,
  routeSelectionFromPath, selectionForUuid, selectionKindAllowed,
  uuidForSelection,
} from "../routes";
import {
  ObjectPopupControls, ObjectPopupCopyButton, ObjectPopupDeleteButton,
  ObjectPopupHeaderColor, ObjectPopupVisibilityButton,
  PopupObjectLocationRow, PopupSelectedLocationRow,
} from "../popup_controls";
import {
  LocationPopup, ObjectPopup, scaledObjectPopupPosition,
} from "../popups";
import * as overlay from "../overlay";
import {
  ThreeDObjectSelectionLayer,
  clearPendingSelectionLayerAnimation,
} from "../layer";
import {
  ResolvedLocationObject, ResolvedThreeDObject,
  ResolveSelectedObjectProps, objectHasSelectionOverlay,
  resolveLocationObject, resolveSelectedObject,
} from "../resolve";
import { ThreeDObjectSelectionLayerProps } from "../props";
import * as toolSlotEditComponents from "../../../tools/tool_slot_edit_components";
import * as ui from "../../../ui";
import * as deviceActions from "../../../devices/actions";
import * as photoActions from "../../../photos/actions";
import { SlotWithTool } from "../../../resources/interfaces";
import { Path } from "../../../internal_urls";
import {
  createRenderer,
  unmountRenderer,
} from "../../../__test_support__/test_renderer";
import { bot as fakeBot } from "../../../__test_support__/fake_state/bot";
import { createPanelCameraStore } from "../../panel_camera";
import * as crud from "../../../api/crud";
import { Actions } from "../../../constants";
import { ThreeDPopup } from "../../controls";
import * as boxTop from "../../../settings/pin_bindings/box_top";

const layerProps = (): ThreeDObjectSelectionLayerProps => ({
  config: clone(INITIAL),
  configPosition: clone(INITIAL_POSITION),
  selection: undefined,
  popupSelection: undefined,
  locationSelection: undefined,
  selectedLocation: undefined,
  onClosePopup: jest.fn(),
  onCopySceneObject: jest.fn(),
  onOpenPanel: jest.fn(),
  onOpenLocationPanel: jest.fn(),
  onUpdateLocationSelection: jest.fn(),
  plants: [],
  points: [],
  weeds: [],
  sceneObjects: [],
  toolSlots: [],
  tools: [],
  sequences: [],
  sensors: [],
  peripherals: [],
  peripheralValues: [],
  fbosConfig: undefined,
  timeSettings: fakeTimeSettings(),
  botOnline: true,
  arduinoBusy: false,
  currentBotLocation: { x: 10, y: 20, z: 30 },
  movementState: fakeMovementState(),
  defaultAxes: "XY",
  noUTM: false,
  deviceAccount: fakeDevice(),
  bot: undefined,
  env: {},
  cameraFollow: false,
  utmFollow: false,
  dispatch: jest.fn(),
  gridLoaded: true,
  getZ: jest.fn(() => 5),
});

const resolveProps = (): ResolveSelectedObjectProps => {
  const plant = fakePlant();
  plant.body.id = 1;
  plant.body.name = undefined as never;
  plant.body.radius = 25;
  const point = fakePoint();
  point.body.id = 2;
  point.body.radius = 10;
  const weed = fakeWeed();
  weed.body.id = 3;
  weed.body.radius = 0;
  const tool = fakeTool();
  tool.body.id = 4;
  tool.body.name = "Seeder";
  const staticSlot = fakeToolSlot();
  staticSlot.body.id = 5;
  staticSlot.body.tool_id = tool.body.id;
  staticSlot.body.x = 100;
  staticSlot.body.y = 200;
  staticSlot.body.z = 30;
  const gantrySlot = fakeToolSlot();
  gantrySlot.body.id = 6;
  gantrySlot.body.tool_id = tool.body.id;
  gantrySlot.body.mount_stage = MountStage.X;
  gantrySlot.body.x = 0;
  gantrySlot.body.y = 300;
  gantrySlot.body.z = 40;
  const sceneObject = fakeSceneObject({
    id: 7,
    name: "Workbench",
    x_center: 100,
    y_center: 200,
    z_base: 30,
    x_size: 400,
    y_size: 200,
    z_size: 100,
  });
  return {
    config: clone(INITIAL),
    configPosition: clone(INITIAL_POSITION),
    plants: [plant],
    points: [point],
    weeds: [weed],
    sceneObjects: [sceneObject],
    toolSlots: [
      { toolSlot: staticSlot, tool: undefined },
      { toolSlot: gantrySlot, tool },
    ],
    currentBotLocation: { x: 123, y: undefined, z: undefined },
    deviceAccount: fakeDevice({ name: "FarmBot Prime" }),
    getZ: jest.fn(() => 5),
  };
};

const objectBase = (
  selection: ThreeDObjectSelection,
) => ({
  selection,
  name: selection.kind,
  worldPosition: [1, 2, 3] as [number, number, number],
  popupPosition: [4, 5, 6] as [number, number, number],
  ringRadius: 35,
  locationCoordinate: { x: 10, y: 20, z: 30 },
});

const plantObject = ():
  Extract<ResolvedThreeDObject, { kind: "plant" }> => {
  const plant = fakePlant();
  plant.body.id = 1;
  plant.body.planted_at = "2024-01-01T00:00:00.000Z";
  return {
    kind: "plant",
    plant,
    ...objectBase({ kind: "plant", id: 1 }),
  };
};

const pointObject = (): ResolvedThreeDObject => {
  const point = fakePoint();
  point.body.id = 2;
  return {
    kind: "point",
    point,
    ...objectBase({ kind: "point", id: 2 }),
  };
};

const weedObject = (): ResolvedThreeDObject => {
  const weed = fakeWeed();
  weed.body.id = 3;
  return {
    kind: "weed",
    weed,
    ...objectBase({ kind: "weed", id: 3 }),
  };
};

const slotObject = (
  mountStage = MountStage.NONE,
): Extract<ResolvedThreeDObject, { kind: "slot" }> => {
  const tool = fakeTool();
  tool.body.id = 4;
  const toolSlot = fakeToolSlot();
  toolSlot.body.id = 5;
  toolSlot.body.tool_id = tool.body.id;
  toolSlot.body.mount_stage = mountStage;
  const slot: SlotWithTool = { toolSlot, tool };
  return {
    kind: "slot",
    slot,
    ...objectBase({ kind: "slot", id: 5 }),
  };
};

const locationObject = (): ResolvedLocationObject => ({
  kind: "location",
  selection: { kind: "location", x: 1, y: 2, z: 3 },
  name: "(1, 2, 3)",
  worldPosition: [1, 2, 3],
  popupPosition: [4, 5, 6],
  ringRadius: 35,
  locationCoordinate: { x: 1, y: 2, z: 3 },
});

const cameraObject = (): ResolvedThreeDObject => ({
  kind: "camera",
  ...objectBase({ kind: "camera", id: 0 }),
});

const bedObject = (): ResolvedThreeDObject => ({
  ...objectBase({ kind: "bed", id: 0 }),
  kind: "bed",
  name: "Bed",
});

const gantryBeamObject = (): ResolvedThreeDObject => ({
  ...objectBase({ kind: "gantryBeam", id: 0 }),
  kind: "gantryBeam",
  name: "Gantry Beam",
});

const sceneObjectObject = (): Extract<
  ResolvedThreeDObject,
  { kind: "sceneObject" }
> => {
  const sceneObject = fakeSceneObject({
    id: 7,
    name: "Workbench",
    texture: "concrete",
    color: "#434343",
    show: true,
  });
  return {
    ...objectBase({ kind: "sceneObject", id: 7 }),
    kind: "sceneObject",
    sceneObject,
    name: sceneObject.body.name,
  };
};

const blurable = (wrapper: ReturnType<typeof createRenderer>, name: string) =>
  wrapper.root.findAll(node =>
    node.props.name == name && typeof node.props.onCommit == "function")[0];

const commit = (
  wrapper: ReturnType<typeof createRenderer>,
  name: string,
  value: string,
) =>
  blurable(wrapper, name).props.onCommit({
    currentTarget: { value },
  });

describe("selection routes", () => {
  it("looks up point types for selection kinds", () => {
    expect(pointTypeForSelectionKind("plant")).toEqual("Plant");
    expect(pointTypeForSelectionKind("sceneObject")).toBeUndefined();
    expect(selectionKindAllowed("plant", undefined)).toBeTruthy();
    expect(selectionKindAllowed("point", ["Plant"])).toBeFalsy();
    expect(selectionKindAllowed("point", ["GenericPointer"])).toBeTruthy();
    expect(selectionKindAllowed("sceneObject", undefined)).toBeFalsy();
  });

  it("resolves selections from routes", () => {
    expect(routeSelectionFromPath("/app/designer/plants/1")).toEqual({
      kind: "plant",
      id: 1,
    });
    expect(routeSelectionFromPath("/app/designer/points/2")).toEqual({
      kind: "point",
      id: 2,
    });
    expect(routeSelectionFromPath("/app/designer/weeds/3")).toEqual({
      kind: "weed",
      id: 3,
    });
    expect(routeSelectionFromPath("/app/designer/tool-slots/4")).toEqual({
      kind: "slot",
      id: 4,
    });
    expect(routeSelectionFromPath("/app/designer/scene-objects/5")).toEqual({
      kind: "sceneObject",
      id: 5,
    });
    expect(routeSelectionFromPath("/app/controls")).toBeUndefined();
    expect(routeSelectionFromPath("/app/designer/plants/nope")).toBeUndefined();
    expect(routeSelectionFromPath("/app/designer/tools/1")).toBeUndefined();
  });

  it("resolves selected locations from routes", () => {
    expect(routeLocationSelectionFromPath(
      "/app/designer/location",
      "?x=1.5&y=2.5&z=3.5",
    )).toEqual({ kind: "location", x: 1.5, y: 2.5, z: 3.5 });
    expect(routeLocationSelectionFromPath(
      "/app/designer/location",
      "?x=1.5&y=2.5",
    )).toEqual({ kind: "location", x: 1.5, y: 2.5, z: 0 });
    expect(routeLocationSelectionFromPath(
      "/app/designer/plants/1",
      "?x=1&y=2",
    )).toBeUndefined();
    expect(routeLocationSelectionFromPath(
      "/app/designer/location",
      "?x=bad&y=2",
    )).toBeUndefined();
  });

  it("resolves hovered objects from designer state", () => {
    const plant = fakePlant();
    plant.body.id = 1;
    const point = fakePoint();
    point.body.id = 2;
    const weed = fakeWeed();
    weed.body.id = 3;
    const slot = fakeToolSlot();
    slot.body.id = 4;
    const sceneObject = fakeSceneObject();
    sceneObject.body.id = 1;
    const designer = fakeDesignerState();
    designer.hoveredPlant.plantUUID = plant.uuid;
    expect(hoverSelectionFromDesigner(
      designer, [plant], [point], [weed], [{ toolSlot: slot, tool: undefined }],
    )).toEqual({ kind: "plant", id: 1 });
    designer.hoveredPlant.plantUUID = undefined;
    designer.hoveredPlantListItem = plant.uuid;
    expect(hoverSelectionFromDesigner(designer, [plant], [], [], []))
      .toEqual({ kind: "plant", id: 1 });
    designer.hoveredPlantListItem = undefined;
    designer.hoveredPoint = point.uuid;
    expect(hoverSelectionFromDesigner(designer, [], [point], [weed], []))
      .toEqual({ kind: "point", id: 2 });
    designer.hoveredPoint = weed.uuid;
    expect(hoverSelectionFromDesigner(designer, [], [point], [weed], []))
      .toEqual({ kind: "weed", id: 3 });
    designer.hoveredPoint = undefined;
    designer.hoveredToolSlot = slot.uuid;
    expect(hoverSelectionFromDesigner(
      designer, [], [], [], [{ toolSlot: slot, tool: undefined }],
    )).toEqual({ kind: "slot", id: 4 });
    designer.hoveredToolSlot = undefined;
    designer.hoveredSceneObject = sceneObject.uuid;
    expect(hoverSelectionFromDesigner(
      designer, [], [], [], [], [sceneObject],
    )).toEqual({ kind: "sceneObject", id: 1 });
    sceneObject.body.id = undefined;
    expect(hoverSelectionFromDesigner(
      designer, [], [], [], [], [sceneObject],
    )).toEqual({
      kind: "sceneObject",
      id: 0,
      uuid: sceneObject.uuid,
    });
    designer.hoveredSceneObject = undefined;
    slot.body.id = undefined;
    expect(hoverSelectionFromDesigner(
      designer, [], [], [], [{ toolSlot: slot, tool: undefined }],
    )).toBeUndefined();
  });

  it("creates selection lookup maps", () => {
    const plant = fakePlant();
    plant.body.id = 1;
    const point = fakePoint();
    point.body.id = 2;
    const weed = fakeWeed();
    weed.body.id = 3;
    const slot = fakeToolSlot();
    slot.body.id = 4;
    const sceneObject = fakeSceneObject({ id: 5 });

    const lookup = createSelectionLookup({
      plants: [plant],
      points: [point],
      weeds: [weed],
      toolSlots: [{ toolSlot: slot, tool: undefined }],
      sceneObjects: [sceneObject],
    });

    expect(uuidForSelection(lookup, { kind: "plant", id: 1 }))
      .toEqual(plant.uuid);
    expect(selectionForUuid(lookup, sceneObject.uuid))
      .toEqual({ kind: "sceneObject", id: 5 });
  });

  it("builds paths", () => {
    expect(pathForThreeDSelection({ kind: "plant", id: 1 }))
      .toEqual(Path.plants(1));
    expect(pathForThreeDSelection({ kind: "point", id: 2 }))
      .toEqual(Path.points(2));
    expect(pathForThreeDSelection({ kind: "weed", id: 3 }))
      .toEqual(Path.weeds(3));
    expect(pathForThreeDSelection({ kind: "slot", id: 4 }))
      .toEqual(Path.toolSlots(4));
    expect(pathForThreeDSelection({ kind: "utm", id: 0 }))
      .toEqual(Path.tools());
    expect(pathForThreeDSelection({ kind: "electronics", id: 0 }))
      .toEqual(Path.settings("farmbot"));
    expect(pathForThreeDSelection({ kind: "camera", id: 0 }))
      .toEqual(Path.photos());
    expect(pathForThreeDSelection({ kind: "connectivity", id: 0 }))
      .toEqual(Path.designer());
    expect(pathForThreeDSelection({ kind: "sceneObject", id: 5 }))
      .toEqual(Path.sceneObjects(5));
    expect(pathForThreeDSelection({ kind: "bed", id: 0 }))
      .toEqual(Path.settings("3d_garden"));
    expect(pathForThreeDSelection({ kind: "safeHeight", id: 0 }))
      .toEqual(Path.settings("farmbot"));
    expect(pathForThreeDSelection({ kind: "soilHeight", id: 0 }))
      .toEqual(Path.points());
    expect(pathForThreeDSelection({ kind: "gantryBeam", id: 0 }))
      .toEqual(Path.settings("3d_garden"));
  });
});

describe("selection resolve", () => {
  it("skips missing selected objects", () => {
    const props = resolveProps();
    expect(resolveSelectedObject(props, undefined)).toBeUndefined();
    expect(resolveSelectedObject(props, { kind: "plant", id: 999 }))
      .toBeUndefined();
    expect(resolveSelectedObject(props, { kind: "point", id: 999 }))
      .toBeUndefined();
    expect(resolveSelectedObject(props, { kind: "weed", id: 999 }))
      .toBeUndefined();
    expect(resolveSelectedObject(props, { kind: "slot", id: 999 }))
      .toBeUndefined();
    expect(resolveSelectedObject(props, { kind: "sceneObject", id: 999 }))
      .toBeUndefined();
  });

  it("offsets the selection ring for a seed trough", () => {
    const p = resolveProps();
    const slot = p.toolSlots[1];
    const original = resolveSelectedObject(p, { kind: "slot", id: 6 });
    slot.tool!.body.type = "seed_trough";

    const trough = resolveSelectedObject(p, { kind: "slot", id: 6 });

    expect(trough?.worldPosition[1])
      .toEqual((original?.worldPosition[1] || 0) + 20);
    expect(trough?.popupPosition[1])
      .toEqual((original?.popupPosition[1] || 0) + 20);
    expect(trough?.locationCoordinate).toEqual(original?.locationCoordinate);
  });

  it("resolves plant, point, and weed selections", () => {
    const props = resolveProps();
    const plant = resolveSelectedObject(props, { kind: "plant", id: 1 });
    expect(plant?.kind).toEqual("plant");
    expect(plant?.name).toEqual("Plant 1");
    expect(plant?.ringRadius).toEqual(35);
    expect(plant?.locationCoordinate).toEqual({ x: 100, y: 200, z: 0 });

    const point = resolveSelectedObject(props, { kind: "point", id: 2 });
    expect(point?.kind).toEqual("point");
    expect(point?.ringRadius).toEqual(35);

    const weed = resolveSelectedObject(props, { kind: "weed", id: 3 });
    expect(weed?.kind).toEqual("weed");
    expect(weed?.ringRadius).toEqual(50);
  });

  // eslint-disable-next-line complexity
  it("resolves slot, UTM, electronics, and camera selections", () => {
    const props = resolveProps();
    const staticSlot = resolveSelectedObject(props, { kind: "slot", id: 5 });
    expect(staticSlot?.kind).toEqual("slot");
    expect(staticSlot?.name).toEqual("Empty slot");
    expect(staticSlot?.locationCoordinate.x).toEqual(100);

    props.toolSlots[1].toolSlot.body.mount_offset_x = 10;
    props.toolSlots[1].toolSlot.body.mount_offset_y = -4;
    props.toolSlots[1].toolSlot.body.mount_offset_z = 5;
    const gantrySlot = resolveSelectedObject(props, { kind: "slot", id: 6 });
    expect(gantrySlot?.kind).toEqual("slot");
    expect(gantrySlot?.name).toEqual("Seeder");
    expect(gantrySlot?.locationCoordinate.x).toEqual(133);
    props.toolSlots[1].toolSlot.body.mount_stage = MountStage.Y;
    props.currentBotLocation.y = 234;
    const ySlot = resolveSelectedObject(props, { kind: "slot", id: 6 });
    expect(ySlot?.locationCoordinate).toEqual({ x: 133, y: 230, z: 40 });
    props.toolSlots[1].toolSlot.body.mount_stage = MountStage.Z;
    props.currentBotLocation.z = 345;
    const zSlot = resolveSelectedObject(props, { kind: "slot", id: 6 });
    expect(zSlot?.locationCoordinate).toEqual({ x: 133, y: 230, z: 350 });

    const utm = resolveSelectedObject(props, { kind: "utm", id: 0 });
    expect(utm?.kind).toEqual("utm");
    expect(utm?.locationCoordinate).toEqual({
      x: props.configPosition.x,
      y: props.configPosition.y,
      z: props.configPosition.z,
    });

    const electronics =
      resolveSelectedObject(props, { kind: "electronics", id: 0 });
    expect(electronics?.kind).toEqual("electronics");
    expect(electronics?.name).toEqual("FarmBot Prime");

    const camera = resolveSelectedObject(props, { kind: "camera", id: 0 });
    expect(camera?.kind).toEqual("camera");
    expect(camera?.name).toEqual("Camera");
  });

  it("resolves the v1.9 camera from the cross-slide anchor", () => {
    const props = resolveProps();
    const camera = resolveSelectedObject(props, { kind: "camera", id: 0 });
    expect(camera?.worldPosition).toEqual([-1150, 39, 589.5]);
    expect(camera?.locationCoordinate).toEqual({ x: 200, y: 699, z: -200 });
  });

  it("resolves scene objects", () => {
    const sceneObject = resolveSelectedObject(
      resolveProps(),
      { kind: "sceneObject", id: 7 },
    );

    expect(sceneObject).toEqual(expect.objectContaining({
      kind: "sceneObject",
      name: "Workbench",
      ringRadius: Math.hypot(400, 200) / 2,
      locationCoordinate: { x: 100, y: 200, z: 30 },
    }));
    expect(sceneObject?.popupPosition[2])
      .toEqual((sceneObject?.worldPosition[2] || 0) + 250);
    expect(objectHasSelectionOverlay(sceneObject)).toBeFalsy();
  });

  it("resolves the bed", () => {
    const props = resolveProps();
    const bed = resolveSelectedObject(props, { kind: "bed", id: 0 });

    expect(bed).toEqual(expect.objectContaining({
      kind: "bed",
      name: "Bed",
      worldPosition: [0, 0, -props.config.bedHeight / 2],
      popupPosition: [0, 0, 75],
      locationCoordinate: {
        x: props.config.bedLengthOuter / 2,
        y: props.config.bedWidthOuter / 2,
        z: 0,
      },
    }));
    expect(objectHasSelectionOverlay(bed)).toBeFalsy();
  });

  it("resolves safe height", () => {
    const props = resolveProps();
    props.config.safeHeight = -100;
    const safeHeight = resolveSelectedObject(
      props,
      { kind: "safeHeight", id: 0 },
    );
    expect(safeHeight).toEqual(expect.objectContaining({
      kind: "safeHeight",
      name: "Set safe height",
      locationCoordinate: {
        x: 0,
        y: props.config.botSizeY / 2,
        z: -100,
      },
    }));
    expect(objectHasSelectionOverlay(safeHeight)).toBeFalsy();
  });

  it("resolves soil height at the max soil plane", () => {
    const props = resolveProps();
    props.config.maxSoilZ = -80;
    const soilHeight = resolveSelectedObject(
      props,
      { kind: "soilHeight", id: 0 },
    );
    expect(soilHeight).toEqual(expect.objectContaining({
      kind: "soilHeight",
      name: "Soil height",
      locationCoordinate: {
        x: 0,
        y: props.config.botSizeY / 2,
        z: -80,
      },
    }));
    expect(objectHasSelectionOverlay(soilHeight)).toBeFalsy();
    props.config.minSoilZ = -120;
    expect(resolveSelectedObject(
      props,
      { kind: "soilHeight", id: 1 },
    )?.locationCoordinate.z).toEqual(-120);
  });

  it("resolves the gantry beam", () => {
    const props = resolveProps();
    const gantryBeam = resolveSelectedObject(
      props,
      { kind: "gantryBeam", id: 0 },
    );
    expect(gantryBeam).toEqual(expect.objectContaining({
      kind: "gantryBeam",
      name: "Gantry Beam",
      locationCoordinate: {
        x: props.configPosition.x,
        y: props.config.beamLength / 2,
        z: props.config.columnLength,
      },
    }));
    expect(objectHasSelectionOverlay(gantryBeam)).toBeFalsy();
  });

  it("resolves selected locations and overlay eligibility", () => {
    const props = resolveProps();
    const selection: ThreeDLocationSelection = {
      kind: "location",
      x: 1.2,
      y: 2.8,
      z: 3.4,
    };
    const location = resolveLocationObject(props, selection);
    expect(resolveLocationObject(props, undefined)).toBeUndefined();
    expect(location?.name).toEqual("(1, 3, 3)");
    expect(location?.locationCoordinate).toEqual({
      x: selection.x,
      y: selection.y,
      z: selection.z,
    });
    expect(objectHasSelectionOverlay(undefined)).toBeFalsy();
    expect(objectHasSelectionOverlay(location)).toBeTruthy();
    expect(objectHasSelectionOverlay(
      resolveSelectedObject(props, { kind: "utm", id: 0 }),
    )).toBeFalsy();
    expect(objectHasSelectionOverlay(
      resolveSelectedObject(props, { kind: "electronics", id: 0 }),
    )).toBeFalsy();
    expect(objectHasSelectionOverlay(
      resolveSelectedObject(props, { kind: "camera", id: 0 }),
    )).toBeFalsy();
    const connectivity = resolveSelectedObject(props, {
      kind: "connectivity",
      id: 0,
    });
    expect(connectivity).toEqual(expect.objectContaining({
      kind: "connectivity",
      name: "Connectivity",
    }));
    expect(objectHasSelectionOverlay(connectivity)).toBeFalsy();
  });
});

describe("selection overlay and popups", () => {
  it.each<[ThreeDObjectSelection["kind"], string, number[]]>([
    ["utm", "v1.9", [12, 23, -34]],
    ["gantryBeam", "v1.9", [12, 0, 0]],
    ["electronics", "v1.9", [12, 0, 0]],
    ["camera", "v1.8", [12, 23, -34]],
    ["camera", "v1.9", [12, 23, 0]],
    ["slot", "v1.9", [12, 0, 0]],
  ])("tracks the rendered %s position on %s", (kind, kitVersion, offset) => {
    const p = { ...layerProps(), ...resolveProps() };
    p.config.kitVersion = kitVersion;
    p.configPosition = { x: 100, y: 200, z: -50 };
    const store = createBotPositionSnapshotStore({ x: 112, y: 223, z: -84 });
    const selection = { kind, id: kind == "slot" ? 6 : 0 };
    const popup = () => <ObjectPopup {...p}
      botPositionStore={store}
      object={resolveSelectedObject(p, selection)!}
      visible={true} />;
    const { container, rerender, unmount } = render(popup());
    const anchor = container.querySelector<
      Element & { position: { set: jest.Mock } }
    >("[name=bot-popup-anchor]")!;
    const set = anchor.position.set;
    expect(set).toHaveBeenLastCalledWith(...offset);
    store.publish({ x: 124, y: 246, z: -118 });
    expect(set).toHaveBeenLastCalledWith(...offset.map(value => value * 2));
    p.configPosition = { x: 112, y: 223, z: -84 };
    rerender(popup());
    expect(set).toHaveBeenLastCalledWith(...offset);
    unmount();
    const read = jest.spyOn(store, "getSnapshot");
    store.publish(INITIAL_POSITION);
    expect(read).not.toHaveBeenCalled();
  });

  it("keeps stationary slots fixed while the bot moves", () => {
    const p = { ...layerProps(), ...resolveProps() };
    const store = createBotPositionSnapshotStore(p.configPosition);
    const subscribe = jest.spyOn(store, "subscribe");
    const { container } = render(<ObjectPopup {...p}
      botPositionStore={store}
      object={resolveSelectedObject(p, { kind: "slot", id: 5 })!}
      visible={true} />);
    expect(container).toHaveTextContent("Empty slot");
    expect(subscribe).not.toHaveBeenCalled();
  });

  it("scales scene object popup clearance with camera distance", () => {
    const object = sceneObjectObject();
    const top = object.worldPosition[2] + object.sceneObject.body.z_size / 2;

    expect(scaledObjectPopupPosition(object, 1)[2]).toEqual(top + 200);
    expect(scaledObjectPopupPosition(object, 2)[2]).toEqual(top + 400);
    expect(scaledObjectPopupPosition(plantObject(), 2)).toEqual([4, 5, 6]);
  });

  it("updates scene object popup clearance as the camera moves away", () => {
    const frameCallbacks: (() => void)[] = [];
    const useFrameSpy = jest.spyOn(threeFiber, "useFrame")
      .mockImplementation(callback => {
        frameCallbacks.push(callback as () => void);
        // eslint-disable-next-line no-null/no-null
        return null;
      });
    const object = sceneObjectObject();
    const useThreeSpy = jest.spyOn(threeFiber, "useThree")
      .mockReturnValue({
        position: {
          x: object.worldPosition[0] + 7000,
          y: object.worldPosition[1],
          z: object.worldPosition[2],
        },
      });
    const wrapper = createRenderer(<ObjectPopup
      {...layerProps()}
      object={object}
      visible={true} />);
    const top = object.worldPosition[2]
      + object.sceneObject.body.z_size / 2;

    expect(wrapper.root.findByType(ThreeDPopup).props.position[2])
      .toEqual(top + 200);
    act(() => frameCallbacks.forEach(callback => callback()));
    expect(wrapper.root.findByType(ThreeDPopup).props.position[2])
      .toEqual(top + 400);

    unmountRenderer(wrapper);
    useFrameSpy.mockRestore();
    useThreeSpy.mockRestore();
  });

  it("renders selected object overlays", () => {
    const refSpy = jest.spyOn(React, "useRef")
      .mockReturnValue({ current: { rotation: { z: 0 } } });
    const visible = render(<overlay.SelectedObjectOverlay
      object={plantObject()}
      config={clone(INITIAL)}
      showCrosshairs={true} />);
    expect(visible.container).toContainHTML("selected-object-overlay");
    expect(visible.container).toContainHTML("selected-object-ring");
    expect(visible.container).toContainHTML("selected-object-x-crosshair");
    expect(visible.container).toContainHTML("selected-object-y-crosshair");
    visible.unmount();
    refSpy.mockRestore();
    const hidden = render(<overlay.SelectedObjectOverlay
      object={plantObject()}
      config={clone(INITIAL)}
      showCrosshairs={false} />);
    expect(hidden.container).not.toContainHTML("selected-object-x-crosshair");
  });

  it("handles object popup actions", () => {
    const p = layerProps();
    const onWheel = jest.fn();
    const object = {
      kind: "utm" as const,
      ...objectBase({ kind: "utm", id: 0 }),
      locationCoordinate: { x: 10.4, y: 20.5, z: 30.6 },
    };
    const { container } = render(<div onWheel={onWheel}>
      <ObjectPopup
        {...p}
        object={object}
        visible={true} />
    </div>);
    expect(container.querySelector("h3")).toHaveClass("row");
    expect(container.querySelector("h3")).toHaveTextContent(
      "utm (10, 21, 31)");
    expect(container.querySelector(".object-popup-title-coordinates"))
      .toHaveTextContent("(10, 21, 31)");
    const popup = container.querySelector(".three-d-object-popup");
    popup && fireEvent.pointerDown(popup);
    popup && fireEvent.contextMenu(popup);
    popup && fireEvent.wheel(popup);
    popup && fireEvent.click(popup);
    expect(onWheel).not.toHaveBeenCalled();
    const buttons = container.querySelectorAll("button");
    fireEvent.click(buttons[0]);
    fireEvent.click(buttons[1]);
    expect(p.onOpenPanel).toHaveBeenCalledWith({ kind: "utm", id: 0 });
    expect(p.onClosePopup).toHaveBeenCalled();
  });

  it("renders the connectivity popup title indicator and content", () => {
    const p = layerProps();
    p.bot = clone(fakeBot);
    const object = {
      kind: "connectivity" as const,
      ...objectBase({ kind: "connectivity", id: 0 }),
    };
    const { container } = render(<ObjectPopup
      {...p}
      object={object}
      visible={true} />);
    expect(container.querySelector("h3")).toHaveTextContent("connectivity");
    expect(container.querySelector("h3 .diagnosis-indicator")).toBeTruthy();
    expect(container.querySelector(".connectivity-popup-content")).toBeTruthy();
    expect(container.querySelector(".object-popup-location-row")).toBeNull();
  });

  it.each(["bot", "deviceAccount"] as const)(
    "renders the connectivity popup without %s",
    missing => {
      const p = layerProps();
      p.bot = clone(fakeBot);
      p[missing] = undefined;
      const object = {
        kind: "connectivity" as const,
        ...objectBase({ kind: "connectivity", id: 0 }),
      };
      const { container } = render(<ObjectPopup
        {...p}
        object={object}
        visible={true} />);

      expect(container.querySelector("h3")).toHaveTextContent("connectivity");
      expect(container.querySelector(".diagnosis-indicator"))
        .not.toBeInTheDocument();
      expect(container.querySelector(".connectivity-popup-content"))
        .not.toBeInTheDocument();
      expect(container.querySelector(".object-popup-location-row"))
        .not.toBeInTheDocument();
    });

  it("renders scene object popup actions", () => {
    const p = layerProps();
    const object = sceneObjectObject();
    const { container } = render(<ObjectPopup
      {...p}
      object={object}
      visible={true} />);

    expect(container.querySelector("h3")).toHaveTextContent("Workbench");
    expect(container.querySelector(".object-popup-location-row")).toBeNull();
    fireEvent.click(container.querySelector(".fa-eye") as Element);
    fireEvent.click(container.querySelector(".fa-trash") as Element);
    fireEvent.click(container.querySelector(".fa-copy") as Element);
    fireEvent.click(container.querySelector(".fa-external-link") as Element);

    expect(p.dispatch).toHaveBeenCalled();
    expect(p.onCopySceneObject).toHaveBeenCalledWith(object.sceneObject);
    expect(p.onOpenPanel).toHaveBeenCalledWith({
      kind: "sceneObject",
      id: 7,
    });
    expect(p.onClosePopup).toHaveBeenCalled();
  });

  it("renders the bed popup", () => {
    const p = layerProps();
    p.set3DConfigValue = jest.fn();
    const { container } = render(<ObjectPopup
      {...p}
      object={bedObject()}
      visible={true} />);

    expect(container.querySelector("h3")).toHaveTextContent("Bed");
    expect(container.querySelector(".object-popup-bed-table"))
      .toBeInTheDocument();
    expect(container.querySelector(".object-popup-location-row")).toBeNull();
    fireEvent.click(container.querySelector(".fa-external-link") as Element);
    expect(p.onOpenPanel).toHaveBeenCalledWith({ kind: "bed", id: 0 });
  });

  it("handles location popup actions", () => {
    const p = layerProps();
    const onWheel = jest.fn();
    const { container } = render(<div onWheel={onWheel}>
      <LocationPopup
        {...p}
        object={locationObject()}
        visible={false} />
    </div>);
    expect(container.querySelector(".three-d-object-popup")?.className)
      .toContain("hidden");
    const popup = container.querySelector(".three-d-object-popup");
    popup && fireEvent.wheel(popup);
    expect(onWheel).not.toHaveBeenCalled();
    const buttons = container.querySelectorAll("button");
    fireEvent.click(buttons[0]);
    fireEvent.click(buttons[1]);
    expect(p.onOpenLocationPanel).toHaveBeenCalledWith({
      kind: "location",
      x: 1,
      y: 2,
      z: 3,
    });
    expect(p.onClosePopup).toHaveBeenCalled();
  });

  it("runs location sequences with the current popup coordinates", () => {
    const execSequence = jest.spyOn(deviceActions, "execSequence")
      .mockImplementation(jest.fn());
    const fbSelect = jest.spyOn(ui, "FBSelect")
      .mockImplementation(((props: ui.FBSelectProps) =>
        <button
          data-testid={"location-sequence"}
          onClick={() => props.onChange(props.list[0])}>
          {props.list.map(item => item.label).join(", ")}
        </button>) as never);
    const p = layerProps();
    const matching = fakeSequence({ id: 10, name: "Water location" });
    matching.body.args.locals.body = [{
      kind: "parameter_declaration",
      args: {
        label: "location",
        default_value: {
          kind: "coordinate",
          args: { x: 0, y: 0, z: 0 },
        },
      },
    }];
    const other = fakeSequence({ id: 11, name: "Other sequence" });
    other.body.args.locals.body = [{
      kind: "parameter_declaration",
      args: {
        label: "duration",
        default_value: { kind: "numeric", args: { number: 1 } },
      },
    }];
    p.sequences = [matching, other];
    const object = locationObject();
    const popup = render(<LocationPopup
      {...p} object={object} visible={true} />);
    expect(popup.getByTestId("location-sequence"))
      .toHaveTextContent("Water location");
    expect(popup.getByTestId("location-sequence"))
      .not.toHaveTextContent("Other sequence");
    fireEvent.click(popup.getByTestId("location-sequence"));
    expect(execSequence).toHaveBeenLastCalledWith(10, [{
      kind: "parameter_application",
      args: {
        label: "location",
        data_value: { kind: "coordinate", args: { x: 1, y: 2, z: 3 } },
      },
    }]);

    popup.rerender(<LocationPopup
      {...p}
      object={{ ...object, locationCoordinate: { x: 0, y: 20, z: -30 } }}
      visible={true} />);
    fireEvent.click(popup.getByTestId("location-sequence"));
    expect(execSequence).toHaveBeenLastCalledWith(10, [{
      kind: "parameter_application",
      args: {
        label: "location",
        data_value: { kind: "coordinate", args: { x: 0, y: 20, z: -30 } },
      },
    }]);
    popup.unmount();
    fbSelect.mockRestore();
    execSequence.mockRestore();
  });

  it("shows live vacuum and verification pins in the UTM popup", async () => {
    const p = layerProps();
    p.popupSelection = { kind: "utm", id: 0 };
    const seeder = fakeTool();
    seeder.body.id = 4;
    p.tools = [seeder];
    p.deviceAccount = fakeDevice({ mounted_tool_id: 4 });
    const vacuum = fakePeripheral();
    Object.assign(vacuum.body, { type: "vacuum", label: "Pump", pin: 9 });
    const sensor = fakeSensor();
    Object.assign(sensor.body, { type: "tool_verification", pin: 62 });
    const resources = buildResourceIndex([vacuum, sensor]);
    const store = createStore(() => ({ resources }));
    const view = (value: number) => {
      const bot = cloneDeep(fakeBot);
      bot.hardware.pins = { 9: { mode: 0, value }, 62: { mode: 0, value } };
      return <Provider store={store}>
        <ThreeDObjectSelectionLayer {...p} bot={bot} />
      </Provider>;
    };
    const popup = render(view(0));
    await popup.findByText("Pump");
    const toggle = () => popup.container.querySelector(
      ".tool-peripheral-action .fb-toggle-button");
    expect(toggle()).toHaveClass("red");
    expect(popup.getByText(/status: connected/i)).toBeInTheDocument();
    popup.rerender(view(1));
    expect(toggle()).toHaveClass("green");
    expect(popup.getByText(/status: disconnected/i)).toBeInTheDocument();
    popup.unmount();
  });

  it("updates lighting controls in an open gantry popup", async () => {
    const p = layerProps();
    p.popupSelection = { kind: "gantryBeam", id: 0 };
    p.bot = cloneDeep(fakeBot);
    p.bot.hardware.pins = { 7: { mode: 0, value: 1 } };
    const light = fakePeripheral();
    Object.assign(light.body, { type: "lighting", label: "LED strip", pin: 7 });
    const current = fakeSensor();
    Object.assign(current.body, { type: "current", label: "LED current", pin: 54 });
    const initial = buildResourceIndex([light, current]);
    const updated = buildResourceIndex([]);
    const store = createStore((state = { resources: initial }, action) =>
      action.type == "update" ? { resources: updated } : state);
    const popup = render(<Provider store={store}>
      <ThreeDObjectSelectionLayer {...p} />
    </Provider>);
    await popup.findByText("LED strip");
    expect(popup.getByText("LED current")).toBeInTheDocument();
    expect(popup.container.querySelector(".fb-toggle-button")).toHaveClass("green");
    act(() => { store.dispatch({ type: "update" }); });
    expect(popup.queryByText("LED strip")).not.toBeInTheDocument();
    popup.unmount();
  });

  it("keeps programmable buttons current in the electronics popup", async () => {
    const p = layerProps();
    p.popupSelection = { kind: "electronics", id: 0 };
    p.fbosConfig = fakeFbosConfig();
    p.fbosConfig.body.firmware_hardware = "farmduino_k15";
    p.bot = fakeBot;
    const sequence = fakeSequence({ id: 7, name: "Water" });
    const binding = fakePinBinding();
    Object.assign(binding.body, { pin_num: 20, sequence_id: 7 });
    const initial = buildResourceIndex([sequence]);
    const updated = buildResourceIndex([sequence, binding]);
    const store = createStore((state = { resources: initial }, action) =>
      action.type == "update" ? { resources: updated } : state);
    const popup = render(<Provider store={store}>
      <ThreeDObjectSelectionLayer {...p} />
    </Provider>);
    const buttons = () => popup.container.querySelector(".box-top-buttons");
    await waitFor(() => expect(buttons()).toHaveTextContent("Button 5"));
    act(() => { store.dispatch({ type: "update" }); });
    expect(buttons()).toHaveTextContent("Water");
    popup.unmount();
  });

  it("animates selection layer popup state", async () => {
    const p = layerProps();
    const plant = fakePlant();
    plant.body.id = 1;
    p.plants = [plant];
    const { container, rerender } = render(<ThreeDObjectSelectionLayer {...p} />);
    expect(container).not.toContainHTML("selected-object-popup");
    rerender(<ThreeDObjectSelectionLayer
      {...p}
      popupSelection={{ kind: "plant", id: 1 }} />);
    await waitFor(() =>
      expect(container).toContainHTML("three-d-object-popup"));
    const point = fakePoint();
    point.body.id = 2;
    rerender(<ThreeDObjectSelectionLayer
      {...p}
      plants={[plant]}
      points={[point]}
      popupSelection={{ kind: "point", id: 2 }} />);
    await waitFor(() =>
      expect(container).toContainHTML("Point 1"));
    rerender(<ThreeDObjectSelectionLayer {...p} />);
    await waitFor(() =>
      expect(container).not.toContainHTML("three-d-object-popup"));
  });

  it("hides route selection overlays when the panel closes", () => {
    const p = layerProps();
    const plant = fakePlant();
    plant.body.id = 1;
    p.plants = [plant];
    p.panelSelection = { kind: "plant", id: 1 };
    p.panelCameraStore = createPanelCameraStore(true);
    const { container } = render(<ThreeDObjectSelectionLayer {...p} />);

    expect(container).toContainHTML("selected-object-overlay");
    expect(container).toContainHTML("selected-object-x-crosshair");

    act(() => p.panelCameraStore?.setOpen(false));

    expect(container).not.toContainHTML("selected-object-overlay");
    expect(container).not.toContainHTML("selected-object-x-crosshair");
  });

  it("keeps area-selected object rings visible when the panel closes", () => {
    const p = layerProps();
    const plant = fakePlant();
    plant.body.id = 1;
    p.plants = [plant];
    p.selectedObjects = [{ kind: "plant", id: 1 }];
    p.selectedObjectsAlwaysVisible = true;
    p.panelCameraStore = createPanelCameraStore(false);
    const { container } = render(<ThreeDObjectSelectionLayer {...p} />);

    expect(container).toContainHTML("selected-object-ring");
  });

  it("reuses plant rings during motion and updates them on terrain changes", () => {
    const p = { ...layerProps(), ...resolveProps() };
    const selectedObjects: ThreeDObjectSelection[] = [{ kind: "plant", id: 1 }];
    const layer = (x: number, getZ = p.getZ) =>
      <ThreeDObjectSelectionLayer {...p} selectedObjects={selectedObjects}
        configPosition={{ ...p.configPosition, x }} getZ={getZ} />;
    const { rerender } = render(layer(100));
    rerender(layer(200));
    expect(p.getZ).toHaveBeenCalledTimes(1);
    const newZ = jest.fn(() => 10);
    rerender(layer(200, newZ));
    expect(newZ).toHaveBeenCalledWith(p.plants[0].body.x, p.plants[0].body.y);
  });

  it("keeps rings in selection order as the box grows and shrinks", () => {
    const p = { ...layerProps(), ...resolveProps() };
    p.plants[0].body.radius = 60;
    const plant: ThreeDObjectSelection = { kind: "plant", id: 1 };
    const point: ThreeDObjectSelection = { kind: "point", id: 2 };
    const layer = (...items: ThreeDObjectSelection[]) =>
      <ThreeDObjectSelectionLayer {...p} selectedObjects={items} />;
    const rings = jest.spyOn(overlay, "SelectedObjectRings");
    const { rerender } = render(layer(plant));
    rerender(layer(point, plant));
    const objects = () => rings.mock.calls[rings.mock.calls.length - 1][0].objects;
    expect(objects().map(item => item.ringRadius)).toEqual([35, 60]);
    rerender(layer(point));
    expect(objects().map(item => item.ringRadius)).toEqual([35]);
    rerender(layer(plant, point));
    expect(objects().map(item => item.ringRadius)).toEqual([60, 35]);
    expect(p.getZ).toHaveBeenCalledTimes(2);
    rings.mockRestore();
  });

  it("moves the ring of a gantry-mounted slot with the bot", () => {
    const p = { ...layerProps(), ...resolveProps() };
    const rings = jest.spyOn(overlay, "SelectedObjectRings");
    const selectedObjects: ThreeDObjectSelection[] = [{ kind: "slot", id: 6 }];
    const layer = (x: number) =>
      <ThreeDObjectSelectionLayer {...p} selectedObjects={selectedObjects}
        configPosition={{ ...p.configPosition, x }} />;
    const { rerender } = render(layer(100));
    const ringX = () => rings.mock.calls[rings.mock.calls.length - 1][0]
      .objects[0].worldPosition[0];
    const start = ringX();
    rerender(layer(200));
    expect(ringX()).toEqual(start + 100);
    rings.mockRestore();
  });

  it("doesn't render scene object selection overlays", () => {
    const p = layerProps();
    const sceneObject = fakeSceneObject({ id: 7 });
    p.sceneObjects = [sceneObject];
    const selection = { kind: "sceneObject" as const, id: 7 };
    const { container, rerender } = render(
      <ThreeDObjectSelectionLayer {...p} selection={selection} />,
    );

    expect(container).not.toContainHTML("selected-object-overlay");
    expect(container).not.toContainHTML("selected-object-ring");
    expect(container).not.toContainHTML("selected-object-x-crosshair");

    rerender(<ThreeDObjectSelectionLayer
      {...p}
      selection={undefined}
      panelSelection={selection} />);
    expect(container).not.toContainHTML("selected-object-overlay");
    expect(container).not.toContainHTML("selected-object-ring");
    expect(container).not.toContainHTML("selected-object-x-crosshair");
  });

  it("clears pending selection layer animation work", () => {
    const clearTimeoutSpy = jest.spyOn(window, "clearTimeout");
    const cancelFrameSpy = jest.spyOn(window, "cancelAnimationFrame")
      .mockImplementation(jest.fn());
    clearPendingSelectionLayerAnimation([1], [2]);
    expect(clearTimeoutSpy).toHaveBeenCalledWith(1);
    expect(cancelFrameSpy).toHaveBeenCalledWith(2);
    clearTimeoutSpy.mockRestore();
    cancelFrameSpy.mockRestore();
  });

});

describe("selection popup controls", () => {
  const renderLocationRow = (object: ResolvedThreeDObject) => {
    const p = layerProps();
    p.dispatch = jest.fn();
    const wrapper = createRenderer(<PopupObjectLocationRow
      {...p}
      object={object} />);
    return { p, wrapper };
  };

  it("updates object coordinates", () => {
    [
      plantObject(),
      pointObject(),
      weedObject(),
      slotObject(),
    ].forEach(object => {
      const { p, wrapper } = renderLocationRow(object);
      commit(wrapper, "x", "123");
      expect(p.dispatch).toHaveBeenCalled();
      unmountRenderer(wrapper);
    });
  });

  it("disables object coordinate edits without dispatch", () => {
    const p = layerProps();
    p.dispatch = undefined;
    const wrapper = createRenderer(<PopupObjectLocationRow
      {...p}
      object={plantObject()} />);
    expect(wrapper.root.findAll(node => node.type == "input" &&
      node.props.disabled).length).toEqual(3);
    unmountRenderer(wrapper);
  });

  it.each<[MountStage, string[]]>([
    [MountStage.X, ["x"]],
    [MountStage.Y, ["x", "y"]],
    [MountStage.Z, ["x", "y", "z"]],
  ])("disables mounted coordinates: stage %s", (mountStage, axes) => {
    const { wrapper } = renderLocationRow(slotObject(mountStage));
    const disabledAxes = wrapper.root.findAll(node =>
      node.type == "input" && node.props.disabled)
      .map(node => node.props.name);
    expect(disabledAxes).toEqual(axes);
    unmountRenderer(wrapper);
  });

  it("updates selected location coordinates", () => {
    const p = layerProps();
    const wrapper = createRenderer(<PopupSelectedLocationRow
      {...p}
      object={locationObject()} />);
    commit(wrapper, "z", "45.6");
    expect(p.onUpdateLocationSelection).toHaveBeenCalledWith({
      kind: "location",
      x: 1,
      y: 2,
      z: 45,
    });
    unmountRenderer(wrapper);
  });

  it("renders plant, point, weed, slot, and camera controls", () => {
    [
      plantObject(),
      pointObject(),
      weedObject(),
      slotObject(),
      cameraObject(),
    ].forEach(object => {
      const p = layerProps();
      const { container, unmount } = render(<ObjectPopupControls
        {...p}
        object={object} />);
      expect(container).not.toBeEmptyDOMElement();
      unmount();
    });
  });

  it("renders safe height controls", () => {
    const object = resolveSelectedObject(
      resolveProps(),
      { kind: "safeHeight", id: 0 },
    );
    if (!object) { throw new Error("Safe height was not resolved"); }
    const p = layerProps();
    const { container } = render(<ObjectPopupControls {...p} object={object} />);
    expect(container).toHaveTextContent("Safe Height");
    expect(container.querySelector("input[type='number']")).toBeTruthy();
  });

  it("renders soil height controls", () => {
    const object = resolveSelectedObject(
      resolveProps(),
      { kind: "soilHeight", id: 0 },
    );
    if (!object) { throw new Error("Soil height was not resolved"); }
    const p = layerProps();
    const low = fakePoint();
    low.body.z = -100;
    low.body.meta.at_soil_level = "true";
    const high = fakePoint();
    high.body.z = -80;
    high.body.meta.at_soil_level = "true";
    p.points = [low, high];
    p.config.minSoilZ = -100;
    p.config.maxSoilZ = -80;
    const { container, rerender } = render(<ObjectPopup
      {...p}
      object={object}
      visible={true} />);
    expect(container).toHaveTextContent("FarmBot soil z");
    expect(container).toHaveTextContent("use average z: -90");
    expect(container).toHaveTextContent("Min soil z");
    expect(container).toHaveTextContent("Max soil z");
    expect(container.querySelector("input[type='number']")).toBeTruthy();
    expect(container.querySelector(".object-popup-location-row")).toBeNull();
    fireEvent.click(container.querySelector(".fa-external-link") as Element);
    expect(p.onOpenPanel).toHaveBeenCalledWith({ kind: "soilHeight", id: 0 });
    p.points = [];
    p.bot = fakeBot;
    p.dispatch = undefined;
    rerender(<ObjectPopup {...p} object={object} visible={true} />);
    expect(container).toHaveTextContent("use average z: -80");
  });

  it("updates scene object texture and color", () => {
    const edit = jest.spyOn(crud, "edit")
      .mockImplementation(() => "edit action" as never);
    const save = jest.spyOn(crud, "save")
      .mockImplementation(() => "save action" as never);
    const fbSelectSpy = jest.spyOn(ui, "FBSelect")
      .mockImplementation(((props: ui.FBSelectProps) =>
        <button
          data-testid={"scene-object-texture"}
          onClick={() => props.onChange({
            label: "wood",
            value: "wood",
          })} />) as never);
    const p = layerProps();
    const object = sceneObjectObject();
    const controls = render(<ObjectPopupControls
      {...p}
      object={object} />);

    fireEvent.click(controls.getByTestId("scene-object-texture"));
    fireEvent.change(controls.getByLabelText("Color"), {
      target: { value: "#999999" },
    });

    expect(edit).toHaveBeenCalledWith(
      object.sceneObject,
      { texture: "wood" },
    );
    expect(edit).toHaveBeenCalledWith(
      object.sceneObject,
      { color: "#999999" },
    );
    expect(save).toHaveBeenCalledWith(object.sceneObject.uuid);
    object.sceneObject.body.texture = "unknown";
    controls.rerender(<ObjectPopupControls
      {...p}
      object={object} />);
    const lastSelectCall = fbSelectSpy.mock.calls[
      fbSelectSpy.mock.calls.length - 1];
    expect(lastSelectCall?.[0].selectedItem)
      .toEqual(expect.objectContaining({ value: "grass" }));
    object.sceneObject.body.shape = "plant";
    controls.rerender(<ObjectPopupControls
      {...p}
      object={object} />);
    expect(controls.queryByText("Texture")).not.toBeInTheDocument();
    expect(controls.queryByLabelText("Color")).not.toBeInTheDocument();
    controls.unmount();
    fbSelectSpy.mockRestore();
    edit.mockRestore();
    save.mockRestore();
  });

  it("updates bed settings", () => {
    const p = layerProps();
    p.set3DConfigValue = jest.fn();
    const wrapper = createRenderer(<ObjectPopupControls
      {...p}
      object={bedObject()} />);

    commit(wrapper, "bedWallThickness", "55");
    commit(wrapper, "bedHeight", "350");
    commit(wrapper, "bedZOffset", "500");
    commit(wrapper, "ccSupportSize", "60");
    commit(wrapper, "legSize", "110");

    expect(p.set3DConfigValue).toHaveBeenCalledWith(
      "bedWallThickness", "55");
    expect(p.set3DConfigValue).toHaveBeenCalledWith("bedHeight", "350");
    expect(p.set3DConfigValue).toHaveBeenCalledWith("bedZOffset", "500");
    expect(p.set3DConfigValue).toHaveBeenCalledWith("ccSupportSize", "60");
    expect(p.set3DConfigValue).toHaveBeenCalledWith("legSize", "110");
    unmountRenderer(wrapper);
  });

  it("controls gantry beam lighting and length", () => {
    const pinToggleSpy = jest.spyOn(deviceActions, "pinToggle")
      .mockImplementation(jest.fn());
    const readPinSpy = jest.spyOn(deviceActions, "readPin")
      .mockImplementation(jest.fn());
    const p = layerProps();
    p.set3DConfigValue = jest.fn();
    const firstLight = fakePeripheral();
    firstLight.body.label = "first light";
    firstLight.body.type = "lighting";
    firstLight.body.pin = 7;
    const secondLight = fakePeripheral();
    secondLight.body.label = "second light";
    secondLight.body.type = "lighting";
    secondLight.body.pin = 8;
    const water = fakePeripheral();
    water.body.type = "water";
    water.body.pin = 9;
    p.peripherals = [firstLight, secondLight, water];
    p.peripheralValues = [
      { uuid: firstLight.uuid, type: "lighting", pin: 7, value: true },
      { uuid: secondLight.uuid, type: "lighting", pin: 8, value: false },
    ];
    const firstCurrent = fakeSensor();
    firstCurrent.body.label = "first light current";
    firstCurrent.body.type = "current";
    firstCurrent.body.pin = 54;
    firstCurrent.body.mode = 1;
    const secondCurrent = fakeSensor();
    secondCurrent.body.label = "second light current";
    secondCurrent.body.type = "current";
    secondCurrent.body.pin = 55;
    const waterCurrent = fakeSensor();
    waterCurrent.body.label = "water current";
    waterCurrent.body.type = "current";
    waterCurrent.body.pin = 58;
    p.sensors = [firstCurrent, secondCurrent, waterCurrent];
    p.bot = clone(fakeBot);
    p.bot.hardware.pins = {
      54: { mode: 1, value: 500 },
      55: { mode: 0, value: 1 },
    };
    const controls = render(<ObjectPopupControls
      {...p}
      object={gantryBeamObject()} />);

    expect(controls.getByText("first light")).toBeInTheDocument();
    expect(controls.getByText("second light")).toBeInTheDocument();
    expect(controls.getByText("first light current")).toBeInTheDocument();
    expect(controls.getByText("second light current")).toBeInTheDocument();
    expect(controls.queryByText("water current")).not.toBeInTheDocument();
    expect(controls.getByText("Beam Length")).toBeInTheDocument();
    const readings = controls.container.querySelectorAll(
      ".object-popup-gantry-beam-sensor-row .sensor-reading-display");
    expect(readings[0]).toHaveTextContent("500");
    expect(readings[1]).toHaveTextContent("1");
    const toggles = controls.container.querySelectorAll(".fb-toggle-button");
    expect(toggles[0]).toHaveClass("green");
    expect(toggles[1]).toHaveClass("red");
    toggles.forEach(toggle => fireEvent.click(toggle));
    expect(pinToggleSpy).toHaveBeenNthCalledWith(1, 7);
    expect(pinToggleSpy).toHaveBeenNthCalledWith(2, 8);
    controls.getAllByText("Read sensor")
      .map(button => fireEvent.click(button));
    expect(readPinSpy).toHaveBeenNthCalledWith(1, 54, "pin54", 1);
    expect(readPinSpy).toHaveBeenNthCalledWith(2, 55, "pin55", 0);
    const input = controls.getByLabelText("Beam Length");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "1800" } });
    fireEvent.blur(input);
    expect(p.set3DConfigValue).toHaveBeenCalledWith("beamLength", "1800");
    controls.unmount();
    pinToggleSpy.mockRestore();
    readPinSpy.mockRestore();
  });

  it("omits current sensors without a pin", () => {
    const p = layerProps();
    const sensor = fakeSensor();
    sensor.body.type = "current";
    sensor.body.pin = undefined;
    p.sensors = [sensor];
    const lighting = fakePeripheral();
    lighting.body.type = "lighting";
    lighting.body.pin = 7;
    p.peripherals = [lighting];

    const controls = render(<ObjectPopupControls
      {...p} object={gantryBeamObject()} />);

    expect(controls.queryByText("Read sensor")).not.toBeInTheDocument();
    expect(controls.container.querySelector(".sensor-reading-display"))
      .not.toBeInTheDocument();
  });

  it("disables unavailable gantry beam controls", () => {
    const p = layerProps();
    p.bot = clone(fakeBot);
    p.bot.hardware.informational_settings.locked = true;
    const lighting = fakePeripheral();
    lighting.body.label = "arbitrary peripheral";
    lighting.body.type = "lighting";
    lighting.body.pin = 7;
    p.peripherals = [lighting];
    const controls = render(<ObjectPopupControls
      {...p}
      set3DConfigValue={undefined}
      object={gantryBeamObject()} />);
    expect(controls.container.querySelector(".fb-toggle-button"))
      .toBeDisabled();
    expect(controls.getByLabelText("Beam Length")).toBeDisabled();
    const wrapper = createRenderer(<ObjectPopupControls
      {...p}
      set3DConfigValue={undefined}
      object={gantryBeamObject()} />);
    commit(wrapper, "beamLength", "1000");
    unmountRenderer(wrapper);
  });

  it("handles unavailable optional popup actions", () => {
    const p = layerProps();
    p.dispatch = undefined;
    p.bot = clone(fakeBot);
    p.bot.hardware.informational_settings.locked = true;
    p.deviceAccount = undefined;

    let wrapper = createRenderer(<ObjectPopupControls
      {...p}
      object={{
        kind: "utm",
        ...objectBase({ kind: "utm", id: 0 }),
      }} />);
    wrapper.root.findAllByType(ui.ToggleButton)
      .forEach(toggle => toggle.props.toggleAction());
    expect(wrapper.toJSON()).toBeTruthy();
    unmountRenderer(wrapper);

    wrapper = createRenderer(<ObjectPopupControls
      {...p}
      object={cameraObject()} />);
    wrapper.root.findAllByType(ui.ToggleButton)
      .forEach(toggle => toggle.props.toggleAction());
    unmountRenderer(wrapper);

    wrapper = createRenderer(<ObjectPopupControls
      {...p}
      object={bedObject()} />);
    commit(wrapper, "bedHeight", "100");
    unmountRenderer(wrapper);

    const safeHeight = resolveSelectedObject(
      resolveProps(),
      { kind: "safeHeight", id: 0 },
    );
    if (!safeHeight) { throw new Error("Safe height was not resolved"); }
    wrapper = createRenderer(<ObjectPopupControls
      {...p}
      object={safeHeight} />);
    expect(wrapper.toJSON()).toBeTruthy();
    unmountRenderer(wrapper);
  });

  it("updates plant values", () => {
    const p = layerProps();
    const controls = render(<ObjectPopupControls
      {...p}
      object={plantObject()} />);
    const radius = controls.container.querySelector("input[name='radius']");
    expect(radius).toBeTruthy();
    radius && fireEvent.focus(radius);
    radius && fireEvent.change(radius, {
      target: { value: "42" },
      currentTarget: { value: "42" },
    });
    radius && fireEvent.blur(radius, {
      target: { value: "42" },
      currentTarget: { value: "42" },
    });
    expect(p.dispatch).toHaveBeenCalled();
    controls.unmount();
  });

  it("runs plant sequences with the plant location", () => {
    const execSequence = jest.spyOn(deviceActions, "execSequence")
      .mockImplementation(jest.fn());
    const fbSelect = jest.spyOn(ui, "FBSelect")
      .mockImplementation(((props: ui.FBSelectProps) =>
        <button
          data-testid={"plant-sequence"}
          onClick={() => {
            props.onChange(props.list[0]);
            props.onChange({ label: "Missing", value: -1 });
          }}>
          {props.list.map(item => item.label).join(", ")}
        </button>) as never);
    const p = layerProps();
    p.timeSettings = undefined;
    const matching = fakeSequence({ id: 10, name: "Water plant" });
    matching.body.args.locals.body = [{
      kind: "parameter_declaration",
      args: {
        label: "plant_location",
        default_value: {
          kind: "coordinate",
          args: { x: 0, y: 0, z: 0 },
        },
      },
    }];
    const other = fakeSequence({ id: 11, name: "Other sequence" });
    other.body.args.locals.body = [{
      kind: "parameter_declaration",
      args: {
        label: "duration",
        default_value: { kind: "numeric", args: { number: 1 } },
      },
    }];
    const multiple = fakeSequence({ id: 12, name: "Multiple variables" });
    multiple.body.args.locals.body = [
      matching.body.args.locals.body[0],
      other.body.args.locals.body[0],
    ];
    const noLocals = fakeSequence({ id: 13, name: "No locals" });
    noLocals.body.args.locals.body = undefined;
    const noId = fakeSequence({ id: 0, name: "No id" });
    noId.body.id = undefined;
    const moisture = cloneDeep(matching);
    moisture.body.id = 14;
    moisture.body.name = "Measure soil moisture";
    const titledMoisture = cloneDeep(moisture);
    titledMoisture.body.id = 15;
    titledMoisture.body.name = "Measure Soil Moisture";
    p.sequences = [
      matching, other, multiple, noLocals, noId, moisture, titledMoisture,
    ];
    const object = plantObject();
    object.plant.body.id = 123;
    const controls = render(<ObjectPopupControls {...p} object={object} />);

    expect(controls.getByTestId("plant-sequence"))
      .toHaveTextContent("Water plant");
    expect(controls.getByTestId("plant-sequence"))
      .not.toHaveTextContent("Other sequence");
    expect(controls.getByTestId("plant-sequence"))
      .not.toHaveTextContent("Multiple variables");
    expect(controls.getByTestId("plant-sequence"))
      .not.toHaveTextContent("Measure soil moisture");
    expect(controls.getByTestId("plant-sequence"))
      .not.toHaveTextContent("Measure Soil Moisture");
    fireEvent.click(controls.getByTestId("plant-sequence"));
    expect(execSequence).toHaveBeenCalledWith(10, [{
      kind: "parameter_application",
      args: {
        label: "plant_location",
        data_value: {
          kind: "point",
          args: { pointer_type: "Plant", pointer_id: 123 },
        },
      },
    }]);
    controls.unmount();
    object.plant.body.id = undefined;
    const noVariable = render(<ObjectPopupControls {...p} object={object} />);
    expect(noVariable.queryByTestId("plant-sequence")).not.toBeInTheDocument();
    noVariable.unmount();
    fbSelect.mockRestore();
    execSequence.mockRestore();
  });

  it.each([
    ["Measure Soil Moisture", "coordinate"],
    ["Water point", "point"],
  ])("runs point sequence %s with a point reference", (name, kind) => {
    const execSequence = jest.spyOn(deviceActions, "execSequence")
      .mockImplementation(jest.fn());
    const fbSelect = jest.spyOn(ui, "FBSelect")
      .mockImplementation(((props: ui.FBSelectProps) =>
        <button data-testid={"point-sequence"}
          onClick={() => props.onChange(props.list[0])}>
          {props.list.map(item => item.label).join(", ")}
        </button>) as never);
    const p = layerProps();
    const sequence = fakeSequence({ id: 30, name });
    sequence.body.args.locals.body = [{
      kind: "parameter_declaration",
      args: {
        label: "location",
        default_value: kind == "coordinate"
          ? { kind: "coordinate", args: { x: 0, y: 0, z: 0 } }
          : {
            kind: "point",
            args: { pointer_type: "GenericPointer", pointer_id: 1 },
          },
      },
    }];
    p.sequences = [sequence];
    const object = pointObject();
    const controls = render(<ObjectPopupControls {...p} object={object} />);
    expect(controls.getByTestId("point-sequence")).toHaveTextContent(name);
    fireEvent.click(controls.getByTestId("point-sequence"));
    expect(execSequence).toHaveBeenCalledWith(30, [{
      kind: "parameter_application",
      args: {
        label: "location",
        data_value: {
          kind: "point",
          args: { pointer_type: "GenericPointer", pointer_id: 2 },
        },
      },
    }]);
    controls.unmount();
    if (object.kind == "point") { object.point.body.id = undefined; }
    const unsaved = render(<ObjectPopupControls {...p} object={object} />);
    expect(unsaved.queryByTestId("point-sequence")).not.toBeInTheDocument();
    unsaved.unmount();
    fbSelect.mockRestore();
    execSequence.mockRestore();
  });

  it("only offers Mow All Weeds in weed popups", () => {
    const execSequence = jest.spyOn(deviceActions, "execSequence")
      .mockImplementation(jest.fn());
    const fbSelect = jest.spyOn(ui, "FBSelect")
      .mockImplementation(((props: ui.FBSelectProps) =>
        <button
          data-testid={props.customNullLabel == "Run sequence"
            ? "weed-sequence"
            : "weed-status"}
          onClick={() => props.onChange(props.list[0])}>
          {props.list.map(item => item.label).join(", ")}
        </button>) as never);
    const p = layerProps();
    const mow = fakeSequence({ id: 40, name: "Mow All Weeds" });
    mow.body.args.locals.body = undefined;
    const other = cloneDeep(mow);
    other.body.id = 41;
    other.body.name = "Measure Soil Moisture";
    p.sequences = [mow, other];
    const object = weedObject();
    const controls = render(<ObjectPopupControls {...p} object={object} />);
    expect(controls.getByTestId("weed-sequence"))
      .toHaveTextContent(/^Mow All Weeds$/);
    fireEvent.click(controls.getByTestId("weed-sequence"));
    expect(execSequence).toHaveBeenCalledWith(40, []);
    controls.unmount();
    if (object.kind == "weed") { object.weed.body.id = undefined; }
    const unsaved = render(<ObjectPopupControls {...p} object={object} />);
    expect(unsaved.queryByTestId("weed-sequence")).not.toBeInTheDocument();
    unsaved.unmount();
    fbSelect.mockRestore();
    execSequence.mockRestore();
  });

  it("runs slot sequences with the tool location", () => {
    const execSequence = jest.spyOn(deviceActions, "execSequence")
      .mockImplementation(jest.fn());
    const fbSelect = jest.spyOn(ui, "FBSelect")
      .mockImplementation(((props: ui.FBSelectProps) =>
        <button
          data-testid={props.customNullLabel == "Run sequence"
            ? "slot-sequence"
            : "tool-selection"}
          onClick={() => props.onChange(props.list[0])}>
          {props.list.map(item => item.label).join(", ")}
        </button>) as never);
    const p = layerProps();
    const matching = fakeSequence({ id: 20, name: "Pick up tool" });
    matching.body.args.locals.body = [{
      kind: "parameter_declaration",
      args: {
        label: "tool_location",
        default_value: { kind: "location_placeholder", args: {} },
      },
    }];
    const other = fakeSequence({ id: 21, name: "Coordinate sequence" });
    other.body.args.locals.body = [{
      kind: "parameter_declaration",
      args: {
        label: "location",
        default_value: {
          kind: "coordinate",
          args: { x: 0, y: 0, z: 0 },
        },
      },
    }];
    p.sequences = [matching, other];
    const controls = render(<ObjectPopupControls
      {...p}
      object={slotObject()} />);

    expect(controls.getByTestId("slot-sequence"))
      .toHaveTextContent("Pick up tool");
    expect(controls.getByTestId("slot-sequence"))
      .not.toHaveTextContent("Coordinate sequence");
    fireEvent.click(controls.getByTestId("slot-sequence"));
    expect(execSequence).toHaveBeenCalledWith(20, [{
      kind: "parameter_application",
      args: {
        label: "tool_location",
        data_value: { kind: "tool", args: { tool_id: 4 } },
      },
    }]);
    controls.unmount();
    const object = slotObject();
    object.slot.tool = undefined;
    const noVariable = render(<ObjectPopupControls {...p} object={object} />);
    expect(noVariable.queryByTestId("slot-sequence")).not.toBeInTheDocument();
    noVariable.unmount();
    fbSelect.mockRestore();
    execSequence.mockRestore();
  });

  it("updates slot and mounted tool selections", () => {
    const p = layerProps();
    const tool = fakeTool();
    tool.body.id = 4;
    p.tools = [tool];
    p.toolSlots = [slotObject().slot];
    let controls = render(<ObjectPopupControls
      {...p}
      object={slotObject()} />);
    expect(controls.container).not.toBeEmptyDOMElement();
    controls.unmount();

    p.dispatch = jest.fn();
    p.deviceAccount = fakeDevice({ mounted_tool_id: undefined });
    controls = render(<ObjectPopupControls
      {...p}
      object={{
        kind: "utm",
        ...objectBase({ kind: "utm", id: 0 }),
      }} />);
    const trailToggle = controls.container
      .querySelector(".fb-toggle-button");
    trailToggle && fireEvent.click(trailToggle);
    const followToggle = controls.container.querySelector(
      ".object-popup-camera-row .fb-toggle-button");
    followToggle && fireEvent.click(followToggle);
    expect(p.dispatch).toHaveBeenCalled();
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.SET_3D_UTM_FOLLOW,
      payload: true,
    });
    controls.unmount();

    const toolSelectionSpy =
      jest.spyOn(toolSlotEditComponents, "ToolSelection")
        .mockImplementation(((props: React.ComponentProps<
          typeof toolSlotEditComponents.ToolSelection
        >) => {
          props.isActive(4);
          return <button
            data-testid={"tool-selection"}
            onClick={() => props.onChange({ tool_id: 4 })} />;
        }));

    p.dispatch = undefined;
    controls = render(<ObjectPopupControls
      {...p}
      object={{
        kind: "utm",
        ...objectBase({ kind: "utm", id: 0 }),
      }} />);
    const toolButton = controls.container.querySelector("[data-testid='tool-selection']");
    toolButton && fireEvent.click(toolButton);
    expect(toolButton).toBeTruthy();
    controls.unmount();
    toolSelectionSpy.mockRestore();
  });

  it("uses camera controls", () => {
    const takePhotoSpy = jest.spyOn(deviceActions, "takePhoto")
      .mockImplementation(jest.fn());
    const detectWeedsSpy = jest.spyOn(photoActions, "detectWeeds")
      .mockImplementation(jest.fn());
    const measureSoilHeightSpy = jest.spyOn(
      photoActions, "measureSoilHeight")
      .mockImplementation(jest.fn());
    const p = layerProps();
    p.config.cameraView = false;
    p.env.CAMERA_CALIBRATION_coord_scale = "1";
    const controls = render(<ObjectPopupControls
      {...p}
      object={cameraObject()} />);
    const takePhotoButton = controls.container
      .querySelector("button[title='Take a photo']");
    const detectWeedsButton = controls.getByRole(
      "button", { name: "Detect" });
    const measureSoilHeightButton = controls.getByRole(
      "button", { name: "Measure" });
    const cameraToggles = controls.container
      .querySelectorAll(".fb-toggle-button");
    takePhotoButton && fireEvent.click(takePhotoButton);
    fireEvent.click(detectWeedsButton);
    fireEvent.click(measureSoilHeightButton);
    fireEvent.click(cameraToggles[0]);
    fireEvent.click(cameraToggles[1]);
    expect(takePhotoSpy).toHaveBeenCalled();
    expect(detectWeedsSpy).toHaveBeenCalled();
    expect(measureSoilHeightSpy).toHaveBeenCalled();
    expect(p.dispatch).toHaveBeenCalled();
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.SET_3D_CAMERA_FOLLOW,
      payload: true,
    });
    controls.unmount();

    p.env = { camera: "NONE" };
    const disabledControls = render(<ObjectPopupControls
      {...p}
      object={cameraObject()} />);
    const disabledTakePhotoButton = disabledControls.container
      .querySelector("button.pseudo-disabled");
    disabledTakePhotoButton && fireEvent.click(disabledTakePhotoButton);
    const disabledDetectWeedsButton = disabledControls.getByRole(
      "button", { name: "Detect" });
    expect(disabledDetectWeedsButton).toHaveClass("pseudo-disabled");
    fireEvent.click(disabledDetectWeedsButton);
    expect(takePhotoSpy).toHaveBeenCalledTimes(1);
    expect(detectWeedsSpy).toHaveBeenCalledTimes(1);
    disabledControls.unmount();

    p.env = {};
    const uncalibratedControls = render(<ObjectPopupControls
      {...p}
      object={cameraObject()} />);
    fireEvent.click(uncalibratedControls.getByRole(
      "button", { name: "Detect" }));
    expect(detectWeedsSpy).toHaveBeenCalledTimes(1);
    uncalibratedControls.unmount();

    p.botOnline = false;
    const offlineControls = render(<ObjectPopupControls
      {...p}
      object={cameraObject()} />);
    expect(offlineControls.getByRole(
      "button", { name: "Measure" })).toBeDisabled();
    expect(offlineControls.getByRole(
      "button", { name: "Detect" })).toHaveClass("pseudo-disabled");
    offlineControls.unmount();
    takePhotoSpy.mockRestore();
    detectWeedsSpy.mockRestore();
    measureSoilHeightSpy.mockRestore();
  });

  it("updates mounted tool selection", () => {
    const toolSelectionSpy =
      jest.spyOn(toolSlotEditComponents, "ToolSelection")
        .mockImplementation(((props: React.ComponentProps<
          typeof toolSlotEditComponents.ToolSelection
        >) =>
          <button
            data-testid={"tool-selection"}
            data-filter-utm-mountable={props.filterUtmMountable}
            onClick={() => props.onChange({ tool_id: 4 })} />));
    const p = layerProps();
    p.dispatch = jest.fn();
    p.deviceAccount = fakeDevice({ mounted_tool_id: undefined });
    const tool = fakeTool();
    tool.body.id = 4;
    p.tools = [tool];
    const controls = render(<ObjectPopupControls
      {...p}
      object={{
        kind: "utm",
        ...objectBase({ kind: "utm", id: 0 }),
      }} />);
    const toolButton = controls.container.querySelector(
      "[data-testid='tool-selection']");
    expect(toolButton).toHaveAttribute("data-filter-utm-mountable", "true");
    toolButton && fireEvent.click(toolButton);
    expect(p.dispatch).toHaveBeenCalled();
    controls.unmount();
    toolSelectionSpy.mockRestore();
  });

  it("uses UTM home and mounted tool actions", () => {
    const sendRPCSpy = jest.spyOn(deviceActions, "sendRPC")
      .mockImplementation(jest.fn());
    const moveToHomeSpy = jest.spyOn(deviceActions, "moveToHome")
      .mockImplementation(jest.fn());
    const findHomeSpy = jest.spyOn(deviceActions, "findHome")
      .mockImplementation(jest.fn());
    const p = layerProps();
    const tool = fakeTool();
    tool.body.id = 4;
    p.tools = [tool];
    p.deviceAccount = fakeDevice({ mounted_tool_id: 4 });
    const peripheral = fakePeripheral();
    peripheral.body.label = "Vacuum Pump";
    peripheral.body.type = "vacuum";
    peripheral.body.pin = 9;
    p.peripherals = [peripheral];
    p.peripheralValues = [{
      uuid: peripheral.uuid, type: "vacuum", pin: 9, value: true,
    }];
    const object = {
      kind: "utm" as const,
      ...objectBase({ kind: "utm", id: 0 }),
    };

    tool.body.name = "arbitrary tool";
    tool.body.type = "seeder";
    const controls = render(<ObjectPopupControls {...p} object={object} />);
    expect(controls.container.querySelector(
      ".object-popup-tool-action-row .fb-toggle-button"))
      .toHaveClass("green");
    expect(controls.container.querySelector(
      ".object-popup-tool-action-row .fb-toggle-button"))
      .toHaveTextContent("on");
    fireEvent.click(controls.getByText("Dismount"));
    fireEvent.click(controls.getByText("MOVE TO HOME"));
    fireEvent.click(controls.getByText("FIND HOME"));
    expect(sendRPCSpy).toHaveBeenCalledWith({
      kind: "lua",
      args: { lua: "dismount_tool()" },
    });
    expect(moveToHomeSpy).toHaveBeenCalledWith("all");
    expect(findHomeSpy).toHaveBeenCalledWith("all");
    controls.unmount();
  });

  it("toggles the UTM laser", () => {
    const p = layerProps();
    p.config.laser = true;
    p.set3DConfigValue = jest.fn();
    const controls = render(<ObjectPopupControls
      {...p}
      object={{
        kind: "utm",
        ...objectBase({ kind: "utm", id: 0 }),
      }} />);
    fireEvent.click(controls.container.querySelector(
      ".object-popup-laser-row .fb-toggle-button") as Element);
    expect(p.set3DConfigValue).toHaveBeenCalledWith("laser", "0");
    p.config.laser = false;
    controls.rerender(<ObjectPopupControls
      {...p}
      object={{
        kind: "utm",
        ...objectBase({ kind: "utm", id: 0 }),
      }} />);
    fireEvent.click(controls.container.querySelector(
      ".object-popup-laser-row .fb-toggle-button") as Element);
    expect(p.set3DConfigValue).toHaveBeenCalledWith("laser", "1");
    controls.unmount();
  });

  it("updates slot tool selection", () => {
    const toolInputSpy =
      jest.spyOn(toolSlotEditComponents, "ToolInputRow")
        .mockImplementation(((props: React.ComponentProps<
          typeof toolSlotEditComponents.ToolInputRow
        >) => {
          props.isActive(4);
          return <button
            data-testid={"slot-tool-input"}
            onClick={() => props.onChange({ tool_id: 4 })} />;
        }));
    const p = layerProps();
    p.dispatch = jest.fn();
    const controls = render(<ObjectPopupControls
      {...p}
      object={slotObject()} />);
    const button = controls.container.querySelector("[data-testid='slot-tool-input']");
    button && fireEvent.click(button);
    expect(p.dispatch).toHaveBeenCalled();
    controls.unmount();
    toolInputSpy.mockRestore();
  });

  it("renders electronics controls and boot sequence selector states", () => {
    const boxTopSpy = jest.spyOn(boxTop, "BoxTop")
      .mockImplementation(() => <div className={"mock-box-top"} />);
    const p = layerProps();
    p.fbosConfig = fakeFbosConfig();
    p.fbosConfig.body.firmware_hardware = "farmduino_k15";
    p.fbosConfig.body.boot_sequence_id = 7;
    p.bot = fakeBot;
    p.resources = buildResourceIndex().index;
    p.getConfigValue = jest.fn(() => true);
    p.sequences = [fakeSequence({ id: 7, name: "Boot" })];
    let controls = render(<ObjectPopupControls
      {...p}
      object={{
        kind: "electronics",
        ...objectBase({ kind: "electronics", id: 0 }),
      }} />);
    expect(controls.container).toContainHTML("BOOT SEQUENCE");
    expect(controls.container.querySelector(".mock-box-top")).toBeTruthy();
    expect(boxTopSpy.mock.calls[0][0]).toEqual(expect.objectContaining({
      shortViewport: true,
      threeDimensions: true,
      isEditing: false,
      botOnline: true,
    }));
    controls.unmount();

    p.getConfigValue = undefined;
    controls = render(<ObjectPopupControls
      {...p}
      object={{
        kind: "electronics",
        ...objectBase({ kind: "electronics", id: 0 }),
      }} />);
    const lastBoxTopCall = boxTopSpy.mock.calls[
      boxTopSpy.mock.calls.length - 1];
    expect(lastBoxTopCall?.[0].threeDimensions).toBeFalsy();
    controls.unmount();

    p.fbosConfig.body.firmware_hardware = "arduino";
    controls = render(<ObjectPopupControls
      {...p}
      object={{
        kind: "electronics",
        ...objectBase({ kind: "electronics", id: 0 }),
      }} />);
    expect(controls.container.querySelector(".mock-box-top")).toBeFalsy();
    controls.unmount();

    p.dispatch = undefined;
    controls = render(<ObjectPopupControls
      {...p}
      object={{
        kind: "electronics",
        ...objectBase({ kind: "electronics", id: 0 }),
      }} />);
    expect(controls.container).toContainHTML("Unavailable");
    expect(controls.container.querySelector(".mock-box-top")).toBeFalsy();
    controls.unmount();
    boxTopSpy.mockRestore();
  });

  it("updates boot sequence selection", () => {
    const fbSelectSpy = jest.spyOn(ui, "FBSelect")
      .mockImplementation(((props: ui.FBSelectProps) =>
        <button
          data-testid={"fb-select"}
          onClick={() => {
            props.onChange({ label: "Boot", value: 7 });
            props.onChange({ label: "None", value: "", isNull: true });
          }} />) as never);
    const p = layerProps();
    p.fbosConfig = fakeFbosConfig();
    p.dispatch = jest.fn();
    p.sequences = [fakeSequence({ id: 7, name: "Boot" })];
    const controls = render(<ObjectPopupControls
      {...p}
      object={{
        kind: "electronics",
        ...objectBase({ kind: "electronics", id: 0 }),
      }} />);
    const select = controls.container.querySelector("[data-testid='fb-select']");
    select && fireEvent.click(select);
    expect(p.dispatch).toHaveBeenCalled();
    controls.unmount();
    fbSelectSpy.mockRestore();
  });

  it("renders header color and delete buttons for supported objects", () => {
    const popoverSpy = jest.spyOn(ui, "Popover")
      .mockImplementation(({ target, content }: ui.PopoverProps) =>
        <div>{target}{content}</div>);
    try {
      [pointObject(), weedObject()].forEach(object => {
        const p = layerProps();
        const wrapper = createRenderer(<ObjectPopupHeaderColor
          {...p}
          object={object} />);
        expect(wrapper.toJSON()).toBeTruthy();
        unmountRenderer(wrapper);
      });
      expect(createRenderer(<ObjectPopupHeaderColor
        {...layerProps()}
        dispatch={undefined}
        object={pointObject()} />).toJSON()).toBeNull();
    } finally {
      popoverSpy.mockRestore();
    }

    [
      plantObject(),
      pointObject(),
      weedObject(),
      slotObject(),
      sceneObjectObject(),
    ].forEach(object => {
      const p = layerProps();
      const wrapper = createRenderer(<ObjectPopupDeleteButton
        {...p}
        object={object} />);
      wrapper.root.findByType("button").props.onClick();
      expect(p.dispatch).toHaveBeenCalled();
      expect(p.onClosePopup).toHaveBeenCalled();
      unmountRenderer(wrapper);
    });
    expect(createRenderer(<ObjectPopupDeleteButton
      {...layerProps()}
      object={{
        kind: "utm",
        ...objectBase({ kind: "utm", id: 0 }),
      }} />).toJSON()).toBeNull();
    expect(createRenderer(<ObjectPopupDeleteButton
      {...layerProps()}
      object={cameraObject()} />).toJSON()).toBeNull();
    expect(createRenderer(<ObjectPopupDeleteButton
      {...layerProps()}
      object={bedObject()} />).toJSON()).toBeNull();
    expect(createRenderer(<ObjectPopupDeleteButton
      {...layerProps()}
      object={gantryBeamObject()} />).toJSON()).toBeNull();
  });

  it("renders scene object visibility and copy buttons", () => {
    const p = layerProps();
    const object = sceneObjectObject();
    const visibility = createRenderer(<ObjectPopupVisibilityButton
      {...p}
      object={object} />);
    visibility.root.findByType("button").props.onClick();
    expect(p.dispatch).toHaveBeenCalled();
    unmountRenderer(visibility);

    object.sceneObject.body.show = false;
    const hidden = createRenderer(<ObjectPopupVisibilityButton
      {...p}
      object={object} />);
    expect(hidden.root.findByType("button").props.className)
      .toContain("fa-eye-slash");
    expect(hidden.root.findByType("button").props.title).toEqual("show");
    unmountRenderer(hidden);

    const copy = createRenderer(<ObjectPopupCopyButton
      {...p}
      object={object} />);
    copy.root.findByType("button").props.onClick();
    expect(p.onCopySceneObject).toHaveBeenCalledWith(object.sceneObject);
    unmountRenderer(copy);

    expect(createRenderer(<ObjectPopupVisibilityButton
      {...p}
      dispatch={undefined}
      object={object} />).toJSON()).toBeNull();
    expect(createRenderer(<ObjectPopupCopyButton
      {...p}
      object={plantObject()} />).toJSON()).toBeNull();
  });

  it("skips controls for mismatched object kinds without dispatch", () => {
    const p = layerProps();
    p.dispatch = undefined;
    [
      plantObject(),
      pointObject(),
      weedObject(),
      slotObject(),
      sceneObjectObject(),
    ].forEach(object => {
      const wrapper = createRenderer(<ObjectPopupControls
        {...p}
        object={object} />);
      expect(wrapper.toJSON()).toBeNull();
      unmountRenderer(wrapper);
    });
    const connectivity = createRenderer(<ObjectPopupControls
      {...p}
      object={{
        kind: "connectivity",
        ...objectBase({ kind: "connectivity", id: 0 }),
      }} />);
    expect(connectivity.toJSON()).toBeNull();
    unmountRenderer(connectivity);
  });
});
