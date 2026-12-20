import {
  ALLOWED_CHANNEL_NAMES,
  MoveBodyItem,
  ParameterApplication,
  PercentageProgress,
} from "farmbot";
import { error, info } from "../../toast/toast";
import { store } from "../../redux/store";
import { Actions } from "../../constants";
import { TOAST_OPTIONS } from "../../toast/constants";
import {
  Action, DemoMovementCommand, XyzNumber,
} from "./interfaces";
import * as crud from "../../api/crud";
import { getDeviceAccountSettings } from "../../resources/selectors";
import { UnknownAction } from "redux";
import {
  getFbosSettings, getFirmwareSettings, getGardenSize, getSoilHeight,
} from "./stubs";
import { clamp, random, range } from "lodash";
import { Point } from "farmbot/dist/resources/api_resources";
import { getActionMovementSpeed } from "./movement_speed";
import { calculateMove } from "./calculate_move";
import { t } from "../../i18next_wrapper";
import { API } from "../../api";
import { isMessageType } from "../../sequences/interfaces";
import {
  cancelDemoMovement, demoMovementActive, getDemoMovementStopVersion,
  getDemoMovementPosition, startDemoMovement,
} from "./movement";
import { perfCount } from "../../performance/perf";
import { DEMO_CAMERA_OPERATION_DURATION_MS } from
  "../../three_d_garden/config";
import { getEnv } from "../../farmware/state_to_props";
import { envGet, prepopulateEnv } from "../../photos/remote_env/selectors";

const clampTarget = (target: XyzNumber): XyzNumber => {
  const firmwareConfig = getFirmwareSettings();
  const bounds = getGardenSize();
  const clamped = {
    x: clamp(target.x, 0, bounds.x),
    y: clamp(target.y, 0, bounds.y),
    z: firmwareConfig.movement_home_up_z
      ? clamp(target.z, -bounds.z, 0)
      : clamp(target.z, 0, bounds.z),
  };
  return clamped;
};

const current = {
  x: 0,
  y: 0,
  z: 0,
};

const isSerializedPosition = (value: unknown): boolean => {
  if (typeof value != "string") { return false; }
  try {
    const position = JSON.parse(value) as Partial<XyzNumber>;
    return typeof position.x == "number"
      && typeof position.y == "number"
      && typeof position.z == "number";
  } catch {
    return false;
  }
};

const interpolatePosition = (
  message: string,
  position: XyzNumber,
): string => message.replace(
  /{{\s*([xyz])\s*}}/g,
  (_, axis: keyof XyzNumber) => `${position[axis]}`,
);

// The TOP_LEFT demo camera origin rotates the 640x480 image footprint 90deg.
const DEMO_CAMERA_VIEW_HALF_X = 240;
const DEMO_CAMERA_VIEW_HALF_Y = 320;

const weedDetectorUsesGardenBounds = () => !!envGet(
  "WEED_DETECTOR_use_bounds",
  prepopulateEnv(getEnv(store.getState().resources.index)),
);

const cameraViewAxisRange = (
  center: number,
  radius: number,
  axisLength: number,
) =>
  [
    clamp(center - radius, 0, axisLength),
    clamp(center + radius, 0, axisLength),
  ];

const randomPointInCameraView = (
  center: XyzNumber,
  useGardenBounds: boolean,
) => {
  if (!useGardenBounds) {
    return {
      x: center.x + random(
        -DEMO_CAMERA_VIEW_HALF_X,
        DEMO_CAMERA_VIEW_HALF_X,
      ),
      y: center.y + random(
        -DEMO_CAMERA_VIEW_HALF_Y,
        DEMO_CAMERA_VIEW_HALF_Y,
      ),
    };
  }
  const gardenSize = getGardenSize();
  const [xMin, xMax] = cameraViewAxisRange(
    center.x,
    DEMO_CAMERA_VIEW_HALF_X,
    gardenSize.x,
  );
  const [yMin, yMax] = cameraViewAxisRange(
    center.y,
    DEMO_CAMERA_VIEW_HALF_Y,
    gardenSize.y,
  );
  return {
    x: random(xMin, xMax),
    y: random(yMin, yMax),
  };
};

