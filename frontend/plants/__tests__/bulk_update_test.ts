import { SpecialStatus, TaggedResource } from "farmbot";
import { fakeState } from "../../__test_support__/fake_state";
import {
  fakeCurve, fakePlant, fakePoint, fakeWebAppConfig,
} from "../../__test_support__/fake_state/resources";
import { buildResourceIndex } from "../../__test_support__/resource_index_builder";
import * as crud from "../../api/crud";
import { Actions } from "../../constants";
import { resourceReducer } from "../../resources/reducer";
import { bulkUpdatePoints } from "../bulk_update";

describe("bulkUpdatePoints()", () => {
  const run = async (
    records: TaggedResource[], action: ReturnType<typeof bulkUpdatePoints>,
  ) => {
    const state = fakeState();
    state.resources = buildResourceIndex(records);
    type Batch = { type: Actions, payload: TaggedResource[] };
    await action((batch: Batch | Function) => {
      if (typeof batch == "function") { return batch(); }
      state.resources = resourceReducer(state.resources, batch);
    }, () => state);
    return state.resources.index.references;
  };

  let save: jest.SpyInstance;
  beforeEach(() => {
    save = jest.spyOn(crud, "savePending").mockImplementation(() => jest.fn());
  });
  afterEach(() => save.mockRestore());

  it("applies edits to current data and saves only existing points", async () => {
    const point = fakePoint();
    const current = { ...point, body: { ...point.body, radius: 12 } };
    current.body.meta = { color: "blue", note: "keep" };
    const refs = await run([current], bulkUpdatePoints([point, fakePoint()], {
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
    save.mockReturnValueOnce(() => Promise.reject(new Error("failed")));
    const refs = await run(plants, bulkUpdatePoints(plants, { depth: 0 }));
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenCalledWith(changed.uuid, SpecialStatus.DIRTY);
    expect(save).toHaveBeenCalledWith(unchanged.uuid, SpecialStatus.SAVED);
    plants.forEach(({ uuid }) => {
      expect(refs[uuid]?.specialStatus).toEqual(SpecialStatus.SAVING);
      expect(refs[uuid]?.body).toMatchObject({ depth: 0 });
    });
  });

  it("clears a curve assignment", async () => {
    const plant = fakePlant();
    const curve = fakeCurve();
    curve.body.id = 3;
    plant.body.water_curve_id = curve.body.id;
    const refs = await run([curve, plant], bulkUpdatePoints([plant], {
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
    const refs = await run([config, plant],
      bulkUpdatePoints([plant], { depth: 20 }));
    expect(refs[plant.uuid]).toEqual(plant);
    expect(save).not.toHaveBeenCalled();
  });
});
