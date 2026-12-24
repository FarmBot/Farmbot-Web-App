// Keep the route template as the stable key across disposable demo accounts.
// Wait for the destination's own content, not just a URL or generic panel.
const panels = {
  plants: "plant-inventory",
  "plants/:plant_id": "plant-info",
  "plants/select": "plant-selection",
  "plants/crop_search": "crop-catalog",
  "plants/crop_search/:crop": "crop-info",
  "plants/crop_search/:crop/add": "add-plant",
  location: "location-info",
  points: "point-inventory",
  "points/add": "point-creation",
  "points/:point_id": "point-info",
  weeds: "weeds-inventory",
  "weeds/add": "point-creation",
  "weeds/:point_id": "weed-info",
  groups: "groups",
  "groups/:group_id": "group-detail",
  zones: "zones-inventory",
  "zones/add": "add-zone",
  "zones/:zone_id": "zone-info",
  curves: "curves-inventory",
  "curves/:curve_id": "curve-info",
  tools: "tools",
  "tools/add": "add-tool",
  "tools/:tool_id": "edit-tool",
  "tool-slots/add": "add-tool-slot",
  "tool-slots/:tool_id": "edit-tool-slot",
  scene_objects: "scene-objects-inventory",
  "scene_objects/catalog": "scene-object-catalog",
  "scene_objects/add": "add-scene-object",
  "scene_objects/:scene_object_id": "edit-scene-object",
  controls: "controls",
  setup: "setup",
  sensors: "sensors",
  photos: "photos",
  sequences: "designer-sequence-list",
  "sequences/:sequence_name": "designer-sequence-editor",
  events: "farm-event",
  "events/add": "add-farm-event",
  "events/:farm_event_id": "edit-farm-event",
  regimens: "designer-regimen-list",
  "regimens/scheduler": "designer-regimen-scheduler",
  "regimens/:regimen_name": "designer-regimen-editor",
  "plants/gardens": "saved-garden",
  gardens: "saved-garden",
  "gardens/add": "saved-garden",
  "gardens/:saved_garden_id": "saved-garden-edit",
  "gardens/templates": "plant-inventory",
  "gardens/templates/:plant_template_id": "plant-info",
  farmware: "designer-farmware-list",
  "farmware/add": "farmware-add",
  "farmware/:farmware_name": "designer-farmware-info",
  messages: "messages",
  jobs: "jobs",
  settings: "settings",
  tours: "tours",
  support: "support",
  help: "documentation",
  developer: "documentation",
  genesis: "documentation",
  express: "documentation",
  business: "documentation",
  education: "documentation",
};

// Runs in Chrome. Keep resource bodies and session data out of the report.
function resources() {
  const index = window.store.getState().resources.index;
  const list = kind => Object.keys(index.byKind[kind])
    .map(id => index.references[id].body);
  const points = list("Point");
  const point = type => points.find(p => p.pointer_type === type)?.id;
  const slug = name => name && encodeURIComponent(name.replaceAll(" ", "_"));
  const sequence = list("Sequence").find(s => /^water all$/i.test(s.name));
  return {
    ids: {
      plant_id: point("Plant"), weed_id: point("Weed"),
      point_id: point("GenericPointer"), slot_id: point("ToolSlot"),
      group_id: list("PointGroup")[0]?.id, zone_id: list("PointGroup")[0]?.id,
      farm_event_id: list("FarmEvent")[0]?.id, tool_id: list("Tool")[0]?.id,
      curve_id: list("Curve")[0]?.id, crop: "spinach",
      scene_object_id: list("SceneObject")[0]?.id,
      saved_garden_id: list("SavedGarden")[0]?.id,
      plant_template_id: list("PlantTemplate")[0]?.id,
      regimen_name: slug(list("Regimen")[0]?.name),
      sequence_name: slug(sequence?.name),
      farmware_name: slug(list("FarmwareInstallation")[0]?.package),
    },
    sizes: {
      plants: points.filter(p => p.pointer_type === "Plant").length,
      weeds: points.filter(p => p.pointer_type === "Weed").length,
      points: points.filter(p => p.pointer_type === "GenericPointer").length,
      photos: list("Image").length, readings: list("SensorReading").length,
      regimen: list("Regimen")[0]?.regimen_items.length,
    },
  };
}

function routes(ids) {
  const entries = Object.entries(panels).map(([key, name]) => {
    if (key === "controls") {
      return { key, url: "/app/designer/controls", selector: ".controls-popover-portal .bp6-popover-content", redirect: true };
    }
    const route = key.replace(/:(\w+)/g, (_, field) =>
      ids[key.startsWith("tool-slots/") ? "slot_id" :
        key.startsWith("weeds/") ? "weed_id" : field] ?? ":missing");
    const query = key === "location" ? "?x=500&y=200" : "";
    return {
      key, shell: name === "documentation",
      content: key === "regimens/:regimen_name" ? ".regimen-editor-content" :
        key === "sequences/:sequence_name" ? ".sequence-editor-content" : undefined,
      url: route.includes(":missing") ? null : "/app/designer/" + route + query,
      selector: ".farm-designer-panels .panel-container." + name + "-panel",
    };
  });
  return entries.concat([
    { key: "@layers", persistent: true, url: "/app/designer/plants", selector: ".garden-map-legend" },
    { key: "@navigation", persistent: true, url: "/app/designer/plants", selector: ".nav-group" },
    { key: "/shared/sequence", url: null },
    { key: "/shared/sequence/:sequence_version_id", url: null },
    { key: "/logs", url: "/app/logs", selector: ".jobs-panel-portal .bp6-popover-content", redirect: true },
    { key: "/sequences", url: "/app/sequences", selector: ".sequence-page" },
    { key: "/sequences/:sequence_name", selector: ".sequence-page",
      content: ".sequence-editor-panel.open .sequence-editor-content",
      url: ids.sequence_name ? "/app/sequences/" + ids.sequence_name : null },
  ]);
}

module.exports = { panels, resources, routes };
