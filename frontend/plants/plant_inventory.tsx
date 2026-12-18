import React from "react";
import { chunk } from "lodash";
import { connect } from "react-redux";
import { PlantInventoryItem } from "./plant_inventory_item";
import { Everything, PlantsPanelState } from "../interfaces";
import { Panel } from "../farm_designer/panel_header";
import { getPlants } from "../farm_designer/state_to_props";
import { TaggedPlant } from "../farm_designer/map/interfaces";
import {
  EmptyStateWrapper, EmptyStateGraphic,
} from "../ui/empty_state_wrapper";
import { Actions, Content, DeviceSetting } from "../constants";
import {
  DesignerPanel, DesignerPanelContent, DesignerPanelTop,
  LayerVisibilityToggle,
} from "../farm_designer/designer_panel";
import { t } from "../i18next_wrapper";
import { SearchField } from "../ui/search_field";
import {
  selectAllActivePoints,
  selectAllPlantPointers,
  selectAllPlantTemplates,
  selectAllPointGroups, selectAllSavedGardens,
} from "../resources/selectors";
import {
  TaggedSavedGarden, TaggedPointGroup, TaggedPoint, TaggedPlantTemplate,
} from "farmbot";
import { GroupInventoryItem } from "../point_groups/group_inventory_item";
import { SavedGardenList } from "../saved_gardens/garden_list";
import { pointGroupSubset, uncategorizedGroupSubset } from "./select_plants";
import { Collapse, Position } from "@blueprintjs/core";
import { createGroup } from "../point_groups/actions";
import { DEFAULT_CRITERIA } from "../point_groups/criteria/interfaces";
import { deleteAllIds } from "../api/delete_points_handler";
import { Path } from "../internal_urls";
import { WebAppNumberSetting } from "../settings/farm_designer_settings";
import { NumericSetting, BooleanSetting } from "../session_keys";
import { Help, Popover, Row } from "../ui";
import {
  GetWebAppConfigValue, getWebAppConfigValue,
} from "../config_storage/actions";
import { NavigationContext } from "../routes_helpers";
import { NavigateFunction } from "react-router";

export interface PlantInventoryProps {
  plants: TaggedPlant[];
  dispatch: Function;
  hoveredPlantListItem: string | undefined;
  savedGardens: TaggedSavedGarden[];
  groups: TaggedPointGroup[];
  allPoints: TaggedPoint[];
  plantTemplates: TaggedPlantTemplate[];
  plantPointerCount: number;
  openedSavedGarden: number | undefined;
  plantsPanelState: PlantsPanelState;
  getConfigValue: GetWebAppConfigValue;
}

interface PlantInventoryState {
  searchTerm: string;
}

export function mapStateToProps(props: Everything): PlantInventoryProps {
  const { hoveredPlantListItem } = props.resources.consumers.farm_designer;
  return {
    plants: getPlants(props.resources),
    dispatch: props.dispatch,
    hoveredPlantListItem,
    groups: selectAllPointGroups(props.resources.index),
    savedGardens: selectAllSavedGardens(props.resources.index),
    allPoints: selectAllActivePoints(props.resources.index),
    plantTemplates: selectAllPlantTemplates(props.resources.index),
    plantPointerCount: selectAllPlantPointers(props.resources.index).length,
    openedSavedGarden: props.resources.consumers.farm_designer.openedSavedGarden,
    plantsPanelState: props.app.plantsPanelState,
    getConfigValue: getWebAppConfigValue(() => props),
  };
}

