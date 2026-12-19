import { waitFor } from "@testing-library/react";
import axios from "axios";
import { API } from "../../api";
import { Actions } from "../../constants";
import { fetchSyncData, SyncResponse } from "../actions";
import { TaggedResource } from "farmbot";
import { Session } from "../../session";

const bootstrap = {
  User: [{ id: 7 }], Device: { id: 4 }, FirmwareConfig: { id: 3 },
  FarmwareEnv: [], FarmwareInstallation: [], WebAppConfig: { id: 2 },
  SavedGarden: [], Curve: [],
};

describe("fetchSyncData", () => {
  beforeEach(() => {
    API.setBaseUrl("http://localhost");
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
    await fetchSyncData(jest.fn());
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("DATA SYNC ERROR!", "Error: offline");
    expect(Session.clear).toHaveBeenCalledTimes(1);
    expect(axios.get).not.toHaveBeenCalledWith(API.current.regimensPath);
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
      await waitFor(() =>
        expect(axios.get).toHaveBeenCalledWith(api.sequencesPath));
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

  it("fetches sync resources", async () => {
    jest.spyOn(axios, "get")
      .mockImplementation(url => Promise.resolve({
        data: url == API.current.bootstrapPath ? bootstrap : { id: 1 },
      }));
    const dispatch = jest.fn();

    await fetchSyncData(dispatch);

    expect(axios.get).toHaveBeenCalledTimes(21);
    expect(axios.get).toHaveBeenCalledWith("http://localhost/api/bootstrap");
    expect(dispatch.mock.calls[0][0].payload.body[0].body).toEqual({ id: 7 });
    expect(dispatch.mock.calls[1][0].payload.body[0].body).toEqual({ id: 4 });
    expect(dispatch.mock.calls[3][0].payload.body).toEqual([]);
    expect(axios.get).toHaveBeenCalledWith("http://localhost/api/tools/");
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
