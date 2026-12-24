import {
  TaggedDevice, TaggedGenericPointer, TaggedSceneObject, TaggedWeedPointer,
  Vector3,
} from "farmbot";
import { MountStage } from "farmbot/dist/resources/api_resources";
import { round } from "lodash";
import { Config, PositionConfig } from "../config";
import {
  get3DPositionNoMirrorFunc, getWorldPositionFunc, zZero,
} from "../helpers";
import {
  getToolSlotRenderPosition,
} from "../bot/components/tool_slot_position";
import {
  getElectronicsBoxPosition,
} from "../bot/components/electronics_box";
import { getBotKinematics } from "../bot/kinematics";
import {
  ThreeDLocationSelection, ThreeDObjectSelection,
} from "../selection_types";
import { TaggedPlant } from "../../farm_designer/map/interfaces";
import { SlotWithTool } from "../../resources/interfaces";
import { BotPosition } from "../../devices/interfaces";
import { t } from "../../i18next_wrapper";
import { getWifiRouterWorldPosition } from
  "../bed/objects/utilities_post_position";
import { sceneObjectPosition } from "../scene_objects";
import { getBotVersion } from "../bot/bot_versions";
import { resolveMountPosition } from "../../tools/mount_stage";

const MIN_RING_RADIUS = 35;
const POPUP_Z_PADDING = 25;
const FIXED_POPUP_Z_OFFSET = 75;
export const SCENE_OBJECT_POPUP_Z_OFFSET = 200;
const SLOT_RING_RADIUS = 50;
const SEED_TROUGH_RING_Y_OFFSET = 20;
export interface ResolvedThreeDObjectBase {
  selection: ThreeDObjectSelection;
  name: string;
  worldPosition: [number, number, number];
  popupPosition: [number, number, number];
  popupMount?: { stage: MountStage, position: PositionConfig };
  ringRadius: number;
  locationCoordinate: Vector3;
}

interface ResolvedPlantObject extends ResolvedThreeDObjectBase {
  kind: "plant";
  plant: TaggedPlant;
}

interface ResolvedPointObject extends ResolvedThreeDObjectBase {
  kind: "point";
  point: TaggedGenericPointer;
}

interface ResolvedWeedObject extends ResolvedThreeDObjectBase {
  kind: "weed";
  weed: TaggedWeedPointer;
}

interface ResolvedSlotObject extends ResolvedThreeDObjectBase {
  kind: "slot";
  slot: SlotWithTool;
}

interface ResolvedUtmObject extends ResolvedThreeDObjectBase {
  kind: "utm";
}

interface ResolvedElectronicsObject extends ResolvedThreeDObjectBase {
  kind: "electronics";
}

interface ResolvedCameraObject extends ResolvedThreeDObjectBase {
  kind: "camera";
}

interface ResolvedConnectivityObject extends ResolvedThreeDObjectBase {
  kind: "connectivity";
}

interface ResolvedSceneObject extends ResolvedThreeDObjectBase {
  kind: "sceneObject";
  sceneObject: TaggedSceneObject;
}

interface ResolvedBedObject extends ResolvedThreeDObjectBase {
  kind: "bed";
}

interface ResolvedSafeHeightObject extends ResolvedThreeDObjectBase {
  kind: "safeHeight";
}

interface ResolvedSoilHeightObject extends ResolvedThreeDObjectBase {
  kind: "soilHeight";
}

interface ResolvedGantryBeamObject extends ResolvedThreeDObjectBase {
  kind: "gantryBeam";
}

export type ResolvedThreeDObject =
  | ResolvedPlantObject
  | ResolvedPointObject
  | ResolvedWeedObject
  | ResolvedSlotObject
  | ResolvedUtmObject
  | ResolvedElectronicsObject
  | ResolvedCameraObject
  | ResolvedConnectivityObject
  | ResolvedSceneObject
  | ResolvedBedObject
  | ResolvedSafeHeightObject
  | ResolvedSoilHeightObject
  | ResolvedGantryBeamObject;