export class RawPlants
  extends React.Component<PlantInventoryProps, PlantInventoryState> {
  state: PlantInventoryState = {
    searchTerm: "",
  };

  get noResult() {
    return <p>{`${t("Do you want to")} `}
      <a onClick={() => {
        this.props.dispatch({
          type: Actions.SEARCH_QUERY_CHANGE,
          payload: this.state.searchTerm,
        });
        this.navigate(Path.cropSearch());
        this.props.dispatch({ type: Actions.SET_SLUG_BULK, payload: undefined });
      }}>
        {t("search all crops?")}
      </a>
    </p>;
  }

  toggleOpen = (section: keyof PlantsPanelState) => () =>
    this.props.dispatch({
      type: Actions.TOGGLE_PLANTS_PANEL_OPTION, payload: section,
    });

  static contextType = NavigationContext;
  context!: React.ContextType<typeof NavigationContext>;
  navigate: NavigateFunction = url => { this.context?.(url as string); };

  navigateById = (id: number | undefined) => () => {
    this.navigate(Path.groups(id));
  };

  render() {
    const { dispatch, plantsPanelState, plants } = this.props;
    const showPlants = !!this.props.getConfigValue(BooleanSetting.show_plants);
    const search = this.state.searchTerm.toLowerCase();
    // Group before filtering to keep matching plants mounted during search.
    // Each offscreen row reserves 3rem for its icon and 1rem for padding.
    const pageSize = 25;
    const plantRows = chunk(plants, pageSize).map(rows =>
      rows.filter(p => p.body.name.toLowerCase().includes(search)));
    const plantGroups = pointGroupSubset(this.props.groups, "Plant");
    const filteredGroups = plantGroups
      .filter(p => p.body.name.toLowerCase().includes(search));
    const uncategorizedGroups = uncategorizedGroupSubset(this.props.groups);
    const noSearchResults = search && plantRows.every(rows => !rows.length);
    return <DesignerPanel panelName={"plant-inventory"} panel={Panel.Plants}>
      <DesignerPanelTop panel={Panel.Plants} withButton={true}>
        <SearchField nameKey={"plants"}
          searchTerm={this.state.searchTerm}
          placeholder={t("Search your plants...")}
          onChange={searchTerm => this.setState({ searchTerm })} />
        <div className={"panel-top-layer-controls"}>
          <LayerVisibilityToggle
            dispatch={dispatch}
            setting={BooleanSetting.show_plants}
            value={showPlants} />
          <Popover
            position={Position.BOTTOM}
            popoverClassName={"plants-panel-settings-menu"}
            target={<button type="button"
              className={"fb-icon-button invert"}
              title={t("open plant settings menu")}
              aria-label={t("open plant settings menu")}
              aria-haspopup="menu">
              <i className={"fa fa-gear"} aria-hidden={true} />
            </button>}
            content={<Row>
              <label>{t(DeviceSetting.defaultPlantDepth)}</label>
              <Help text={Content.DEFAULT_PLANT_DEPTH} />
              <WebAppNumberSetting dispatch={dispatch}
                getConfigValue={this.props.getConfigValue}
                numberSetting={NumericSetting.default_plant_depth} />
            </Row>} />
        </div>
      </DesignerPanelTop>
      <DesignerPanelContent panelName={"plant"}>
        <PanelSection isOpen={plantsPanelState.groups}
          panel={Panel.Plants}
          toggleOpen={this.toggleOpen("groups")}
          itemCount={plantGroups.length}
          addNew={() => dispatch(createGroup({
            criteria: {
              ...DEFAULT_CRITERIA,
              string_eq: { pointer_type: ["Plant"] },
            },
            navigate: this.navigate,
          }))}
          addTitle={t("add new group")}
          addClassName={"plus-group"}
          title={t("Plant Groups")}>
          <div className={"plant-groups"}>
            {filteredGroups
              .map(group => <GroupInventoryItem
                key={group.uuid}
                group={group}
                allPoints={this.props.allPoints}
                hovered={false}
                dispatch={dispatch}
                onClick={this.navigateById(group.body.id)}
              />)}
          </div>
          {uncategorizedGroups.length > 0
            ? <label style={{ marginLeft: "1rem" }}>{t("uncategorized")}</label>
            : <div />}
          <div className={"uncategorized-groups"}>
            {uncategorizedGroups
              .map(group => <GroupInventoryItem
                key={group.uuid}
                group={group}
                allPoints={this.props.allPoints}
                hovered={false}
                dispatch={dispatch}
                onClick={this.navigateById(group.body.id)}
              />)}
          </div>
        </PanelSection>
        <PanelSection isOpen={plantsPanelState.savedGardens}
          panel={Panel.Plants}
          toggleOpen={this.toggleOpen("savedGardens")}
          itemCount={this.props.savedGardens.length}
          addNew={() => { this.navigate(Path.savedGardens("add")); }}
          addTitle={t("add new saved garden")}
          addClassName={"plus-saved-garden"}
          title={t("Gardens")}>
          <SavedGardenList {...this.props} searchTerm={this.state.searchTerm} />
        </PanelSection>
        <PanelSection isOpen={plantsPanelState.plants}
          panel={Panel.Plants}
          toggleOpen={this.toggleOpen("plants")}
          itemCount={plants.length}
          addNew={() => {
            this.navigate(Path.cropSearch());
            dispatch({ type: Actions.SET_SLUG_BULK, payload: undefined });
          }}
          addTitle={t("add plant")}
          addClassName={"plus-plant"}
          title={t("Plants")}
          extraHeaderContent={
            !this.props.openedSavedGarden && plantsPanelState.plants &&
            <button className={"fb-button red delete"}
              title={t("delete all plants in garden")}
              onClick={deleteAllIds(dispatch, "plants", plants)}>
              {t("delete all")}
            </button>}>
          <EmptyStateWrapper
            notEmpty={plants.length > 0 && !noSearchResults}
            graphic={noSearchResults
              ? EmptyStateGraphic.no_crop_results
              : EmptyStateGraphic.plants}
            title={noSearchResults
              ? t("No results in your garden")
              : t("Get growing!")}
            text={noSearchResults ? undefined : Content.NO_PLANTS}
            textElement={noSearchResults ? this.noResult : undefined}
            colorScheme={"plants"}>
            {plantRows.map((rows, i) => rows.length > 0 &&
              <div key={i} style={rows.length == pageSize
                ? {
                  contentVisibility: "auto",
                  containIntrinsicBlockSize: `${pageSize * 4}rem`,
                }
                : undefined}>
                {rows.map(p =>
                  <PlantInventoryItem
                    key={p.uuid}
                    plant={p}
                    hovered={this.props.hoveredPlantListItem === p.uuid}
                    dispatch={dispatch} />)}
              </div>)}
          </EmptyStateWrapper>
        </PanelSection>
      </DesignerPanelContent>
    </DesignerPanel>;
  }
}

