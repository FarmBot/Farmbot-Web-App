let mockPost = Promise.resolve({ data: { id: 1 } });

import * as crud from "../crud";
import axios from "axios";
import { API } from "../index";
import { Actions } from "../../constants";
import { get } from "lodash";
import {
  buildResourceIndex, fakeDevice,
} from "../../__test_support__/resource_index_builder";
import { fakeState } from "../../__test_support__/fake_state";
import { mockDispatch } from "../../__test_support__/fake_dispatch";
import { warning } from "../../toast/toast";
import { resourceReducer } from "../../resources/reducer";
import { fakePeripheral, fakePlant, fakeWebAppConfig } from
  "../../__test_support__/fake_state/resources";
import { SpecialStatus } from "farmbot";
import * as dataConsistency from "../../connectivity/data_consistency";

describe("successful refresh()", () => {
  API.setBaseUrl("http://localhost:3000");

  beforeEach(() => {
    jest.clearAllMocks();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (axios as any).get = jest.fn(() => Promise.resolve({
      data: {
        "id": 6,
        "name": "New Device From Server",
        "timezone": "America/Chicago",
        "last_saw_api": "2017-08-30T20:42:35.854Z"
      }
    }));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (axios as any).post = jest.fn(() => mockPost);
  });

  // 1. Correct URL
  // 2. call to refreshOK
  // 3. Actually replaces resource.
  it("re-downloads an existing resource", async () => {
    const device = fakeDevice();

    const thunk = crud.refresh(device);
    if (typeof thunk !== "function") { return; }
    const dispatch = jest.fn();
    await thunk(dispatch);

    const { calls } = dispatch.mock;
    expect(calls.length).toBe(2);

    const first = calls[0][0];
    expect(first).toBeInstanceOf(Object);
    expect(get(first, "type", "TYPE WAS UNDEFINED"))
      .toEqual(Actions.REFRESH_RESOURCE_START);
    expect(get(first, "payload", "NO PAYLOAD!"))
      .toEqual(device.uuid);

    const second = calls[1][0];
    expect(second).toBeInstanceOf(Object);
    expect(get(second, "type", "TYPE WAS UNDEFINED"))
      .toEqual(Actions.REFRESH_RESOURCE_OK);
    expect(get(second, "payload.body.name", "DID NOT FIND ANYTHING"))
      .toEqual("New Device From Server");
  });
});

describe("initSave()", () => {
  it("initializes a point and dispatches its save", () => {
    const dispatch = jest.fn();
    const plant = fakePlant();
    plant.body.id = undefined;
    crud.initSave("Point", plant.body)(dispatch);
    expect(dispatch).toHaveBeenNthCalledWith(1, {
      type: Actions.INIT_RESOURCE,
      payload: expect.objectContaining({ kind: "Point", body: plant.body }),
    });
    expect(dispatch).toHaveBeenNthCalledWith(2, expect.any(Function));
  });
});

describe("initSaveGetId()", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPost = Promise.resolve({ data: { id: 1 } });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (axios as any).post = jest.fn(() => mockPost);
  });

  it("returns id", async () => {
    const action = crud.initSaveGetId("SavedGarden", {});
    if (typeof action !== "function") { return; }
    const dispatch = jest.fn();
    const result = await action(dispatch);
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.SAVE_RESOURCE_START,
      payload: expect.objectContaining({ kind: "SavedGarden" })
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.INIT_RESOURCE,
      payload: expect.objectContaining({ kind: "SavedGarden" })
    });
    await expect(result).toEqual(1);
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.SAVE_RESOURCE_OK,
      payload: expect.objectContaining({ kind: "SavedGarden" })
    });
  });

  it("catches errors", async () => {
    mockPost = Promise.reject("error");
    const action = crud.initSaveGetId("SavedGarden", {});
    if (typeof action !== "function") { return; }
    const dispatch = jest.fn();
    await action(dispatch).catch(() => { });
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions._RESOURCE_NO,
      payload: expect.objectContaining({ err: "error" })
    });
  });
});