export interface ResolvedLocationObject {
  kind: "location";
  selection: ThreeDLocationSelection;
  name: string;
  worldPosition: [number, number, number];
  popupPosition: [number, number, number];
  ringRadius: number;
  locationCoordinate: Vector3;
}

export type ResolvedPopupObject =
  ResolvedThreeDObject | ResolvedLocationObject;

export const objectHasSelectionOverlay = (
  object: ResolvedPopupObject | undefined,
) =>
  !!object
  && object.kind != "utm"
  && object.kind != "electronics"
  && object.kind != "safeHeight"
  && object.kind != "soilHeight"
  && object.kind != "camera"
  && object.kind != "connectivity"
  && object.kind != "sceneObject"
  && object.kind != "bed"
  && object.kind != "gantryBeam";

const objectName = (
  resource: { body: { name?: string, id?: number } },
  fallback: string,
) =>
  resource.body.name || `${fallback} ${resource.body.id || ""}`.trim();

const popupZOffset = (radius: number, multiplier = 1) =>
  multiplier * radius + POPUP_Z_PADDING;

export interface ResolveSelectedObjectProps {
  config: Config;
  configPosition: PositionConfig;
  plants: TaggedPlant[];
  points: TaggedGenericPointer[];
  weeds: TaggedWeedPointer[];
  toolSlots: SlotWithTool[];
  sceneObjects: TaggedSceneObject[];
  currentBotLocation: BotPosition;
  deviceAccount: TaggedDevice | undefined;
  getZ(x: number, y: number): number;
}

const resolvePlantObject = (
  props: ResolveSelectedObjectProps,
  selection: ThreeDObjectSelection,
): ResolvedPlantObject | undefined => {
  const plant = props.plants.find(resource => resource.body.id == selection.id);
  if (!plant) { return undefined; }
  const getWorldPosition = getWorldPositionFunc(props.config);
  const z = props.getZ(plant.body.x, plant.body.y);
  const worldPosition = getWorldPosition({ x: plant.body.x, y: plant.body.y, z });
  return {
    kind: "plant",
    selection,
    plant,
    name: objectName(plant, t("Plant")),
    worldPosition,
    popupPosition: [
      worldPosition[0],
      worldPosition[1],
      worldPosition[2] + popupZOffset(plant.body.radius, 2)],
    ringRadius: Math.max(plant.body.radius, MIN_RING_RADIUS),
    locationCoordinate: {
      x: plant.body.x,
      y: plant.body.y,
      z: plant.body.z || 0,
    },
  };
};

const resolvePointObject = (
  props: ResolveSelectedObjectProps,
  selection: ThreeDObjectSelection,
): ResolvedPointObject | undefined => {
  const point = props.points.find(resource => resource.body.id == selection.id);
  if (!point) { return undefined; }
  const getWorldPosition = getWorldPositionFunc(props.config);
  const z = props.getZ(point.body.x, point.body.y);
  const worldPosition = getWorldPosition({ x: point.body.x, y: point.body.y, z });
  return {
    kind: "point",
    selection,
    point,
    name: objectName(point, t("Point")),
    worldPosition,
    popupPosition: [
      worldPosition[0],
      worldPosition[1],
      worldPosition[2] + FIXED_POPUP_Z_OFFSET],
    ringRadius: Math.max(point.body.radius, MIN_RING_RADIUS),
    locationCoordinate: {
      x: point.body.x,
      y: point.body.y,
      z: point.body.z || 0,
    },
  };
};

