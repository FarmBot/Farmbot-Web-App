import React from "react";
import { act, renderHook } from "@testing-library/react";
import { createStore } from "redux";
import { rootReducer } from "../../redux/root_reducer";
import {
  autoSync,
  decodeBinary,
  routeMqttData,
  asTaggedResource,
  handleCreate,
  handleUpdate,
  handleCreateOrUpdate,
} from "../auto_sync";
import * as crud from "../../api/crud";
import { SpecialStatus, TaggedResource, TaggedSequence } from "farmbot";
import { Actions } from "../../constants";
import { fakeState } from "../../__test_support__/fake_state";
import {
  fakePlant, fakePlantTemplate, fakeSavedGarden, fakeSensorReading, fakeSequence,
  fakeUser,
} from "../../__test_support__/fake_state/resources";
import {
  buildResourceIndex, fakeDevice,
} from "../../__test_support__/resource_index_builder";
import { GetState } from "../../redux/interfaces";
import { SyncPayload, UpdateMqttData, Reason } from "../interfaces";
import {
  appliedSnapshots, outstandingRequests, pendingReadingDeletes, storeUUID,
} from "../data_consistency";
import { unpackUUID } from "../../util";
import { cloneDeep, omit, range } from "lodash";

function toBinary(input: object): Buffer {
  return Buffer.from(JSON.stringify(input), "utf8");
}

const fakePayload: SyncPayload = {
  args: { label: "label1" },
  body: { foo: "bar" }
};