describe("save with an immediate edit", () => {
  afterEach(() => jest.restoreAllMocks());

  const setup = (readOnly = false) => {
    const plant = fakePlant();
    plant.specialStatus = SpecialStatus.SAVED;
    const config = fakeWebAppConfig();
    config.body.user_interface_read_only_mode = readOnly;
    const state = fakeState();
    state.resources = buildResourceIndex([plant, config]);
    const getState = () => state;
    const dispatch = (action: Parameters<typeof resourceReducer>[1] | Function) => {
      if (typeof action == "function") { return action(dispatch, getState); }
      state.resources = resourceReducer(state.resources, action);
    };
    jest.spyOn(dataConsistency, "startTracking").mockImplementation(jest.fn());
    const put = jest.spyOn(axios, "put");
    const current = () => state.resources.index.references[plant.uuid];
    const save = (x: number) => crud.save(plant.uuid, { x })(dispatch, getState);
    return { plant, put, save, current };
  };

  it("submits the edited body and applies the server response", async () => {
    const { plant, put, save, current } = setup();
    put.mockResolvedValue({ data: { ...plant.body, x: 112 } });
    const result = save(111);
    expect(current()).toMatchObject({
      specialStatus: SpecialStatus.SAVING, body: { x: 111 },
    });
    expect(put).toHaveBeenCalledWith(expect.any(String),
      expect.objectContaining({ x: 111 }));
    await result;
    expect(current()).toMatchObject({
      specialStatus: SpecialStatus.SAVED, body: { x: 112 },
    });
  });

  it.each([true, false])("restores status on failure: %s", async changed => {
    const { plant, put, save, current } = setup();
    put.mockRejectedValue(new Error("Offline"));
    const value = plant.body.x + (changed ? 1 : 0);
    await expect(save(value)).rejects.toBeDefined();
    expect(current()).toMatchObject({
      specialStatus: changed ? SpecialStatus.DIRTY : SpecialStatus.SAVED,
      body: { x: value },
    });
  });

  it("blocks edits in read-only mode", async () => {
    const { put, save, current, plant } = setup(true);
    jest.clearAllMocks();
    await expect(save(333)).rejects.toContain("read-only");
    expect(put).not.toHaveBeenCalled();
    expect(current()).toEqual(plant);
    expect(warning).toHaveBeenCalledTimes(1);
    expect(warning)
      .toHaveBeenCalledWith("Refusing to modify data in read-only mode");
  });
});

describe("updateViaAjax()", () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([true, false])("applies save results to a live point: %s",
    async present => {
      jest.spyOn(dataConsistency, "startTracking").mockImplementation(jest.fn());
      const plant = fakePlant();
      const state = fakeState();
      state.resources = buildResourceIndex([plant]);
      const getState = () => state;
      const dispatch = jest.fn();
      jest.spyOn(axios, "put").mockResolvedValue({ data: plant.body });
      const saving = crud.save(plant.uuid)(
        mockDispatch(dispatch, getState), getState);
      if (!present) { state.resources = buildResourceIndex([]); }
      await saving;
      expect(dispatch).toHaveBeenCalledTimes(present ? 1 : 0);
    });

  it("creates a resource without an API id", async () => {
    const startTracking = jest.spyOn(dataConsistency, "startTracking")
      .mockImplementation(jest.fn());
    const peripheral = fakePeripheral();
    peripheral.body.id = undefined;
    const index = buildResourceIndex([peripheral]).index;
    const dispatch = jest.fn();
    const responseBody = { ...peripheral.body, id: 123 };
    const post = jest.spyOn(axios, "post")
      .mockResolvedValue({ data: responseBody });

    await crud.updateViaAjax({
      uuid: peripheral.uuid,
      statusBeforeError: SpecialStatus.DIRTY,
      dispatch,
      index,
    });

    expect(post).toHaveBeenCalledWith(
      API.current.peripheralsPath,
      peripheral.body,
    );
    expect(startTracking).toHaveBeenCalledWith(peripheral.uuid);
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.SAVE_RESOURCE_OK,
      payload: expect.objectContaining({ body: responseBody }),
    });
  });
});
