import axios from "axios";
import { waitFor } from "@testing-library/react";
import { SpecialStatus } from "farmbot";
import { fakeDesignerState } from "../../../__test_support__/fake_designer_state";
import { fakeState } from "../../../__test_support__/fake_state";
import {
  fakePlant, fakeWebAppConfig,
} from "../../../__test_support__/fake_state/resources";
import {
  buildResourceIndex,
} from "../../../__test_support__/resource_index_builder";
import { API } from "../../../api/api";
import { handleInbound } from "../../../connectivity/auto_sync_handle_inbound";
import * as tracking from "../../../connectivity/data_consistency";
import { Actions } from "../../../constants";
import { ReduxAction } from "../../../redux/interfaces";
import { getWebAppConfig } from "../../../resources/getters";
import { resourceReducer } from "../../../resources/reducer";
import {
  selectAllPlantPointers, selectAllPlantTemplates,
} from "../../../resources/selectors";
import * as toast from "../../../toast/toast";
import { createGrid, gridError } from "../create_grid";
import { PlantGridInitOption } from "../interfaces";

const setup = (count = 3) => {
  API.setBaseUrl("");
  const state = fakeState();
  state.resources = buildResourceIndex([fakeWebAppConfig()]);
  const index = () => state.resources.index;
  const plants = () => selectAllPlantPointers(index());
  const lock = () => {
    const config = getWebAppConfig(index());
    if (config) { config.body.user_interface_read_only_mode = true; }
  };
  const dispatch = jest.fn((action: ReduxAction<unknown>) => {
    state.resources = resourceReducer(state.resources, action);
  });
  const options: PlantGridInitOption = {
    gridId: "grid", openfarm_slug: "carrot", itemName: "Carrot",
    offsetPacking: false,
    grid: {
      startX: 0, startY: 0, spacingH: 100, spacingV: 100,
      numPlantsH: count, numPlantsV: 1,
    },
  };
  const getState = () => state;
  const save = () => createGrid(options, "plants")(dispatch, getState);
  let id = 0;
  const post = jest.spyOn(axios, "post").mockImplementation((_url, body) =>
    Promise.resolve({ data: Array.isArray(body)
      ? body.map(row => ({ ...row.body, id: ++id }))
      : { ...body as object, id: ++id } }));
  jest.spyOn(tracking, "startTracking").mockImplementation(jest.fn());
  jest.spyOn(tracking, "stopTracking").mockImplementation(jest.fn());
  return { dispatch, getState, options, index, plants, lock, save, post };
};

