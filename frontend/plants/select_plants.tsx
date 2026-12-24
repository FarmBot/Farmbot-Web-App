import React from "react";
import { NavigateFunction, useNavigate } from "react-router";
import { connect } from "react-redux";
import { Everything, TimeSettings } from "../interfaces";
import { InventoryList } from "../farm_designer/inventory_list";
import { PlantInventoryItem } from "./plant_inventory_item";
import { deleteSelectedPoints } from "../api/delete_points";
import {
  unselectPlant, selectPoint, setHoveredPlant,
} from "../farm_designer/map/actions";
import { Actions, Content } from "../constants";
import { TaggedPlant } from "../farm_designer/map/interfaces";
import { getPlants } from "../farm_designer/state_to_props";
import {
  DesignerPanel, DesignerPanelHeader, DesignerPanelContent,
} from "../farm_designer/designer_panel";
import { t } from "../i18next_wrapper";
import { createGroup } from "../point_groups/actions";
import { PanelColor, setPanelOpen } from "../farm_designer/panel_header";
import { error } from "../toast/toast";
import {
  PlantDateBulkUpdate, PlantSlugBulkUpdate, PlantStatusBulkUpdate,
  PointColorBulkUpdate,
  PointSizeBulkUpdate,
  PlantDepthBulkUpdate,
  PlantCurvesBulkUpdate,
} from "./edit_plant_status";
import { FBSelect, DropDownItem } from "../ui";
import {
  PointType, TaggedPoint, TaggedGenericPointer, TaggedToolSlotPointer,
  TaggedTool,
  TaggedWeedPointer,
  SpecialStatus,
  TaggedCurve,
} from "farmbot";
import { TaggedPointGroup, UUID } from "../resources/interfaces";
import {
  selectAllActivePoints, selectAllToolSlotPointers, selectAllTools,
  selectAllPointGroups,
  maybeGetTimeSettings,
  selectAllCurves,
} from "../resources/selectors";
import { PointInventoryItem } from "../points/point_inventory_item";
import { ToolSlotInventoryItem } from "../tools";
import {
  getWebAppConfigValueFromResources, GetWebAppConfigValue,
} from "../config_storage/actions";
import { BooleanSetting, NumericSetting } from "../session_keys";
import { isBotOriginQuadrant } from "../farm_designer/interfaces";
import { isActive } from "../tools/edit_tool";
import { uniq } from "lodash";
import { POINTER_TYPES } from "../point_groups/criteria/interfaces";
import { WeedInventoryItem } from "../weeds/weed_inventory_item";
import { pointsSelectedByGroup } from "../point_groups/criteria";
import { ToolTransformProps } from "../tools/interfaces";
import { betterCompact } from "../util";
import { savePoints } from "../farm_designer/map/layers/plants/plant_actions";
import { Path } from "../internal_urls";
import { getFbosConfig } from "../resources/getters";
import {
  getFwHardwareValue, hasUTM,
} from "../settings/firmware/firmware_hardware_support";
import { NavigationContext } from "../routes_helpers";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const isPointType = (x: any): x is PointType =>
  POINTER_TYPES.includes(x as PointType);

export const validPointTypes =
  (pointerTypes: unknown[] | undefined): PointType[] | undefined => {
    const validValues = (pointerTypes || []).filter(x => isPointType(x));
    return validValues.length > 0 ? validValues : undefined;
  };

export const pointGroupSubset =
  (groups: TaggedPointGroup[], pointerType: PointType) =>
    groups.filter(p =>
      (validPointTypes(p.body.criteria.string_eq.pointer_type) || [])
        .includes(pointerType));

export const uncategorizedGroupSubset = (groups: TaggedPointGroup[]) =>
  groups.filter(p =>
    (validPointTypes(p.body.criteria.string_eq.pointer_type) || []).length < 1);

export const setSelectionPointType = (payload: PointType[] | undefined) =>
  (dispatch: Function) =>
    dispatch({ type: Actions.SET_SELECTION_POINT_TYPE, payload });

