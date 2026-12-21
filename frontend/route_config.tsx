import React from "react";
import { noop } from "lodash";
import { Path } from "./internal_urls";
import { matchRoutes, Navigate, RouteObject, useLocation } from "react-router";

// Reset resource-specific editor state when only the route parameter changes.
const ResourceEditor = ({ Editor }: { Editor: React.ComponentType }) =>
  <Editor key={useLocation().pathname} />;

type PanelLoader = () => Promise<{ default: React.ComponentType }>;

export const panel = (load: PanelLoader, keyed = false) => {
  // A completed hover or focus preload can render without suspending.
  let Loaded: React.ComponentType | undefined;
  const preload = async () => {
    const module = await load();
    Loaded = module.default;
    return module;
  };
  const Lazy = React.lazy(preload);
  const Component = () => {
    // Keep the editor mounted if the preload finishes during navigation.
    const [View] = React.useState(() => Loaded || Lazy);
    return <View />;
  };
  const element = keyed ? <ResourceEditor Editor={Component} /> : <Component />;
  return { element, load: preload };
};

const Plants = panel(() => import("./plants/plant_inventory"));
const SavedGardens = panel(() => import("./saved_gardens/saved_gardens"));
const CreatePoints = panel(() => import("./points/create_points"));
const PlantInfo = panel(() => import("./plants/plant_info"));
const DesignerSequencePreview = React.lazy(() => import("./sequences/panel/preview"));
const Logs = React.lazy(() => import("./logs"));
const Sequences = React.lazy(() => import("./sequences/sequences"));
const FarmDesigner = React.lazy(() => import("./farm_designer"));
const FourOhFour = React.lazy(() => import("./404"));

export const CHILD_ROUTES: (RouteObject & { load?: PanelLoader })[] = [
  { path: Path.farmEvents(), ...panel(() => import("./farm_events/farm_events")) },
  { path: Path.farmEvents("add"),
    ...panel(() => import("./farm_events/add_farm_event")) },
  { path: Path.farmEvents(":farm_event_id"),
    ...panel(() => import("./farm_events/edit_farm_event")) },
  { path: Path.plants(), ...Plants },
  { path: Path.location(),
    ...panel(() => import("./farm_designer/location_info")) },
  { path: Path.plants("gardens"), ...SavedGardens },
  { path: Path.plants("select"), ...panel(() => import("./plants/select_plants")) },
  { path: Path.points(), ...panel(() => import("./points/point_inventory")) },
  { path: Path.points("add"), ...CreatePoints },
  { path: Path.points(":point_id"), ...panel(() => import("./points/point_info")) },
  { path: Path.curves(), ...panel(() => import("./curves/curves_inventory")) },
  { path: Path.curves(":curve_id"), ...panel(() => import("./curves/edit_curve")) },
  { path: Path.cropSearch(), ...panel(() => import("./plants/crop_catalog")) },
  { path: Path.cropSearch(":crop/add"),
    ...panel(() => import("./plants/add_plant")) },
  { path: Path.cropSearch(":crop"), ...panel(() => import("./plants/crop_info")) },
  { path: Path.plants(":plant_id"), ...PlantInfo },
  { path: Path.savedGardens(), ...SavedGardens },
  { path: Path.sceneObjects(), ...panel(() => import("./scene_objects/list")) },
  { path: Path.sceneObjects("catalog"),
    ...panel(() => import("./scene_objects/catalog")) },
  { path: Path.sceneObjects("add"), ...panel(() => import("./scene_objects/add")) },
  { path: Path.sceneObjects(":scene_object_id"),
    ...panel(() => import("./scene_objects/edit")) },
  { path: Path.plantTemplates(), ...Plants },
  { path: Path.plantTemplates(":plant_template_id"), ...PlantInfo },
  { path: Path.savedGardens("add"),
    ...panel(() => import("./saved_gardens/garden_add")) },
  { path: Path.savedGardens(":saved_garden_id"),
    ...panel(() => import("./saved_gardens/garden_edit")) },
  { path: Path.controls(), ...panel(() => import("./controls/controls")) },
  { path: Path.setup(), ...panel(() => import("./wizard/index")) },
  { path: Path.designer("sensors"), ...panel(() => import("./sensors/sensors")) },
  { path: Path.photos(), ...panel(() => import("./photos/photos")) },
  { path: Path.farmware(), ...panel(() => import("./farmware/panel/list")) },
  { path: Path.farmware("add"), ...panel(() => import("./farmware/panel/add")) },
  { path: Path.farmware(":farmware_name"),
    ...panel(() => import("./farmware/panel/info")) },
  { path: Path.designerSequences(),
    ...panel(() => import("./sequences/panel/list")) },
  { path: Path.designerSequences(":sequence_name"),
    ...panel(() => import("./sequences/panel/editor")) },
  { path: Path.regimens(), ...panel(() => import("./regimens/list/list")) },
  { path: Path.regimens("scheduler"),
    ...panel(() => import("./regimens/bulk_scheduler/scheduler")) },
  { path: Path.regimens(":regimen_name"),
    ...panel(() => import("./regimens/editor/editor")) },
  { path: Path.messages(), ...panel(() => import("./messages/messages")) },
  { path: Path.help(), ...panel(() => import("./help/documentation/software")) },
  { path: Path.developer(),
    ...panel(() => import("./help/documentation/developer")) },
  { path: Path.designer("genesis"),
    ...panel(() => import("./help/documentation/genesis")) },
  { path: Path.designer("express"),
    ...panel(() => import("./help/documentation/express")) },
  { path: Path.designer("business"),
    ...panel(() => import("./help/documentation/meta")) },
  { path: Path.designer("education"),
    ...panel(() => import("./help/documentation/education")) },
  { path: Path.tours(), ...panel(() => import("./help/tours/panel")) },
  { path: Path.support(), ...panel(() => import("./help/support")) },
  { path: Path.designer("jobs"), ...panel(() => import("./devices/jobs")) },
  { path: Path.settings(), ...panel(() => import("./settings")) },
  { path: Path.tools(), ...panel(() => import("./tools")) },
  { path: Path.tools("add"), ...panel(() => import("./tools/add_tool")) },
  { path: Path.tools(":tool_id"),
    ...panel(() => import("./tools/edit_tool"), true) },
  { path: Path.toolSlots("add"), ...panel(() => import("./tools/add_tool_slot")) },
  { path: Path.toolSlots(":tool_id"),
    ...panel(() => import("./tools/edit_tool_slot")) },
  { path: Path.groups(),
    ...panel(() => import("./point_groups/group_list_panel")) },
  { path: Path.groups(":group_id"),
    ...panel(() => import("./point_groups/group_detail"), true) },
  { path: Path.weeds(), ...panel(() => import("./weeds/weeds_inventory")) },
  { path: Path.weeds("add"), ...CreatePoints },
  { path: Path.weeds(":point_id"), ...panel(() => import("./weeds/weeds_edit")) },
  { path: Path.zones(), ...panel(() => import("./zones/zones_inventory")) },
  { path: Path.zones("add"), ...panel(() => import("./zones/add_zone")) },
  { path: Path.zones(":zone_id"), ...panel(() => import("./zones/edit_zone")) },
  { path: "*", element: <FourOhFour /> },
];