describe("createGrid()", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    expect(tracking.pendingGridSaves.size).toEqual(0);
  });

  it("adds confirmed plants to the index together", async () => {
    const { save, post, index, plants, dispatch } = setup(192);
    await save();
    expect(index().savingGrids?.grid).toHaveLength(192);
    expect(index().savingGrids?.grid[0].specialStatus).toBe(SpecialStatus.SAVING);
    expect(plants()).toHaveLength(0);
    await waitFor(() => expect(plants()).toHaveLength(192));
    expect(post.mock.calls.map(([url]) => url)).toEqual([
      API.current.pointsPath, API.current.pointsPath + "batch",
      API.current.pointsPath + "batch",
    ]);
    expect(post.mock.calls[1][1]).toHaveLength(100);
    expect(post.mock.calls[2][1]).toHaveLength(91);
    expect(dispatch.mock.calls.map(([a]) => a.type)).toEqual([
      Actions.GRID_SAVE_START, Actions.GRID_SAVE_COMPLETE,
    ]);
    expect(index().savingGrids?.grid).toBeUndefined();
    expect(plants().every(p => p.body.id && !p.specialStatus)).toBeTruthy();
    expect(new Set(plants().map(p => p.body.id)).size).toEqual(192);
  });

  it("finishes a second grid while a first grid write is pending", async () => {
    const { save, options, post, index, plants } = setup(2);
    let release: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    post.mockResolvedValueOnce({ data: fakePlant().body })
      .mockImplementationOnce(async () => {
        await waiting;
        return { data: fakePlant().body };
      });
    await save();
    options.gridId = "second";
    await save();
    await waitFor(() => expect(plants()).toHaveLength(2));
    expect(plants().every(p => p.body.meta.gridId == "second")).toBeTruthy();
    expect(Object.keys(index().savingGrids || {})).toEqual(["grid"]);
    release!();
    await waitFor(() => expect(plants()).toHaveLength(4));
    expect(index().savingGrids).toEqual({});
  });

  it("saves a single template directly to its garden", async () => {
    const { save, options, index, dispatch } = setup(1);
    options.designer = { ...fakeDesignerState(), openedSavedGarden: 42 };
    await save();
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(selectAllPlantTemplates(index())[0].body).toMatchObject({
      saved_garden_id: 42, openfarm_slug: "carrot", id: 1,
    });
    expect(tracking.startTracking).not.toHaveBeenCalled();
  });

  it("stops on the first rejection and exposes the server's reason", async () => {
    const { save, post, dispatch } = setup();
    const failure = { response: { data: { point_limit: "Garden full" } } };
    post.mockRejectedValueOnce(failure);
    await expect(save()).rejects.toBe(failure);
    expect(gridError(failure)).toContain("Garden full");
    expect(post).toHaveBeenCalledTimes(1);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("reports partial success and stops queuing at the point limit", async () => {
    const { save, post, plants } = setup(102);
    const error = jest.spyOn(toast, "error");
    post.mockResolvedValueOnce({ data: fakePlant().body })
      .mockResolvedValueOnce({ data: [
        { error: { point_limit: "Full" } },
        ...Array(99).fill({ error: { x: "Invalid" } }),
      ] });
    await save();
    await waitFor(() => expect(error).toHaveBeenCalledWith(
      expect.stringContaining("Saved 1 of 102 plants.")));
    expect(post).toHaveBeenCalledTimes(2);
    expect(plants()).toHaveLength(1);
  });

  it("continues past a validation error and stops on server failure", async () => {
    const { save, post, plants } = setup(240);
    post.mockResolvedValueOnce({ data: fakePlant().body })
      .mockRejectedValueOnce({ response: { status: 422, data: { x: "Invalid" } } })
      .mockRejectedValue({ response: { status: 500 } });
    await save();
    await waitFor(() => expect(plants()).toHaveLength(1));
    expect(post).toHaveBeenCalledTimes(3);
  });

  it("tracks accepted points and reports a rejected row", async () => {
    const { save, post, plants } = setup();
    const error = jest.spyOn(toast, "error");
    post.mockResolvedValueOnce({ data: { ...fakePlant().body, id: 4 } })
      .mockResolvedValueOnce({ data: [
        { error: { point_limit: "Garden full" } }, { ...fakePlant().body, id: 6 },
      ] });
    await save();
    await waitFor(() => expect(plants()).toHaveLength(2));
    expect(error).toHaveBeenCalledWith(expect.stringContaining("Garden full"));
    const rows = post.mock.calls[1][1] as { label: string }[];
    expect(tracking.stopTracking).toHaveBeenCalledWith(rows[0].label);
    expect(tracking.stopTracking).not.toHaveBeenCalledWith(rows[1].label);
  });

  it("keeps successful plants when one response lacks an ID", async () => {
    const { save, post, plants } = setup();
    post.mockResolvedValueOnce({ data: { ...fakePlant().body, id: 70 } })
      .mockResolvedValueOnce({ data: [{}, { ...fakePlant().body, id: 72 }] });
    await save();
    await waitFor(() => expect(plants()).toHaveLength(2));
    expect(plants().map(p => p.body.id)).toEqual([70, 72]);
    const rows = post.mock.calls[1][1] as { label: string }[];
    expect(tracking.stopTracking).toHaveBeenCalledWith(rows[0].label);
    expect(tracking.stopTracking).not.toHaveBeenCalledWith(rows[1].label);
  });

  it("respects read-only mode before starting and between writes", async () => {
    const { save, lock, post, plants } = setup(150);
    post.mockResolvedValueOnce({ data: fakePlant().body })
      .mockImplementationOnce(() => {
        lock();
        return Promise.resolve({ data: [{ ...fakePlant().body, id: 95 },
          ...Array(99).fill({ error: { x: "invalid" } })] });
      });
    await save();
    await waitFor(() => expect(plants()).toHaveLength(2));
    await expect(save()).rejects.toThrow("read-only");
    expect(gridError(new Error("Application is in read-only mode.")))
      .toContain("read-only");
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("finishes without a busy toast if locked during the first save", async () => {
    const { save, lock, plants } = setup();
    const busy = jest.spyOn(toast, "busy");
    const saving = save();
    lock();
    await saving;
    expect(plants()).toHaveLength(1);
    expect(busy).not.toHaveBeenCalled();
  });

  it("accepts unrelated live additions and keeps existing server IDs", async () => {
    const { save, post, plants, dispatch, getState } = setup(2);
    const body = { ...fakePlant().body, id: 13 };
    post.mockImplementationOnce(() => {
      handleInbound(dispatch, getState, { status: "DELETE", kind: "Log", id: 13 });
      handleInbound(dispatch, getState, {
        status: "UPDATE", kind: "Point", id: 13, sessionId: "other", body,
      });
      return Promise.resolve({ data: body });
    });
    await save();
    expect(plants()[0].body).toEqual(body);
    await waitFor(() => expect(plants()).toHaveLength(2));
    expect(plants().filter(plant => plant.body.id == 13)).toHaveLength(1);
  });

  it("honors live edits, deletions, and an echo with a lost response", async () => {
    const { save, post, plants, dispatch, getState } = setup();
    const body = { ...fakePlant().body, id: 52 };
    const label = (i: number) =>
      post.mock.calls[i][2]?.headers?.["X-Farmbot-Rpc-Id"] as string;
    const echo = (id: number, sessionId: string, x: number) =>
      handleInbound(dispatch, getState, {
        status: "UPDATE", kind: "Point", id, sessionId, body: { ...body, id, x },
      });
    post.mockResolvedValueOnce({ data: body })
      .mockImplementationOnce((_url, batch) => {
        echo(52, "other", 350);
        echo(52, label(0), 0);
        const rows = batch as { label: string }[];
        echo(53, rows[0].label, 100);
        echo(54, rows[1].label, 200);
        handleInbound(dispatch, getState, {
          status: "DELETE", kind: "Point", id: 53,
        });
        return Promise.reject(new Error("Disconnected"));
      });
    await save();
    await waitFor(() => expect(plants()).toHaveLength(2));
    expect(plants().map(p => p.body.id)).toEqual([52, 54]);
    expect(plants()[0].body.x).toEqual(350);
  });
});