const payload = (): UpdateMqttData<TaggedSequence> => ({
  status: "UPDATE",
  kind: "Sequence",
  id: 5,
  body: {} as TaggedSequence["body"],
  sessionId: `wow-${Math.random()}`
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe("handleCreateOrUpdate", () => {
  beforeEach(() => {
    outstandingRequests.all.clear();
    outstandingRequests.last = "never-used";
  });

  it("creates new records if it doesn't have one locally", () => {
    const myPayload = payload();
    const dispatch = jest.fn();
    const getState = jest.fn(fakeState);
    const result = handleCreateOrUpdate(dispatch, getState, myPayload);
    expect(result).toBe(undefined);
    expect(dispatch).toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: Actions.INIT_RESOURCE
    }));
  });

  it("ignores local echo", () => {
    jest.clearAllMocks();
    const myPayload = payload();
    const dispatch = jest.fn();
    const getState = jest.fn(fakeState) as GetState;
    const fakeUuid = "x";
    myPayload.sessionId = fakeUuid;
    storeUUID(fakeUuid);

    const result = handleCreateOrUpdate(dispatch, getState, myPayload);
    expect(result).toBe(true);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("ignores unchanged saved records from another session", () => {
    const sequence = fakeSequence({ id: 1234 });
    const state = fakeState();
    state.resources = buildResourceIndex([sequence]);
    const dispatch = jest.fn();
    const data = { ...payload(), id: 1234, body: cloneDeep(sequence.body) };

    expect(handleCreateOrUpdate(dispatch, () => state, data)).toBe(true);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("keeps a demo's restored tool until a newer device update arrives", () => {
    const device = fakeDevice({
      id: 42, mounted_tool_id: 12, updated_at: "2026-01-01T01:02:03Z",
    });
    const user = fakeUser();
    user.body.email = "demo@farmbot.guest";
    const state = fakeState();
    state.resources = buildResourceIndex([device, user]);
    const dispatch = jest.fn();
    const sync = autoSync(dispatch, () => state);
    const send = (updated_at?: string) =>
      sync("bot/device_42/sync/Device/42", toBinary({
        args: { label: "device" },
        body: { ...device.body, mounted_tool_id: 23, updated_at },
      }));

    send(device.body.updated_at);
    send("2026-01-01T01:02:02Z");
    expect(dispatch).not.toHaveBeenCalled();
    send("2026-01-01T01:02:04Z");
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: Actions.OVERWRITE_RESOURCE,
      payload: expect.objectContaining({
        update: expect.objectContaining({ mounted_tool_id: 23 }),
      }),
    }));
    state.resources = buildResourceIndex([device, fakeUser()]);
    send(device.body.updated_at);
    expect(dispatch).toHaveBeenCalledTimes(2);
  });

  it.each([SpecialStatus.DIRTY, SpecialStatus.SAVING])(
    "saves unchanged records with pending status %s", specialStatus => {
      const sequence = fakeSequence({ id: 1234 });
      sequence.specialStatus = specialStatus;
      const state = fakeState();
      state.resources = buildResourceIndex([sequence]);
      const dispatch = jest.fn();
      const data = { ...payload(), id: 1234, body: cloneDeep(sequence.body) };

      handleCreateOrUpdate(dispatch, () => state, data);

      expect(dispatch).toHaveBeenCalledWith({
        type: Actions.OVERWRITE_RESOURCE,
        payload: {
          uuid: sequence.uuid,
          update: sequence.body,
          specialStatus: SpecialStatus.SAVED,
        },
      });
    });

  it("ignores an XL demo burst already loaded through the API", () => {
    jest.useFakeTimers();
    const plants = range(253).map(() => fakePlant());
    const state = fakeState();
    state.resources = buildResourceIndex(plants);
    const store = createStore(rootReducer, omit(state, "dispatch"));
    const dispatch = jest.spyOn(store, "dispatch");
    const receive = autoSync(store.dispatch, () => ({
      ...store.getState(), dispatch: store.dispatch,
    }));
    const { result } = renderHook(() => React.useSyncExternalStore(
      store.subscribe, store.getState,
    ));
    const initialSnapshot = result.current;

    act(() => plants.forEach(plant => receive(
      `bot/device_9/sync/Point/${plant.body.id}`,
      toBinary({ args: { label: "demo-seeding" }, body: plant.body }),
    )));

    expect(dispatch).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(50));
    jest.useRealTimers();
    expect(dispatch).not.toHaveBeenCalled();
    expect(result.current).toBe(initialSnapshot);
    dispatch.mockRestore();
  });

  it("updates existing records when found locally", () => {
    const myPayload = payload();
    const dispatch = jest.fn(() => "dispatched");
    const sequence = fakeSequence({ id: 1234 });
    const state = fakeState();
    state.resources = buildResourceIndex([sequence]);
    const getState = jest.fn(() => state) as GetState;
    const fakeId = unpackUUID(sequence.uuid).remoteId || -1;
    myPayload.id = fakeId;
    myPayload.kind = "Sequence";
    const result = handleCreateOrUpdate(dispatch, getState, myPayload);
    expect(result).toEqual("dispatched");
    expect(dispatch).toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
});

describe("autoSync bursts", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    outstandingRequests.all.clear();
    pendingReadingDeletes.clear();
    appliedSnapshots.clear();
  });

  const setup = (...resources: TaggedResource[]) => {
    const state = fakeState();
    state.resources = buildResourceIndex(resources);
    const store = createStore(rootReducer, omit(state, "dispatch"));
    const receive = autoSync(store.dispatch, () => ({
      ...store.getState(), dispatch: store.dispatch,
    }));
    const send = (r: TaggedResource, body?: object, label = "remote") =>
      receive(`bot/device_9/sync/${r.kind}/${r.body.id}`,
        toBinary({ args: { label }, body }));
    const index = () => store.getState().resources.index;
    const changed = jest.fn();
    store.subscribe(changed);
    return { store, send, index, changed };
  };

  it("preserves edits and deletions when snapshot echoes arrive", () => {
    const garden = fakeSavedGarden();
    const template = fakePlantTemplate();
    const { send, changed, index } = setup(garden);
    appliedSnapshots.add("snapshot");
    send(garden, { ...garden.body, name: "Original" }, "snapshot");
    send(template, template.body, "snapshot");
    expect(changed).not.toHaveBeenCalled();
    send(garden, { ...garden.body, name: "Renamed" });
    send(template, template.body);
    expect(index().references[garden.uuid]?.body).toMatchObject({ name: "Renamed" });
    expect(Object.keys(index().byKind.PlantTemplate)).toHaveLength(1);
  });

  it("publishes the latest value per point in a single store update", () => {
    const plant = fakePlant();
    const added = fakePlant();
    const { send, index, changed } = setup(plant);
    send(plant, { ...plant.body, x: 1 });
    jest.advanceTimersByTime(10);
    send(added, added.body);
    send(plant, { ...plant.body, x: 2 });
    storeUUID("local");
    send(plant, { ...plant.body, x: 3 }, "local");
    jest.advanceTimersByTime(10);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(index().references[plant.uuid]?.body).toEqual({ ...plant.body, x: 2 });
    expect(Object.keys(index().byKind.Point)).toHaveLength(2);
  });

  it("honors a newer local edit and a remote reset to the saved value", () => {
    const plant = fakePlant();
    const other = fakePlant();
    const { send, index, store, changed } = setup(plant, other);
    send(plant, { ...plant.body, y: 20 });
    send(other, { ...other.body, y: 22 });
    send(other, other.body);
    store.dispatch(crud.edit(plant, { y: 42 }));
    send(plant, { ...plant.body, y: 20 });
    jest.advanceTimersByTime(50);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(index().references[plant.uuid]?.body).toEqual({ ...plant.body, y: 42 });
    expect(index().references[other.uuid]?.body).toEqual(other.body);
  });

  it("applies deletes in order with creates and changes of resource kind", () => {
    const plant = fakePlant();
    const reading = fakeSensorReading();
    const { send, index } = setup(reading);
    send(plant, plant.body);
    send(plant);
    send(plant);
    send(reading);
    expect(Object.keys(index().byKind.Point)).toHaveLength(0);
    send(plant, plant.body);
    expect(index().references[reading.uuid]).toBeUndefined();
    jest.advanceTimersByTime(50);
    expect(Object.keys(index().byKind.Point)).toHaveLength(1);
  });

  it("retains the freshest edit through a delayed save and echo", () => {
    const plant = fakePlant();
    const saved = { ...plant.body, updated_at: "2026-12-10T01:00:00Z" };
    const edit = { ...saved, x: 20, updated_at: "2026-12-10T01:01:00Z" };
    plant.specialStatus = SpecialStatus.SAVING;
    const { send, index, store } = setup(plant);
    send(plant, edit);
    send(plant, saved);
    store.dispatch({
      type: Actions.SAVE_POINTS_RESULT,
      payload: [{ ...plant, specialStatus: SpecialStatus.SAVED, body: saved }],
    });
    jest.advanceTimersByTime(50);
    send(plant, saved);
    jest.advanceTimersByTime(50);
    expect(index().references[plant.uuid]?.body).toEqual(edit);
  });

  it("applies other resource types immediately after the pending batch", () => {
    const reading = fakeSensorReading();
    const sequence = fakeSequence({ id: 1234 });
    const { send, index, changed } = setup(reading, sequence);
    send(reading, { ...reading.body, value: 555 });
    send(sequence);
    expect(index().references[sequence.uuid]).toBeUndefined();
    expect(index().references[reading.uuid]?.body).toMatchObject({ value: 555 });
    jest.advanceTimersByTime(50);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it("records confirmations immediately and ignores unknown deletes", () => {
    const reading = fakeSensorReading();
    const { send, changed } = setup(reading);
    const confirmed = new Set<number>();
    pendingReadingDeletes.set(reading.body.id!, confirmed);
    send(reading);
    expect(confirmed.has(reading.body.id!)).toBeTruthy();
    send(fakeSensorReading());
    jest.advanceTimersByTime(50);
    expect(changed).not.toHaveBeenCalled();
  });
});