export const POINTER_TYPE_DDI_LOOKUP = (): { [x: string]: DropDownItem } => ({
  Plant: { label: t("Plants"), value: "Plant" },
  GenericPointer: { label: t("Points"), value: "GenericPointer" },
  Weed: { label: t("Weeds"), value: "Weed" },
  ToolSlot: { label: t("Slots"), value: "ToolSlot" },
  All: { label: t("All"), value: "All" },
  Other: { label: t("Other"), value: "Other" },
});
export const POINTER_TYPE_LIST = () => [
  POINTER_TYPE_DDI_LOOKUP().Plant,
  POINTER_TYPE_DDI_LOOKUP().GenericPointer,
  POINTER_TYPE_DDI_LOOKUP().Weed,
  POINTER_TYPE_DDI_LOOKUP().ToolSlot,
  POINTER_TYPE_DDI_LOOKUP().All,
];

export const mapStateToProps = (props: Everything): SelectPlantsProps => {
  const getWebAppConfig = getWebAppConfigValueFromResources(props.resources.index);
  const xySwap = !!getWebAppConfig(BooleanSetting.xy_swap);
  const rawQuadrant = getWebAppConfig(NumericSetting.bot_origin_quadrant);
  const quadrant = isBotOriginQuadrant(rawQuadrant) ? rawQuadrant : 2;
  const {
    selectedPoints, selectionPointType, openedSavedGarden, bulkPlantSlug,
  } = props.resources.consumers.farm_designer;
  return {
    selected: selectedPoints,
    selectionPointType,
    getConfigValue: getWebAppConfig,
    plants: getPlants(props.resources),
    allPoints: selectAllActivePoints(props.resources.index),
    dispatch: props.dispatch,
    gardenOpenId: openedSavedGarden,
    tools: selectAllTools(props.resources.index),
    groups: selectAllPointGroups(props.resources.index),
    isActive: isActive(selectAllToolSlotPointers(props.resources.index)),
    toolTransformProps: { xySwap, quadrant },
    timeSettings: maybeGetTimeSettings(props.resources.index),
    bulkPlantSlug,
    noUTM: !hasUTM(getFwHardwareValue(getFbosConfig(props.resources.index))),
    curves: selectAllCurves(props.resources.index),
  };
};

export interface SelectPlantsProps {
  plants: TaggedPlant[];
  allPoints: TaggedPoint[];
  dispatch: Function;
  selected: UUID[] | undefined;
  selectionPointType: PointType[] | undefined;
  getConfigValue: GetWebAppConfigValue;
  gardenOpenId: number | undefined;
  toolTransformProps: ToolTransformProps;
  isActive(id: number | undefined): boolean;
  tools: TaggedTool[];
  groups: TaggedPointGroup[];
  timeSettings: TimeSettings;
  bulkPlantSlug: string | undefined;
  noUTM: boolean;
  curves: TaggedCurve[];
}

interface SelectPlantsState {
  group_id: number | undefined;
}

