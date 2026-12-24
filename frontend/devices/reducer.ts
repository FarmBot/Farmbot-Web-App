import {
  BotState,
  HardwareState,
  MinOsFeatureLookup,
  OsUpdateInfo,
} from "./interfaces";
import { generateReducer } from "../redux/generate_reducer";
import { Actions } from "../constants";
import { maybeNegateStatus } from "../connectivity/maybe_negate_status";
import { ReduxAction } from "../redux/interfaces";
import {
  connectivityReducer, PingResultPayload, recentPingOk,
} from "../connectivity/reducer";
import { defensiveClone, versionOK } from "../util";
import { updateMotorHistoryArray } from "../controls/move/motor_position_plot";
import { PercentageProgress, Xyz } from "farmbot";

const afterEach = (state: BotState, a: ReduxAction<unknown>) => {
  const connectivity = connectivityReducer(state.connectivity, a);
  return connectivity === state.connectivity
    ? state
    : { ...state, connectivity };
};

export const initialState = (): BotState => ({
  consistent: true,
  stepSize: 100,
  hardware: {
    mcu_params: {},
    jobs: {},
    location_data: {
      "position": {
        x: undefined,
        y: undefined,
        z: undefined
      },
      "scaled_encoders": {
        x: undefined,
        y: undefined,
        z: undefined
      },
      "raw_encoders": {
        x: undefined,
        y: undefined,
        z: undefined
      },
    },
    pins: {},
    configuration: {},
    informational_settings: {
      busy: false,
      locked: false,
      commit: "---",
      target: "---",
      env: "---",
      node_name: "---",
      firmware_commit: "---",
    },
    user_env: {},
    process_info: {
      farmwares: {},
    }
  },
  dirty: false,
  osUpdateVersion: undefined,
  minOsFeatureData: undefined,
  osReleaseNotes: undefined,
  connectivity: {
    uptime: {
      "bot.mqtt": undefined,
      "user.mqtt": undefined,
      "user.api": undefined
    },
    pings: {}
  },
  needVersionCheck: true,
  alreadyToldUserAboutMalformedMsg: false,
  demoQueueLength: 0,
});

const cloneBotState = (state: BotState, action: ReduxAction<unknown>) => {
  const { hardware } = state;
  switch (action.type) {
    case Actions.DEMO_SET_QUEUE_LENGTH:
      return { ...state };
    case Actions.DEMO_SET_POSITION:
      return {
        ...state,
        hardware: { ...hardware, location_data: { ...hardware.location_data } },
      };
    case Actions.DEMO_SET_JOB_PROGRESS:
      return { ...state, hardware: { ...hardware, jobs: { ...hardware.jobs } } };
    case Actions.DEMO_WRITE_PIN:
      return { ...state, hardware: { ...hardware, pins: { ...hardware.pins } } };
    case Actions.DEMO_SET_BUSY:
      return {
        ...state,
        hardware: {
          ...hardware,
          informational_settings: { ...hardware.informational_settings },
        },
      };
    default:
      return defensiveClone(state);
  }
};