// Points::Create counts every point, including tools. Stress demos can
// start over that limit. Still show the simulated camera results locally.
const POINT_LIMIT = 1000;

export const setCurrent = (position: XyzNumber) => {
  current.x = position.x;
  current.y = position.y;
  current.z = position.z;
};

export interface ExpandedActionsResult {
  actions: Action[];
  current: XyzNumber;
}

export const expandActionsFromPosition = (
  actions: Action[],
  variables: ParameterApplication[] | undefined,
  startPosition: XyzNumber,
): ExpandedActionsResult => {
  const expanded: Action[] = [];
  const expansionCurrent = { ...startPosition };
  const setExpansionCurrent = (position: XyzNumber) => {
    expansionCurrent.x = position.x;
    expansionCurrent.y = position.y;
    expansionCurrent.z = position.z;
  };
  const addPosition = (position: XyzNumber, speed?: XyzNumber) => {
    expanded.push({
      type: "animated_move_absolute",
      args: [position.x, position.y, position.z],
      ...(speed && { speed }),
    });
  };
  const start = () => { expanded.push({ type: "busy", args: [1] }); };
  const stop = () => { expanded.push({ type: "busy", args: [0] }); };
  // eslint-disable-next-line complexity
  actions.map(action => {
    switch (action.type) {
      case "move_absolute":
        const moveAbsoluteTarget = clampTarget({
          x: action.args[0] as number,
          y: action.args[1] as number,
          z: action.args[2] as number,
        });
        start();
        addPosition(moveAbsoluteTarget, getActionMovementSpeed(action));
        stop();
        setExpansionCurrent(moveAbsoluteTarget);
        break;
      case "move_relative":
        const moveRelativeTarget = clampTarget({
          x: expansionCurrent.x + (action.args[0] as number),
          y: expansionCurrent.y + (action.args[1] as number),
          z: expansionCurrent.z + (action.args[2] as number),
        });
        start();
        addPosition(moveRelativeTarget, getActionMovementSpeed(action));
        stop();
        setExpansionCurrent(moveRelativeTarget);
        break;
      case "_move":
        const moveItems = JSON.parse("" + action.args[0]) as MoveBodyItem[];
        const { moves, warnings, speed } =
          calculateMove(
            moveItems,
            expansionCurrent,
            action.variables || variables,
          );
        warnings.length > 0 && expanded.push({
          type: "send_message",
          args: [
            "warn",
            `not yet supported: ${warnings.join(", ")}`,
            "",
            JSON.stringify(expansionCurrent),
          ],
        });
        const actualMoveTargets = moves.map(clampTarget);
        start();
        actualMoveTargets.map(actualMoveTarget => {
          addPosition(actualMoveTarget, speed);
          setExpansionCurrent(actualMoveTarget);
        });
        stop();
        break;
      case "send_message":
        const sendMessageArgs = [...action.args];
        if (!isSerializedPosition(sendMessageArgs[3])) {
          sendMessageArgs[3] = JSON.stringify(expansionCurrent);
        }
        expanded.push({ type: "send_message", args: sendMessageArgs });
        break;
      case "take_photo":
      case "calibrate_camera":
      case "detect_weeds":
      case "measure_soil_height":
        if (action.type == "take_photo" && action.args.length == 3) {
          expanded.push({
            type: action.type,
            args: [...action.args],
          });
          break;
        }
        const MSGS = {
          "take_photo": "Taking photo",
          "calibrate_camera": "Calibrating camera",
          "detect_weeds": "Running weed detector",
          "measure_soil_height": "Executing Measure Soil Height",
        };
        const WAIT_MS = {
          "take_photo": 2000,
          "calibrate_camera": DEMO_CAMERA_OPERATION_DURATION_MS,
          "detect_weeds": DEMO_CAMERA_OPERATION_DURATION_MS,
          "measure_soil_height": DEMO_CAMERA_OPERATION_DURATION_MS,
        };
        expanded.push({
          type: "send_message",
          args: [
            "info",
            MSGS[action.type],
            "",
            JSON.stringify(expansionCurrent),
            3,
          ],
        });
        expanded.push({
          type: "wait_ms",
          args: [WAIT_MS[action.type]],
        });
        if (action.type === "calibrate_camera") {
          expanded.push({
            type: "send_message",
            args: [
              "success",
              "Camera calibration complete.",
              "toast",
              JSON.stringify(expansionCurrent),
              3,
            ],
          });
          break;
        }
        if (action.type === "take_photo") {
          expanded.push({
            type: "take_photo",
            args: [
              expansionCurrent.x,
              expansionCurrent.y,
              expansionCurrent.z,
            ],
          });
          expanded.push({
            type: "send_message",
            args: [
              "info",
              "Uploaded image:",
              "",
              JSON.stringify(expansionCurrent),
              3,
            ],
          });
          break;
        }
        const points: Point[] = [];
        if (action.type === "measure_soil_height") {
          const body: Point = {
            name: "Soil Height",
            pointer_type: "GenericPointer",
            x: expansionCurrent.x,
            y: expansionCurrent.y,
            z: (getFbosSettings().soil_height ?? -500)
              + random(-50, 50),
            meta: { at_soil_level: "true" },
            radius: 0,
          };
          points.push(body);
        }
        if (action.type === "detect_weeds") {
          const useGardenBounds = weedDetectorUsesGardenBounds();
          range(random(2, 5)).map(() => {
            const position = randomPointInCameraView(
              expansionCurrent,
              useGardenBounds,
            );
            const body: Point = {
              name: "Weed",
              pointer_type: "Weed",
              x: position.x,
              y: position.y,
              z: Math.round(getSoilHeight(position.x, position.y)),
              meta: { color: "red", created_by: "plant-detection" },
              radius: random(10, 30),
              plant_stage: "pending",
            };
            points.push(body);
          });
        }
        expanded.push({
          type: "camera_points",
          args: points.map(p => JSON.stringify(p)),
        });
        break;
      case "find_home":
      case "go_to_home":
        const axisInput = action.args[0] as string;
        const axes = axisInput == "all" ? ["z", "y", "x"] : [axisInput];
        start();
        axes.map(axis => {
          const homeTarget = {
            x: axis == "x" ? 0 : expansionCurrent.x,
            y: axis == "y" ? 0 : expansionCurrent.y,
            z: axis == "z" ? 0 : expansionCurrent.z,
          };
          addPosition(homeTarget);
          setExpansionCurrent(homeTarget);
        });
        stop();
        break;
      case "read_pin":
        if (action.args[1] == "digital") { break; }
        const pin = action.args[0] as number;
        expanded.push({
          type: "sensor_reading",
          args: [
            pin,
            expansionCurrent.x,
            expansionCurrent.y,
            expansionCurrent.z,
          ],
        });
        expanded.push({
          type: "write_pin",
          args: [
            pin,
            "analog",
            random(0, 1024),
          ],
        });
        break;
      case "animated_move_absolute":
        const expandedMoveTarget = {
          x: action.args[0] as number,
          y: action.args[1] as number,
          z: action.args[2] as number,
        };
        addPosition(expandedMoveTarget, getActionMovementSpeed(action));
        setExpansionCurrent(expandedMoveTarget);
        break;
      default:
        expanded.push({ type: action.type, args: [...action.args] });
        break;
    }
  });
  return {
    actions: expanded,
    current: { ...expansionCurrent },
  };
};