// Start the import as soon as the browser changes routes, while React is
// still rendering the transition. React.lazy handles errors on navigation.
export const preloadPanel = (path: string) =>
  matchRoutes(CHILD_ROUTES, path)?.[0].route.load?.().catch(noop);

// A direct fullscreen link should not boot a garden behind the editor.
export const DesignerPage = (props: { editor?: React.ReactElement }) => {
  const fullscreen = !!props.editor;
  const [visited, setVisited] = React.useState(!fullscreen);
  if (!visited && !fullscreen) { setVisited(true); }
  return <>
    {visited && <FarmDesigner hidden={fullscreen} />}
    {props.editor}
  </>;
};

export const ROUTE_DATA: RouteObject[] = [
  { path: Path.app("controls"), element: <Navigate to={Path.controls()} /> },
  { path: Path.app("messages"), element: <Navigate to={Path.messages()} /> },
  // The logs shortcut opens a nav popup. Keep the garden through its redirect.
  {
    path: Path.logs(), element: <DesignerPage />,
    children: [{ path: "", element: <Logs /> }],
  },
  { path: Path.sequencePage(":sequence_name"),
    element: <DesignerPage editor={<Sequences />} /> },
  { path: Path.sequencePage(), element: <DesignerPage editor={<Sequences />} /> },
  {
    path: Path.sequenceVersion(), element: <DesignerPage />,
    children: [{ path: "", element: <DesignerSequencePreview /> }],
  },
  {
    path: Path.sequenceVersion(":sequence_version_id"), element: <DesignerPage />,
    children: [{ path: "", element: <DesignerSequencePreview /> }],
  },
  {
    path: Path.designer(), element: <DesignerPage />,
    children: CHILD_ROUTES,
  },
  { path: "*", element: <FourOhFour /> },
];
