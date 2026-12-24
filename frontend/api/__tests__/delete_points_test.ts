import axios from "axios";
import { SpecialStatus, TaggedResource } from "farmbot";
import { range } from "lodash";
import { API } from "../api";
import * as crud from "../crud";
import {
  deletePoints, deletePointsByIds, deleteSelectedPoints,
} from "../delete_points";
import { Actions } from "../../constants";
import { handleInbound } from "../../connectivity/auto_sync_handle_inbound";
import * as sync from "../../connectivity/data_consistency";
import { busy, error, removeToast, success, warning } from "../../toast/toast";
import { fakeState } from "../../__test_support__/fake_state";
import {
  fakePlant, fakePlantTemplate, fakePoint, fakeWebAppConfig, fakeWeed,
} from "../../__test_support__/fake_state/resources";
import { buildResourceIndex } from "../../__test_support__/resource_index_builder";

const url = "http://localhost/api/points/";
const setup = (records: TaggedResource[], readOnly = false) => {
  const state = fakeState();
  const config = fakeWebAppConfig();
  config.body.user_interface_read_only_mode = readOnly;
  state.resources = buildResourceIndex([config, ...records]);
  const dispatch = jest.fn().mockResolvedValue(undefined);
  const request = jest.spyOn(axios, "delete").mockResolvedValue({});
  return { dispatch, request, getState: () => state };
};

