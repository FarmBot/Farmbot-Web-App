import React from "react";
import {
  PlantGridKey,
  PlantGridProps,
  PlantGridState,
} from "./interfaces";
import { gridResourceKind, initPlantGrid } from "./generate_grid";
import { batchInitDirty } from "../../api/crud";
import { TaggedResource, uuid } from "farmbot";
import { saveGrid, stashGrid } from "./thunks";
import { error, success } from "../../toast/toast";
import { t } from "../../i18next_wrapper";
import { GridInput } from "./grid_input";
import { DEFAULT_PLANT_RADIUS } from "../../farm_designer/plant";
import { ToggleButton } from "../../ui";
import { Actions } from "../../constants";
import { Collapse } from "@blueprintjs/core";
import {
  initialPlantGrid, MAX_GRID_PLANTS, quantizeGridInputValue,
} from "./grid_math";

export const MAX_N = MAX_GRID_PLANTS;

export class PlantGrid extends React.Component<PlantGridProps, PlantGridState> {
  state: PlantGridState = {
    grid: this.initGridState,
    gridId: uuid(),
    gridUuids: [],
    status: "clean",
    saving: false,
    offsetPacking: false,
    cameraView: false,
    previous: "",
    autoPreview: true,
    isOpen: !!this.props.open,
  };

  get initGridState() {
    const spread = (this.props.spread || DEFAULT_PLANT_RADIUS) * 10;
    const gridStart = this.props.designer?.gridStart || { x: 100, y: 100 };
    return initialPlantGrid(gridStart, spread);
  }

  get plantCount() {
    const { numPlantsH, numPlantsV } = this.state.grid;
    return numPlantsH * numPlantsV;
  }

  onChange = (key: PlantGridKey, val: number) => {
    if (this.state.grid[key] == val) { return; }
    const grid = { ...this.state.grid, [key]: val };
    ["startX", "startY"].includes(key) &&
      this.props.dispatch({
        type: Actions.SET_GRID_START,
        payload: { x: grid.startX, y: grid.startY },
      });
    this.setState({ grid }, this.performPreview());
  };

  onUseCurrentPosition = (position: Record<"x" | "y", number>) => {
    const grid = { ...this.state.grid, startX: position.x, startY: position.y };
    this.setState({ grid }, this.performPreview());
  };

  getKey = () => JSON.stringify({
    itemName: this.props.itemName,
    grid: this.state.grid,
    offsetPacking: this.state.offsetPacking,
    radius: this.props.radius || this.props.designer?.cropRadius,
    z: this.props.z,
    meta: this.props.meta,
    plantStage: this.props.designer?.cropStage,
    plantedAt: this.props.designer?.cropPlantedAt,
    waterCurveId: this.props.designer?.cropWaterCurveId,
    spreadCurveId: this.props.designer?.cropSpreadCurveId,
    heightCurveId: this.props.designer?.cropHeightCurveId,
  });

  get outdated() { return this.getKey() != this.state.previous; }
  get dirty() { return this.state.status === "dirty"; }

  private unmounted = false;

  componentDidMount() {
    this.unmounted = false;
    (!this.props.collapsible || this.props.open) && this.performPreview()();
  }

  componentDidUpdate(prevProps: PlantGridProps) {
    if (!prevProps.open && this.props.open && !this.state.isOpen) {
      this.performPreview()();
      this.setState({ isOpen: true });
    }
  }

  private discardDrafts = () => this.props.dispatch(stashGrid(
    this.state.gridId, this.state.gridUuids));

  unmount = () => {
    if (this.dirty && !this.state.saving) { this.discardDrafts(); }
    this.props.dispatch(showCameraViewPoints(undefined));
  };

  componentWillUnmount() {
    this.unmounted = true;
    this.unmount();
  }

  consoleLog = (action: string, start: number) =>
    console.debug(`${action} plant grid in ${performance.now() - start} ms`);

  performPreview = (force = false) => () => {
    if (this.state.saving || (!this.state.autoPreview && !force)) { return; }
    console.debug("performPreview");
    if (this.plantCount > MAX_N) {
      this.revertPreview({ setStatus: false })();
      error(t("Please make a grid with less than {{ n }} {{ itemType }}", {
        n: MAX_N,
        itemType: this.props.openfarm_slug ? t("plants") : t("points"),
      }));
      return;
    }
    const startInitPlantGrid = performance.now();
    const plants = initPlantGrid({
      grid: this.state.grid,
      openfarm_slug: this.props.openfarm_slug,
      itemName: this.props.itemName,
      gridId: this.state.gridId,
      offsetPacking: this.state.offsetPacking,
      radius: this.props.radius,
      z: this.props.z,
      meta: this.props.meta,
      designer: this.props.designer,
    });
    this.consoleLog("Generated", startInitPlantGrid);
    const startDispatch = performance.now();
    const resourceKind = gridResourceKind({
      designer: this.props.designer,
      openfarm_slug: this.props.openfarm_slug,
    });
    const { payload: next } =
      batchInitDirty<TaggedResource>(resourceKind, plants);
    this.props.dispatch({
      type: Actions.GRID_PREVIEW,
      payload: { previous: this.state.gridUuids, next },
    });
    this.consoleLog("Dispatched", startDispatch);
    this.setState({
      gridUuids: next.map(resource => resource.uuid),
      status: "dirty",
      previous: this.getKey(),
    });
  };