export const getPinValuesAfterActions = (
  actions: Action[],
  startPins?: Record<number, number>,
): Record<number, number> => {
  const pins = startPins
    ? { ...startPins }
    : Object.fromEntries(
      Object.entries(store.getState().bot.hardware.pins || {})
        .map(([pin, state]) => [pin, state?.value ?? 0]));
  actions.forEach(action => {
    const pin = action.args[0] as number;
    if (action.type == "write_pin") {
      pins[pin] = action.args[2] as number;
    } else if (action.type == "toggle_pin") {
      pins[pin] = Number(!(pins[pin] ?? 0));
    }
  });
  return pins;
};

export const homesAllAxes = (action: Action) =>
  (action.type == "find_home" || action.type == "go_to_home")
  && action.args[0] == "all";

export const getPositionAfterActions = (
  actions: Action[],
  variables: ParameterApplication[] | undefined,
  startPosition?: XyzNumber,
): XyzNumber | undefined => {
  const position = startPosition
    || (demoMovementActive() && getDemoMovementPosition())
    || store.getState().bot.hardware.location_data?.position;
  if (typeof position?.x != "number"
    || typeof position.y != "number"
    || typeof position.z != "number") {
    // Homing all axes establishes a position even on a fresh demo.
    const home = actions.findIndex(homesAllAxes);
    if (home < 0) { return undefined; }
    return getPositionAfterActions(actions.slice(home + 1), variables,
      { x: 0, y: 0, z: 0 });
  }
  const movementActions = actions.filter(action => [
    "move_absolute", "move_relative", "_move", "find_home", "go_to_home",
    "animated_move_absolute",
  ].includes(action.type));
  return expandActionsFromPosition(movementActions, variables, {
    x: position.x,
    y: position.y,
    z: position.z,
  }).current;
};