const resolveWeedObject = (
  props: ResolveSelectedObjectProps,
  selection: ThreeDObjectSelection,
): ResolvedWeedObject | undefined => {
  const weed = props.weeds.find(resource => resource.body.id == selection.id);
  if (!weed) { return undefined; }
  const getWorldPosition = getWorldPositionFunc(props.config);
  const weedSize = weed.body.radius == 0 ? 50 : weed.body.radius;
  const z = props.getZ(weed.body.x, weed.body.y);
  const worldPosition = getWorldPosition({ x: weed.body.x, y: weed.body.y, z });
  return {
    kind: "weed",
    selection,
    weed,
    name: objectName(weed, t("Weed")),
    worldPosition,
    popupPosition: [
      worldPosition[0],
      worldPosition[1],
      worldPosition[2] + popupZOffset(weed.body.radius)],
    ringRadius: Math.max(weedSize, MIN_RING_RADIUS),
    locationCoordinate: {
      x: weed.body.x,
      y: weed.body.y,
      z: weed.body.z || 0,
    },
  };
};

const resolveSlotObject = (
  props: ResolveSelectedObjectProps,
  selection: ThreeDObjectSelection,
): ResolvedSlotObject | undefined => {
  const slot = props.toolSlots.find(resource =>
    resource.toolSlot.body.id == selection.id);
  if (!slot) { return undefined; }
  const worldPosition =
    getToolSlotRenderPosition(props.config, props.configPosition, slot);
  const ringYOffset = slot.tool?.body.type == "seed_trough"
    ? SEED_TROUGH_RING_Y_OFFSET
    : 0;
  const slotBody = slot.toolSlot.body;
  const locationCoordinate = resolveMountPosition(
    slotBody, props.currentBotLocation, slotBody.mount_stage);
  return {
    kind: "slot",
    selection,
    slot,
    popupMount: { stage: slotBody.mount_stage, position: props.configPosition },
    name: slot.tool?.body.name || t("Empty slot"),
    worldPosition: [
      worldPosition.x,
      worldPosition.y + ringYOffset,
      worldPosition.z,
    ],
    popupPosition: [
      worldPosition.x,
      worldPosition.y + ringYOffset,
      worldPosition.z + FIXED_POPUP_Z_OFFSET],
    ringRadius: SLOT_RING_RADIUS,
    locationCoordinate,
  };
};

const resolveUtmObject = (
  props: ResolveSelectedObjectProps,
  selection: ThreeDObjectSelection,
): ResolvedUtmObject => {
  const worldPosition = getBotKinematics(
    props.config,
    props.configPosition,
  ).anchors.utm.worldPosition;
  return {
    kind: "utm",
    selection,
    popupMount: { stage: MountStage.Z, position: props.configPosition },
    name: t("UTM"),
    worldPosition,
    popupPosition: [
      worldPosition[0],
      worldPosition[1],
      worldPosition[2] + FIXED_POPUP_Z_OFFSET],
    ringRadius: SLOT_RING_RADIUS,
    locationCoordinate: {
      x: props.configPosition.x,
      y: props.configPosition.y,
      z: props.configPosition.z,
    },
  };
};

const resolveElectronicsObject = (
  props: ResolveSelectedObjectProps,
  selection: ThreeDObjectSelection,
): ResolvedElectronicsObject => {
  const worldPosition =
    getElectronicsBoxPosition(props.config, props.configPosition);
  return {
    kind: "electronics",
    selection,
    popupMount: { stage: MountStage.X, position: props.configPosition },
    name: props.deviceAccount?.body.name || t("FarmBot"),
    worldPosition: [worldPosition.x, worldPosition.y, worldPosition.z],
    popupPosition: [
      worldPosition.x,
      worldPosition.y,
      worldPosition.z + FIXED_POPUP_Z_OFFSET],
    ringRadius: SLOT_RING_RADIUS,
    locationCoordinate: {
      x: props.configPosition.x,
      y: props.configPosition.y,
      z: props.configPosition.z,
    },
  };
};

