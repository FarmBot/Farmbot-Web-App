import { ResourceIndex, TaggedPointGroup } from "../../resources/interfaces";
import {
  selectAllToolSlotPointers,
  selectAllActivePoints,
  maybeFindToolById,
  selectAllPointGroups,
  findPointerByTypeAndId,
  maybeFindToolSlotById,
} from "../../resources/selectors";
import { betterCompact } from "../../util";
import { memoizeLast } from "../../util/memoize_last";
import {
  TaggedTool, TaggedPoint, TaggedToolSlotPointer, Xyz, Vector3,
  TaggedSequence,
  TaggedPeripheral,
  TaggedSensor,
} from "farmbot";
import { DropDownItem } from "../../ui";
import { isNumber, sortBy } from "lodash";
import { MountStage, Point } from "farmbot/dist/resources/api_resources";
import { t } from "../../i18next_wrapper";
import { SequenceMeta } from "../../resources/sequence_meta";
import { VariableType } from "./locals_list_support";
import type { MapSelectionResult } from
  "../../three_d_garden/location_selection";
import { axisIsMounted, mountStageLabel } from "../../tools/mount_stage";

const toolSlots = memoizeLast(selectAllToolSlotPointers);

/** Return tool and location for all tools currently in tool slots. */
export function activeToolDDIs(resources: ResourceIndex): DropDownItem[] {
  const slots = toolSlots(resources);
  return betterCompact(slots
    .map(slot => {
      const tool = maybeFindToolById(resources, slot.body.tool_id);
      if (tool) { return formatTool(tool, slot); }
    }))
    .filter(x => parseInt("" + x.value) > 0);
}

type PointerTypeName = Point["pointer_type"];
type DropdownHeadingId =
  | PointerTypeName
  | "Tool"
  | "PointGroup"
  | "Variable"
  | "Identifier"
  | "Sequence"
  | "Other";

/** Variable selection menu section names. */
const NAME_MAP: Record<DropdownHeadingId, string> = {
  "Variable": "Variables",
  "Identifier": "Variables",
  "GenericPointer": "Map Points",
  "Plant": "Plants",
  "ToolSlot": "Slots",
  "Tool": "Tools and Seed Containers",
  "PointGroup": "Groups",
  "Weed": "Weeds",
  "Sequence": "Sequence",
  "Other": "Other",
};

export const heading = (headingId: DropdownHeadingId): DropDownItem[] => ([{
  label: t(NAME_MAP[headingId]),
  heading: true,
  value: 0,
  headingId: headingId
}]);

const points2ddi = (allPoints: TaggedPoint[], pointerType: PointerTypeName) =>
  allPoints
    .filter(x => x.body.pointer_type === pointerType)
    .map(formatPoint)
    .filter(x => parseInt("" + x.value) > 0);

// Each move has its own variables, but shares the same garden locations.
const pointItems = memoizeLast((resources: ResourceIndex) => {
  const points = selectAllActivePoints(resources);
  return {
    plants: points2ddi(points, "Plant"),
    points: points2ddi(points, "GenericPointer"),
    weeds: points2ddi(points, "Weed"),
  };
});

export const groups2Ddi = (
  groups: TaggedPointGroup[],
): DropDownItem[] => {
  return groups
    .filter(group => group.body.id)
    .map(group => {
      const count = group.body.member_count || 0;
      const label = `${group.body.name} (${count})`;
      return { label, value: "" + group.body.id, headingId: "PointGroup" };
    });
};

export const sequences2Ddi = (sequences: TaggedSequence[]): DropDownItem[] => {
  return sequences
    .filter(x => x.body.id)
    .map(x => {
      return { label: x.body.name, value: "" + x.body.id, headingId: "Sequence" };
    });
};

export const peripherals2Ddi =
  (peripherals: TaggedPeripheral[]): DropDownItem[] =>
    peripherals
      .filter(x => x.body.id)
      .map(x => ({
        label: x.body.label,
        value: "" + x.body.id,
        headingId: "Peripheral"
      }));

export const sensors2Ddi =
  (sensors: TaggedSensor[]): DropDownItem[] =>
    sensors
      .filter(x => x.body.id)
      .map(x => ({
        label: x.body.label,
        value: "" + x.body.id,
        headingId: "Sensor"
      }));