export const expandActions = (
  actions: Action[],
  variables: ParameterApplication[] | undefined,
  stashedCurrentPosition?: XyzNumber,
): Action[] => {
  const startPosition = stashedCurrentPosition || current;
  const result = expandActionsFromPosition(actions, variables, startPosition);
  if (!stashedCurrentPosition) { setCurrent(result.current); }
  return result.actions;
};

interface Scheduled {
  func(done: () => void): (() => void) | undefined;
  delay: number;
}
const pending: Scheduled[] = [];
let currentTimer: ReturnType<typeof setTimeout> | undefined = undefined;
let activeCancellation: (() => void) | undefined;
let activeToken = 0;
let actionRunning = false;

export const syncCurrentFromBotPosition = () => {
  if (pending.length > 0 || actionRunning || demoMovementActive()) { return; }
  const position = store.getState().bot.hardware.location_data?.position;
  if (typeof position?.x != "number" ||
    typeof position.y != "number" ||
    typeof position.z != "number") { return; }
  setCurrent({ x: position.x, y: position.y, z: position.z });
};

export const eStop = () => {
  planning = undefined;
  activeToken++;
  pending.length = 0;
  actionRunning = false;
  currentTimer && clearTimeout(currentTimer);
  currentTimer = undefined;
  activeCancellation?.();
  activeCancellation = undefined;
  const stoppedPosition = cancelDemoMovement();
  if (stoppedPosition) {
    perfCount("bot.demoPositionPublish");
    store.dispatch({
      type: Actions.DEMO_SET_POSITION,
      payload: stoppedPosition,
    });
    setCurrent(stoppedPosition);
  }
  store.dispatch({
    type: Actions.DEMO_SET_ESTOP,
    payload: true,
  });
};

// Yield between bursts so a long stream of messages can still be stopped.
const MAX_LOG_BATCH = 10;

// Keep the active log at the front while other batches become due.
const pendingLogSaves: string[] = [];
const saveNextLog = async () => {
  const uuid = pendingLogSaves[0];
  // A refresh can replace the local logs while a save is pending.
  if (store.getState().resources.index.references[uuid]) {
    try {
      await store.dispatch(crud.save(uuid) as unknown as UnknownAction);
    } catch {
      // The save action reports the failure. Continue with the other logs.
    }
  }
  pendingLogSaves.shift();
  // Give the browser a chance to paint between requests.
  if (pendingLogSaves.length) { setTimeout(() => { void saveNextLog(); }); }
};