const resolveCameraObject = (
  props: ResolveSelectedObjectProps,
  selection: ThreeDObjectSelection,
): ResolvedCameraObject => {
  const camera = getBotKinematics(
    props.config,
    props.configPosition,
  ).anchors.camera;
  const [x, y, z] = camera.worldPosition;
  return {
    kind: "camera",
    selection,
    popupMount: {
      stage: camera.frame == "cross-slide" ? MountStage.Y : MountStage.Z,
      position: props.configPosition,
    },
    name: t("Camera"),
    worldPosition: camera.worldPosition,
    popupPosition: [x, y, z + FIXED_POPUP_Z_OFFSET],
    ringRadius: SLOT_RING_RADIUS,
    locationCoordinate: {
      x: camera.gardenPosition.x,
      y: camera.gardenPosition.y,
      z: props.configPosition.z,
    },
  };
};

const resolveConnectivityObject = (
  props: ResolveSelectedObjectProps,
  selection: ThreeDObjectSelection,
): ResolvedConnectivityObject => {
  const worldPosition = getWifiRouterWorldPosition(props.config);
  return {
    kind: "connectivity",
    selection,
    name: t("Connectivity"),
    worldPosition,
    popupPosition: [
      worldPosition[0],
      worldPosition[1],
      worldPosition[2] + FIXED_POPUP_Z_OFFSET],
    ringRadius: SLOT_RING_RADIUS,
    locationCoordinate: { x: 0, y: 0, z: 0 },
  };
};

const resolveSceneObject = (
  props: ResolveSelectedObjectProps,
  selection: ThreeDObjectSelection,
): ResolvedSceneObject | undefined => {
  const sceneObject = props.sceneObjects.find(resource =>
    resource.body.id == selection.id
    || resource.uuid == selection.uuid);
  if (!sceneObject) { return undefined; }
  const worldPosition = sceneObjectPosition(props.config, sceneObject);
  const { x_size, y_size, z_size } = sceneObject.body;
  return {
    kind: "sceneObject",
    selection,
    sceneObject,
    name: sceneObject.body.name,
    worldPosition,
    popupPosition: [
      worldPosition[0],
      worldPosition[1],
      worldPosition[2] + z_size / 2 + SCENE_OBJECT_POPUP_Z_OFFSET,
    ],
    ringRadius: Math.max(Math.hypot(x_size, y_size) / 2, MIN_RING_RADIUS),
    locationCoordinate: {
      x: sceneObject.body.x_center,
      y: sceneObject.body.y_center,
      z: sceneObject.body.z_base,
    },
  };
};

const resolveBedObject = (
  props: ResolveSelectedObjectProps,
  selection: ThreeDObjectSelection,
): ResolvedBedObject => {
  const { bedHeight, bedLengthOuter, bedWidthOuter } = props.config;
  return {
    kind: "bed",
    selection,
    name: t("Bed"),
    worldPosition: [0, 0, -bedHeight / 2],
    popupPosition: [0, 0, FIXED_POPUP_Z_OFFSET],
    ringRadius: Math.hypot(bedLengthOuter, bedWidthOuter) / 2,
    locationCoordinate: {
      x: bedLengthOuter / 2,
      y: bedWidthOuter / 2,
      z: 0,
    },
  };
};

const resolveSafeHeightObject = (
  props: ResolveSelectedObjectProps,
  selection: ThreeDObjectSelection,
): ResolvedSafeHeightObject => {
  const { botSizeY, safeHeight } = props.config;
  const position = get3DPositionNoMirrorFunc(props.config)({
    x: 0,
    y: botSizeY / 2,
  });
  const worldPosition: [number, number, number] = [
    position.x,
    position.y,
    zZero(props.config) + safeHeight,
  ];
  return {
    kind: "safeHeight",
    selection,
    name: t("Set safe height"),
    worldPosition,
    popupPosition: [worldPosition[0], worldPosition[1], worldPosition[2] + 75],
    ringRadius: MIN_RING_RADIUS,
    locationCoordinate: { x: 0, y: botSizeY / 2, z: safeHeight },
  };
};

