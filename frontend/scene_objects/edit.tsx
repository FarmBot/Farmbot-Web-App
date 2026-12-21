import React from "react";
import { EditSceneObjectProps } from "./interfaces";
import { connect } from "react-redux";
import { Everything } from "../interfaces";
import { TaggedPoint } from "farmbot";
import {
  DesignerPanel, DesignerPanelHeader, DesignerPanelContent,
} from "../farm_designer/designer_panel";
import { Panel } from "../farm_designer/panel_header";
import { t } from "../i18next_wrapper";
import { Path } from "../internal_urls";
import { selectAllSceneObjects } from "../resources/selectors";
import { useNavigate } from "react-router";
import { destroy, edit, save } from "../api/crud";
import { SceneObjectFormFields, SceneObjectFormValues } from "./form";
import { ResourceTitle } from "../sequences/panel/editor";
import {
  copySceneObject, sceneObjectFocusHandler, setUnifiedSceneObjectSize,
  toggleSceneObjectVisibility,
} from "./actions";

export const mapStateToProps = (props: Everything): EditSceneObjectProps => {
  const sceneObjects = selectAllSceneObjects(props.resources.index);
  return {
    dispatch: props.dispatch,
    focusedSceneObjectField:
      props.resources.consumers.farm_designer.focusedSceneObjectField,
    unifiedSceneObjectSize:
      props.resources.consumers.farm_designer.unifiedSceneObjectSize,
    findSceneObject: id => sceneObjects.filter(g => g.body.id == id)[0],
  };
};

export const RawEditSceneObject = (props: EditSceneObjectProps) => {
  const getSceneObject = () => {
    const stringyID = Path.getSlug(Path.sceneObjects());
    if (stringyID) {
      return props.findSceneObject(parseInt(stringyID));
    }
  };
  const sceneObject = getSceneObject();
  const formValues: SceneObjectFormValues | undefined = sceneObject
    ? {
      name: sceneObject.body.name,
      texture: sceneObject.body.texture,
      shape: sceneObject.body.shape,
      color: sceneObject.body.color,
      show: sceneObject.body.show,
      x_center: sceneObject.body.x_center,
      y_center: sceneObject.body.y_center,
      z_base: sceneObject.body.z_base,
      x_size: sceneObject.body.x_size,
      y_size: sceneObject.body.y_size,
      z_size: sceneObject.body.z_size,
      x_origin: sceneObject.body.x_origin,
      y_origin: sceneObject.body.y_origin,
      z_origin: sceneObject.body.z_origin,
      rotation: sceneObject.body.rotation,
    }
    : undefined;
  const unified = props.unifiedSceneObjectSize == sceneObject?.uuid;
  const onValueChange = (
    field: keyof SceneObjectFormValues,
    value: string | number | boolean,
    cube = unified,
  ) => {
    if (!sceneObject) { return; }
    if (field == "preserve_axes") { return; }
    const update = { [field]: value };
    if (cube && field == "x_size") {
      update.y_size = value;
      update.z_size = value;
    }
    props.dispatch(edit(sceneObject, update));
    props.dispatch(save(sceneObject.uuid));
  };
  const onFocusChange = sceneObjectFocusHandler(props.dispatch);
  const onUnifiedSizeChange = (checked: boolean) => {
    props.dispatch(setUnifiedSceneObjectSize(
      checked ? sceneObject?.uuid : undefined));
    if (checked && sceneObject) {
      const { x_size, y_size, z_size } = sceneObject.body;
      if (x_size != y_size || x_size != z_size) {
        onValueChange("x_size", x_size, true);
      }
    }
  };
  const navigate = useNavigate();
  const navigateToPath = (path: string) => {
    void navigate(path);
  };
  const sceneObjectsPath = Path.sceneObjects();
  React.useEffect(() => {
    if (!sceneObject && Path.startsWith(sceneObjectsPath)) {
      navigate(sceneObjectsPath);
    }
  }, [navigate, sceneObject, sceneObjectsPath]);
  return <DesignerPanel panelName={"edit-scene-object"} panel={Panel.SceneObjects}>
    <DesignerPanelHeader
      panelName={"edit-scene-object"}
      titleElement={<ResourceTitle
        key={sceneObject?.body.name}
        resource={sceneObject as unknown as TaggedPoint}
        save={true}
        fallback={t("Edit scene object")}
        dispatch={props.dispatch} />}
      backTo={Path.sceneObjects()}
      panel={Panel.SceneObjects}>
      <div className={"panel-header-icon-group"}>
        {sceneObject &&
          <button
            type={"button"}
            title={sceneObject.body.show ? t("hide") : t("show")}
            className={[
              "fa",
              sceneObject.body.show ? "fa-eye" : "fa-eye-slash",
              "fb-icon-button",
              "invert",
            ].join(" ")}
            onClick={() =>
              toggleSceneObjectVisibility(props.dispatch, sceneObject)} />}
        {sceneObject &&
          <i title={t("copy scene object")}
            className={"fa fa-copy fb-icon-button invert"}
            onClick={() => {
              props.dispatch(copySceneObject(sceneObject, navigateToPath));
            }} />}
        {sceneObject &&
          <i title={t("delete")}
            className={"fa fa-trash fb-icon-button invert"}
            onClick={() =>
              props.dispatch(destroy(sceneObject.uuid))
                .then(() => navigate(Path.sceneObjects()))} />}
      </div>
    </DesignerPanelHeader>
    <DesignerPanelContent panelName={"edit-scene-object"}>
      {sceneObject
        ? <SceneObjectFormFields
          values={formValues!}
          focusedField={props.focusedSceneObjectField}
          showUnifiedSize={unified}
          hideVisibilityControl={true}
          onFocusChange={onFocusChange}
          onUnifiedSizeChange={onUnifiedSizeChange}
          onValueChange={onValueChange} />
        : <span>{t("Redirecting")}...</span>}
    </DesignerPanelContent>
  </DesignerPanel>;
};

export const EditSceneObjects = connect(mapStateToProps)(RawEditSceneObject);
export default EditSceneObjects;
