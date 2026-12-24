import React from "react";
import { Navigate, RouteObject, useLocation } from "react-router";
import FourOhFour from "./404";
import Controls from "./controls/controls";
import CurvesInventory from "./curves/curves_inventory";
import EditCurve from "./curves/edit_curve";
import Jobs from "./devices/jobs";
import FarmDesigner from "./farm_designer";
import LocationInfo from "./farm_designer/location_info";
import AddFarmEvent from "./farm_events/add_farm_event";
import EditFarmEvent from "./farm_events/edit_farm_event";
import FarmEvents from "./farm_events/farm_events";
import AddFarmware from "./farmware/panel/add";
import FarmwareInfo from "./farmware/panel/info";
import Farmware from "./farmware/panel/list";
import Developer from "./help/documentation/developer";
import Education from "./help/documentation/education";
import Express from "./help/documentation/express";
import Genesis from "./help/documentation/genesis";
import Meta from "./help/documentation/meta";
import Software from "./help/documentation/software";
import Support from "./help/support";
import Tours from "./help/tours/panel";
import { Path } from "./internal_urls";
import Logs from "./logs";
import Messages from "./messages/messages";
import Photos from "./photos/photos";
import AddPlant from "./plants/add_plant";
import CropCatalog from "./plants/crop_catalog";
import CropInfo from "./plants/crop_info";
import PlantInfo from "./plants/plant_info";
import Plants from "./plants/plant_inventory";
import SelectPlants from "./plants/select_plants";
import GroupDetail from "./point_groups/group_detail";
import GroupListPanel from "./point_groups/group_list_panel";
import CreatePoints from "./points/create_points";
import PointInfo from "./points/point_info";
import PointInventory from "./points/point_inventory";
import Scheduler from "./regimens/bulk_scheduler/scheduler";
import RegimenEditor from "./regimens/editor/editor";
import Regimens from "./regimens/list/list";
import GardenAdd from "./saved_gardens/garden_add";
import GardenEdit from "./saved_gardens/garden_edit";
import SavedGardens from "./saved_gardens/saved_gardens";
import AddSceneObject from "./scene_objects/add";
import SceneObjectCatalog from "./scene_objects/catalog";
import EditSceneObject from "./scene_objects/edit";
import SceneObjects from "./scene_objects/list";
import Sensors from "./sensors/sensors";
import SequenceEditor from "./sequences/panel/editor";
import SequenceList from "./sequences/panel/list";
import DesignerSequencePreview from "./sequences/panel/preview";
import Sequences from "./sequences/sequences";
import Settings from "./settings";
import Tools from "./tools";
import AddTool from "./tools/add_tool";
import AddToolSlot from "./tools/add_tool_slot";
import EditTool from "./tools/edit_tool";
import EditToolSlot from "./tools/edit_tool_slot";
import WeedsEdit from "./weeds/weeds_edit";
import WeedsInventory from "./weeds/weeds_inventory";
import Setup from "./wizard/index";
import AddZone from "./zones/add_zone";
import EditZone from "./zones/edit_zone";
import ZonesInventory from "./zones/zones_inventory";

// Reset resource-specific editor state when only the route parameter changes.
export const ResourceEditor = ({ Editor }: { Editor: React.ComponentType }) =>
  <Editor key={useLocation().pathname} />;

export const CHILD_ROUTES: RouteObject[] = [
  { path: Path.farmEvents(), element: <FarmEvents /> },
  { path: Path.farmEvents("add"), element: <AddFarmEvent /> },
  { path: Path.farmEvents(":farm_event_id"), element: <EditFarmEvent /> },
  { path: Path.plants(), element: <Plants /> },
  { path: Path.location(), element: <LocationInfo /> },
  { path: Path.plants("gardens"), element: <SavedGardens /> },
  { path: Path.plants("select"), element: <SelectPlants /> },
  { path: Path.points(), element: <PointInventory /> },
  { path: Path.points("add"), element: <CreatePoints /> },
  { path: Path.points(":point_id"), element: <PointInfo /> },
  { path: Path.curves(), element: <CurvesInventory /> },
  { path: Path.curves(":curve_id"), element: <EditCurve /> },
  { path: Path.cropSearch(), element: <CropCatalog /> },
  { path: Path.cropSearch(":crop/add"), element: <AddPlant /> },
  { path: Path.cropSearch(":crop"), element: <CropInfo /> },
  { path: Path.plants(":plant_id"), element: <PlantInfo /> },
  { path: Path.savedGardens(), element: <SavedGardens /> },
  { path: Path.sceneObjects(), element: <SceneObjects /> },
  { path: Path.sceneObjects("catalog"), element: <SceneObjectCatalog /> },
  { path: Path.sceneObjects("add"), element: <AddSceneObject /> },
  { path: Path.sceneObjects(":scene_object_id"), element: <EditSceneObject /> },
  { path: Path.plantTemplates(), element: <Plants /> },
  { path: Path.plantTemplates(":plant_template_id"), element: <PlantInfo /> },
  { path: Path.savedGardens("add"), element: <GardenAdd /> },
  { path: Path.savedGardens(":saved_garden_id"), element: <GardenEdit /> },
  { path: Path.controls(), element: <Controls /> },
  { path: Path.setup(), element: <Setup /> },
  { path: Path.designer("sensors"), element: <Sensors /> },
  { path: Path.photos(), element: <Photos /> },
  { path: Path.farmware(), element: <Farmware /> },
  { path: Path.farmware("add"), element: <AddFarmware /> },
  { path: Path.farmware(":farmware_name"), element: <FarmwareInfo /> },
  { path: Path.designerSequences(), element: <SequenceList /> },
  { path: Path.designerSequences(":sequence_name"), element: <SequenceEditor /> },
  { path: Path.regimens(), element: <Regimens /> },
  { path: Path.regimens("scheduler"), element: <Scheduler /> },
  { path: Path.regimens(":regimen_name"), element: <RegimenEditor /> },
  { path: Path.messages(), element: <Messages /> },
  { path: Path.help(), element: <Software /> },
  { path: Path.developer(), element: <Developer /> },
  { path: Path.designer("genesis"), element: <Genesis /> },
  { path: Path.designer("express"), element: <Express /> },
  { path: Path.designer("business"), element: <Meta /> },
  { path: Path.designer("education"), element: <Education /> },
  { path: Path.tours(), element: <Tours /> },
  { path: Path.support(), element: <Support /> },
  { path: Path.designer("jobs"), element: <Jobs /> },
  { path: Path.settings(), element: <Settings /> },
  { path: Path.tools(), element: <Tools /> },
  { path: Path.tools("add"), element: <AddTool /> },
  { path: Path.tools(":tool_id"), element: <ResourceEditor Editor={EditTool} /> },
  { path: Path.toolSlots("add"), element: <AddToolSlot /> },
  { path: Path.toolSlots(":tool_id"), element: <EditToolSlot /> },
  { path: Path.groups(), element: <GroupListPanel /> },
  { path: Path.groups(":group_id"),
    element: <ResourceEditor Editor={GroupDetail} /> },
  { path: Path.weeds(), element: <WeedsInventory /> },
  { path: Path.weeds("add"), element: <CreatePoints /> },
  { path: Path.weeds(":point_id"), element: <WeedsEdit /> },
  { path: Path.zones(), element: <ZonesInventory /> },
  { path: Path.zones("add"), element: <AddZone /> },
  { path: Path.zones(":zone_id"), element: <EditZone /> },
  { path: "*", element: <FourOhFour /> },
];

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
