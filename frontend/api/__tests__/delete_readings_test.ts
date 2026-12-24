import axios from "axios";
import { SpecialStatus } from "farmbot";
import { range } from "lodash";
import { API } from "../api";
import { deleteReadings } from "../delete_readings";
import { Actions } from "../../constants";
import { handleInbound } from "../../connectivity/auto_sync_handle_inbound";
import { pendingReadingDeletes } from "../../connectivity/data_consistency";
import { error, warning } from "../../toast/toast";
import { fakeState } from "../../__test_support__/fake_state";
import {
  fakeSensorReading, fakeWebAppConfig,
} from "../../__test_support__/fake_state/resources";
import { buildResourceIndex } from "../../__test_support__/resource_index_builder";

describe("deleteReadings()", () => {
  const setup = (readOnly = false) => {
    const state = fakeState();
    const config = fakeWebAppConfig();
    config.body.user_interface_read_only_mode = readOnly;
    const readings = [fakeSensorReading(), fakeSensorReading()];
    state.resources = buildResourceIndex([config, ...readings]);
    const dispatch = jest.fn();
    const request = jest.spyOn(axios, "delete").mockResolvedValue({});
    const getState = () => state;
    const run = () => deleteReadings(readings)(dispatch, getState);
    const notify = (i = 0) => handleInbound(dispatch, getState, {
      status: "DELETE", kind: "SensorReading", id: readings[i].body.id!,
    });
    return { readings, request, dispatch, run, notify };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    API.setBaseUrl("");
  });

  afterEach(() => {
    jest.restoreAllMocks();
    expect(pendingReadingDeletes.size).toEqual(0);
  });

  it("batches the selection with early sync confirmations", async () => {
    const { run, notify, request, dispatch, readings } = setup();
    const result = run();
    notify();
    await run();
    await result;
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(API.current.sensorReadingPath, {
      data: { ids: readings.map(r => r.body.id) }, timeout: 60000,
    });
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.BATCH_DESTROY_RESOURCE_OK, payload: readings,
    });
  });

  it("keeps unconfirmed readings on a failed request", async () => {
    const { run, notify, request, dispatch, readings } = setup();
    request.mockRejectedValue(new Error("offline"));
    const result = run();
    notify();
    await result;
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.BATCH_DESTROY_RESOURCE_OK, payload: [readings[0]],
    });
    expect(error).toHaveBeenCalled();
  });

  it("applies completed batches when a long session exceeds retention", async () => {
    const { run, request, dispatch, readings } = setup();
    readings.push(...range(2499).map(() => fakeSensorReading()));
    request.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("offline"));
    await run();
    expect(request).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.BATCH_DESTROY_RESOURCE_OK, payload: readings.slice(0, 2500),
    });
  });

  it("accepts sync confirmations after losing the HTTP response", async () => {
    const { run, notify, request, dispatch, readings } = setup();
    request.mockRejectedValue(new Error("timeout"));
    const result = run();
    notify(0);
    notify(1);
    await result;
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.BATCH_DESTROY_RESOURCE_OK, payload: readings,
    });
    expect(error).not.toHaveBeenCalled();
  });

  it("submits only new readings when requests overlap", async () => {
    const { run, request, readings, dispatch } = setup();
    const first = run();
    const next = fakeSensorReading();
    readings.push(next);
    await Promise.all([first, run()]);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1][1]?.data).toEqual({ ids: [next.body.id] });
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.BATCH_DESTROY_RESOURCE_OK, payload: [next],
    });
  });

  it("protects read-only accounts", async () => {
    const { run, request, dispatch } = setup(true);
    await run();
    expect(request).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.DESTROY_RESOURCE_START, payload: {},
    });
  });

  it("waits for pending saves", async () => {
    const { run, request, readings } = setup();
    readings[1].specialStatus = SpecialStatus.SAVING;
    await run();
    expect(request).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalled();
  });

  it("removes unsaved readings locally and ignores empty selections", async () => {
    const { run, request, dispatch, readings } = setup();
    readings.forEach(r => delete r.body.id);
    await run();
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.BATCH_DESTROY_RESOURCE_OK, payload: readings,
    });
    readings.splice(0);
    await run();
    expect(request).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
});
