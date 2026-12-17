import React from "react";
import { ResourceTitle } from "../sequences/panel/editor";
import { connect } from "react-redux";
import { Everything } from "../interfaces";
import { GardenSnapshotProps, GardenSnapshot } from "./garden_snapshot";
import {
  selectAllPlantTemplates, maybeFindSavedGardenById, isSavingPlantGrid,
} from "../resources/selectors";
import {
  DesignerPanel, DesignerPanelHeader, DesignerPanelContent,
} from "../farm_designer/designer_panel";
import { Content } from "../constants";
import { t } from "../i18next_wrapper";
import { Panel } from "../farm_designer/panel_header";
import { Path } from "../internal_urls";

export const mapStateToProps = (props: Everything): GardenSnapshotProps => {
  const { openedSavedGarden } = props.resources.consumers.farm_designer;
  return {
    savingGrid: isSavingPlantGrid(props.resources.index, openedSavedGarden),
    currentSavedGarden: openedSavedGarden
      ? maybeFindSavedGardenById(props.resources.index, openedSavedGarden)
      : undefined,
    dispatch: props.dispatch,
    plantTemplates: selectAllPlantTemplates(props.resources.index),
  };
};

export class RawAddGarden extends React.Component<GardenSnapshotProps, {
  gardenName: string;
}> {
  state = { gardenName: t("Untitled Garden") };
  render() {
    return <DesignerPanel panelName={"saved-garden"} panel={Panel.SavedGardens}>
      <DesignerPanelHeader
        panelName={"saved-garden"}
        panel={Panel.SavedGardens}
        titleElement={<ResourceTitle
          key={this.state.gardenName}
          name={this.state.gardenName}
          resource={undefined}
          fallback={t("Untitled Garden")}
          dispatch={this.props.dispatch}
          onChange={gardenName => this.setState({ gardenName })} />}
        description={Content.SAVED_GARDENS}
        backTo={Path.plants()} />
      <DesignerPanelContent panelName={"saved-garden"}>
        <GardenSnapshot
          gardenName={this.state.gardenName}
          resetName={() =>
            this.setState({ gardenName: t("Untitled Garden") })}
          savingGrid={this.props.savingGrid}
          currentSavedGarden={this.props.currentSavedGarden}
          plantTemplates={this.props.plantTemplates}
          dispatch={this.props.dispatch} />
      </DesignerPanelContent>
    </DesignerPanel>;
  }
}

export const AddGarden = connect(mapStateToProps)(RawAddGarden);
export default AddGarden;
