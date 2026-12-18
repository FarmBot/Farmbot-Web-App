import { botReducer, initialState } from "../reducer";
import { Actions } from "../../constants";
import { BotState } from "../interfaces";
import { defensiveClone } from "../../util";
import { stash } from "../../connectivity/data_consistency";
import { uuid } from "farmbot";
import { now } from "../connectivity/qos";

const statusOf = (state: BotState) => {
  return state.hardware.informational_settings.sync_status;
};

describe("botReducer", () => {
  it("returns the same state reference for unrelated actions", () => {
    const state = initialState();
    const result = botReducer(state, {
      type: "NO_HANDLER" as Actions,
      payload: undefined,
    });
    expect(result).toBe(state);
  });

  it("updates parent state only when connectivity changes", () => {
    const state = initialState();
    const result = botReducer(state, {
      type: Actions.PING_START,
      payload: { id: "ping" },
    });
    expect(result).not.toBe(state);
    expect(result.hardware).toBe(state.hardware);
    expect(result.connectivity).not.toBe(state.connectivity);
  });

  it("Starts / stops an update", () => {
    const step1 = botReducer(initialState(), {
      type: Actions.SETTING_UPDATE_START,
      payload: undefined
    });
    expect(step1.isUpdating).toBe(true);

    const step2 = botReducer(step1, {
      type: Actions.SETTING_UPDATE_END,
      payload: undefined
    });

    expect(step2.isUpdating).toBe(false);
  });

  it("sets and clears the demo busy state", () => {
    const state = initialState();
    const busy = botReducer(state, {
      type: Actions.DEMO_SET_BUSY, payload: true,
    });
    expect(busy.hardware.informational_settings.busy).toBeTruthy();

    const idle = botReducer(busy, {
      type: Actions.DEMO_SET_BUSY, payload: false,
    });
    expect(idle.hardware.informational_settings.busy).toBeFalsy();
    expect(busy.hardware.informational_settings.busy).toBeTruthy();
    expect(idle.hardware.location_data).toBe(state.hardware.location_data);
  });

  it("changes step size", () => {
    const state = botReducer(initialState(), {
      type: Actions.CHANGE_STEP_SIZE,
      payload: 23
    });
    expect(state.stepSize).toBe(23);
  });

  it("fetches OS update info", () => {
    const r = botReducer(initialState(), {
      type: Actions.FETCH_OS_UPDATE_INFO_OK,
      payload: { version: "1.2.3" }
    }).osUpdateVersion;
    expect(r).toBe("1.2.3");
  });

  it("fetches min OS feature data", () => {
    const r = botReducer(initialState(), {
      type: Actions.FETCH_MIN_OS_FEATURE_INFO_OK,
      payload: {}
    }).minOsFeatureData;
    expect(r).toEqual({});
  });

  it("fetches OS release notes", () => {
    const r = botReducer(initialState(), {
      type: Actions.FETCH_OS_RELEASE_NOTES_OK,
      payload: "notes"
    }).osReleaseNotes;
    expect(r).toEqual("notes");
  });

  it("handles status update", () => {
    const state = initialState();
    state.hardware.informational_settings.sync_status = "synced";
    const action = { type: Actions.STATUS_UPDATE, payload: state.hardware };
    const r = botReducer(state, action);
    expect(r.hardware.informational_settings.sync_status).toEqual("synced");
  });

  it("handles a status update without default nested objects", () => {
    const state = initialState();
    const payload = defensiveClone(state.hardware);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (payload as any).location_data;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (payload as any).informational_settings;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (payload as any).process_info;
    const action = { type: Actions.STATUS_UPDATE, payload };
    const r = botReducer(state, action);
    expect(r.hardware.location_data.position).toEqual({
      x: undefined,
      y: undefined,
      z: undefined,
    });
    expect(r.hardware.informational_settings).toEqual(expect.objectContaining({
      busy: false,
      locked: false,
      commit: "---",
    }));
    expect(r.hardware.process_info.farmwares).toEqual({});
  });

  it("resets hardware state when transitioning into maintenance mode.", () => {
    const state = initialState();
    const payload = defensiveClone(state.hardware);
    payload.informational_settings.sync_status = "maintenance";
    payload.location_data.position.x = -1;
    payload.location_data.position.y = -1;
    payload.location_data.position.z = -1;
    const action = { type: Actions.STATUS_UPDATE, payload };
    // Make the starting state different than initialState();
    const result = botReducer(state, action);
    // Resets .hardware to initialState()
    expect(result.hardware.location_data.position)
      .toEqual(initialState().hardware.location_data.position);
    expect(result.hardware.informational_settings.sync_status)
      .toBe("maintenance");
  });

  it("stashes/unstashes sync status based on connectivity", () => {
    const step1 = initialState();
    step1.statusStash = "booting";
    step1.hardware.informational_settings.sync_status = "synced";

    const go = (direction: "up" | "down", one: BotState) => {
      const id = uuid();
      const action1 = { type: Actions.PING_START, payload: { id } };
      const two = botReducer(one, action1);
      const type_ = (direction == "up") ? Actions.PING_OK : Actions.PING_NO;
      const action2 = { type: type_, payload: { id, at: now() } };

      return botReducer(two, action2);
    };

    const step2 = go("down", step1);
    expect(step2.statusStash).toBe(statusOf(step1));
    expect(statusOf(step2)).toBeUndefined();

    const step3 = go("down", step2);
    expect(step3.statusStash).toBe(statusOf(step1));
    expect(statusOf(step3)).toBeUndefined();

    const step4 = go("up", step3);
    expect(statusOf(step4)).toBe(step3.statusStash);
  });

  it("doesn't stash sync status", () => {
    const state = initialState();
    state.hardware.informational_settings.sync_status = "synced";
    state.connectivity.pings = {
      "a": { kind: "pending", start: 50 },
      "b": { kind: "complete", start: 100, end: 200 },
    };
    const action = { type: Actions.PING_NO, payload: { id: "a" } };
    const nextState = botReducer(state, action);
    expect(nextState.hardware.informational_settings.sync_status)
      .toEqual("synced");
  });

  it("clears pings", () => {
    const state = initialState();
    state.connectivity.pings = {
      "a": { kind: "pending", start: 50 },
      "b": { kind: "complete", start: 100, end: 200 },
    };
    const action = { type: Actions.CLEAR_PINGS, payload: undefined };
    const nextState = botReducer(state, action);
    expect(nextState.connectivity.pings).toEqual({});
  });

  it("handles STASH_STATUS / _RESOURCE_NO", () => {
    const step1 = initialState();
    step1.statusStash = "booting";
    step1.hardware.informational_settings.sync_status = "synced";
    const step2 = botReducer(step1, stash());
    expect(step2.statusStash).toBe(statusOf(step1));
    const no = { type: Actions._RESOURCE_NO, payload: undefined };
    const step3 = botReducer(step2, no);
    expect(statusOf(step3)).toBe(step3.statusStash);
  });

  it("sets needs version check flag", () => {
    const state = initialState();
    state.needVersionCheck = true;
    const action = { type: Actions.SET_NEEDS_VERSION_CHECK, payload: false };
    const r = botReducer(state, action);
    expect(r.needVersionCheck).toEqual(false);
  });

  it("sets sent malformed message notification flag", () => {
    const state = initialState();
    state.alreadyToldUserAboutMalformedMsg = true;
    const action = {
      type: Actions.SET_MALFORMED_NOTIFICATION_SENT, payload: false,
    };
    const r = botReducer(state, action);
    expect(r.alreadyToldUserAboutMalformedMsg).toEqual(false);
  });

  it("toggles demo pin: undefined", () => {
    const state = initialState();
    state.hardware.pins = {};
    const action = { type: Actions.DEMO_TOGGLE_PIN, payload: 13 };
    const r = botReducer(state, action);
    expect(r.hardware.pins).toEqual({ 13: { value: 1, mode: 0 } });
  });

  it("toggles demo pin: defined", () => {
    const state = initialState();
    state.hardware.pins = { 13: { value: 1, mode: 0 } };
    const action = { type: Actions.DEMO_TOGGLE_PIN, payload: 13 };
    const r = botReducer(state, action);
    expect(r.hardware.pins).toEqual({ 13: { value: 0, mode: 0 } });
  });

  it("writes demo pin: digital", () => {
    const state = initialState();
    const action = {
      type: Actions.DEMO_WRITE_PIN,
      payload: { pin: 13, mode: "digital", value: 1 },
    };
    const r = botReducer(state, action);
    expect(state.hardware.pins).toEqual({});
    expect(r.hardware.jobs).toBe(state.hardware.jobs);
    expect(r.hardware.pins).toEqual({ 13: { value: 1, mode: 0 } });
  });

  it("writes demo pin: analog", () => {
    const state = initialState();
    const action = {
      type: Actions.DEMO_WRITE_PIN,
      payload: { pin: 13, mode: "analog", value: 1 },
    };
    const r = botReducer(state, action);
    expect(r.hardware.pins).toEqual({ 13: { value: 1, mode: 1 } });
  });

  it("updates demo position independently of pins and configuration", () => {
    const state = initialState();
    state.hardware.pins = { 13: { value: 1, mode: 0 } };
    const action = {
      type: Actions.DEMO_SET_POSITION,
      payload: { x: 1, y: 2, z: 3 },
    };
    const r = botReducer(state, action);
    expect(r.hardware.location_data.position).toEqual({ x: 1, y: 2, z: 3 });
    expect(state.hardware.location_data.position.x).toBeUndefined();
    expect(r.hardware.pins).toBe(state.hardware.pins);
    expect(r.hardware.configuration).toBe(state.hardware.configuration);

    const toggled = botReducer(r, { type: Actions.DEMO_TOGGLE_PIN, payload: 13 });
    expect(toggled.hardware.pins[13]?.value).toEqual(0);
    expect(r.hardware.pins[13]?.value).toEqual(1);
  });

  it("sets demo state", () => {
    const state = initialState();
    const action = { type: Actions.DEMO_SET_STATE, payload: undefined };
    const r = botReducer(state, action);
    expect(r.hardware.informational_settings).toEqual(expect.objectContaining({
      uptime: 12345,
      sync_status: "synced",
      wifi_level_percent: 98,
      wifi_level: -48,
      video_devices: "1,0",
      throttled: "0x0",
      soc_temp: 50,
      scheduler_usage: 1,
      memory_usage: 50,
      disk_usage: 20,
      cpu_usage: 1,
      firmware_version: "6.6.26.K",
    }));
  });

  it("set job progress", () => {
    const state = initialState();
    const action = {
      type: Actions.DEMO_SET_JOB_PROGRESS,
      payload: ["job", { percent: 1, status: "working", time: 50 }],
    };
    const r = botReducer(state, action);
    expect(state.hardware.jobs).toEqual({});
    expect(r.hardware.pins).toBe(state.hardware.pins);
    expect(r.hardware.jobs).toEqual({
      job: {
        percent: 1,
        status: "working",
        time: 50,
      }
    });
  });

  it("sets emergency stop", () => {
    const state = initialState();
    const action = { type: Actions.DEMO_SET_ESTOP, payload: true };
    const r = botReducer(state, action);
    expect(r.hardware.informational_settings.locked).toEqual(true);
  });

  it("unsets emergency stop", () => {
    const state = initialState();
    state.hardware.informational_settings.locked = true;
    const action = { type: Actions.DEMO_SET_ESTOP, payload: false };
    const r = botReducer(state, action);
    expect(r.hardware.informational_settings.locked).toEqual(false);
  });

  it("sets demo queue length", () => {
    const state = initialState();
    const action = { type: Actions.DEMO_SET_QUEUE_LENGTH, payload: 5 };
    const r = botReducer(state, action);
    expect(state.demoQueueLength).toEqual(0);
    expect(r.hardware).toBe(state.hardware);
    expect(r.demoQueueLength).toEqual(5);
  });
});
