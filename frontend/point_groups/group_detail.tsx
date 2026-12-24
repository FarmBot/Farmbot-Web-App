import React from "react";
import { connect, shallowEqual } from "react-redux";
import { Everything } from "../interfaces";
import { TaggedPointGroup, TaggedPoint, PointType, TaggedTool } from "farmbot";
import {
  selectAllActivePoints, selectAllPlantPointers, selectAllPointGroups,
  selectAllTools,
} from "../resources/selectors";
import { GroupDetailActive, GroupSortSelection } from "./group_detail_active";
import { isEqual, uniq } from "lodash";
import { ResourceIndex, UUID } from "../resources/interfaces";
import {
  DesignerPanel, DesignerPanelHeader, DesignerPanelContent,
} from "../farm_designer/designer_panel";
import { Panel } from "../farm_designer/panel_header";
import { t } from "../i18next_wrapper";
import { BotSize } from "../farm_designer/map/interfaces";
import { botSize } from "../farm_designer/state_to_props";
import { ToolTransformProps } from "../tools/interfaces";
import { getWebAppConfigValueFromResources } from "../config_storage/actions";
import { BooleanSetting, NumericSetting } from "../session_keys";
import { isBotOriginQuadrant } from "../farm_designer/interfaces";
import { validPointTypes } from "../plants/select_plants";
import { Path } from "../internal_urls";
import { destroy } from "../api/crud";
import { ResourceTitle } from "../sequences/panel/editor";
import { Popover } from "../ui";
import { memoizeLast } from "../util/memoize_last";
import { dayCriteriaEmpty, pointsSelectedByGroup } from "./criteria/apply";
import { PointGroupSortType } from "farmbot/dist/resources/api_resources";
import { findGroupFromUrl } from "./find_group_from_url";

export interface GroupDetailProps {
  dispatch: Function;
  group: TaggedPointGroup | undefined;
  allPoints: TaggedPoint[];
  slugs: string[];
  hovered: UUID | undefined;
  editGroupAreaInMap: boolean;
  botSize: BotSize;
  selectionPointType: PointType[] | undefined;
  tools: TaggedTool[];
  toolTransformProps: ToolTransformProps;
  tryGroupSortType: PointGroupSortType | undefined;
}

const groupResources = memoizeLast((index: ResourceIndex) => {
  const getWebAppConfig = getWebAppConfigValueFromResources(index);
  const xySwap = !!getWebAppConfig(BooleanSetting.xy_swap);
  const rawQuadrant = getWebAppConfig(NumericSetting.bot_origin_quadrant);
  const quadrant = isBotOriginQuadrant(rawQuadrant) ? rawQuadrant : 2;
  return {
    allPoints: selectAllActivePoints(index),
    slugs: uniq(selectAllPlantPointers(index).map(p => p.body.openfarm_slug)),
    tools: selectAllTools(index),
    toolTransformProps: { quadrant, xySwap },
  };
});

export function mapStateToProps(props: Everything): GroupDetailProps {
  const { index, consumers } = props.resources;
  const {
    hoveredPlantListItem, editGroupAreaInMap, selectionPointType,
    tryGroupSortType,
  } = consumers.farm_designer;
  return {
    ...groupResources(index),
    group: findGroupFromUrl(selectAllPointGroups(index)),
    dispatch: props.dispatch,
    hovered: hoveredPlantListItem,
    editGroupAreaInMap,
    botSize: botSize(props),
    selectionPointType,
    tryGroupSortType,
  };
}

const panelInfo = (
  group: TaggedPointGroup | undefined,
): { title: string, backTo: string | undefined } => {
  const pointTypes =
    validPointTypes(group?.body.criteria.string_eq.pointer_type) || [];
  switch (pointTypes[0]) {
    case "GenericPointer":
      return { title: t("Edit point group"), backTo: Path.points() };
    case "Plant":
      return { title: t("Edit plant group"), backTo: Path.plants() };
    case "Weed":
      return { title: t("Edit weed group"), backTo: Path.weeds() };
    case "ToolSlot":
      return { title: t("Edit slot group"), backTo: Path.tools() };
    default:
      return { title: t("Edit group"), backTo: undefined };
  }
};

export class RawGroupDetail extends React.Component<GroupDetailProps, {}> {
  render() {
    const { group } = this.props;
    const groupsPath = Path.groups();
    !group && Path.startsWith(groupsPath) && history.back();
    return <DesignerPanel panelName={"group-detail"} panel={Panel.Groups}>
      <DesignerPanelHeader
        panelName={Panel.Groups}
        panel={Panel.Groups}
        titleElement={<ResourceTitle
          key={group?.body.name}
          resource={group}
          save={true}
          fallback={t("No Group selected")}
          dispatch={this.props.dispatch} />}
        backTo={panelInfo(group).backTo}>
        <div className={"panel-header-icon-group"}>
          {group &&
            <Popover
              target={<i className={"fa fa-sort fb-icon-button invert"}
                title={t("Sort by")} />}
              content={
                <GroupSortSelection group={group} dispatch={this.props.dispatch}
                  pointsSelectedByGroup={pointsSelectedByGroup(
                    group, this.props.allPoints)} />} />}
          {group &&
            <i className={"fa fa-trash fb-icon-button invert"}
              title={t("Delete group")}
              onClick={() => this.props.dispatch(destroy(group.uuid))} />}
        </div>
      </DesignerPanelHeader>
      <DesignerPanelContent panelName={"groups"}>
        {group
          ? <GroupDetailActive {...this.props} group={group} />
          : <div className={"redirect"}>{t("Redirecting")}...</div>}
      </DesignerPanelContent>
    </DesignerPanel>;
  }
}
export const groupDetailPropsEqual = (
  next: GroupDetailProps, previous: GroupDetailProps,
) =>
  // Age-based membership can change even without a resource update.
  !!next.group && dayCriteriaEmpty(next.group.body.criteria.day)
  && isEqual(next.botSize, previous.botSize)
  && shallowEqual({ ...next, botSize: previous.botSize }, previous);

export const GroupDetail = connect(mapStateToProps, undefined, undefined, {
  areStatePropsEqual: groupDetailPropsEqual,
})(RawGroupDetail);
export default GroupDetail;
