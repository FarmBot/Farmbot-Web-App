import axios from "axios";
import { range } from "lodash";
import { SpecialStatus, TaggedPoint, TaggedResource } from "farmbot";
import { fakeState } from "../../__test_support__/fake_state";
import {
  fakeCurve, fakePlant, fakePoint, fakeWebAppConfig,
} from "../../__test_support__/fake_state/resources";
import { buildResourceIndex } from "../../__test_support__/resource_index_builder";
import { API } from "../../api";
import { Actions } from "../../constants";
import * as tracking from "../../connectivity/data_consistency";
import { ReduxAction } from "../../redux/interfaces";
import { resourceReducer } from "../../resources/reducer";
import * as toasts from "../../toast/toast";
import { bulkUpdatePoints } from "../bulk_update";

const setup = (...records: TaggedResource[]) => {
  const state = fakeState();
  const config = records.some(r => r.kind == "WebAppConfig")
    ? []
    : [fakeWebAppConfig()];
  state.resources = buildResourceIndex([...config, ...records]);
  const dispatch = jest.fn((action: ReduxAction<unknown>) => {
    state.resources = resourceReducer(state.resources, action);
  });
  const save = (points: TaggedPoint[], update: Partial<TaggedPoint["body"]>) =>
    bulkUpdatePoints(points, update)(dispatch, () => state);
  const index = () => state.resources.index;
  const read = (p: TaggedPoint) => index().references[p.uuid];
  return { save, read, dispatch, index };
};

