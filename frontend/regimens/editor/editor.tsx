import React from "react";
import { connect } from "react-redux";
import {
  DesignerPanel, DesignerPanelContent, DesignerPanelHeader,
} from "../../farm_designer/designer_panel";
import { Panel } from "../../farm_designer/panel_header";
import { mapStateToProps, regimenStateEqual } from "./state_to_props";
import { RegimenEditorProps } from "./interfaces";
import { t } from "../../i18next_wrapper";
import {
  EmptyStateWrapper, EmptyStateGraphic,
} from "../../ui";
import { isTaggedRegimen } from "../../resources/tagged_resources";
import { Actions, Content } from "../../constants";
import { ActiveEditor } from "./active_editor";
import { ResourceTitle } from "../../sequences/panel/editor";
import { Path } from "../../internal_urls";
import { addRegimen } from "../list/add_regimen";
import { selectAllRegimens } from "../../resources/selectors_by_kind";
import { RegimenButtonGroup } from "./regimen_edit_components";
import { NavigationContext, useEditorSelection } from "../../routes_helpers";
import { NavigateFunction } from "react-router";

export class RawDesignerRegimenEditor
  extends React.Component<RegimenEditorProps> {

  static contextType = NavigationContext;
  context!: React.ContextType<typeof NavigationContext>;
  navigate: NavigateFunction = url => { this.context?.(url as string); };

  render() {
    const panelName = "designer-regimen-editor";
    const regimen = this.props.current;
    return <DesignerPanel panelName={panelName} panel={Panel.Regimens}>
      <DesignerPanelHeader
        panelName={panelName}
        panel={Panel.Regimens}
        colorClass={regimen?.body.color}
        titleElement={<ResourceTitle
          key={regimen?.body.name}
          resource={regimen}
          fallback={t("No Regimen selected")}
          dispatch={this.props.dispatch} />}
        backTo={Path.regimens()}>
        {regimen &&
          <RegimenButtonGroup regimen={regimen} dispatch={this.props.dispatch} />}
        {!regimen && <button
          className={"fb-button green"}
          title={t("add new regimen")}
          onClick={() => this.props.dispatch(addRegimen(
            selectAllRegimens(this.props.resources).length, this.navigate))}>
          <i className="fa fa-plus" />
        </button>}
      </DesignerPanelHeader>
      <DesignerPanelContent panelName={panelName}>
        <EmptyStateWrapper
          notEmpty={regimen && isTaggedRegimen(regimen) && this.props.calendar}
          graphic={EmptyStateGraphic.regimens}
          title={t("No Regimen selected.")}
          text={Content.NO_REGIMEN_SELECTED}>
          {regimen && <ActiveEditor
            dispatch={this.props.dispatch}
            regimen={regimen}
            calendar={this.props.calendar}
            resources={this.props.resources}
            variableData={this.props.variableData} />}
        </EmptyStateWrapper>
      </DesignerPanelContent>
    </DesignerPanel>;
  }
}

export const RoutedRegimenEditor = (props: RegimenEditorProps) => {
  const ready = useEditorSelection(
    props.current, () => selectAllRegimens(props.resources), uuid => {
      props.dispatch({ type: Actions.SELECT_REGIMEN, payload: uuid });
    });
  return ready
    ? <RawDesignerRegimenEditor key={props.current?.uuid} {...props} />
    : undefined;
};

export const DesignerRegimenEditor =
  connect(mapStateToProps, undefined, undefined, {
    areStatesEqual: regimenStateEqual,
  })(RoutedRegimenEditor);
export default DesignerRegimenEditor;
