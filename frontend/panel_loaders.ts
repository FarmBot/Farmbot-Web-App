import type { Panel } from "./farm_designer/panel_header";
import { Path } from "./internal_urls";
import { noop } from "lodash";

export const panelLoaders = {
  Plants: () => import("./plants/plant_inventory"),
  Weeds: () => import("./weeds/weeds_inventory"),
  Points: () => import("./points/point_inventory"),
  Curves: () => import("./curves/curves_inventory"),
  SceneObjects: () => import("./scene_objects/list"),
  FarmEvents: () => import("./farm_events/farm_events"),
  Sensors: () => import("./sensors/sensors"),
  Photos: () => import("./photos/photos"),
  Farmware: () => import("./farmware/panel/list"),
  Tools: () => import("./tools"),
  Messages: () => import("./messages/messages"),
  Help: () => import("./help/documentation/software"),
  Settings: () => import("./settings"),
  Sequences: () => import("./sequences/panel/list"),
  Regimens: () => import("./regimens/list/list"),
  SequenceEditor: () => import("./sequences/panel/editor"),
  RegimenEditor: () => import("./regimens/editor/editor"),
};

const loaders: Partial<Record<Panel, () => Promise<unknown>>> = panelLoaders;

export const preloadPanel = (panel: Panel, path: string) => {
  if (panel == "Sequences" && path != Path.designerSequences()) {
    return panelLoaders.SequenceEditor().catch(noop);
  }
  if (panel == "Regimens" && path != Path.regimens()) {
    return panelLoaders.RegimenEditor().catch(noop);
  }
  return loaders[panel]?.().catch(noop);
};