export class RawSelectPlants
  extends React.Component<SelectPlantsProps, SelectPlantsState> {
  state: SelectPlantsState = {
    group_id: undefined,
  };

  componentDidMount() {
    const { dispatch, selected, selectionPointType } = this.props;
    if (selected && selected.length == 1 && !selectionPointType) {
      unselectPlant(dispatch)();
    } else {
      dispatch(setHoveredPlant(undefined));
      dispatch({ type: Actions.HOVER_PLANT_LIST_ITEM, payload: undefined });
    }
  }

  componentWillUnmount = () => !this.props.bulkPlantSlug &&
    this.props.dispatch(setSelectionPointType(undefined));

  get selected() { return this.props.selected || []; }

  static contextType = NavigationContext;
  context!: React.ContextType<typeof NavigationContext>;
  navigate: NavigateFunction = url => { this.context?.(url as string); };

  destroySelected = (plantUUIDs: string[] | undefined) => {
    if (plantUUIDs && plantUUIDs.length > 0 &&
      confirm(t("Are you sure you want to delete {{length}} plants?",
        { length: plantUUIDs.length }))) {
      this.props.dispatch(selectPoint(undefined));
      this.props.dispatch(deleteSelectedPoints(plantUUIDs));
      this.navigate(Path.plants());
    }
  };

  get selectionPointType() {
    const selectionPointTypes = this.props.selectionPointType || ["Plant"];
    return selectionPointTypes.length > 1 ? "All" : selectionPointTypes[0];
  }

  get groupDDILookup(): Record<number, DropDownItem> {
    const lookup: Record<number, DropDownItem> = {};
    this.props.groups.map(group => {
      const { id } = group.body;
      const groupName = group.body.name;
      const count = group.body.member_count || 0;
      const label = `${groupName} (${t("{{count}} items", { count })})`;
      id && (lookup[id] = { label, value: id });
    });
    return lookup;
  }

  selectGroup = (ddi: DropDownItem) => {
    const group_id = parseInt("" + ddi.value);
    this.setState({ group_id });
    const group = this.props.groups
      .filter(pg => pg.body.id == group_id)[0];
    const points = pointsSelectedByGroup(group, this.props.allPoints);
    const pointUuids = points.map(p => p.uuid);
    const pointerTypes =
      group.body.criteria.string_eq.pointer_type as PointType[] | undefined;
    const uniqPointTypes = uniq(points.map(p => p.body.pointer_type));
    const pointTypes =
      uniqPointTypes.length == 1 ? [uniqPointTypes[0]] : undefined;
    this.props.dispatch(setSelectionPointType(
      pointerTypes || pointTypes || POINTER_TYPES));
    this.props.dispatch(selectPoint(pointUuids));
  };

  ActionButtons = () => {
    const unsavedPoints = selectedByUuid(this.props.allPoints, this.selected)
      .filter(point => point.specialStatus == SpecialStatus.DIRTY);
    const bulkUpdateProps = {
      pointerType: this.selectionPointType,
      allPoints: this.props.allPoints,
      selected: this.selected,
      dispatch: this.props.dispatch,
    };
    return <div className={"panel-action-buttons grid"}>
      <div className={"row grid-2-col"}>
        <label>{t("selection type")}</label>
        <FBSelect key={this.selectionPointType}
          list={POINTER_TYPE_LIST()}
          selectedItem={POINTER_TYPE_DDI_LOOKUP()[this.selectionPointType]}
          onChange={ddi => {
            this.props.dispatch(selectPoint(undefined));
            this.setState({ group_id: undefined });
            this.props.dispatch(setSelectionPointType(
              ddi.value == "All" ? POINTER_TYPES : validPointTypes([ddi.value])));
          }} />
      </div>
      <div className="row grid-2-col quick-select">
        <label>{t("Quick select")}</label>
        <div className="grid">
          <FBSelect key={`${this.selectionPointType}-${this.state.group_id}`}
            list={Object.values(this.groupDDILookup)}
            selectedItem={this.state.group_id
              ? this.groupDDILookup[this.state.group_id]
              : undefined}
            customNullLabel={t("Select all in group")}
            onChange={this.selectGroup} />
          <button className="fb-button gray"
            title={t("Select all")}
            onClick={() => {
              this.setState({ group_id: undefined });
              this.props.dispatch(selectPoint(this.allPointUuids));
            }}>
            {t("Select all")}
          </button>
          <button className="fb-button gray"
            title={t("Select none")}
            onClick={() => {
              this.setState({ group_id: undefined });
              this.props.dispatch(selectPoint(undefined));
            }}>
            {t("Select none")}
          </button>
        </div>
      </div>
      <div className="selection-actions grid">
        <div className="row grid-exp-1">
          <label>{t("SELECTION ACTIONS")}</label>
          <button className="fb-button red"
            title={t("Delete")}
            onClick={() => this.destroySelected(this.props.selected)}>
            {t("Delete")}
          </button>
          <button className="fb-button dark-blue"
            title={t("Create group")}
            onClick={() => !this.props.gardenOpenId
              ? this.props.dispatch(createGroup({
                pointUuids: this.selected,
                navigate: this.navigate,
              }))
              : error(t(Content.ERROR_PLANT_TEMPLATE_GROUP))}>
            {t("Create group")}
          </button>
        </div>
        {unsavedPoints.length > 1 &&
          <button className={"fb-button green"}
            title={t("Save")}
            onClick={() => savePoints({
              points: unsavedPoints,
              dispatch: this.props.dispatch,
            })}>
            {t("save")}
          </button>}
        {(this.selectionPointType == "Plant" ||
          this.selectionPointType == "Weed") &&
          <PlantStatusBulkUpdate {...bulkUpdateProps}
            pointerType={this.selectionPointType} />}
        {["Plant"].includes(this.selectionPointType) &&
          <PlantDateBulkUpdate {...bulkUpdateProps}
            timeSettings={this.props.timeSettings} />}
        {["Plant", "Weed", "GenericPointer"]
          .includes(this.selectionPointType) &&
          <PointSizeBulkUpdate {...bulkUpdateProps} />}
        {["Plant"]
          .includes(this.selectionPointType) &&
          <PlantDepthBulkUpdate {...bulkUpdateProps} />}
        {["Plant"].includes(this.selectionPointType) &&
          <PlantCurvesBulkUpdate {...bulkUpdateProps}
            curves={this.props.curves} />}
        {["Weed", "GenericPointer"]
          .includes(this.selectionPointType) &&
          <PointColorBulkUpdate {...bulkUpdateProps} />}
        {["Plant"]
          .includes(this.selectionPointType) &&
          <PlantSlugBulkUpdate {...bulkUpdateProps}
            bulkPlantSlug={this.props.bulkPlantSlug} />}
      </div>
    </div>;
  };

  get filteredPoints() {
    const { plants, allPoints, selectionPointType, getConfigValue } = this.props;
    return getFilteredPoints({
      plants, allPoints, selectionPointType, getConfigValue
    });
  }

  get selectionSections() {
    const { plants, allPoints, selectionPointType } = this.props;
    if (!this.selected.length) { return []; }
    const points = getFilteredPoints({ plants, allPoints, selectionPointType });
    // Adjacent rows of the same type share a height. Keep selection order.
    const sections: { type: PointType, items: typeof points }[] = [];
    for (const point of selectedByUuid(points, this.selected)) {
      const type = point.kind == "PlantTemplate" ? "Plant" : point.body.pointer_type;
      const previous = sections[sections.length - 1];
      if (previous?.type == type) {
        previous.items.push(point);
      } else {
        sections.push({ type, items: [point] });
      }
    }
    return sections;
  }

  renderItem = (p: TaggedPoint | TaggedPlant) => {
    if (p.kind == "PlantTemplate" || p.body.pointer_type == "Plant") {
      return <PlantInventoryItem
        key={p.uuid}
        plant={p as TaggedPlant}
        hovered={false}
        dispatch={this.props.dispatch} />;
    } else {
      switch (p.body.pointer_type) {
        case "GenericPointer":
          return <PointInventoryItem
            key={p.uuid}
            tpp={p as TaggedGenericPointer}
            hovered={false}
            dispatch={this.props.dispatch} />;
        case "Weed":
          return <WeedInventoryItem
            key={p.uuid}
            tpp={p as TaggedWeedPointer}
            hovered={false}
            dispatch={this.props.dispatch} />;
        case "ToolSlot":
          return <ToolSlotInventoryItem
            key={p.uuid}
            hovered={false}
            dispatch={this.props.dispatch}
            toolSlot={p as TaggedToolSlotPointer}
            isActive={this.props.isActive}
            tools={this.props.tools}
            noUTM={this.props.noUTM}
            toolTransformProps={this.props.toolTransformProps}
            hideDropdown={true} />;
      }
    }
  };

  get allPointUuids() {
    return this.filteredPoints.map(p => p.uuid);
  }

  get itemName() {
    const { value } = POINTER_TYPE_DDI_LOOKUP()[this.selectionPointType];
    const ITEM_NAME_LOOKUP:
      Record<string, Record<"singular" | "plural", string>> =
    {
      "Plant": { singular: t("plant"), plural: t("plants") },
      "GenericPointer": { singular: t("point"), plural: t("points") },
      "Weed": { singular: t("weed"), plural: t("weeds") },
      "ToolSlot": { singular: t("slot"), plural: t("slots") },
      "All": { singular: t("item"), plural: t("items") },
    };
    return ITEM_NAME_LOOKUP["" + value][
      this.selected.length == 1 ? "singular" : "plural"];
  }

  render() {
    const { dispatch } = this.props;
    const is3D = this.props.getConfigValue(BooleanSetting.three_d_garden);
    return <DesignerPanel panelName={"plant-selection"}
      panelColor={PanelColor.gray}>
      <DesignerPanelHeader
        panelName={"plant-selection"}
        panelColor={PanelColor.gray}
        blackText={true}
        title={t("{{length}} {{name}} selected",
          { length: this.selected.length, name: this.itemName })}
        backTo={Path.plants()}
        onBack={unselectPlant(dispatch)}
        description={is3D ? undefined : Content.BOX_SELECT_DESCRIPTION} />
      <this.ActionButtons />

      <DesignerPanelContent panelName={"plant-selection"}>
        {this.selectionSections.map(({ type, items }, i) =>
          type == "ToolSlot" || items.length == 1
            ? items.map(this.renderItem)
            : <InventoryList key={i} items={items} renderItem={this.renderItem} />)}
      </DesignerPanelContent>
    </DesignerPanel>;
  }
}

