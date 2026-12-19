import axios from "axios";
import { API } from "../api";
import { Actions } from "../constants";
import { TaggedResource as TR, SpecialStatus } from "farmbot";
import { Session } from "../session";
import { arrayWrap, generateUuid } from "../resources/util";

export interface SyncBodyContents<T extends TR> {
  kind: T["kind"];
  body: T[];
}
export interface SyncResponse<T extends TR> {
  type: Actions.RESOURCE_READY;
  payload: SyncBodyContents<T>
}

export const resourceReady =
  <T extends TR>(kind: T["kind"], body: T | T[]): SyncResponse<T> => {
    return {
      type: Actions.RESOURCE_READY,
      payload: { kind, body: arrayWrap(body) }
    };
  };

export const newTaggedResource = <T extends TR>(kind: T["kind"],
  bodies: T["body"] | T["body"][],
  specialStatus = SpecialStatus.SAVED): T[] => {
  const arr = arrayWrap(bodies);
  return arr.map((body: T["body"]): T => {
    return {
      kind,
      body,
      uuid: generateUuid(body?.id, kind),
      specialStatus,
    } as T;
  });
};

const initialKinds = [
  "User", "Device", "FirmwareConfig", "FarmwareEnv", "FarmwareInstallation",
  "WebAppConfig", "SavedGarden", "Curve",
] as const;

type Bootstrap = Record<typeof initialKinds[number], TR["body"] | TR["body"][]>;

export async function fetchSyncData(dispatch: Function) {
  // Overlap downloads, but index each resource after its dependencies.
  const get = async <T extends TR>(
    kind: T["kind"], url: string, ready?: Promise<unknown>,
  ) => {
    const [{ data }] = await Promise.all([
      axios.get<T["body"] | T["body"][]>(url), ready,
    ]);
    dispatch(resourceReady(kind, newTaggedResource(kind, data)));
  };

  try {
    const { data } = await axios.get<Bootstrap>(API.current.bootstrapPath);
    initialKinds.forEach(kind =>
      dispatch(resourceReady(kind, newTaggedResource(kind, data[kind]))));

    const sequenceDependencies = Promise.all([
      get("PlantTemplate", API.current.plantTemplatePath),
      get("Peripheral", API.current.peripheralsPath),
      get("Point", API.current.allPointsPath),
      get("Sensor", API.current.sensorPath),
      get("Tool", API.current.toolsPath),
      get("Alert", API.current.alertPath),
      get("Folder", API.current.foldersPath),
    ]);
    await Promise.all([
      get("SensorReading", API.current.sensorReadingPath, sequenceDependencies),
      get("Sequence", API.current.sequencesPath, sequenceDependencies),
      get("PointGroup", API.current.pointGroupsPath, sequenceDependencies),
    ]);

    const eventDependencies = Promise.all([
      get("FbosConfig", API.current.fbosConfigPath),
      get("Regimen", API.current.regimensPath),
      get("PinBinding", API.current.pinBindingPath),
    ]);
    await Promise.all([
      get("FarmEvent", API.current.farmEventsPath, eventDependencies),
      get("Image", API.current.imagesPath, eventDependencies),
      get("Log", API.current.filteredLogsPath, eventDependencies),
      get("WebcamFeed", API.current.webcamFeedPath, eventDependencies),
      get("WizardStepResult", API.current.wizardStepResultsPath, eventDependencies),
      get("Telemetry", API.current.telemetryPath, eventDependencies),
      get("SceneObject", API.current.sceneObjectsPath, eventDependencies),
    ]);
  } catch (error) {
    console.error("DATA SYNC ERROR!", String(error));
    Session.clear();
  }
}
