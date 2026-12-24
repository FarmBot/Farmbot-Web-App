import React from "react";
import { Everything } from "../interfaces";
import { connect } from "react-redux";
import { CropSearchResults } from "./crop_search_results";
import { CropCatalogProps } from "../farm_designer/interfaces";
import { Actions, Content } from "../constants";
import {
  EmptyStateWrapper, EmptyStateGraphic,
} from "../ui/empty_state_wrapper";
import {
  DesignerPanel, DesignerPanelHeader, DesignerPanelContent, DesignerPanelTop,
} from "../farm_designer/designer_panel";
import { t } from "../i18next_wrapper";
import { Panel } from "../farm_designer/panel_header";
import { SearchField } from "../ui/search_field";
import { Path } from "../internal_urls";
import { maybeFindPlantById } from "../resources/selectors_by_id";
import { Row } from "../ui";

export function mapStateToProps(props: Everything): CropCatalogProps {
  const {
    plantTypeChangeId,
    bulkPlantSlug, hoveredPlant,
  } = props.resources.consumers.farm_designer;
  const plant = plantTypeChangeId
    ? maybeFindPlantById(props.resources.index, plantTypeChangeId)
    : undefined;
  return {
    cropSearchQuery: props.resources.consumers.farm_designer.cropSearchQuery,
    dispatch: props.dispatch,
    plant,
    bulkPlantSlug,
    hoveredPlant,
  };
}

export class RawCropCatalog
  extends React.Component<CropCatalogProps, { searchTerm: string }> {

  state = { searchTerm: this.props.cropSearchQuery };

  componentWillUnmount() {
    const { dispatch, cropSearchQuery } = this.props;
    const { searchTerm } = this.state;
    // Remember the filter for the return trip without updating the garden on input.
    if (searchTerm != cropSearchQuery) {
      dispatch({ type: Actions.SEARCH_QUERY_CHANGE, payload: searchTerm });
    }
    dispatch({ type: Actions.SET_PLANT_TYPE_CHANGE_ID, payload: undefined });
  }

  render() {
    return <DesignerPanel panelName={"crop-catalog"} panel={Panel.Plants}>
      <DesignerPanelHeader
        panelName={"crop-catalog"}
        panel={Panel.Plants}
        title={t("Choose a crop")}
        backTo={Path.plants()} />
      <DesignerPanelTop panel={Panel.Plants}>
        <SearchField nameKey={"crops"}
          searchTerm={this.state.searchTerm}
          placeholder={t("Search crops...")}
          onChange={searchTerm => this.setState({ searchTerm })}
          autoFocus={true} />
      </DesignerPanelTop>
      <DesignerPanelContent panelName={"crop-catalog"}>
        <Row className={"crop-search-result-wrapper"}>
          <EmptyStateWrapper
            notEmpty={this.state.searchTerm}
            graphic={EmptyStateGraphic.crops}
            title={t("What do you want to grow?")}
            text={Content.ENTER_CROP_SEARCH_TERM}
            colorScheme={"plants"}>
            <CropSearchResults
              searchTerm={this.state.searchTerm}
              plant={this.props.plant}
              hoveredPlant={this.props.hoveredPlant}
              bulkPlantSlug={this.props.bulkPlantSlug}
              dispatch={this.props.dispatch} />
          </EmptyStateWrapper>
        </Row>
      </DesignerPanelContent>
    </DesignerPanel>;
  }
}

export const CropCatalog = connect(mapStateToProps)(RawCropCatalog);
export default CropCatalog;