export const botReducer = generateReducer<BotState>(initialState(), cloneBotState)
  .afterEach(afterEach)
  .add<boolean>(Actions.SET_CONSISTENCY, (s, a) => {
    s.consistent = a.payload;
    s.hardware.informational_settings.sync_status = maybeNegateStatus({
      consistent: s.consistent,
      syncStatus: s.hardware.informational_settings.sync_status,
      fbosVersion: s.hardware.informational_settings.controller_version,
    });
    return s;
  })
  .add<void>(Actions.SETTING_UPDATE_START, (s) => {
    s.isUpdating = true;
    return s;
  })
  .add<void>(Actions.SETTING_UPDATE_END, (s) => {
    s.isUpdating = false;
    return s;
  })
  .add<number>(Actions.CHANGE_STEP_SIZE, (s, a) => {
    return Object.assign({}, s, {
      stepSize: a.payload
    });
  })
  .add<OsUpdateInfo>(Actions.FETCH_OS_UPDATE_INFO_OK, (s, { payload }) => {
    s.osUpdateVersion = payload.version;
    return s;
  })
  .add<MinOsFeatureLookup>(Actions.FETCH_MIN_OS_FEATURE_INFO_OK,
    (s, { payload }) => {
      s.minOsFeatureData = payload;
      return s;
    })
  .add<string>(Actions.FETCH_OS_RELEASE_NOTES_OK,
    (s, { payload }) => {
      s.osReleaseNotes = payload;
      return s;
    })
  .add<HardwareState>(Actions.STATUS_UPDATE, statusHandler)
  .add<void>(Actions.STASH_STATUS, (s) => {
    stash(s);
    return s;
  })
  .add<boolean>(Actions.SET_NEEDS_VERSION_CHECK, (s, { payload }) => {
    s.needVersionCheck = payload;
    return s;
  })
  .add<boolean>(Actions.SET_MALFORMED_NOTIFICATION_SENT, (s, { payload }) => {
    s.alreadyToldUserAboutMalformedMsg = payload;
    return s;
  })
  .add<void>(Actions._RESOURCE_NO, (s) => {
    unstash(s);
    return s;
  })
  .add<number>(Actions.DEMO_TOGGLE_PIN, (s, { payload }) => {
    const pin = s.hardware.pins[payload] ??= { value: 0, mode: 0 };
    pin.value = Number(!pin.value);
    return s;
  })
  .add<{ pin: number, mode: string, value: number }>(Actions.DEMO_WRITE_PIN,
    (s, { payload }) => {
      const mode = payload.mode.toLowerCase() == "analog" ? 1 : 0;
      s.hardware.pins[payload.pin] = { mode, value: payload.value };
      return s;
    })
  .add<Record<Xyz, number>>(Actions.DEMO_SET_POSITION, (s, { payload }) => {
    s.hardware.location_data.position = payload;
    updateMotorHistoryArray({
      position: payload,
      raw_encoders: { x: undefined, y: undefined, z: undefined },
      scaled_encoders: payload,
    });
    return s;
  })
  .add<never>(Actions.DEMO_SET_STATE, (s) => {
    s.hardware.informational_settings.uptime = 12345;
    s.hardware.informational_settings.sync_status = "synced";
    s.hardware.informational_settings.wifi_level_percent = 98;
    s.hardware.informational_settings.wifi_level = -48;
    s.hardware.informational_settings.video_devices = "1,0";
    s.hardware.informational_settings.throttled = "0x0";
    s.hardware.informational_settings.soc_temp = 50;
    s.hardware.informational_settings.scheduler_usage = 1;
    s.hardware.informational_settings.memory_usage = 50;
    s.hardware.informational_settings.disk_usage = 20;
    s.hardware.informational_settings.cpu_usage = 1;
    s.hardware.informational_settings.firmware_version = "6.6.26.K";
    return s;
  })
  .add<[string, PercentageProgress]>(Actions.DEMO_SET_JOB_PROGRESS,
    (s, { payload }) => {
      s.hardware.jobs[payload[0]] = payload[1];
      return s;
    })
  .add<boolean>(Actions.DEMO_SET_ESTOP, (s, { payload }) => {
    s.hardware.informational_settings.locked = payload;
    s.hardware.informational_settings.busy = false;
    s.hardware.pins = {};
    s.hardware.jobs = {};
    s.demoQueueLength = 0;
    return s;
  })
  .add<number>(Actions.DEMO_SET_QUEUE_LENGTH, (s, { payload }) => {
    s.demoQueueLength = payload;
    return s;
  })
  .add<boolean>(Actions.DEMO_SET_BUSY, (s, { payload }) => {
    s.hardware.informational_settings.busy = payload;
    return s;
  })
  .add<PingResultPayload>(Actions.PING_OK, (s) => {
    // Going from "down" to "up"
    const currentState = s.connectivity.uptime["bot.mqtt"];
    const backOnline = currentState && currentState.state === "down";
    backOnline && unstash(s);
    return s;
  })
  .add<PingResultPayload>(Actions.PING_NO, (s, { payload }) => {
    if (!recentPingOk(s.connectivity.pings, payload.id)) {
      stash(s);
      s.hardware.informational_settings.sync_status = undefined;
    }
    return s;
  });

/** Mutate syncStatus when transitioning from consistent to inconsistent. */
const stash = (s: BotState) => {
  const botStatus = s.hardware.informational_settings.sync_status;
  botStatus && (s.statusStash = botStatus);
};

/** Put the old syncStatus back where it was after bot becomes consistent. */
const unstash = (s: BotState) =>
  s.hardware.informational_settings.sync_status = s.statusStash;

function statusHandler(state: BotState,
  action: ReduxAction<HardwareState>): BotState {
  const { payload } = action;
  const emptyHardware = initialState().hardware;
  state.hardware = {
    ...emptyHardware,
    ...payload,
    location_data: {
      ...emptyHardware.location_data,
      ...payload.location_data,
    },
    informational_settings: {
      ...emptyHardware.informational_settings,
      ...payload.informational_settings,
    },
    process_info: {
      ...emptyHardware.process_info,
      ...payload.process_info,
    },
  };

  updateMotorHistoryArray(state.hardware.location_data);

  const { informational_settings } = state.hardware;
  const syncStatus = informational_settings.sync_status;
  /** USE CASE: You reboot the bot. The old state values are still hanging
   * around. You think the bot is broke, but it isn't. The FE is holding on
   * to stale data. */
  if (syncStatus === "maintenance") {
    const emptyState = initialState();
    state.hardware = emptyState.hardware;
    state.hardware.informational_settings.sync_status = "maintenance";
    return state;
  }

  const info = {
    consistent: state.consistent,
    syncStatus,
    fbosVersion: informational_settings.controller_version,
  };
  state.consistent = info.consistent;
  info.consistent = state.consistent;

  const nextSyncStatus = maybeNegateStatus(info);

  versionOK(informational_settings.controller_version);
  state.hardware.informational_settings.sync_status = nextSyncStatus;
  return state;
}