export const plantInventoryStateEqual = (next: Everything, previous: Everything) =>
  next.resources.index === previous.resources.index
  && next.resources.consumers.farm_designer.hoveredPlantListItem ===
    previous.resources.consumers.farm_designer.hoveredPlantListItem
  && next.resources.consumers.farm_designer.openedSavedGarden ===
    previous.resources.consumers.farm_designer.openedSavedGarden
  && next.app.plantsPanelState === previous.app.plantsPanelState
  && next.dispatch === previous.dispatch;

export const Plants = connect(mapStateToProps, undefined, undefined, {
  areStatesEqual: plantInventoryStateEqual,
})(RawPlants);
export default Plants;

export interface PanelSectionProps {
  panel: Panel;
  isOpen: boolean;
  toggleOpen(): void;
  itemCount: number;
  title: string;
  addNew?: () => void;
  addTitle: string;
  addClassName: string;
  children: React.ReactNode | React.ReactNode[];
  extraHeaderContent?: React.ReactNode | false;
  extraHeaderTitle?: React.ReactNode | false;
  onMouseEnter?(): void;
  onMouseLeave?(): void;
}

export const PanelSection = (props: PanelSectionProps) => {
  const { isOpen, addNew } = props;
  return <div className={`panel-section ${isOpen ? "open" : ""}`}>
    <div className={"section-header"}
      onMouseEnter={props.onMouseEnter}
      onMouseLeave={props.onMouseLeave}
      onClick={props.toggleOpen}>
      <label title={props.title}>
        {`${props.title} (${props.itemCount})`}
      </label>
      {props.extraHeaderTitle}
      <div className="row">
        {props.extraHeaderContent}
        {isOpen && addNew && <div
          onClick={e => {
            e.stopPropagation();
            addNew();
          }}
          className={[
            "fb-button green",
            props.addClassName,
          ].join(" ")}>
          <i className={"fa fa-plus"} title={props.addTitle} />
        </div>}
        <i className={`fa fa-caret-${isOpen ? "up" : "down"}`} />
      </div>
    </div>
    <Collapse isOpen={isOpen}>
      {props.children}
    </Collapse>
  </div>;
};