const sendMessages = (messages: Action[]) => {
  const logs = messages.flatMap(({ args }) => {
    const type = "" + args[0];
    if (!isMessageType(type)) {
      error(`Invalid message type: ${type}`);
      return [];
    }
    const channels = ("" + args[2]).split(",") as ALLOWED_CHANNEL_NAMES[];
    const position = JSON.parse("" + args[3]) as XyzNumber;
    const message = interpolatePosition("" + args[1], position);
    if (channels.includes("toast")) {
      info(message, TOAST_OPTIONS()[type]);
    }
    return crud.init("Log", {
      message, type, ...position, channels, verbosity: args[4] as number,
    }).payload;
  });
  if (!logs.length) { return; }
  store.dispatch({ type: Actions.BATCH_INIT, payload: logs });
  setTimeout(() => {
    const idle = pendingLogSaves.length == 0;
    pendingLogSaves.push(...logs.map(log => log.uuid));
    if (idle) { void saveNextLog(); }
  }, 20000);
};

export const runActions = (
  actions: Action[],
) => {
  let delay = 0;
  let notified = false;
  let messages: Action[] = [];
  actions.forEach((action, i) => {
    const estopped =
      store.getState().bot.hardware.informational_settings.locked;
    if (estopped && action.type !== "emergency_unlock") {
      if (!notified) {
        info(t("Command not available while locked."), {
          ...TOAST_OPTIONS().error,
          title: t("Emergency stop active"),
        });
        notified = true;
      }
      return;
    }
    if (action.type == "wait_ms") {
      delay += action.args[0] as number;
      return;
    }
    if (action.type == "animated_move_absolute") {
      const position = {
        x: action.args[0] as number,
        y: action.args[1] as number,
        z: action.args[2] as number,
      };
      pending.push({
        delay,
        func: done => startDemoMovement(
          position, done, getActionMovementSpeed(action)),
      });
      delay = 0;
      runNext();
      return;
    }
    // eslint-disable-next-line complexity
    const getFunc = () => {
      switch (action.type) {
        case "send_message":
          messages.push(action);
          if (messages.length < MAX_LOG_BATCH &&
            actions[i + 1]?.type == "send_message") { return; }
          const batch = messages;
          messages = [];
          return () => sendMessages(batch);
        case "print":
          return () => {
            console.log(action.args[0]);
          };
        case "take_photo":
          return () => {
            const timestamp = (new Date()).toISOString();
            store.dispatch(crud.initSave("Image", {
              attachment_url: API.current.baseUrl + "/soil.png",
              created_at: timestamp,
              meta: {
                x: action.args[0] as number,
                y: action.args[1] as number,
                z: action.args[2] as number,
                name: "demo.png",
              },
            }) as unknown as UnknownAction);
          };
        case "emergency_lock":
          return eStop;
        case "emergency_unlock":
          return () => {
            store.dispatch({
              type: Actions.DEMO_SET_ESTOP,
              payload: false,
            });
          };
        case "busy":
          const busy = action.args[0] as number;
          return () => {
            store.dispatch({
              type: Actions.DEMO_SET_BUSY,
              payload: !!busy,
            });
          };
        case "toggle_pin":
          return () => {
            store.dispatch({
              type: Actions.DEMO_TOGGLE_PIN,
              payload: action.args[0] as number,
            });
          };
        case "sensor_reading":
          return () => {
            store.dispatch(crud.initSave("SensorReading", {
              pin: action.args[0] as number,
              mode: 1,
              x: action.args[1] as number,
              y: action.args[2] as number,
              z: action.args[3] as number,
              value: random(0, 1024),
              read_at: (new Date()).toISOString(),
            }) as unknown as UnknownAction);
          };
        case "write_pin":
          const pin = action.args[0] as number;
          const mode = action.args[1] as string;
          const value = action.args[2] as number;
          return () => {
            store.dispatch({
              type: Actions.DEMO_WRITE_PIN,
              payload: { pin, mode, value },
            });
          };
        case "set_job_progress":
          const job = "" + action.args[0];
          const percent = action.args[1] as number;
          const status = action.args[2];
          const time = action.args[3];
          const progress: PercentageProgress = {
            unit: "percent",
            percent: percent || 0,
            status: (status || "Working") as "working",
            type: "unknown",
            file_type: "",
            updated_at: (new Date()).valueOf() / 1000,
            time: (status == "Complete" ? undefined : time) as string,
          };
          return () => {
            store.dispatch({
              type: Actions.DEMO_SET_JOB_PROGRESS,
              payload: [job, progress],
            });
          };
        case "camera_points":
          return () => {
            const { byKind } = store.getState().resources.index;
            const points = action.args.map(p => JSON.parse("" + p) as Point);
            if (Object.keys(byKind.Point).length + points.length > POINT_LIMIT) {
              info(t("Point limit reached. Camera results will last until reload."));
              store.dispatch({
                type: Actions.BATCH_INIT,
                payload: points.map(p => crud.init("Point", p, true).payload),
              });
            } else {
              points.forEach(p => store.dispatch(
                crud.initSave("Point", p) as unknown as UnknownAction));
            }
          };
        case "create_point":
          const point = JSON.parse("" + action.args[0]) as Point;
          point.meta = point.meta || {};
          return () => {
            store.dispatch(
              crud.initSave("Point", point) as unknown as UnknownAction);
          };
        case "update_device":
          return () => {
            const device =
              getDeviceAccountSettings(store.getState().resources.index);
            store.dispatch(crud.edit(device, {
              mounted_tool_id: action.args[1] as number,
            }) as unknown as UnknownAction);
            store.dispatch(crud.save(device.uuid) as unknown as UnknownAction);
          };
      }
    };
    const func = getFunc();
    if (func) {
      pending.push({
        delay,
        func: done => {
          func();
          done();
          return undefined;
        },
      });
      delay = 0;
      runNext();
    }
  });
};

