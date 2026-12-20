import React from "react";
import { panelLoaders } from "./panel_loaders";
import { Path } from "./internal_urls";
import { Navigate, RouteObject, useLocation } from "react-router";

const FarmEvents = React.lazy(panelLoaders.FarmEvents);
const AddFarmEvent = React.lazy(() => import("./farm_events/add_farm_event"));
const EditFarmEvent = React.lazy(() => import("./farm_events/edit_farm_event"));
const Plants = React.lazy(panelLoaders.Plants);
const LocationInfo = React.lazy(() => import("./farm_designer/location_info"));
const SavedGardens = React.lazy(() => import("./saved_gardens/saved_gardens"));
const SceneObjects = React.lazy(panelLoaders.SceneObjects);
const SceneObjectCatalog = React.lazy(() => import("./scene_objects/catalog"));
const AddSceneObject = React.lazy(() => import("./scene_objects/add"));
const EditSceneObject = React.lazy(() => import("./scene_objects/edit"));
const SelectPlants = React.lazy(() => import("./plants/select_plants"));
const Points = React.lazy(panelLoaders.Points);
const CreatePoints = React.lazy(() => import("./points/create_points"));
const EditPoint = React.lazy(() => import("./points/point_info"));
const Curves = React.lazy(panelLoaders.Curves);
const EditCurve = React.lazy(() => import("./curves/edit_curve"));
const CropCatalog = React.lazy(() => import("./plants/crop_catalog"));
const AddPlant = React.lazy(() => import("./plants/add_plant"));
const CropInfo = React.lazy(() => import("./plants/crop_info"));
const PlantInfo = React.lazy(() => import("./plants/plant_info"));
const AddGarden = React.lazy(() => import("./saved_gardens/garden_add"));
const EditGarden = React.lazy(() => import("./saved_gardens/garden_edit"));
const DesignerControls = React.lazy(() => import("./controls/controls"));
const SetupWizard = React.lazy(() => import("./wizard/index"));
const DesignerSensors = React.lazy(panelLoaders.Sensors);
const DesignerPhotos = React.lazy(panelLoaders.Photos);
const DesignerFarmwareList = React.lazy(panelLoaders.Farmware);
const DesignerFarmwareAdd = React.lazy(() => import("./farmware/panel/add"));
const DesignerFarmwareInfo = React.lazy(() => import("./farmware/panel/info"));
const DesignerSequenceList = React.lazy(panelLoaders.Sequences);
const DesignerSequenceEditor = React.lazy(panelLoaders.SequenceEditor);
const DesignerSequencePreview = React.lazy(() => import("./sequences/panel/preview"));
const DesignerRegimenList = React.lazy(panelLoaders.Regimens);
const DesignerRegimenScheduler = React.lazy(() => import("./regimens/bulk_scheduler/scheduler"));
const DesignerRegimenEditor = React.lazy(panelLoaders.RegimenEditor);
const MessagesPanel = React.lazy(panelLoaders.Messages);
const SoftwareDocsPanel = React.lazy(panelLoaders.Help);
const DeveloperDocsPanel = React.lazy(() => import("./help/documentation/developer"));
const GenesisDocsPanel = React.lazy(() => import("./help/documentation/genesis"));
const ExpressDocsPanel = React.lazy(() => import("./help/documentation/express"));
const MetaDocsPanel = React.lazy(() => import("./help/documentation/meta"));
const EducationDocsPanel = React.lazy(() => import("./help/documentation/education"));
const ToursPanel = React.lazy(() => import("./help/tours/panel"));
const SupportPanel = React.lazy(() => import("./help/support"));
const JobsPanel = React.lazy(() => import("./devices/jobs"));
const DesignerSettings = React.lazy(panelLoaders.Settings);
const Tools = React.lazy(panelLoaders.Tools);
const AddTool = React.lazy(() => import("./tools/add_tool"));
const EditTool = React.lazy(() => import("./tools/edit_tool"));
const AddToolSlot = React.lazy(() => import("./tools/add_tool_slot"));
const EditToolSlot = React.lazy(() => import("./tools/edit_tool_slot"));
const GroupListPanel = React.lazy(() => import("./point_groups/group_list_panel"));
const GroupDetail = React.lazy(() => import("./point_groups/group_detail"));
const Weeds = React.lazy(panelLoaders.Weeds);
const EditWeed = React.lazy(() => import("./weeds/weeds_edit"));
const Zones = React.lazy(() => import("./zones/zones_inventory"));
const AddZone = React.lazy(() => import("./zones/add_zone"));
const EditZone = React.lazy(() => import("./zones/edit_zone"));
const Logs = React.lazy(() => import("./logs"));
const Sequences = React.lazy(() => import("./sequences/sequences"));
const FarmDesigner = React.lazy(() => import("./farm_designer"));
const FourOhFour = React.lazy(() => import("./404"));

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
  { path: Path.points(), element: <Points /> },
  { path: Path.points("add"), element: <CreatePoints /> },
  { path: Path.points(":point_id"), element: <EditPoint /> },
  { path: Path.curves(), element: <Curves /> },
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
  { path: Path.savedGardens("add"), element: <AddGarden /> },
  { path: Path.savedGardens(":saved_garden_id"), element: <EditGarden /> },
  { path: Path.controls(), element: <DesignerControls /> },
  { path: Path.setup(), element: <SetupWizard /> },
  { path: Path.designer("sensors"), element: <DesignerSensors /> },
  { path: Path.photos(), element: <DesignerPhotos /> },
  { path: Path.farmware(), element: <DesignerFarmwareList /> },
  { path: Path.farmware("add"), element: <DesignerFarmwareAdd /> },
  { path: Path.farmware(":farmware_name"), element: <DesignerFarmwareInfo /> },
  { path: Path.designerSequences(), element: <DesignerSequenceList /> },
  { path: Path.designerSequences(":sequence_name"),
    element: <DesignerSequenceEditor /> },
  { path: Path.regimens(), element: <DesignerRegimenList /> },
  { path: Path.regimens("scheduler"), element: <DesignerRegimenScheduler /> },
  { path: Path.regimens(":regimen_name"), element: <DesignerRegimenEditor /> },
  { path: Path.messages(), element: <MessagesPanel /> },
  { path: Path.help(), element: <SoftwareDocsPanel /> },
  { path: Path.developer(), element: <DeveloperDocsPanel /> },
  { path: Path.designer("genesis"), element: <GenesisDocsPanel /> },
  { path: Path.designer("express"), element: <ExpressDocsPanel /> },
  { path: Path.designer("business"), element: <MetaDocsPanel /> },
  { path: Path.designer("education"), element: <EducationDocsPanel /> },
  { path: Path.tours(), element: <ToursPanel /> },
  { path: Path.support(), element: <SupportPanel /> },
  { path: Path.designer("jobs"), element: <JobsPanel /> },
  { path: Path.settings(), element: <DesignerSettings /> },
  { path: Path.tools(), element: <Tools /> },
  { path: Path.tools("add"), element: <AddTool /> },
  { path: Path.tools(":tool_id"), element: <ResourceEditor Editor={EditTool} /> },
  { path: Path.toolSlots("add"), element: <AddToolSlot /> },
  { path: Path.toolSlots(":tool_id"), element: <EditToolSlot /> },
  { path: Path.groups(), element: <GroupListPanel /> },
  { path: Path.groups(":group_id"), element: <ResourceEditor Editor={GroupDetail} /> },
  { path: Path.weeds(), element: <Weeds /> },
  { path: Path.weeds("add"), element: <CreatePoints /> },
  { path: Path.weeds(":point_id"), element: <EditWeed /> },
  { path: Path.zones(), element: <Zones /> },
  { path: Path.zones("add"), element: <AddZone /> },
  { path: Path.zones(":zone_id"), element: <EditZone /> },
  { path: "*", element: <FourOhFour /> },
];

export const ROUTE_DATA: RouteObject[] = [
  { path: Path.app("controls"), element: <Navigate to={Path.controls()} /> },
  { path: Path.app("messages"), element: <Navigate to={Path.messages()} /> },
  { path: Path.logs(), element: <Logs /> },
  { path: Path.sequencePage(":sequence_name"), element: <Sequences /> },
  { path: Path.sequencePage(), element: <Sequences /> },
  {
    path: Path.sequenceVersion(), element: <FarmDesigner />,
    children: [{ path: "", element: <DesignerSequencePreview /> }],
  },
  {
    path: Path.sequenceVersion(":sequence_version_id"), element: <FarmDesigner />,
    children: [{ path: "", element: <DesignerSequencePreview /> }],
  },
  {
    path: Path.designer(), element: <FarmDesigner />,
    children: CHILD_ROUTES,
  },
  { path: "*", element: <FourOhFour /> },
];
