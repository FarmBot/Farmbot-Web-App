import { SpecialStatus, TaggedResource } from "farmbot";
import { fakeState } from "../../__test_support__/fake_state";
import {
  fakeCurve, fakePlant, fakePoint, fakeWebAppConfig,
} from "../../__test_support__/fake_state/resources";
import { buildResourceIndex } from "../../__test_support__/resource_index_builder";
import * as crud from "../../api/crud";
import { Actions } from "../../constants";
import { GetState, ReduxAction } from "../../redux/interfaces";
import { resourceReducer } from "../../resources/reducer";
import { bulkUpdatePoints } from "../bulk_update";

describe("bulkUpdatePoints()", () => {
  const dispatched = jest.fn();
  const run = async (
    records: TaggedResource[], action: ReturnType<typeof bulkUpdatePoints>,
  ) => {
    const state = fakeState();
    state.resources = buildResourceIndex(records);
    const rejected = await action((batch: ReduxAction<unknown>) => {
      dispatched(batch);
      state.resources = resourceReducer(state.resources, batch);
    }, () => state);
    return { refs: state.resources.index.references, rejected };
  };

  let save: jest.SpyInstance;
  beforeEach(() => {
    dispatched.mockClear();
    save = jest.spyOn(crud, "savePending").mockImplementation(() => jest.fn());
  });
  afterEach(() => {
    save.mockRestore();
    jest.useRealTimers();
  });

  it("applies edits to current data and saves only existing points", async () => {
    const point = fakePoint();
    const current = { ...point, body: { ...point.body, radius: 12 } };
    current.body.meta = { color: "blue", note: "keep" };
    const { refs } = await run([current], bulkUpdatePoints([point, fakePoint()], {
      meta: { color: "red" },
    }));
    expect(refs[point.uuid]?.body).toEqual({
      ...current.body, meta: { color: "red", note: "keep" },
    });
    expect(current.body.meta.color).toEqual("blue");
    expect(refs[point.uuid]?.specialStatus).toEqual(SpecialStatus.SAVING);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(point.uuid, SpecialStatus.DIRTY);
  });

  it("saves each point independently with its own failure status", async () => {
    const changed = fakePlant();
    changed.body.depth = 3;
    const unchanged = fakePlant();
    unchanged.specialStatus = SpecialStatus.SAVED;
    const plants = [changed, unchanged];
    save.mockReturnValueOnce((dispatch: Function) => {
      dispatch({
        type: Actions._RESOURCE_NO,
        payload: { uuid: changed.uuid, statusBeforeError: SpecialStatus.DIRTY },
      });
      return Promise.reject(new Error("failed"));
    });
    save.mockReturnValueOnce((dispatch: Function) =>
      dispatch({ type: Actions.SAVE_RESOURCE_OK, payload: unchanged }));
    const { refs, rejected } = await run(plants,
      bulkUpdatePoints(plants, { depth: 0 }));
    expect(rejected.map(p => p.uuid)).toEqual([changed.uuid]);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenCalledWith(changed.uuid, SpecialStatus.DIRTY);
    expect(save).toHaveBeenCalledWith(unchanged.uuid, SpecialStatus.SAVED);
    expect(refs[changed.uuid]?.specialStatus).toEqual(SpecialStatus.DIRTY);
    expect(refs[changed.uuid]?.body).toMatchObject({ depth: 0 });
    expect(refs[unchanged.uuid]?.specialStatus).toEqual(SpecialStatus.SAVED);
  });

  it("indexes saved points together with the server values", async () => {
    const plants = [fakePlant(), fakePlant()];
    save.mockImplementation((uuid: string) => (dispatch: Function) => {
      const plant = plants.find(p => p.uuid == uuid);
      dispatch({
        type: Actions.SAVE_RESOURCE_OK,
        payload: { ...plant, body: { ...plant?.body, depth: 8 } },
      });
    });
    const { refs } = await run(plants, bulkUpdatePoints(plants, { depth: 7.9 }));
    expect(dispatched.mock.calls.map(([a]) => a.type))
      .toEqual([Actions.BATCH_INIT, Actions.SAVE_POINTS_OK]);
    plants.forEach(({ uuid }) => {
      expect(refs[uuid]?.specialStatus).toEqual(SpecialStatus.SAVED);
      expect(refs[uuid]?.body).toMatchObject({ depth: 8 });
    });
  });

  it("preserves deletions and new edits made before a batch finishes", async () => {
    const deleted = fakePlant();
    const edited = fakePlant();
    const plants = [deleted, edited];
    save.mockImplementation((uuid: string) =>
      (dispatch: Function, getState: GetState) => {
        const state = getState();
        const point = state.resources.index.references[uuid];
        dispatch({ type: Actions.SAVE_RESOURCE_OK, payload: point });
        state.resources = resourceReducer(state.resources, uuid == deleted.uuid
          ? { type: Actions.DESTROY_RESOURCE_OK, payload: deleted }
          : { type: Actions.EDIT_RESOURCE, payload: {
            uuid, update: { depth: 9 }, specialStatus: SpecialStatus.DIRTY,
          } });
      });
    const { refs } = await run(plants, bulkUpdatePoints(plants, { depth: 5 }));
    expect(refs[deleted.uuid]).toBeUndefined();
    expect(refs[edited.uuid]?.body).toMatchObject({ depth: 9 });
    expect(refs[edited.uuid]?.specialStatus).toEqual(SpecialStatus.DIRTY);
    expect(dispatched).toHaveBeenCalledTimes(1);
  });

  it("indexes newly assigned IDs immediately", async () => {
    const plant = fakePlant();
    plant.body.id = undefined;
    save.mockReturnValueOnce((dispatch: Function) => dispatch({
      type: Actions.SAVE_RESOURCE_OK,
      payload: { ...plant, body: { ...plant.body, id: 123, depth: 5 } },
    }));
    const { refs } = await run([plant], bulkUpdatePoints([plant], { depth: 5 }));
    expect(dispatched.mock.calls[1][0].type).toEqual(Actions.SAVE_RESOURCE_OK);
    expect(refs[plant.uuid]?.body.id).toEqual(123);
  });

  it("keeps the latest save when an earlier request fails", async () => {
    const plant = fakePlant();
    const state = fakeState();
    state.resources = buildResourceIndex([plant]);
    const dispatch = (action: ReduxAction<unknown>) => {
      state.resources = resourceReducer(state.resources, action);
    };
    const update = (depth: number) =>
      bulkUpdatePoints([plant], { depth })(dispatch, () => state);
    let fail: Function;
    save.mockReturnValueOnce((send: Function) => {
      fail = () => send({
        type: Actions._RESOURCE_NO,
        payload: { uuid: plant.uuid, statusBeforeError: SpecialStatus.DIRTY },
      });
    });
    save.mockReturnValueOnce((send: Function) => {
      send({
        type: Actions.SAVE_RESOURCE_OK,
        payload: { ...plant, body: { ...plant.body, depth: 7 } },
      });
      fail();
    });
    await Promise.all([update(4), update(6.9)]);
    const current = state.resources.index.references[plant.uuid];
    expect(current?.specialStatus).toEqual(SpecialStatus.SAVED);
    expect(current?.body).toMatchObject({ depth: 7 });
  });

  it("publishes completed updates while another request is pending", async () => {
    const plants = [fakePlant(), fakePlant()];
    jest.useFakeTimers();
    save.mockReturnValueOnce((send: Function) =>
      send({ type: Actions.SAVE_RESOURCE_OK, payload: plants[0] }));
    save.mockReturnValueOnce(() =>
      new Promise(resolve => setTimeout(resolve, 500)));
    const request = run(plants, bulkUpdatePoints(plants, { depth: 3 }));
    jest.advanceTimersByTime(250);
    const result = dispatched.mock.calls[1]?.[0];
    jest.advanceTimersByTime(250);
    await request;
    expect(result?.type).toEqual(Actions.SAVE_POINTS_OK);
    expect(result?.payload).toHaveLength(1);
  });

  it("keeps an identical update already in flight", async () => {
    const plant = fakePlant();
    plant.specialStatus = SpecialStatus.SAVING;
    const { refs } = await run([plant], bulkUpdatePoints([plant], { depth: 0 }));
    expect(refs[plant.uuid]).toEqual(plant);
    expect(save).not.toHaveBeenCalled();
    expect(dispatched).not.toHaveBeenCalled();
  });

  it("clears a curve assignment", async () => {
    const plant = fakePlant();
    const curve = fakeCurve();
    curve.body.id = 3;
    plant.body.water_curve_id = curve.body.id;
    const { refs } = await run([curve, plant], bulkUpdatePoints([plant], {
      water_curve_id: undefined,
    }));
    expect(refs[plant.uuid]?.body).toMatchObject({
      // eslint-disable-next-line no-null/no-null
      water_curve_id: null,
    });
  });

  it("skips saves when the account is read-only", async () => {
    const config = fakeWebAppConfig();
    config.body.user_interface_read_only_mode = true;
    const plant = fakePlant();
    const { refs } = await run([config, plant],
      bulkUpdatePoints([plant], { depth: 20 }));
    expect(refs[plant.uuid]).toEqual(plant);
    expect(save).not.toHaveBeenCalled();
  });
});
