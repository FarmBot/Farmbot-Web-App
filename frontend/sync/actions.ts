import axios from "axios";
import { API } from "../api";
import { Actions } from "../constants";
import { TaggedResource as TR, SpecialStatus } from "farmbot";
import { Session } from "../session";
import { arrayWrap, generateUuid } from "../resources/util";
import { MachineResources, restoreDemoMachine } from "../demo/machine_state";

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

type ResourceData = TR["body"] | TR["body"][];
type Bootstrap = MachineResources &
  Record<typeof initialKinds[number], ResourceData> &
  Partial<Record<TR["kind"], ResourceData>>;

export async function fetchSyncData(dispatch: Function) {
  try {
    const { data } = await axios.get<Bootstrap>(API.current.bootstrapPath);
    const position = restoreDemoMachine(data);
    if (position) {
      dispatch({ type: Actions.DEMO_SET_POSITION, payload: position });
    }
    initialKinds.forEach(kind =>
      dispatch(resourceReady(kind, newTaggedResource(kind, data[kind]))));

    // Reuse bundled collections while preserving dependency order.
    const get = async (
      kind: TR["kind"], url: string, ready?: Promise<unknown>,
    ) => {
      const [body] = await Promise.all([
        data[kind] ?? axios.get<ResourceData>(url).then(res => res.data), ready,
      ]);
      dispatch(resourceReady(kind, newTaggedResource(kind, body)));
    };

    const sequenceDependencies = Promise.all([
      get("PlantTemplate", API.current.plantTemplatePath),
      get("Peripheral", API.current.peripheralsPath),
      get("Point", API.current.allPointsPath),
      get("Sensor", API.current.sensorPath),
      get("Tool", API.current.toolsPath),
      get("Alert", API.current.alertPath),
      get("Folder", API.current.foldersPath),
    ]);
    const sequences = Promise.all([
      get("SensorReading", API.current.sensorReadingPath, sequenceDependencies),
      get("Sequence", API.current.sequencesPath, sequenceDependencies),
      get("PointGroup", API.current.pointGroupsPath, sequenceDependencies),
    ]);

    const events = sequences.then(() => {
      const eventDependencies = Promise.all([
        get("FbosConfig", API.current.fbosConfigPath),
        get("Regimen", API.current.regimensPath),
        get("PinBinding", API.current.pinBindingPath),
      ]);
      return get("FarmEvent", API.current.farmEventsPath, eventDependencies);
    });
    await Promise.all([
      events,
      get("Image", API.current.imagesPath),
      get("Log", API.current.filteredLogsPath),
      get("WebcamFeed", API.current.webcamFeedPath),
      get("WizardStepResult", API.current.wizardStepResultsPath),
      get("Telemetry", API.current.telemetryPath),
      get("SceneObject", API.current.sceneObjectsPath),
    ]);
  } catch (error) {
    console.error("DATA SYNC ERROR!", String(error));
    Session.clear();
  }
}