describe("bulkUpdatePoints()", () => {
  let patch: jest.SpyInstance;
  let post: jest.SpyInstance;
  beforeEach(() => {
    API.setBaseUrl("");
    patch = jest.spyOn(axios, "patch").mockImplementation((_url, rows) =>
      Promise.resolve({ data: Array.isArray(rows) && rows.map(r => r.body) }));
    post = jest.spyOn(axios, "post");
    jest.spyOn(tracking, "startTracking").mockImplementation(jest.fn());
    jest.spyOn(tracking, "stopTracking").mockImplementation(jest.fn());
    jest.spyOn(toasts, "error").mockImplementation(jest.fn());
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("saves distinct points using their current data", async () => {
    const point = fakePoint();
    const current = { ...point, body: { ...point.body, radius: 12 } };
    current.body.meta = { color: "blue", note: "keep" };
    const { read, save } = setup(current);
    await save([point, point, fakePoint()], { meta: { color: "red" } });
    expect(patch.mock.calls[0][1]).toHaveLength(1);
    expect(read(point)?.body).toEqual({
      ...current.body, meta: { color: "red", note: "keep" },
    });
    expect(current.body.meta.color).toEqual("blue");
    expect(read(point)?.specialStatus).toEqual(SpecialStatus.SAVED);
  });

  it("tracks each point separately and reports validation failures", async () => {
    const plants = [fakePlant(), fakePlant()];
    const [changed, other] = plants;
    const { read, save } = setup(...plants);
    patch.mockResolvedValue({ data: [
      { error: { depth: "Too deep." } }, { ...other.body, depth: 10 },
    ] });
    const rejected = await save(plants, { depth: 10 });
    const [url, rows] = patch.mock.calls[0];
    expect(url).toEqual(API.current.pointsPath + "batch");
    expect(rows[0].label).not.toEqual(rows[1].label);
    expect(tracking.startTracking).toHaveBeenCalledTimes(2);
    expect(tracking.stopTracking).toHaveBeenCalledTimes(1);
    expect(tracking.stopTracking).toHaveBeenCalledWith(rows[0].label);
    expect(rejected.map(p => p.uuid)).toEqual([changed.uuid]);
    expect(read(changed)?.specialStatus).toEqual(SpecialStatus.DIRTY);
    expect(read(changed)?.body).toMatchObject({ depth: 10 });
    expect(read(other)?.specialStatus).toEqual(SpecialStatus.SAVED);
  });

  it("indexes saved points together with server coordinates", async () => {
    const plants = [fakePlant(), fakePlant()];
    const { read, save, dispatch } = setup(...plants);
    patch.mockResolvedValue({ data: plants.map(p => ({ ...p.body, x: 8 })) });
    await save(plants, { x: 7.9 });
    expect(dispatch.mock.calls.map(([a]) => a.type))
      .toEqual([Actions.BATCH_INIT, Actions.SAVE_POINTS_RESULT]);
    plants.forEach(plant => {
      expect(read(plant)?.specialStatus).toEqual(SpecialStatus.SAVED);
      expect(read(plant)?.body).toMatchObject({ x: 8 });
    });
  });

  it("preserves deletions and edits made during a save", async () => {
    const deleted = fakePlant();
    const edited = fakePlant();
    const plants = [deleted, edited];
    const { read, save, dispatch } = setup(...plants);
    patch.mockImplementationOnce(() => {
      dispatch({ type: Actions.DESTROY_RESOURCE_OK, payload: deleted });
      dispatch({ type: Actions.EDIT_RESOURCE, payload: {
        uuid: edited.uuid, update: { depth: 9 }, specialStatus: SpecialStatus.DIRTY,
      } });
      return Promise.resolve({ data: plants.map(p => p.body) });
    });
    await save(plants, { depth: 5 });
    expect(read(deleted)).toBeUndefined();
    expect(read(edited)?.body).toMatchObject({ depth: 9 });
    expect(read(edited)?.specialStatus).toEqual(SpecialStatus.DIRTY);
  });

  it("leaves a draft being created outside the selection alone", async () => {
    const plant = fakePlant();
    plant.body.id = undefined;
    plant.specialStatus = SpecialStatus.SAVING;
    const { read, save } = setup(plant);
    await save([plant], { depth: 5 });
    expect(post).not.toHaveBeenCalled();
    expect(read(plant)).toEqual(plant);
  });

  it("indexes a new ID without overwriting a newer local edit", async () => {
    const plant = fakePlant();
    plant.body.id = undefined;
    const { read, save, dispatch, index } = setup(plant);
    post.mockImplementationOnce(() => {
      dispatch({ type: Actions.EDIT_RESOURCE, payload: {
        uuid: plant.uuid, update: { depth: 9 },
      } });
      return Promise.resolve({ data: [{ ...plant.body, id: 123, depth: 5 }] });
    });
    await save([plant], { depth: 5 });
    expect(index().byKindAndId["Point.123"]).toEqual(plant.uuid);
    expect(read(plant)?.body).toMatchObject({ id: 123, depth: 9 });
    expect(read(plant)?.specialStatus).toEqual(SpecialStatus.DIRTY);
  });

  it("creates a draft once and targets its ID in a queued edit", async () => {
    const plant = fakePlant();
    plant.body.id = undefined;
    const { read, save } = setup(plant);
    let second: Promise<TaggedPoint[]> | undefined;
    post.mockImplementationOnce(() => {
      second = save([plant], { depth: 9 });
      return Promise.resolve({ data: [{ ...plant.body, id: 123, depth: 5 }] });
    });
    await save([plant], { depth: 5 });
    await second;
    expect(post).toHaveBeenCalledTimes(1);
    expect(patch.mock.calls[0][1][0].body).toMatchObject({ id: 123, depth: 9 });
    expect(read(plant)?.specialStatus).toEqual(SpecialStatus.SAVED);
  });

  it("keeps IDs confirmed by sync when the HTTP reply is lost", async () => {
    const plant = fakePlant();
    plant.body.id = undefined;
    const { save, read } = setup(plant);
    post.mockImplementationOnce((_url: string, rows: { label: string }[]) => {
      const sync = tracking.pendingGridSaves.get(rows[0].label);
      if (sync) { sync.body = { ...plant.body, id: 123, depth: 5 }; }
      return Promise.reject(new Error("Offline"));
    });
    await save([plant], { depth: 5 });
    expect(read(plant)?.body).toMatchObject({ id: 123, depth: 5 });
    expect(tracking.pendingGridSaves.size).toEqual(0);
  });

  it("honors a synced deletion before the creation reply", async () => {
    const plant = fakePlant();
    plant.body.id = undefined;
    const { save, read } = setup(plant);
    post.mockImplementationOnce((_url: string, rows: { label: string }[]) => {
      const sync = tracking.pendingGridSaves.get(rows[0].label);
      if (sync) { sync.deleted = true; }
      return Promise.resolve({ data: [{ ...plant.body, id: 123 }] });
    });
    await save([plant], { depth: 5 });
    expect(read(plant)).toBeUndefined();
  });

  it("leaves queued changes dirty for an unconfirmed creation", async () => {
    const plant = fakePlant();
    plant.body.id = undefined;
    const { read, save } = setup(plant);
    let second: Promise<TaggedPoint[]> | undefined;
    post.mockImplementationOnce(() => {
      second = save([plant], { depth: 9 });
      return Promise.reject(new Error("Offline"));
    });
    await save([plant], { depth: 5 });
    await second;
    expect(post).toHaveBeenCalledTimes(1);
    expect(read(plant)?.body).toMatchObject({ depth: 9 });
    expect(read(plant)?.specialStatus).toEqual(SpecialStatus.DIRTY);
  });

  it("checks read-only mode again before submitting queued drafts", async () => {
    const plant = fakePlant();
    const draft = fakePlant();
    draft.body.id = undefined;
    const config = fakeWebAppConfig();
    const { save, read, dispatch } = setup(plant, draft, config);
    patch.mockImplementationOnce(() => {
      dispatch({ type: Actions.EDIT_RESOURCE, payload: {
        uuid: config.uuid, update: { user_interface_read_only_mode: true },
      } });
      return Promise.resolve({ data: [{ ...plant.body, depth: 2 }] });
    });
    expect(await save([plant, draft], { depth: 2 })).toHaveLength(1);
    expect(post).not.toHaveBeenCalled();
    expect(read(plant)?.specialStatus).toEqual(SpecialStatus.SAVED);
    expect(read(draft)?.specialStatus).toEqual(SpecialStatus.DIRTY);
  });

  it("serializes overlapping saves and leaves a failed last edit dirty", async () => {
    const plant = fakePlant();
    const { read, save } = setup(plant);
    let second: Promise<TaggedPoint[]> | undefined;
    let last: Promise<TaggedPoint[]> | undefined;
    let inFlight = 0;
    patch.mockImplementationOnce(async () => {
      second = save([plant], { depth: 7 });
      await Promise.resolve();
      inFlight = patch.mock.calls.length;
      return { data: [{ ...plant.body, depth: 5 }] };
    }).mockImplementationOnce(() => {
      last = save([plant], { depth: 5 });
      return Promise.resolve({ data: [{ ...plant.body, depth: 7 }] });
    }).mockRejectedValueOnce(new Error("Offline"));
    await save([plant], { depth: 5 });
    await second;
    expect(await last).toHaveLength(1);
    expect(inFlight).toEqual(1);
    expect(read(plant)?.specialStatus).toEqual(SpecialStatus.DIRTY);
    expect(read(plant)?.body).toMatchObject({ depth: 5 });
  });

  it("saves chunks independently and reports a failed request once", async () => {
    const plants = range(101).map(() => fakePlant());
    const { read, save } = setup(...plants);
    patch.mockRejectedValueOnce(new Error("Offline"));
    const rejected = await save(plants, { depth: 3 });
    expect(patch.mock.calls.map(([, rows]) => rows.length)).toEqual([100, 1]);
    expect(tracking.stopTracking).toHaveBeenCalledTimes(100);
    expect(toasts.error).toHaveBeenCalledTimes(1);
    expect(rejected).toHaveLength(100);
    expect(read(plants[0])?.specialStatus).toEqual(SpecialStatus.DIRTY);
    expect(read(plants[100])?.specialStatus).toEqual(SpecialStatus.SAVED);
  });

  it("refuses missing or mismatched IDs in a response", async () => {
    const plants = range(4).map(() => fakePlant());
    const { read, save } = setup(...plants);
    patch.mockResolvedValue({ data: [plants[1].body, "bad", plants[2].body] });
    expect(await save(plants, { depth: 4 })).toHaveLength(3);
    expect(toasts.error).toHaveBeenCalledWith(
      expect.stringContaining("Invalid point response."));
    expect(read(plants[2])?.specialStatus).toEqual(SpecialStatus.SAVED);
    expect(read(plants[0])?.body.id).toEqual(plants[0].body.id);
    expect(read(plants[1])?.specialStatus).toEqual(SpecialStatus.DIRTY);
  });

  it("skips saved and pending matches while allowing a dirty retry", async () => {
    const saved = fakePlant();
    const pending = fakePlant();
    pending.specialStatus = SpecialStatus.SAVING;
    const dirty = fakePlant();
    dirty.specialStatus = SpecialStatus.DIRTY;
    const { save, read } = setup(saved, pending, dirty);
    await save([saved, pending], { depth: 0 });
    expect(patch).not.toHaveBeenCalled();
    await save([saved, pending, dirty], { depth: 0 });
    expect(patch.mock.calls[0][1]).toHaveLength(1);
    expect(read(dirty)?.specialStatus).toEqual(SpecialStatus.SAVED);
  });

  it("clears a curve assignment", async () => {
    const plant = fakePlant();
    const curve = fakeCurve();
    curve.body.id = 3;
    plant.body.water_curve_id = curve.body.id;
    const { save, read } = setup(plant, curve);
    await save([plant], { water_curve_id: undefined });
    expect(read(plant)?.body).toMatchObject({
      // eslint-disable-next-line no-null/no-null
      water_curve_id: null,
    });
  });

  it("skips saves when the account is read-only", async () => {
    const config = fakeWebAppConfig();
    config.body.user_interface_read_only_mode = true;
    const plant = fakePlant();
    const { save, read } = setup(config, plant);
    await save([plant], { depth: 20 });
    expect(patch).not.toHaveBeenCalled();
    expect(read(plant)).toEqual(plant);
  });
});