const resolveSoilHeightObject = (
  props: ResolveSelectedObjectProps,
  selection: ThreeDObjectSelection,
): ResolvedSoilHeightObject => {
  const { botSizeY, minSoilZ, maxSoilZ } = props.config;
  const position = get3DPositionNoMirrorFunc(props.config)({
    x: 0,
    y: botSizeY / 2,
  });
  const z = selection.id == 1 ? minSoilZ : maxSoilZ;
  const worldPosition: [number, number, number] = [
    position.x,
    position.y,
    zZero(props.config) + z,
  ];
  return {
    kind: "soilHeight",
    selection,
    name: t("Soil height"),
    worldPosition,
    popupPosition: [worldPosition[0], worldPosition[1], worldPosition[2] + 75],
    ringRadius: MIN_RING_RADIUS,
    locationCoordinate: { x: 0, y: botSizeY / 2, z },
  };
};

const resolveGantryBeamObject = (
  props: ResolveSelectedObjectProps,
  selection: ThreeDObjectSelection,
): ResolvedGantryBeamObject => {
  const { beamLength, columnLength, kitVersion } = props.config;
  const beamEndOffset = getBotVersion(kitVersion).beamEndOffset;
  const position = get3DPositionNoMirrorFunc(props.config)({
    x: props.configPosition.x - 39,
    y: beamLength / 2 - beamEndOffset,
  });
  const worldPosition: [number, number, number] = [
    position.x,
    position.y,
    columnLength + 40,
  ];
  return {
    kind: "gantryBeam",
    selection,
    popupMount: { stage: MountStage.X, position: props.configPosition },
    name: t("Gantry Beam"),
    worldPosition,
    popupPosition: [
      worldPosition[0],
      worldPosition[1],
      worldPosition[2] + FIXED_POPUP_Z_OFFSET,
    ],
    ringRadius: MIN_RING_RADIUS,
    locationCoordinate: {
      x: props.configPosition.x,
      y: beamLength / 2,
      z: columnLength,
    },
  };
};

export const resolveSelectedObject = (
  props: ResolveSelectedObjectProps,
  selection: ThreeDObjectSelection | undefined,
  // eslint-disable-next-line complexity
): ResolvedThreeDObject | undefined => {
  if (!selection) { return undefined; }
  switch (selection.kind) {
    case "plant": return resolvePlantObject(props, selection);
    case "point": return resolvePointObject(props, selection);
    case "weed": return resolveWeedObject(props, selection);
    case "slot": return resolveSlotObject(props, selection);
    case "utm": return resolveUtmObject(props, selection);
    case "electronics": return resolveElectronicsObject(props, selection);
    case "camera": return resolveCameraObject(props, selection);
    case "connectivity": return resolveConnectivityObject(props, selection);
    case "sceneObject": return resolveSceneObject(props, selection);
    case "bed": return resolveBedObject(props, selection);
    case "safeHeight": return resolveSafeHeightObject(props, selection);
    case "soilHeight": return resolveSoilHeightObject(props, selection);
    case "gantryBeam": return resolveGantryBeamObject(props, selection);
  }
};

const locationName = (selection: ThreeDLocationSelection) =>
  `(${round(selection.x)}, ${round(selection.y)}, ${round(selection.z)})`;

export const resolveLocationObject = (
  props: Pick<ResolveSelectedObjectProps, "config">,
  selection: ThreeDLocationSelection | undefined,
): ResolvedLocationObject | undefined => {
  if (!selection) { return undefined; }
  const getWorldPosition = getWorldPositionFunc(props.config);
  const worldPosition = getWorldPosition({
    x: selection.x,
    y: selection.y,
    z: selection.z,
  });
  return {
    kind: "location",
    selection,
    name: locationName(selection),
    worldPosition,
    popupPosition: [
      worldPosition[0],
      worldPosition[1],
      worldPosition[2] + FIXED_POPUP_Z_OFFSET,
    ],
    ringRadius: MIN_RING_RADIUS,
    locationCoordinate: {
      x: selection.x,
      y: selection.y,
      z: selection.z,
    },
  };
};