export const selectionStateEqual = (next: Everything, previous: Everything) => {
  const a = next.resources.consumers.farm_designer;
  const b = previous.resources.consumers.farm_designer;
  return next.resources.index === previous.resources.index
    && next.dispatch === previous.dispatch
    && a.selectedPoints === b.selectedPoints
    && a.selectionPointType === b.selectionPointType
    && a.openedSavedGarden === b.openedSavedGarden
    && a.bulkPlantSlug === b.bulkPlantSlug;
};

export const SelectPlants = connect(mapStateToProps, undefined, undefined, {
  areStatesEqual: selectionStateEqual,
})(RawSelectPlants);
export default SelectPlants;

export interface GetFilteredPointsProps {
  selectionPointType: PointType[] | undefined;
  plants: TaggedPlant[];
  allPoints: TaggedPoint[];
  getConfigValue?: GetWebAppConfigValue;
}

export const getFilteredPoints = (props: GetFilteredPointsProps) => {
  const selectionPointType = (props.selectionPointType || ["Plant"])
    .filter(x => !props.getConfigValue ||
      getVisibleLayers(props.getConfigValue).includes(x));
  const filterPoints = (p: TaggedPoint) =>
    selectionPointType.includes(p.body.pointer_type);
  const plants = selectionPointType.includes("Plant") ? props.plants : [];
  const otherPoints =
    props.allPoints
      .filter(p => p.body.pointer_type != "Plant")
      .filter(filterPoints);
  const plantsAndOtherPoints: (TaggedPlant | TaggedPoint)[] = [];
  return uniq(plantsAndOtherPoints.concat(plants).concat(otherPoints));
};