// Preserve command order across pauses, including jogs issued while planning.
let planning: Promise<void> | undefined;
export const runPlannedActions = (
  plan: Generator<void, Action[]> | Action[],
  variables: ParameterApplication[] | undefined,
) => {
  const version = getDemoMovementStopVersion();
  const resume = (start: boolean): Promise<void> | void => {
    if (version != getDemoMovementStopVersion()) { return; }
    if (start) { syncCurrentFromBotPosition(); }
    if (Array.isArray(plan)) {
      runActions(expandActions(plan, variables));
      return;
    }
    // A normal task gives rendering and input a turn. Boosted continuations
    // can run back-to-back for over 100 ms on a busy page.
    const deadline = performance.now() + 32;
    let step = plan.next();
    while (!step.done && performance.now() < deadline) { step = plan.next(); }
    if (!step.done) {
      const pause = window.scheduler?.postTask?.(() => undefined)
        ?? new Promise<void>(resolve => setTimeout(resolve, 0));
      return pause.then(() => resume(false));
    }
    runActions(expandActions(step.value, variables));
  };
  const start = () => resume(true);
  const result = planning ? planning.then(start, start) : start();
  if (result) {
    const queued = result.finally(() => {
      if (planning === queued) { planning = undefined; }
    });
    planning = queued;
    return queued;
  }
};

export const runDemoMovementCommand = (
  command: DemoMovementCommand,
) => {
  const action: Action = "position" in command
    ? {
      type: command.type,
      args: [
        command.position.x,
        command.position.y,
        command.position.z,
      ],
    }
    : {
      type: command.type,
      args: [command.axis],
    };
  return runPlannedActions([action], []);
};

const runNext = () => {
  if (currentTimer || actionRunning || pending.length === 0) {
    return;
  }
  const next = pending.shift() as Scheduled;
  const token = ++activeToken;
  actionRunning = true;
  currentTimer = setTimeout(() => {
    currentTimer = undefined;
    if (!actionRunning || token != activeToken) { return; }
    const done = () => {
      if (!actionRunning || token != activeToken) { return; }
      actionRunning = false;
      activeCancellation = undefined;
      store.dispatch({
        type: Actions.DEMO_SET_QUEUE_LENGTH,
        payload: pending.length,
      });
      runNext();
    };
    const cancellation = next.func(done);
    if (actionRunning && token == activeToken) {
      activeCancellation = cancellation;
    }
  }, next.delay);
};