/** Variable and location selection menu items. */
export function variableFormList(
  resources: ResourceIndex,
  additionalItems: DropDownItem[],
  variableItems?: DropDownItem[],
  displayGroups?: boolean,
  variableType?: VariableType,
): DropDownItem[] {
  const addItems = additionalItems
    .concat((variableItems && variableItems.length > 0)
      ? heading((variableItems[0].headingId as DropdownHeadingId) || "Variable")
      : [])
    .concat(variableItems || []);
  if (variableType == VariableType.Number) {
    return [NUMBER_DDI()].concat(addItems);
  }
  if (variableType == VariableType.Text) {
    return [TEXT_DDI()].concat(addItems);
  }
  if (variableType == VariableType.Resource) {
    return [];
  }
  const { plants, points, weeds } = pointItems(resources);
  const toolDDI = activeToolDDIs(resources);
  const allGroups = selectAllPointGroups(resources);
  return [COORDINATE_DDI()]
    .concat(addItems)
    .concat(heading("Tool"))
    .concat(toolDDI)
    .concat(displayGroups ? heading("PointGroup") : [])
    .concat(displayGroups ? groups2Ddi(allGroups) : [])
    .concat(heading("Plant"))
    .concat(plants)
    .concat(heading("GenericPointer"))
    .concat(points)
    .concat(heading("Weed"))
    .concat(weeds);
}

/** Create drop down item with label; i.e., "Point/Plant (1, 2, 3)" */
export const formatPoint = (p: TaggedPoint): DropDownItem => {
  const { id, name, pointer_type, x, y, z } = p.body;
  return {
    label: dropDownName(name, { x, y, z }),
    value: "" + id,
    headingId: pointer_type
  };
};

/** Create drop down item with label; i.e., "Tool (1, 2, 3)" */
export const formatTool =
  (tool: TaggedTool, slot: TaggedToolSlotPointer | undefined): DropDownItem => {
    const { id, name } = tool.body;
    const coordinate = slot
      ? {
        x: slot.body.x,
        y: slot.body.y,
        z: slot.body.z
      }
      : undefined;
    const mountStage = slot?.body.mount_stage ?? MountStage.NONE;
    return {
      label: dropDownName((name || "Untitled tool"), coordinate, mountStage),
      value: "" + id,
      headingId: "Tool",
    };
  };

/** Uniformly generate a label for things that have an X/Y/Z value. */
export function dropDownName(name: string, v?: Record<Xyz, number | undefined>,
  mountStage = MountStage.NONE) {
  let label = name || "Untitled";
  if (v) {
    const labelFor = (axis: number | undefined) => isNumber(axis) ? axis : "---";
    const axisLabel = (axis: Xyz) => axisIsMounted(mountStage, axis)
      ? mountStageLabel(mountStage)
      : labelFor(v[axis]);
    label += ` (${axisLabel("x")}, ${axisLabel("y")}, ${axisLabel("z")})`;
  }
  return label;
}

export const COORDINATE_DDI = (vector?: Vector3): DropDownItem => ({
  label: vector
    ? `${t("Coordinate")} (${vector.x}, ${vector.y}, ${vector.z})`
    : t("Custom coordinates"),
  value: vector ? JSON.stringify(vector) : "",
  headingId: "Coordinate"
});

export const CHOOSE_IN_MAP_DDI = (): DropDownItem => ({
  headingId: "Map",
  label: t("Choose in map"),
  value: "map",
});

export const mapSelectionToDDI = (
  result: MapSelectionResult,
  resources: ResourceIndex,
): DropDownItem => {
  switch (result.selection.kind) {
    case "plant":
      return formatPoint(findPointerByTypeAndId(
        resources, "Plant", result.selection.id));
    case "point":
      return formatPoint(findPointerByTypeAndId(
        resources, "GenericPointer", result.selection.id));
    case "weed":
      return formatPoint(findPointerByTypeAndId(
        resources, "Weed", result.selection.id));
    case "slot": {
      const slot = maybeFindToolSlotById(resources, result.selection.id);
      const tool = maybeFindToolById(resources, slot?.body.tool_id);
      if (slot && tool) { return formatTool(tool, slot); }
      if (slot?.body.tool_id) {
        return {
          label: t("Tool"),
          value: "" + slot.body.tool_id,
          headingId: "Tool",
        };
      }
    }
  }
  return COORDINATE_DDI(result.coordinate);
};

const NUMBER_DDI = (): DropDownItem =>
  ({ label: t("Custom number"), value: 0, headingId: "Numeric" });

const TEXT_DDI = (): DropDownItem =>
  ({ label: t("Custom text"), value: "", headingId: "Text" });

export const NO_VALUE_SELECTED_DDI = (): DropDownItem =>
  ({ label: t("Select a location"), value: "", isNull: true });

export const LOCATION_PLACEHOLDER_DDI = (): DropDownItem =>
  ({ label: t("None"), value: "", headingId: "Location" });

export const sortVariables = (variables: (SequenceMeta | undefined)[]) =>
  sortBy(betterCompact(variables),
    v => v.celeryNode.args.label == "parent"
      ? t("Location")
      : v.celeryNode.args.label);