const selectedByUuid = <T extends TaggedPlant | TaggedPoint>(
  points: T[], selected: UUID[],
) => {
  if (!selected.length) { return []; }
  const byUuid = new Map(points.map(point => [point.uuid, point]));
  return betterCompact(selected.map(uuid => byUuid.get(uuid)));
};

enum PointerType {
  Plant = "Plant",
  GenericPointer = "GenericPointer",
  Weed = "Weed",
  ToolSlot = "ToolSlot",
}

const getVisibleLayers = (getConfigValue: GetWebAppConfigValue): PointType[] => {
  const showPlants = getConfigValue(BooleanSetting.show_plants);
  const showPoints = getConfigValue(BooleanSetting.show_points);
  const showWeeds = getConfigValue(BooleanSetting.show_weeds);
  const showFarmbot = getConfigValue(BooleanSetting.show_farmbot);
  return [
    ...(showPlants ? [PointerType.Plant] : []),
    ...(showPoints ? [PointerType.GenericPointer] : []),
    ...(showWeeds ? [PointerType.Weed] : []),
    ...(showFarmbot ? [PointerType.ToolSlot] : []),
  ];
};

export interface SelectModeLinkProps {
  dispatch: Function;
}

export const SelectModeLink = (props: SelectModeLinkProps) => {
  const navigate = useNavigate();
  return <div className="select-mode">
    <button
      className={["fb-button gray"].join(" ")}
      title={t("open point select panel")}
      onClick={() => {
        props.dispatch(setPanelOpen(true));
        navigate(Path.plants("select"));
      }}>
      {t("select")}
    </button>
  </div>;
};