  revertPreview = ({ setStatus }: { setStatus: boolean }) => () =>
    this.discardDrafts()
      .then(() => setStatus &&
        this.setState({ status: "clean" }, this.props.close));

  saveGrid = () => {
    if (this.state.saving) { return; }
    this.setState({ saving: true });
    return this.props.dispatch(saveGrid(
      this.state.gridId, this.state.gridUuids))
      .then(() => {
        success(t("{{ count }} {{ pointType }} added.", {
          count: this.plantCount,
          pointType: this.props.openfarm_slug ? t("plants") : t("points")
        }));
        this.setState({
          grid: this.initGridState,
          gridId: uuid(),
          gridUuids: [],
          status: "clean",
          saving: false,
        }, this.props.close);
      })
      .catch(() => {
        if (this.unmounted) {
          this.discardDrafts();
        } else {
          this.setState({ saving: false });
        }
        error(t("Unable to save the grid."));
      });
  };

  Buttons = () => {
    switch (this.state.status) {
      case "clean":
        return <div className={"preview-grid-button"}>
          <a className={"cancel-button fb-button clear invert"}
            title={t("Close")}
            onClick={this.props.close}>
            {t("Close")}
          </a>
        </div>;
      case "dirty":
        return <div className={"save-or-cancel-grid-button"}>
          <a className={"cancel-button fb-button clear invert"}
            title={t("Cancel")}
            onClick={this.revertPreview({ setStatus: true })}>
            {t("Cancel")}
          </a>
          {this.outdated && this.dirty
            ? <a className={"update-button fb-button clear invert"}
              title={t("Update preview")}
              onClick={this.performPreview(true)}>
              {t("Update preview")}
            </a>
            : <a className={"save-button fb-button clear invert"}
              title={t("Save")}
              onClick={this.saveGrid}>
              {t("Save")}
            </a>}
        </div>;
    }
  };

  render() {
    return <div className={"grid-and-row-planting"} inert={this.state.saving}
      aria-busy={this.state.saving}>
      {this.props.collapsible &&
        <i className={`fa fa-chevron-${this.state.isOpen ? "up" : "down"}`}
          onClick={() => {
            !this.state.isOpen ? this.performPreview()() : this.unmount();
            this.setState({ isOpen: !this.state.isOpen });
          }} />}
      <h3>{t("Add Grid or Row")}</h3>
      <Collapse isOpen={this.props.collapsible ? this.state.isOpen : true}>
        <GridInput
          itemType={this.props.openfarm_slug ? "plants" : "points"}
          xy_swap={this.props.xy_swap}
          disabled={this.state.saving}
          grid={this.state.grid}
          botPosition={this.props.botPosition}
          onChange={this.onChange}
          onUseCurrentPosition={this.onUseCurrentPosition} />
        <HexPackingToggle value={this.state.offsetPacking}
          toggle={() => this.setState({
            offsetPacking: !this.state.offsetPacking,
            grid: {
              ...this.state.grid,
              spacingH: !this.state.offsetPacking
                ? quantizeGridInputValue(
                  "spacingH",
                  0.866 * this.state.grid.spacingV,
                )
                : this.state.grid.spacingH,
            },
          }, this.performPreview())} />
        {!this.props.openfarm_slug &&
          <ToggleCameraViewArea value={this.state.cameraView}
            toggle={() => {
              this.props.dispatch(showCameraViewPoints(
                this.state.cameraView ? undefined : this.state.gridId));
              this.setState({ cameraView: !this.state.cameraView },
                this.performPreview());
            }} />}
        <this.Buttons />
      </Collapse>
    </div>;
  }
}

const showCameraViewPoints = (gridId: string | undefined) => ({
  type: Actions.SHOW_CAMERA_VIEW_POINTS,
  payload: gridId,
});

interface ToggleProps {
  value: boolean;
  toggle(): void;
}

const HexPackingToggle = (props: ToggleProps) =>
  <div className={"row grid-exp-1"}>
    <label className="packing-method">{t("hexagonal packing")}</label>
    <ToggleButton
      toggleValue={props.value}
      toggleAction={props.toggle}
      title={t("toggle packing method")}
      customText={{ textFalse: t("off"), textTrue: t("on") }} />
  </div>;

const ToggleCameraViewArea = (props: ToggleProps) =>
  <div className={"row grid-exp-1"}>
    <label>{t("camera view area")}</label>
    <ToggleButton
      toggleValue={props.value}
      toggleAction={props.toggle}
      title={t("show camera view area")}
      customText={{ textFalse: t("off"), textTrue: t("on") }} />
  </div>;