describe("bulk point deletion", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    API.setBaseUrl("");
    jest.spyOn(sync, "startTracking").mockImplementation(jest.fn());
    jest.spyOn(sync, "stopTracking").mockImplementation(jest.fn());
  });

  afterEach(() => {
    jest.restoreAllMocks();
    expect(sync.pendingPointDeletes.size).toEqual(0);
  });

  it("hides matching points and confirms all ids returned by a search", async () => {
    const plant = fakePlant();
    plant.body.id = 1;
    const { request, dispatch, getState } = setup([plant]);
    const post = jest.spyOn(axios, "post")
      .mockResolvedValue({ data: [{ id: 1 }, { id: 2 }] });
    const progress = jest.fn();
    await deletePoints("plants", { pointer_type: "Plant" }, progress)(
      dispatch, getState);
    expect(post).toHaveBeenCalledWith(url + "search", { pointer_type: "Plant" });
    expect(request).toHaveBeenCalledWith(url + "1,2", expect.anything());
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenNthCalledWith(1, {
      type: Actions.DELETE_POINT_START, payload: [plant.uuid],
    });
    expect(dispatch).toHaveBeenNthCalledWith(2, {
      type: Actions.DELETE_POINT_OK,
      payload: { pending: [plant.uuid], deleted: [1, 2] },
    });
    expect(progress).toHaveBeenCalledWith(expect.objectContaining({ isDone: true }));
    expect(success).toHaveBeenCalledWith("Deleted 2 plants");
  });

  it("finishes progress for an empty search", async () => {
    const { request, dispatch, getState } = setup([]);
    jest.spyOn(axios, "post").mockResolvedValue({ data: [] });
    const progress = jest.fn();
    await deletePoints("points", {}, progress)(dispatch, getState);
    expect(request).not.toHaveBeenCalled();
    expect(progress).toHaveBeenCalledTimes(1);
  });

  it("reports a failed search and finishes progress", async () => {
    const { request, dispatch, getState } = setup([]);
    jest.spyOn(axios, "post").mockRejectedValue(new Error("offline"));
    const progress = jest.fn();
    await deletePoints("points", {}, progress)(dispatch, getState);
    expect(request).not.toHaveBeenCalled();
    expect(progress).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(expect.stringContaining(
      "Some points failed to delete."));
  });

  it("applies successful chunks and reports an in-use chunk", async () => {
    const points = range(1, 181).map(id => {
      const point = fakePoint();
      point.body.id = id;
      return point;
    });
    const { dispatch, getState, request } = setup(points);
    request.mockRejectedValueOnce({
      response: { data: { whoops: "Point is in use." } },
    });
    const ids = points.map(p => p.body.id as number);
    await deletePointsByIds("points", ids)(dispatch, getState);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenCalledWith(url + "180", expect.anything());
    const labels = request.mock.calls.map(([, config]) =>
      config?.headers?.["X-Farmbot-Rpc-Id"]);
    expect(new Set(labels).size).toEqual(2);
    labels.forEach(label =>
      expect(sync.startTracking).toHaveBeenCalledWith(label));
    expect(sync.stopTracking).toHaveBeenCalledWith(labels[0]);
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.DELETE_POINT_OK,
      payload: { pending: points.map(p => p.uuid), deleted: [180] },
    });
    expect(busy).toHaveBeenCalled();
    expect(removeToast).toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(expect.stringContaining(
      "179 points could not be deleted."));
    expect(error).toHaveBeenCalledWith("Whoops: Point is in use.");
  });

  it("includes MQTT confirmations when the HTTP response is lost", async () => {
    const a = fakeWeed();
    const b = fakeWeed();
    a.body.id = 7;
    b.body.id = 8;
    const { request, dispatch, getState } = setup([a, b]);
    request.mockRejectedValue(new Error("offline"));
    const remove = deletePointsByIds("weeds", [7, 8]);
    const result = remove(dispatch, getState);
    handleInbound(dispatch, getState, { status: "DELETE", kind: "Point", id: 7 });
    expect(dispatch).toHaveBeenCalledTimes(1);
    await remove(dispatch, getState);
    await result;
    expect(request).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.DELETE_POINT_OK,
      payload: { pending: [a.uuid, b.uuid], deleted: [7] },
    });
    expect(error).toHaveBeenCalled();
  });

  it("accepts a complete set of MQTT confirmations", async () => {
    const weed = fakeWeed();
    weed.body.id = 7;
    const { request, dispatch, getState } = setup([weed]);
    request.mockRejectedValue(new Error("offline"));
    const result = deletePointsByIds("weeds", [7])(dispatch, getState);
    handleInbound(dispatch, getState, { status: "DELETE", kind: "Point", id: 7 });
    await result;
    expect(success).toHaveBeenCalledWith("Deleted 1 weeds");
    expect(error).not.toHaveBeenCalled();
  });

  it("uses point ids only for saved points in a mixed selection", async () => {
    const plant = fakePlant();
    plant.body.id = 3;
    const weed = fakeWeed();
    weed.body.id = 4;
    const draft = fakePoint();
    draft.body.id = undefined;
    const template = fakePlantTemplate();
    template.body.id = 5;
    const records = [plant, weed, draft, template];
    const { request, dispatch, getState } = setup(records);
    const destroy = jest.spyOn(crud, "destroy").mockImplementation(jest.fn());
    const uuids = [...records.map(r => r.uuid), plant.uuid, "missing"];
    await deleteSelectedPoints(uuids)(dispatch, getState);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(url + "3,4", expect.anything());
    expect(destroy).toHaveBeenCalledWith(draft.uuid, true);
    expect(destroy).toHaveBeenCalledWith(template.uuid, true);
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.DELETE_POINT_OK,
      payload: { pending: [plant.uuid, weed.uuid], deleted: [3, 4] },
    });
  });

  it("keeps a new point visible until its save assigns an id", async () => {
    const plant = fakePlant();
    plant.body.id = undefined;
    plant.specialStatus = SpecialStatus.SAVING;
    const { request, dispatch, getState } = setup([plant]);
    await deleteSelectedPoints([plant.uuid])(dispatch, getState);
    expect(dispatch).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledWith(expect.stringContaining("still saving"));
  });

  it("respects read-only mode", async () => {
    const { dispatch, getState, request } = setup([], true);
    await deletePointsByIds("weeds", [3, 4])(dispatch, getState);
    expect(request).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.DESTROY_RESOURCE_START, payload: {},
    });
  });
});
