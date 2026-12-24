import { waitFor } from "@testing-library/react";
import axios from "axios";
import { API } from "../../api";
import { Actions } from "../../constants";
import { fetchSyncData, SyncResponse } from "../actions";
import { TaggedResource } from "farmbot";
import { Session } from "../../session";
import { saveDemoMachine } from "../../demo/machine_state";
import { fakeDevice } from "../../__test_support__/resource_index_builder";

const bootstrap = {
  User: [{ id: 7 }], Device: { id: 4 }, FirmwareConfig: { id: 3 },
  FarmwareEnv: [], FarmwareInstallation: [], WebAppConfig: { id: 2 },
  SavedGarden: [], Curve: [],
};

describe("fetchSyncData", () => {
  beforeEach(() => {
    API.setBaseUrl("http://localhost");
  });

  it("loads the demo position and mounted tool before the garden is ready",
    async () => {
      const position = { x: 0, y: 147.5, z: -125 };
      const device = fakeDevice().body;
      localStorage.setItem("session", "{}");
      saveDemoMachine({ ...device, mounted_tool_id: 42 }, position);
      const data = {
        ...bootstrap, Device: device, Tool: [{ id: 42 }],
        User: [{ id: 7, email: "demo@farmbot.guest" }],
      };
      jest.spyOn(axios, "get").mockImplementation(url =>
        Promise.resolve({ data: url == API.current.bootstrapPath ? data : [] }));
      const dispatch = jest.fn();
      await fetchSyncData(dispatch);
      expect(dispatch).toHaveBeenCalledWith({
        type: Actions.DEMO_SET_POSITION, payload: position,
      });
      expect(dispatch).toHaveBeenCalledWith({
        type: Actions.RESOURCE_READY,
        payload: {
          kind: "Device", body: [expect.objectContaining({
            body: expect.objectContaining({ mounted_tool_id: 42 }),
          })],
        },
      });
    });

  it("clears the session and reports a failed download", async () => {
    const error = new Error("offline");
    const log = jest.spyOn(console, "error").mockImplementation(() => {});
    jest.spyOn(Session, "clear")
      .mockImplementation((() => undefined) as typeof Session.clear);
    jest.spyOn(axios, "get").mockImplementation(url =>
      url == API.current.toolsPath
        ? Promise.reject(error)
        : Promise.resolve({
          data: url == API.current.bootstrapPath ? bootstrap : [],
        }));
    const loaded: string[] = [];
    await fetchSyncData((action: SyncResponse<TaggedResource>) =>
      loaded.push(action.payload.kind));
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("DATA SYNC ERROR!", "Error: offline");
    expect(Session.clear).toHaveBeenCalledTimes(1);
    expect(loaded).not.toContain("Sequence");
    expect(axios.get).not.toHaveBeenCalledWith(API.current.regimensPath);
    expect(loaded).not.toContain("FarmEvent");
  });

  it("downloads related resources together and indexes dependencies first",
    async () => {
      let finishTools: () => void;
      let finishRegimens: () => void;
      const tools = new Promise<void>(resolve => { finishTools = resolve; });
      const regimens = new Promise<void>(resolve => { finishRegimens = resolve; });
      const api = API.current;
      jest.spyOn(axios, "get").mockImplementation(async url => {
        if (url == api.toolsPath) { await tools; }
        if (url == api.regimensPath) { await regimens; }
        return { data: url == api.bootstrapPath ? bootstrap : [] };
      });

      const loaded: string[] = [];
      const sync = fetchSyncData((action: SyncResponse<TaggedResource>) =>
        loaded.push(action.payload.kind));
      await waitFor(() => expect(loaded).toContain("Log"));
      expect(loaded).toContain("WebcamFeed");
      expect(axios.get).not.toHaveBeenCalledWith(api.pinBindingPath);
      expect(axios.get).toHaveBeenCalledWith(api.sequencesPath);
      expect(loaded).not.toContain("Sequence");
      finishTools!();
      await waitFor(() =>
        expect(axios.get).toHaveBeenCalledWith(api.farmEventsPath));
      expect(loaded).toContain("Sequence");
      expect(loaded).not.toContain("FarmEvent");
      finishRegimens!();
      await sync;
      expect(loaded).toContain("FarmEvent");
    });

  it("uses bundled collections and downloads missing resources", async () => {
    const bundled = {
      ...bootstrap,
      Peripheral: [], Sensor: [], Tool: [{ id: 42 }], Alert: [], Folder: [],
      WebcamFeed: [], WizardStepResult: [],
    };
    jest.spyOn(axios, "get")
      .mockImplementation(url => Promise.resolve({
        data: url == API.current.bootstrapPath ? bundled : { id: 1 },
      }));
    const dispatch = jest.fn();

    await fetchSyncData(dispatch);

    expect(axios.get).toHaveBeenCalledTimes(14);
    expect(axios.get).toHaveBeenCalledWith("http://localhost/api/bootstrap");
    expect(dispatch.mock.calls[0][0].payload.body[0].body).toEqual({ id: 7 });
    expect(dispatch.mock.calls[1][0].payload.body[0].body).toEqual({ id: 4 });
    expect(dispatch.mock.calls[3][0].payload.body).toEqual([]);
    expect(axios.get).not.toHaveBeenCalledWith(API.current.toolsPath);
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.RESOURCE_READY,
      payload: {
        kind: "Tool", body: [expect.objectContaining({ body: { id: 42 } })],
      },
    });
    expect(axios.get).toHaveBeenCalledWith("http://localhost/api/logs/search");
    expect(axios.get)
      .toHaveBeenCalledWith("http://localhost/api/telemetries/");
    expect(dispatch).toHaveBeenCalledTimes(28);
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: Actions.RESOURCE_READY,
      payload: expect.objectContaining({ kind: "User" }),
    }));
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: Actions.RESOURCE_READY,
      payload: expect.objectContaining({ kind: "Telemetry" }),
    }));
  });
});
