import { fakeState } from "../../__test_support__/fake_state";
import {
  SpecialStatus,
  TaggedSequence,
  TaggedDevice,
  ResourceName,
  TaggedResource,
  TaggedTool,
  TaggedPlantPointer,
} from "farmbot";
import { buildResourceIndex, fakeDevice } from "../../__test_support__/resource_index_builder";
import { GeneralizedError } from "../actions";
import { Actions } from "../../constants";
import { fakeResource } from "../../__test_support__/fake_resource";
import { emptyState, resourceReducer } from "../reducer";
import { findByUuid, joinKindAndId } from "../reducer_support";
import { selectAllPointGroups, selectAllPoints } from "../selectors";
import { EditResourceParams } from "../../api/interfaces";
import { resourceReady } from "../../sync/actions";
import {
  fakeCurve, fakeFarmEvent, fakeFbosConfig, fakeImage, fakeWebAppConfig,
  fakeFolder, fakeLog, fakePlant, fakePointGroup, fakeSensorReading,
  fakePlantTemplate, fakeSequence, fakeWeed,
} from "../../__test_support__/fake_state/resources";
import { PlantPointer } from "farmbot/dist/resources/api_resources";

describe("resource reducer", () => {
  const originalConsoleError = console.error;

  afterEach(() => {
    console.error = originalConsoleError;
  });

  it("returns the same state reference for unrelated actions", () => {
    const state = fakeState().resources;
    const result = resourceReducer(state, {
      type: Actions.STATUS_UPDATE,
      payload: undefined,
    });
    expect(result).toBe(state);
  });

  it("marks an empty collection loaded once while sharing the index", () => {
    const state = emptyState();
    const ready = resourceReady<TaggedResource>("FarmEvent", []);
    const loaded = resourceReducer(state, ready);
    expect(state.loaded).toEqual([]);
    expect(loaded.loaded).toEqual(["FarmEvent"]);
    expect(loaded.index).toBe(state.index);
    expect(resourceReducer(loaded, ready).loaded).toEqual(["FarmEvent"]);
  });

  it("loads and replaces logs while sharing unrelated plant data", () => {
    const plant = fakePlant();
    const state = buildResourceIndex([plant]);
    const log = fakeLog();
    const next = resourceReducer(state, resourceReady("Log", log));
    expect(state.loaded).not.toContain("Log");
    expect(next.loaded).toContain("Log");
    expect(next.index.byKind.Point).toBe(state.index.byKind.Point);
    expect(next.index.references[plant.uuid]).toBe(
      state.index.references[plant.uuid]);

    const replacement = fakeLog();
    const refreshed = resourceReducer(next, resourceReady("Log", replacement));
    expect(next.index.byKind.Log[log.uuid]).toEqual(log.uuid);
    expect(next.index.references[log.uuid]).toEqual(log);
    expect(refreshed.index.references[log.uuid]).toBeUndefined();
    expect(refreshed.index.references[replacement.uuid]).toEqual(replacement);
    expect(refreshed.loaded.filter(k => k == "Log")).toHaveLength(1);
  });

  it("finishes a grid alongside other saves and live point updates", () => {
    const plant = fakePlant();
    const synced = fakePlant();
    const duplicate = fakePlant();
    duplicate.body.id = synced.body.id;
    const other = fakePlantTemplate();
    const state = buildResourceIndex([synced]);
    state.index.savingGrids = { grid: [plant, duplicate], other: [other] };
    const result = resourceReducer(state, {
      type: Actions.GRID_SAVE_COMPLETE,
      payload: { gridId: "grid", saved: [plant, duplicate] },
    });
    expect(result.index.savingGrids).toEqual({ other: [other] });
    expect(result.index.savingGrids?.other).toBe(state.index.savingGrids.other);
    expect(result.index.byKind.PlantTemplate).toBe(state.index.byKind.PlantTemplate);
    expect(result.index.references[plant.uuid]).toEqual(plant);
    expect(result.index.references[synced.uuid]).toEqual(synced);
    expect(result.index.references[duplicate.uuid]).toBeUndefined();
    expect(state.index.savingGrids.grid).toEqual([plant, duplicate]);
    expect(selectAllPoints(state.index)).toEqual([synced]);
  });

  it("clears the preview when no grid items remain", () => {
    const state = emptyState();
    const plant = fakePlant();
    state.index.savingGrids = { grid: [plant] };
    const result = resourceReducer(state, {
      type: Actions.GRID_SAVE_COMPLETE,
      payload: { gridId: "grid", saved: [] },
    });
    expect(result.index.savingGrids).toEqual({});
    expect(selectAllPoints(result.index)).toEqual([]);
    expect(state.index.savingGrids.grid).toEqual([plant]);
  });

  it("indexes a saved garden template without a pending preview", () => {
    const state = emptyState();
    const template = fakePlantTemplate();
    const result = resourceReducer(state, {
      type: Actions.GRID_SAVE_COMPLETE,
      payload: { gridId: "grid", saved: [template] },
    });
    expect(result.index.byKind.PlantTemplate[template.uuid]).toEqual(template.uuid);
    expect(result.index.savingGrids).toBeUndefined();
    expect(state.index.byKind.PlantTemplate).toEqual({});
  });

  it("tracks a loaded boot sequence in the new index", () => {
    const sequence = fakeSequence();
    sequence.body.id = 12;
    const state = buildResourceIndex([sequence]);
    Object.freeze(state.index.inUse["Sequence.FbosConfig"]);
    const config = fakeFbosConfig();
    config.body.boot_sequence_id = sequence.body.id;
    const next = resourceReducer(state, resourceReady("FbosConfig", config));
    expect(next.index.inUse["Sequence.FbosConfig"]).toEqual({
      [sequence.uuid]: { [config.uuid]: true },
    });
  });

  it("tracks only the selected boot sequence and shares unrelated data", () => {
    const first = fakeSequence({ id: 17 });
    const second = fakeSequence({ id: 18 });
    const config = fakeFbosConfig();
    config.body.boot_sequence_id = first.body.id;
    const plant = fakePlant();
    const initial = buildResourceIndex([first, second, plant, config]);
    const usage = initial.index.inUse["Sequence.FbosConfig"];
    expect(usage).toEqual({ [first.uuid]: { [config.uuid]: true } });
    Object.freeze(usage);
    const edit = (boot_sequence_id?: number) => ({
      type: Actions.EDIT_RESOURCE,
      payload: { uuid: config.uuid, update: { boot_sequence_id } },
    });
    const next = resourceReducer(initial, edit(18));
    expect(next.index.inUse["Sequence.FbosConfig"]).toEqual({
      [second.uuid]: { [config.uuid]: true },
    });
    expect(usage).toEqual({ [first.uuid]: { [config.uuid]: true } });
    expect(config.body.boot_sequence_id).toEqual(17);
    expect(next.index.references[plant.uuid]).toBe(plant);
    expect(next.index.byKind.Point).toBe(initial.index.byKind.Point);
    expect(resourceReducer(next, edit()).index.inUse["Sequence.FbosConfig"])
      .toEqual({});
  });

  it("returns fresh consumer state", () => {
    const firstState = emptyState();
    const secondState = emptyState();

    firstState.consumers.sequences.stepIndex = 1;

    expect(secondState.consumers.sequences.stepIndex).toBeUndefined();
    expect(secondState.consumers.sequences).not.toBe(
      firstState.consumers.sequences);
  });

  it("updates parent state only when child reducers change", () => {
    const state = fakeState().resources;
    const result = resourceReducer(state, {
      type: Actions.SELECT_POINT,
      payload: ["Point.1.1"],
    });
    expect(result).not.toBe(state);
    expect(result.index).toBe(state.index);
    expect(result.consumers).not.toBe(state.consumers);
    expect(result.consumers.farm_designer).not.toBe(
      state.consumers.farm_designer);
    expect(result.consumers.sequences).toBe(state.consumers.sequences);
  });

  it("marks resources as DIRTY when reducing OVERWRITE_RESOURCE", () => {
    const state = fakeState().resources;
    const uuid = Object.keys(state.index.byKind.Sequence)[0];
    const sequence = state.index.references[uuid] as TaggedSequence;
    expect(sequence).toBeTruthy();

    expect(sequence.kind).toBe("Sequence");
    const sequenceBodyUpdate = fakeSequence().body;
    sequenceBodyUpdate.forked = false;
    const next = resourceReducer(state, {
      type: Actions.OVERWRITE_RESOURCE,
      payload: {
        uuid: sequence.uuid,
        update: sequenceBodyUpdate,
        specialStatus: SpecialStatus.DIRTY,
      },
    });
    const seq2 = next.index.references[uuid] as TaggedSequence;
    expect(seq2.specialStatus).toBe(SpecialStatus.DIRTY);
    expect(seq2.body.forked).toBeFalsy();
  });

  it("rebuilds sequence dependencies while sharing garden resources", () => {
    const plant = fakePlant();
    const caller = fakeSequence({ id: 122 });
    const child = fakeSequence({ id: 123 });
    const state = buildResourceIndex([plant, caller, child]);
    const { index } = state;
    [caller, child].forEach(sequence => {
      const original = index.references[sequence.uuid] as TaggedSequence;
      Object.freeze(original.body.args.locals);
    });
    Object.freeze(index.sequenceMetas);
    const next = resourceReducer(state, {
      type: Actions.OVERWRITE_RESOURCE,
      payload: {
        uuid: caller.uuid,
        specialStatus: SpecialStatus.DIRTY,
        update: {
          ...caller.body,
          body: [{ kind: "execute", args: { sequence_id: 123 } }],
        },
      },
    }).index;
    expect(next.references[plant.uuid]).toBe(index.references[plant.uuid]);
    expect(next.inUse["Sequence.Sequence"][child.uuid])
      .toEqual({ [caller.uuid]: true });
    expect(index.inUse["Sequence.Sequence"][child.uuid]).toBeUndefined();
    expect(next.sequenceMetas[caller.uuid]).toBeDefined();
  });

  it("updates fork status when reducing OVERWRITE_RESOURCE", () => {
    const state = fakeState().resources;
    const uuid = Object.keys(state.index.byKind.Sequence)[0];
    const sequence = state.index.references[uuid] as TaggedSequence;
    expect(sequence).toBeTruthy();

    expect(sequence.kind).toBe("Sequence");
    sequence.body.sequence_version_id = 1;
    const sequenceBodyUpdate = fakeSequence().body;
    sequenceBodyUpdate.forked = false;
    const next = resourceReducer(state, {
      type: Actions.OVERWRITE_RESOURCE,
      payload: {
        uuid: sequence.uuid,
        update: sequenceBodyUpdate,
        specialStatus: SpecialStatus.DIRTY,
      },
    });
    const seq2 = next.index.references[uuid] as TaggedSequence;
    expect(seq2.specialStatus).toBe(SpecialStatus.DIRTY);
    expect(seq2.body.forked).toEqual(true);
  });

  it("marks resources as SAVING when reducing REFRESH_RESOURCE_START", () => {
    const device = fakeDevice();
    const state = buildResourceIndex([device]);
    const uuid = device.uuid;
    expect(device).toBeTruthy();

    expect(device.kind).toBe("Device");
    const afterStart = resourceReducer(state, {
      type: Actions.REFRESH_RESOURCE_START,
      payload: device.uuid,
    });
    const dev2 = afterStart.index.references[uuid] as TaggedDevice;
    expect(dev2.specialStatus).toBe(SpecialStatus.SAVING);

    // SCENARIO: REFRESH_START ===> REFRESH_OK
    const afterOk = resourceReducer(afterStart, {
      type: Actions.REFRESH_RESOURCE_OK,
      payload: device,
    });
    const dev3 = afterOk.index.references[uuid] as TaggedDevice;
    expect(dev3.specialStatus).toBe(SpecialStatus.SAVED);
    const payl: GeneralizedError = {
      err: "X",
      uuid: dev3.uuid,
      statusBeforeError: SpecialStatus.DIRTY
    };
    // SCENARIO: REFRESH_START ===> REFRESH_NO
    const afterNo = resourceReducer(afterStart, {
      type: Actions.REFRESH_RESOURCE_NO,
      payload: payl,
    });
    const dev4 = afterNo.index.references[uuid] as TaggedDevice;
    expect(dev4.specialStatus).toBe(SpecialStatus.SAVED);
  });

  it("isolates the saving resource and shares unrelated records", () => {
    const tool = fakeResource("Tool", { id: 1, name: "tool" });
    const plant = fakePlant();
    const state = buildResourceIndex([tool, plant]);
    const original = findByUuid(state.index, tool.uuid);
    original.specialStatus = SpecialStatus.DIRTY;

    const next = resourceReducer(state, {
      type: Actions.SAVE_RESOURCE_START,
      payload: original,
    });

    const savedTool = next.index.references[tool.uuid] as TaggedTool;
    expect(savedTool.specialStatus).toBe(SpecialStatus.SAVING);
    expect(findByUuid(state.index, tool.uuid).specialStatus)
      .toBe(SpecialStatus.DIRTY);
    expect(savedTool.body).toEqual(original.body);
    expect(savedTool.body).not.toBe(original.body);
    expect(next.index.byKind.Tool).not.toBe(state.index.byKind.Tool);
    expect(next.index.byKind.Point).toBe(state.index.byKind.Point);
    expect(findByUuid(next.index, plant.uuid))
      .toBe(findByUuid(state.index, plant.uuid));
  });

  it("shares identity lookups across edits and saves of an indexed resource", () => {
    const config = fakeWebAppConfig();
    config.body.id = 12;
    const state = buildResourceIndex([config]);
    const { uuid } = config;
    const { all, byKindAndId } = state.index;
    Object.freeze(all);
    Object.freeze(byKindAndId);
    const update = { dark_mode: !config.body.dark_mode };
    const edited = resourceReducer(state, {
      type: Actions.EDIT_RESOURCE, payload: { uuid, update },
    });
    const saved = resourceReducer(edited, {
      type: Actions.SAVE_RESOURCE_OK,
      payload: { ...config, body: { ...config.body, ...update } },
    });
    for (const { index } of [edited, saved]) {
      expect(index.all).toBe(all);
      expect(index.byKindAndId).toBe(byKindAndId);
      expect(index.byKindAndId["WebAppConfig.12"]).toBe(uuid);
      expect(index.references[uuid]?.body).toMatchObject(update);
    }
    expect(edited.index.byKind.WebAppConfig)
      .not.toBe(state.index.byKind.WebAppConfig);
    expect(saved.index.byKind.WebAppConfig)
      .not.toBe(edited.index.byKind.WebAppConfig);
    expect(edited.index.references[uuid]?.specialStatus).toBe(SpecialStatus.DIRTY);
    expect(saved.index.references[uuid]?.specialStatus).toBe(SpecialStatus.SAVED);
  });

  it("indexes new and saved logs while sharing unchanged garden resources", () => {
    const plant = fakePlant();
    const state = buildResourceIndex([plant]);
    const log = fakeLog();
    log.body.id = undefined;
    log.specialStatus = SpecialStatus.DIRTY;
    const created = resourceReducer(state, {
      type: Actions.INIT_RESOURCE, payload: log,
    });
    const saved = resourceReducer(created, {
      type: Actions.SAVE_RESOURCE_OK,
      payload: { ...log, body: { ...log.body, id: 7 } },
    });
    expect(state.index.all[log.uuid]).toBeUndefined();
    expect(state.index.byKind.Log[log.uuid]).toBeUndefined();
    expect(created.index.all[log.uuid]).toBe(true);
    expect(created.index.references[log.uuid]?.specialStatus)
      .toBe(SpecialStatus.DIRTY);
    expect(created.index.byKindAndId["Log.7"]).toBeUndefined();
    expect(saved.index.byKindAndId["Log.7"]).toBe(log.uuid);
    expect(saved.index.references[log.uuid]?.specialStatus)
      .toBe(SpecialStatus.SAVED);
    expect(saved.index.byKind.Point).toBe(state.index.byKind.Point);
    expect(saved.index.references[plant.uuid])
      .toBe(state.index.references[plant.uuid]);
  });

  it("adds a batch of logs without replacing unrelated resources", () => {
    const plant = fakePlant();
    const existing = fakeLog();
    const state = buildResourceIndex([plant, existing]);
    const logs = [fakeLog(), fakeLog()];
    const { index } = resourceReducer(state, {
      type: Actions.BATCH_INIT, payload: logs,
    });
    expect(index.byKind.Point).toBe(state.index.byKind.Point);
    expect(index.references[existing.uuid]).toBe(
      state.index.references[existing.uuid]);
    logs.forEach(log => {
      expect(index.byKind.Log[log.uuid]).toBe(log.uuid);
      expect(index.references[log.uuid]).toEqual(log);
      expect(state.index.byKind.Log[log.uuid]).toBeUndefined();
      expect(state.index.references[log.uuid]).toBeUndefined();
    });
  });

  it("indexes a saved plant and updates group counts and curve usage", () => {
    const curve = fakeCurve();
    curve.body.id = 42;
    const group = fakePointGroup();
    group.body.criteria.number_eq.x = [250];
    const plant = fakePlant();
    plant.body.id = undefined;
    plant.body.x = 100;
    const manual = fakePointGroup();
    const state = buildResourceIndex([curve, plant, group, manual]);
    Object.freeze(state.index.all);
    Object.freeze(state.index.byKind.Point);
    const saved = {
      ...plant,
      body: { ...plant.body, id: 50, x: 250, water_curve_id: curve.body.id },
      specialStatus: SpecialStatus.SAVING,
    };
    const { index } = resourceReducer(state, {
      type: Actions.SAVE_RESOURCE_OK,
      payload: saved,
    });
    const key = joinKindAndId("Point", 50);
    expect(index.byKindAndId[key]).toEqual(plant.uuid);
    expect(index.references[plant.uuid]?.specialStatus).toBe(SpecialStatus.SAVED);
    expect(index.references[manual.uuid]).toBe(state.index.references[manual.uuid]);
    expect(index.references[group.uuid]?.body).toMatchObject({ member_count: 1 });
    expect(index.inUse["Curve.Point"][curve.uuid]).toEqual({ [plant.uuid]: true });
    expect(index.references[curve.uuid]).toBe(state.index.references[curve.uuid]);
    expect(saved.specialStatus).toBe(SpecialStatus.SAVING);
    expect(state.index.byKindAndId[key]).toBeUndefined();
    expect(state.index.references[plant.uuid]?.body.id).toBeUndefined();
    expect(state.index.references[group.uuid]?.body)
      .toMatchObject({ member_count: 0 });
    expect(state.index.inUse["Curve.Point"][curve.uuid]).toBeUndefined();
  });

  const TEST_RESOURCE_NAMES: TaggedResource["kind"][] = ["Crop", "Device",
    "FarmEvent", "FarmwareInstallation", "FbosConfig",
    "FirmwareConfig", "Log", "Peripheral", "PinBinding", "PlantTemplate",
    "Point", "Regimen", "SavedGarden", "Sensor"];

  it("updates plant group counts while sharing unrelated points", () => {
    const plant = fakePlant();
    plant.body.x = 100;
    const weed = fakeWeed();
    weed.body.x = 50;
    const group = fakePointGroup();
    group.body.criteria.number_eq.x = [250];
    const { uuid } = plant;
    const state = buildResourceIndex([plant, weed, group]);
    const { index } = resourceReducer(state, {
      type: Actions.EDIT_RESOURCE,
      payload: { uuid, update: { x: 250 } },
    });
    expect(index.references[uuid]).toMatchObject({
      body: { x: 250 }, specialStatus: SpecialStatus.DIRTY,
    });
    expect(index.references[group.uuid]?.body).toMatchObject({ member_count: 1 });
    expect(index.references[weed.uuid]).toBe(state.index.references[weed.uuid]);
    expect(state.index.references[uuid]?.body).toMatchObject({ x: 100 });
    expect(state.index.references[group.uuid]?.body)
      .toMatchObject({ member_count: 0 });
  });

  [
    {
      create: fakeWebAppConfig,
      initial: { show_plants: true },
      update: { show_plants: false },
    },
    {
      create: fakeDevice,
      initial: { mounted_tool_id: 0 },
      update: { mounted_tool_id: 1 },
    },
  ].forEach(({ create, initial, update }) => {
    it(`shares garden data when saving ${Object.keys(update)[0]}`, () => {
      const config = create();
      Object.assign(config.body, initial);
      const plant = fakePlant();
      const state = buildResourceIndex([config, plant]);
      const { uuid } = config;
      const edited = resourceReducer(state, {
        type: Actions.EDIT_RESOURCE,
        payload: { uuid, update },
      });
      const saved = resourceReducer(edited, {
        type: Actions.SAVE_RESOURCE_OK,
        payload: edited.index.references[uuid],
      });
      expect(state.index.references[uuid]?.body).toMatchObject(initial);
      expect(edited.index.references[uuid]?.specialStatus)
        .toEqual(SpecialStatus.DIRTY);
      expect(saved.index.references[uuid]).toMatchObject({
        specialStatus: SpecialStatus.SAVED,
        body: update,
      });
      [edited, saved].forEach(next => {
        expect(next.index.references[plant.uuid])
          .toBe(state.index.references[plant.uuid]);
        expect(next.index.byKind.Point).toBe(state.index.byKind.Point);
      });
    });
  });

  it("retains independent image metadata through editing and removal", () => {
    const plant = fakePlant();
    const image = fakeImage();
    const { uuid } = image;
    const state = buildResourceIndex([plant]);
    const added = resourceReducer(state, {
      type: Actions.INIT_RESOURCE, payload: image,
    });
    const edited = resourceReducer(added, {
      type: Actions.EDIT_RESOURCE,
      payload: { uuid, update: { meta: { x: 123 } } },
    });
    const saved = resourceReducer(edited, {
      type: Actions.SAVE_RESOURCE_OK, payload: edited.index.references[uuid],
    });
    const removed = resourceReducer(saved, {
      type: Actions.DESTROY_RESOURCE_OK, payload: saved.index.references[uuid],
    });
    expect(state.index.references[uuid]).toBeUndefined();
    expect(added.index.references[uuid]).toMatchObject({
      body: { meta: { x: 0 } },
    });
    expect(edited.index.references[uuid]?.specialStatus)
      .toEqual(SpecialStatus.DIRTY);
    expect(saved.index.references[uuid]).toMatchObject({
      specialStatus: SpecialStatus.SAVED, body: { meta: { x: 123, y: 0 } },
    });
    expect(removed.index.references[uuid]).toBeUndefined();
    expect(removed.index.byKind.Image[uuid]).toBeUndefined();
    [added, edited, saved, removed].forEach(({ index }) => {
      expect(index.byKind.Point).toBe(state.index.byKind.Point);
      expect(index.references[plant.uuid]).toBe(state.index.references[plant.uuid]);
    });
  });

  it("indexes a saved sequence without modifying shared locals", () => {
    const sequence = fakeSequence();
    const state = buildResourceIndex([sequence]);
    const payload = state.index.references[sequence.uuid] as TaggedSequence;
    Object.freeze(payload.body.args.locals);
    const saved = resourceReducer(state, {
      type: Actions.SAVE_RESOURCE_OK, payload,
    });
    const updated = saved.index.references[sequence.uuid] as TaggedSequence;
    expect(updated.body.args.locals).toEqual(payload.body.args.locals);
    expect(updated.body.args.locals).not.toBe(payload.body.args.locals);
  });

  it("isolates every bucket of a mixed sync response", () => {
    const state = emptyState();
    const image = fakeImage();
    const plant = fakePlant();
    const synced = resourceReducer(state,
      resourceReady<TaggedResource>("Image", [image, plant]));
    expect(synced.index.byKind.Point[plant.uuid]).toEqual(plant.uuid);
    expect(state.index.byKind.Point).toEqual({});
  });

  it("tracks sequence usage when replacing and deleting farm events", () => {
    const first = fakeSequence({ id: 3 });
    const second = fakeSequence({ id: 4 });
    const event = fakeFarmEvent("Sequence", 3);
    const state = buildResourceIndex([first, second]);
    const added = resourceReducer(state, {
      type: Actions.BATCH_INIT, payload: [event],
    });
    const changed = resourceReducer(added, {
      type: Actions.OVERWRITE_RESOURCE,
      payload: {
        uuid: event.uuid,
        update: { ...event.body, executable_id: 4 },
        specialStatus: SpecialStatus.DIRTY,
      },
    });
    const removed = resourceReducer(changed, {
      type: Actions.BATCH_DESTROY_RESOURCE_OK,
      payload: [changed.index.references[event.uuid]],
    });
    expect(added.index.inUse["Sequence.FarmEvent"]).toEqual({
      [first.uuid]: { [event.uuid]: true },
    });
    expect(added.index.references[event.uuid]?.body)
      .toMatchObject({ executable_id: 3 });
    expect(changed.index.inUse["Sequence.FarmEvent"]).toEqual({
      [second.uuid]: { [event.uuid]: true },
    });
    expect(removed.index.inUse["Sequence.FarmEvent"]).toEqual({});
    expect(removed.index.references[second.uuid])
      .toBe(state.index.references[second.uuid]);
  });

  it("EDITs a _RESOURCE", () => {
    const tool = fakeResource("Tool", { id: 1, name: "before" });
    const startingState = buildResourceIndex([tool]);
    const { index } = startingState;
    const uuid = tool.uuid;
    const update: Partial<TaggedTool["body"]> = { name: "after" };
    const payload: EditResourceParams = {
      uuid,
      update,
      specialStatus: SpecialStatus.SAVED
    };
    const action = { type: Actions.EDIT_RESOURCE, payload };
    const newState = resourceReducer(startingState, action);
    const oldTool = index.references[uuid] as TaggedTool;
    const newTool = newState.index.references[uuid] as TaggedTool;
    expect(oldTool.body.name).not.toEqual("after");
    expect(newTool.body.name).toEqual("after");
  });

  it("sets a value as null while editing a resource", () => {
    const waterCurve = fakeCurve();
    waterCurve.body.id = 1;
    const plant = fakePlant();
    plant.body.water_curve_id = waterCurve.body.id;
    const startingState = buildResourceIndex([waterCurve, plant]);
    const { index } = startingState;
    const { uuid } = plant;
    const update: Partial<PlantPointer> = { water_curve_id: undefined };
    const payload: EditResourceParams = {
      uuid,
      update,
      specialStatus: SpecialStatus.SAVED
    };
    const action = { type: Actions.EDIT_RESOURCE, payload };
    const newState = resourceReducer(startingState, action);
    const oldPlant = index.references[uuid] as TaggedPlantPointer;
    const newPlant = newState.index.references[uuid] as TaggedPlantPointer;
    expect(oldPlant.body.water_curve_id).toEqual(1);
    // eslint-disable-next-line no-null/no-null
    expect(newPlant.body.water_curve_id).toEqual(null);
    expect(index.inUse["Curve.Point"][waterCurve.uuid]).toEqual({ [uuid]: true });
    expect(newState.index.inUse["Curve.Point"][waterCurve.uuid]).toBeUndefined();
  });

  it("handles resource failures", () => {
    const tool = fakeResource("Tool", { id: 1, name: "before" });
    const startingState = buildResourceIndex([tool]);
    const uuid = tool.uuid;
    const action = {
      type: Actions._RESOURCE_NO,
      payload: { uuid, err: "Whatever", statusBeforeError: SpecialStatus.DIRTY }
    };
    const newState = resourceReducer(startingState, action);
    const updatedTool = newState.index.references[uuid] as TaggedTool;
    expect(updatedTool.specialStatus).toBe(SpecialStatus.DIRTY);
  });

  it("handles unknown resource kinds", () => {
    const startingState = fakeState().resources;
    const uuid = Object.keys(startingState.index.byKind.Tool)[0];
    const action = {
      type: Actions.INIT_RESOURCE,
      payload: {
        uuid, kind: "Unknown",
        body: { id: 0 }, SpecialStatus: SpecialStatus.DIRTY
      }
    };
    console.error = jest.fn();
    resourceReducer(startingState, action);
    expect(console.error).toHaveBeenCalledWith(
      "Unknown is not an indexed resource.");
  });

  it("adds point to curve usage lookup", () => {
    const otherCurve = fakeCurve();
    otherCurve.body.id = 1;
    const waterCurve = fakeCurve();
    waterCurve.body.id = 2;
    const spreadCurve = fakeCurve();
    spreadCurve.body.id = 3;
    const heightCurve = fakeCurve();
    heightCurve.body.id = 4;
    const plant = fakePlant();
    plant.body.water_curve_id = waterCurve.body.id;
    plant.body.spread_curve_id = spreadCurve.body.id;
    plant.body.height_curve_id = heightCurve.body.id;
    const startingState = buildResourceIndex([
      otherCurve, waterCurve, spreadCurve, heightCurve,
    ]);
    const action = { type: Actions.INIT_RESOURCE, payload: plant };
    const newState = resourceReducer(startingState, action);
    expect(newState.index.inUse["Curve.Point"][waterCurve.uuid]).toBeTruthy();
    expect(newState.index.inUse["Curve.Point"][spreadCurve.uuid]).toBeTruthy();
    expect(newState.index.inUse["Curve.Point"][heightCurve.uuid]).toBeTruthy();
    expect(newState.index.inUse["Curve.Point"][otherCurve.uuid]).toBeFalsy();
  });

  it("covers destroy resource branches", () => {
    const testResourceDestroy = (kind: ResourceName) => {

      const state = fakeState().resources;
      const resource = fakeResource(kind as TaggedResource["kind"], {});
      const action = {
        type: Actions.DESTROY_RESOURCE_OK,
        payload: resource
      };
      const newState = resourceReducer(state, action);
      expect(newState.index.references[resource.uuid]).toEqual(undefined);
    };
    TEST_RESOURCE_NAMES
      .concat(["Image", "SensorReading"])
      .map((kind: ResourceName) => testResourceDestroy(kind));
  });

  it("indexes a draft zone with no criteria or members", () => {
    const draft = fakeResource("PointGroup", { name: "Zone", point_ids: [] });
    Object.freeze(draft.body);
    const { index } = resourceReducer(emptyState(), {
      type: Actions.INIT_RESOURCE, payload: draft,
    });
    expect(index.references[draft.uuid]?.body).toMatchObject({ member_count: 0 });
  });

  it("keeps pending points available for rollback and cleans up confirmed ids",
    () => {
      const curve = fakeCurve();
      const group = fakePointGroup();
      group.body.point_ids = [11, 12];
      const plant = fakePlant();
      plant.body.id = 11;
      plant.body.water_curve_id = curve.body.id;
      const weed = fakeWeed();
      weed.body.id = 12;
      const state = buildResourceIndex([plant, weed, curve, group]);
      const pending = [plant.uuid, weed.uuid];
      const preview = resourceReducer(state, {
        type: Actions.DELETE_POINT_START, payload: pending,
      });
      expect(selectAllPoints(preview.index)).toEqual([]);
      expect(preview.index.references[weed.uuid]).toEqual(weed);
      expect(selectAllPoints(state.index)).toHaveLength(2);
      const { index } = resourceReducer(preview, {
        type: Actions.DELETE_POINT_OK, payload: { pending, deleted: [11] },
      });
      expect(selectAllPoints(index)).toEqual([weed]);
      expect(index.deletingPoints).toBeUndefined();
      expect(index.references[plant.uuid]).toBeUndefined();
      expect(index.byKindAndId["Point.11"]).toBeUndefined();
      expect(index.inUse["Curve.Point"][curve.uuid]).toBeUndefined();
      expect(selectAllPointGroups(index)[0].body)
        .toMatchObject({ point_ids: [12], member_count: 1 });
      expect(selectAllPointGroups(state.index)[0].body.point_ids)
        .toEqual([11, 12]);
      expect(state.index.byKindAndId["Point.11"]).toEqual(plant.uuid);
    });

  it("settles independent deletes without revealing other pending points", () => {
    const plant = fakePlant();
    const weed = fakeWeed();
    const state = buildResourceIndex([plant, weed]);
    const first = resourceReducer(state, {
      type: Actions.DELETE_POINT_START, payload: [plant.uuid],
    });
    const both = resourceReducer(first, {
      type: Actions.DELETE_POINT_START, payload: [weed.uuid],
    });
    const next = resourceReducer(both, {
      type: Actions.DELETE_POINT_OK,
      payload: { pending: [plant.uuid], deleted: [] },
    });
    expect(selectAllPoints(next.index)).toEqual([plant]);
    expect(selectAllPoints(both.index)).toEqual([]);
    expect(selectAllPoints(first.index)).toEqual([weed]);
  });

  it("keeps batch writes isolated to the affected sensor readings", () => {
    const plant = fakePlant();
    const reading = fakeSensorReading();
    const key = joinKindAndId("SensorReading", reading.body.id);
    const state = buildResourceIndex([plant]);
    const added = resourceReducer(state, {
      type: Actions.BATCH_INIT, payload: [reading],
    });
    const removed = resourceReducer(added, {
      type: Actions.BATCH_DESTROY_RESOURCE_OK, payload: [reading],
    });
    expect(added.index.byKindAndId[key]).toEqual(reading.uuid);
    expect(added.index.references[reading.uuid]).toEqual(reading);
    [state, removed].forEach(({ index }) => {
      expect(index.byKindAndId[key]).toBeUndefined();
      expect(index.references[reading.uuid]).toBeUndefined();
      expect(index.byKind.Point).toBe(added.index.byKind.Point);
      expect(index.references[plant.uuid]).toBe(added.index.references[plant.uuid]);
    });
  });

  it("indexes the current preview alongside saved and saving plants", () => {
    const group = fakePointGroup();
    group.body.criteria.string_eq.pointer_type = ["Plant"];
    const curve = fakeCurve();
    curve.body.id = 42;
    const saved = fakePlant();
    const [draft, saving, next] = [fakePlant(), fakePlant(), fakePlant()];
    [draft, saving, next].forEach(plant => {
      plant.specialStatus = SpecialStatus.DIRTY;
      plant.body.id = undefined;
      plant.body.water_curve_id = curve.body.id;
    });
    saving.specialStatus = SpecialStatus.SAVING;
    const state = buildResourceIndex([curve, group, saved, saving, draft]);
    const previous = [draft.uuid, saved.uuid, saving.uuid, "missing"];
    const result = resourceReducer(state, {
      type: Actions.GRID_PREVIEW, payload: { previous, next: [next] },
    });
    expect(result.index.byKind.PlantTemplate).toBe(state.index.byKind.PlantTemplate);
    expect(result.index.references[draft.uuid]).toBeUndefined();
    expect(result.index.all[draft.uuid]).toBeUndefined();
    expect(selectAllPoints(result.index)).toEqual([saved, saving, next]);
    expect(selectAllPointGroups(result.index)[0].body.member_count).toEqual(3);
    expect(result.index.inUse["Curve.Point"][curve.uuid]).toEqual({
      [saving.uuid]: true, [next.uuid]: true,
    });
    expect(selectAllPoints(state.index)).toEqual([saved, saving, draft]);
  });

  it("replaces a template preview with points across garden changes", () => {
    const draft = fakePlantTemplate();
    draft.specialStatus = SpecialStatus.DIRTY;
    draft.body.id = undefined;
    const state = buildResourceIndex([draft]);
    const next = fakePlant();
    const result = resourceReducer(state, {
      type: Actions.GRID_PREVIEW,
      payload: { previous: [draft.uuid, "missing"], next: [next] },
    });
    expect(result.index.byKind.PlantTemplate[draft.uuid]).toBeUndefined();
    expect(state.index.byKind.PlantTemplate[draft.uuid]).toEqual(draft.uuid);
    expect(selectAllPoints(result.index)).toEqual([next]);
  });

  it("updates group counts and curve usage for an entire grid", () => {
    const group = fakePointGroup();
    group.body.criteria.string_eq.pointer_type = ["Plant"];
    const curve = fakeCurve();
    curve.body.id = 42;
    const existing = fakePlant();
    existing.body.water_curve_id = curve.body.id;
    const state = buildResourceIndex([curve, existing, group]);
    const grid = [fakePlant(), fakePlant()];
    grid.forEach(plant => {
      plant.body.id = undefined;
      plant.body.water_curve_id = curve.body.id;
    });
    const preview = resourceReducer(state, {
      type: Actions.BATCH_INIT, payload: grid,
    });
    expect(selectAllPointGroups(preview.index)[0].body.member_count).toEqual(3);
    const usage = preview.index.inUse["Curve.Point"][curve.uuid];
    grid.forEach(plant => {
      expect(usage?.[plant.uuid]).toBeTruthy();
      expect(preview.index.byKind.Point[plant.uuid]).toEqual(plant.uuid);
    });

    const cancelled = resourceReducer(preview, {
      type: Actions.BATCH_DESTROY_RESOURCE_OK, payload: grid,
    });
    expect(selectAllPointGroups(cancelled.index)[0].body.member_count).toEqual(1);
    expect(cancelled.index.inUse["Curve.Point"][curve.uuid])
      .toEqual({ [existing.uuid]: true });
    expect(cancelled.index.references[existing.uuid]).toEqual(existing);
    grid.forEach(plant => {
      expect(cancelled.index.all[plant.uuid]).toBeUndefined();
      expect(cancelled.index.byKind.Point[plant.uuid]).toBeUndefined();
      expect(cancelled.index.references[plant.uuid]).toBeUndefined();
    });
  });

  it("runs each index update in a mixed batch", () => {
    const folder = fakeFolder({ id: 402 });
    const draft = fakeFolder({ id: undefined });
    const weed = fakeWeed();
    const group = fakePointGroup();
    group.body.criteria.string_eq.pointer_type = ["Weed"];
    const added = resourceReducer(buildResourceIndex([group]), {
      type: Actions.BATCH_INIT, payload: [folder, draft, weed],
    });
    const { index } = added;
    expect(index.references[draft.uuid]).toEqual(draft);
    expect(index.sequenceFolders.folders.folders.map(f => f.id)).toEqual([402]);
    const key = joinKindAndId("Point", weed.body.id);
    expect(index.byKindAndId[key]).toEqual(weed.uuid);
    expect(selectAllPointGroups(index)[0].body.member_count).toEqual(1);

    const removed = resourceReducer(added, {
      type: Actions.BATCH_DESTROY_RESOURCE_OK, payload: [folder, draft, weed],
    });
    expect(removed.index.sequenceFolders.folders.folders).toEqual([]);
    expect(removed.index.byKindAndId[key]).toBeUndefined();
    expect(selectAllPointGroups(removed.index)[0].body.member_count).toEqual(0);
    expect(selectAllPointGroups(index)[0].body.member_count).toEqual(1);
  });

  it("updates the folder tree while sharing unrelated resources", () => {
    const folder = fakeFolder({ id: 402, color: "gray" });
    const plant = fakePlant();
    const state = buildResourceIndex([folder, plant]);
    const next = resourceReducer(state, {
      type: Actions.EDIT_RESOURCE,
      payload: { uuid: folder.uuid, update: { color: "pink" } },
    });
    expect(next.index.sequenceFolders.folders.folders[0].color).toEqual("pink");
    expect(state.index.sequenceFolders.folders.folders[0].color).toEqual("gray");
    expect(folder.body.color).toEqual("gray");
    expect(next.index.references[plant.uuid])
      .toBe(state.index.references[plant.uuid]);
    expect(next.index.byKind.Point).toBe(state.index.byKind.Point);
  });

  it("toggles folder open state", () => {
    const folder = fakeFolder();
    folder.body.id = 1;
    const startingState = buildResourceIndex([folder]);
    (startingState.index.sequenceFolders.localMetaAttributes[1].open as unknown)
      = undefined;
    const action = { type: Actions.FOLDER_TOGGLE, payload: { id: 1 } };
    const newState = resourceReducer(startingState, action);
    expect(newState.index.sequenceFolders.localMetaAttributes[1].open)
      .toEqual(true);
  });
});

describe("findByUuid", () => {
  it("crashes on bad UUIDs", () => {
    expect(() => findByUuid(buildResourceIndex().index, "Nope!")).toThrow();
  });
});