describe("handleUpdate", () => {
  it("creates Redux actions when data updates", () => {
    const uuid = "THIS IS IT";
    const overwriteSpy = jest.spyOn(crud, "overwrite");
    handleUpdate(payload(), uuid);
    expect(overwriteSpy).toHaveBeenCalled();
    const resource = overwriteSpy.mock.calls[0]?.[0];
    expect(resource?.uuid).toBe(uuid);
  });
});

describe("handleCreate", () => {
  it("creates appropriate Redux actions", () => {
    const initSpy = jest.spyOn(crud, "init");
    const p = payload();
    handleCreate(p);
    expect(initSpy).toHaveBeenCalledWith(p.kind, p.body, true);
  });
});

describe("asTaggedResource", () => {
  it("turns MQTT data into FE data", () => {
    const p = payload();
    const result = asTaggedResource(p);
    expect(result.body).toEqual(p.body);
    expect(result.kind).toEqual(p.kind);
    expect(result.specialStatus).toEqual(SpecialStatus.SAVED);
    expect(result.uuid).toContain(p.kind);
  });
});

describe("decodeBinary()", () => {
  it("transforms binary back to JSON", () => {
    const results = decodeBinary(toBinary(fakePayload));

    expect(results.args).toBeInstanceOf(Object);
    expect(results.args.label).toEqual("label1");
    expect(results.body).toBeInstanceOf(Object);
  });
});

describe("routeMqttData", () => {
  it("tosses out irrelevant data", () => {
    const other = "something/else";
    expect(routeMqttData(other, toBinary({})).status).toEqual("SKIP");
    const sync = "bot/device_0/sync/Resource/0";
    expect(routeMqttData(sync, toBinary({})).status).not.toEqual("SKIP");
    const syncEdgeCase = "bot/device_0/sync/Resource/";
    expect(routeMqttData(syncEdgeCase, toBinary({})).status).not.toEqual("SKIP");
  });

  it("tosses out data missing an ID", () => {
    const results = routeMqttData("bot/device_9/sync", toBinary({}));
    expect(results.status).toEqual("ERR");
    results.status === "ERR" && expect(results.reason).toEqual(Reason.BAD_CHAN);
  });

  it("tosses out resources that the FE does not care about", () => {
    const results =
      routeMqttData("bot/device_9/sync/DeviceSerialNumber/1", toBinary({}));
    expect(results.status).toEqual("SKIP");
  });

  it("handles well formed deletion data", () => {
    const results = routeMqttData("bot/device_9/sync/Sequence/1", toBinary({}));
    expect(results.status).toEqual("DELETE");
    if (results.status == "DELETE") {
      expect(results.id).toEqual(1);
      expect(results.kind).toEqual("Sequence");
    }
  });

  it("handles well formed update data", () => {
    const fake1 = {
      args: {
        label: "hey"
      },
      body: {
        foo: "bar"
      }
    };
    const payl = toBinary(fake1);
    const results = routeMqttData("bot/device_9/sync/Sequence/1", payl);
    expect(results.status).toEqual("UPDATE");
    if (results.status == "UPDATE") {
      expect(results.id).toEqual(1);
      expect(results.kind).toEqual("Sequence");
      expect(results.body).toEqual(fake1.body);
    }
  });
});
