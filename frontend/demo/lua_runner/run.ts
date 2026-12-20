import { lua, lauxlib, lualib, to_luastring } from "fengari-web";
import {
  getDeviceAccountSettings,
  selectAllCurves,
  selectAllPeripherals,
  selectAllSensors,
  selectAllGenericPointers,
  selectAllPlantPointers,
  selectAllPoints, selectAllTools, selectAllToolSlotPointers,
  selectAllWeedPointers,
} from "../../resources/selectors";
import {
  ParameterApplication, PercentageProgress, RpcRequest, TaggedPoint, uuid, Xyz,
} from "farmbot";
import { store } from "../../redux/store";
import { sortGroupBy } from "../../point_groups/point_group_sort";
import { LUA_HELPERS } from "./lua";
import {
  clean, createRecursiveNotImplemented, csToLua, filterPoint, flattenLuaPath,
  jsToLua, luaTableToJs, luaToJs, moveAction, returnLuaRows,
} from "./util";
import { Action, XyzNumber } from "./interfaces";
import {
  DeviceAccountSettings, Point, PointGroupSortType,
} from "farmbot/dist/resources/api_resources";
import {
  getFbosSettings, getFirmwareSettings, getGardenSize, getSafeZ, getSoilHeight,
  getGroupPoints, getJob, getLocalTime,
  getDeviceStatus,
} from "./stubs";
import { error } from "../../toast/toast";
import { collectDemoSequenceActions } from "./index";
import { get, last } from "lodash";
import { XYZ } from "../../devices/constants";
import {
  getPinValuesAfterActions, getPositionAfterActions, homesAllAxes,
} from "./actions";

interface LuaResult {
  actions: Action[];
  returnValue: unknown;
}

// Share only the compiled helpers. Each run gets its own Lua state and globals.
let helperBytecode: Uint8Array | undefined;
const loadHelpers = (L: unknown) => {
  if (helperBytecode) {
    lauxlib.luaL_loadstring(L, helperBytecode);
    return;
  }
  // The chunk name is serialized into the bytecode and every new Lua state.
  const source = to_luastring(LUA_HELPERS);
  lauxlib.luaL_loadbuffer(L, source, source.length, to_luastring("@helpers.lua"));
  const bytes: number[] = [];
  lua.lua_dump(L, (_: unknown, chunk: Uint8Array) => {
    for (const byte of chunk) { bytes.push(byte); }
    return 0;
  }, undefined, false);
  helperBytecode = new Uint8Array(bytes);
};

const prepareLua =
  (
    depth: number,
    luaCode: string,
    variables: ParameterApplication[],
    currentPosition?: XyzNumber,
    currentPins?: Record<number, number>,
  ) => {
    const actions: Action[] = [];
    // Actions only append during planning. Advance from the last known
    // position instead of replaying the route on every status read.
    let positionIndex = 0;
    let predicted = currentPosition;
    const getCurrentPosition = () => {
      const next = positionIndex ? actions.slice(positionIndex) : actions;
      const position = getPositionAfterActions(next, variables, predicted);
      // Without an explicit start or a full home, the base can still be moving.
      if (position && (predicted || next.some(homesAllAxes))) {
        predicted = position;
        positionIndex = actions.length;
      }
      return position;
    };
    const getCurrentPinValues = () =>
      getPinValuesAfterActions(actions, currentPins);
    const L = lauxlib.luaL_newstate(); // stack: []
    const resources = store.getState().resources.index;
    let allPointsCache: ReturnType<typeof selectAllPoints> | undefined;
    // Lua plans the entire block before any queued device edits run.
    let mountedToolId: number | undefined;
    const mountedTool = () =>
      mountedToolId ?? getDeviceAccountSettings(resources).body.mounted_tool_id;
    let allToolSlotsCache: ReturnType<typeof selectAllToolSlotPointers> | undefined;
    let allToolsCache: ReturnType<typeof selectAllTools> | undefined;
    let allSensorsCache: ReturnType<typeof selectAllSensors> | undefined;
    let allPeripheralsCache: ReturnType<typeof selectAllPeripherals> | undefined;
    let allCurvesCache: ReturnType<typeof selectAllCurves> | undefined;
    let allPlantsCache: ReturnType<typeof selectAllPlantPointers> | undefined;
    let allWeedsCache: ReturnType<typeof selectAllWeedPointers> | undefined;
    let allGenericPointsCache:
      ReturnType<typeof selectAllGenericPointers> | undefined;
    const allPoints = () => allPointsCache ||= selectAllPoints(resources);
    const allToolSlots = () =>
      allToolSlotsCache ||= selectAllToolSlotPointers(resources);
    const allTools = () => allToolsCache ||= selectAllTools(resources);
    const allSensors = () => allSensorsCache ||= selectAllSensors(resources);
    const allPeripherals = () =>
      allPeripheralsCache ||= selectAllPeripherals(resources);
    const allCurves = () => allCurvesCache ||= selectAllCurves(resources);
    const allPlants = () =>
      allPlantsCache ||= selectAllPlantPointers(resources);
    const allWeeds = () => allWeedsCache ||= selectAllWeedPointers(resources);
    const allGenericPoints = () =>
      allGenericPointsCache ||= selectAllGenericPointers(resources);
    let apiPointsGetCache: Point[] | undefined;
    let apiToolSlotsCache: Point[] | undefined;
    const groupBodiesCache: Record<number, Point[]> = {};
    const groupIdsCache: Record<number, (number | undefined)[]> = {};

    lua.lua_newtable(L); // stack: [env]
    const envIndex: number = lua.lua_gettop(L);

    lauxlib.luaL_requiref(L, to_luastring("_G"), lualib.luaopen_base, 1);
    const gIndex = lua.lua_gettop(L);

    lua.lua_getfield(L, gIndex, to_luastring("error"));
    lua.lua_setfield(L, envIndex, to_luastring("error"));

    lua.lua_getfield(L, gIndex, to_luastring("type"));
    lua.lua_setfield(L, envIndex, to_luastring("type"));

    lua.lua_getfield(L, gIndex, to_luastring("tostring"));
    lua.lua_setfield(L, envIndex, to_luastring("tostring"));

    lua.lua_getfield(L, gIndex, to_luastring("tonumber"));
    lua.lua_setfield(L, envIndex, to_luastring("tonumber"));

    lua.lua_getfield(L, gIndex, to_luastring("pairs"));
    lua.lua_setfield(L, envIndex, to_luastring("pairs"));

    lua.lua_getfield(L, gIndex, to_luastring("ipairs"));
    lua.lua_setfield(L, envIndex, to_luastring("ipairs"));

    lua.lua_pop(L, 1); // stack: [env]

    lauxlib.luaL_requiref(L, to_luastring("math"), lualib.luaopen_math, 1);
    lua.lua_setfield(L, envIndex, to_luastring("math"));

    lauxlib.luaL_requiref(L, to_luastring("table"), lualib.luaopen_table, 1);
    lua.lua_setfield(L, envIndex, to_luastring("table"));

    lauxlib.luaL_requiref(L, to_luastring("string"), lualib.luaopen_string, 1);
    lua.lua_setfield(L, envIndex, to_luastring("string"));

    lua.lua_pushjsfunction(L, () => {
      let output = "";
      const n = lua.lua_gettop(L);
      for (let i = 1; i <= n; i++) {
        if (i > 1) { output += "\t"; }
        if (lua.lua_isstring(L, i)) {
          output += luaToJs(L, i);
        } else {
          output += JSON.stringify(luaToJs(L, i));
        }
      }
      actions.push({ type: "print", args: [output] });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("print"));

    lua.lua_pushjsfunction(L, () => {
      const input = luaToJs(L, 1);
      const output = JSON.stringify(input);
      jsToLua(L, output);
      return 1;
    });
    lua.lua_pushjsfunction(L, () => {
      const input = luaToJs(L, 1) as string;
      try {
        const output = JSON.parse(input);
        jsToLua(L, output);
      } catch {
        jsToLua(L, undefined);
      }
      return 1;
    });
    lua.lua_newtable(L);
    lua.lua_pushvalue(L, -3);
    lua.lua_setfield(L, -2, to_luastring("encode"));
    lua.lua_pushvalue(L, -2);
    lua.lua_setfield(L, -2, to_luastring("decode"));
    lua.lua_setfield(L, envIndex, to_luastring("json"));
    lua.lua_pop(L, 2);

    lua.lua_pushjsfunction(L, () => {
      const variableName = luaToJs(L, 1) as string;
      const n = variables
        .filter(variable => variable.args.label === variableName)
        .map(variable => variable.args.data_value)[0];
      switch (n?.kind) {
        case "numeric":
          jsToLua(L, n.args.number);
          break;
        case "text":
          jsToLua(L, n.args.string);
          break;
        case "coordinate":
          jsToLua(L, n.args);
          break;
        case "point":
          const point = allPoints()
            .find(p => p.body.id === n.args.pointer_id)?.body;
          jsToLua(L, clean(point));
          break;
        case "tool":
          const slot = allToolSlots()
            .find(ts => ts.body.tool_id === n.args.tool_id)?.body;
          jsToLua(L, clean(slot));
          break;
        default:
          actions.push({
            type: "send_message",
            args: [
              "error",
              `Variable "${variableName}" of type ${n?.kind} not implemented.`,
            ],
          });
          lua.lua_pushnil(L);
          break;
      }
      return 1;
    });
    lua.lua_setfield(L, envIndex, to_luastring("variable"));

    // stack: [env]
    lauxlib.luaL_requiref(L, to_luastring("os"), lualib.luaopen_os, 1);
    // stack: [env, os]
    const osIndex = lua.lua_gettop(L);
    lua.lua_newtable(L);
    const envOsIndex = lua.lua_gettop(L);
    lua.lua_getfield(L, osIndex, to_luastring("time"));
    const rawTime = lua.lua_toproxy(L, -1);
    lua.lua_pop(L, 1);
    lua.lua_pushjsfunction(L, () => {
      rawTime(L);
      lua.lua_call(L, 0, 1);
      const intTime = luaToJs(L, -1) as number;
      lua.lua_pop(L, 1);
      jsToLua(L, intTime + 0.0);
      return 1;
    });
    lua.lua_setfield(L, envOsIndex, to_luastring("time"));
    lua.lua_getfield(L, osIndex, to_luastring("date"));
    lua.lua_setfield(L, envOsIndex, to_luastring("date"));
    lua.lua_setfield(L, envIndex, to_luastring("os"));
    lua.lua_pop(L, 1); // stack: [env]

    lua.lua_pushjsfunction(L, () => {
      const timezone = getDeviceAccountSettings(resources).body.timezone
        || "Etc/UTC";
      const localTime = getLocalTime(timezone);
      const part = lua.lua_gettop(L) == 1 ? luaToJs(L, 1) : undefined;
      const fields: Record<string, number> = {
        year: localTime.year, month: localTime.month, day: localTime.day,
        hour: localTime.hour, minute: localTime.minute, second: localTime.second,
      };
      const value = typeof part == "string"
        && Object.prototype.hasOwnProperty.call(fields, part)
        ? fields[part]
        : localTime.iso8601;
      jsToLua(L, value);
      return 1;
    });
    lua.lua_setfield(L, envIndex, to_luastring("local_time"));

    // eslint-disable-next-line complexity
    lua.lua_pushjsfunction(L, () => {
      lua.lua_getfield(L, 1, to_luastring("method"));
      const rawMethod = lua.lua_isnil(L, -1)
        ? "GET"
        : luaToJs(L, -1) as string;
      const method = rawMethod.toUpperCase();
      lua.lua_pop(L, 1);

      lua.lua_getfield(L, 1, to_luastring("url"));
      const rawUrl = luaToJs(L, -1) as string;
      const url = rawUrl.replace(/\/$/, "");
      lua.lua_pop(L, 1);

      if (url == "/api/points" && method == "GET") {
        const points = allPoints();
        apiPointsGetCache ||= sortGroupBy("yx_alternating", points)
          .map(p => p.body).map(clean);
        // Keep the same point order without copying the garden into Lua
        // for each tool lookup.
        lua.lua_getfield(L, 1, to_luastring("_tool_slots"));
        const slotsOnly = lua.lua_toboolean(L, -1);
        lua.lua_pop(L, 1);
        if (slotsOnly) {
          apiToolSlotsCache ||= apiPointsGetCache.filter(point =>
            point.pointer_type == "ToolSlot");
          return returnLuaRows(L, apiToolSlotsCache);
        }
        return returnLuaRows(L, apiPointsGetCache);
      } else if (url == "/api/points" && method == "POST") {
        lua.lua_getfield(L, 1, to_luastring("body"));
        const body = luaToJs(L, -1) as object;
        lua.lua_pop(L, 1);
        const point = JSON.stringify(body);
        actions.push({ type: "create_point", args: [point] });
        jsToLua(L, true);
        return 1;
      } else if (method == "GET" && url == "/api/fbos_config") {
        jsToLua(L, clean(getFbosSettings()));
        return 1;
      } else if (method == "GET" && url == "/api/firmware_config") {
        jsToLua(L, clean(getFirmwareSettings()));
        return 1;
      } else if (method == "GET" && url == "/api/tools") {
        const results = allTools()
          .map(p => p.body).map(clean);
        return returnLuaRows(L, results);
      } else if (method == "GET" && url.startsWith("/api/curves")) {
        const curveId = parseInt("" + last(url.split("/")));
        const curve = allCurves()
          .map(curve => curve.body)
          .filter(curve => curve.id == curveId)[0];
        jsToLua(L, clean(curve));
        return 1;
      } else {
        actions.push({
          type: "send_message",
          args: [
            "error",
            `API call ${method} ${url} not implemented.`,
          ],
        });
        jsToLua(L, false);
        return 1;
      }
    });
    lua.lua_setfield(L, envIndex, to_luastring("api"));

    lua.lua_pushjsfunction(L, () => {
      const params = luaToJs(L, 1) as Partial<Record<string, string | number>>;
      const plants = allPlants()
        .map(plant => plant.body)
        .filter(filterPoint(params, "planted"))
        .map(clean);
      return returnLuaRows(L, plants);
    });
    lua.lua_setfield(L, envIndex, to_luastring("get_plants"));

    lua.lua_pushjsfunction(L, () => {
      const params = luaToJs(L, 1) as Partial<Record<string, string | number>>;
      const weeds = allWeeds()
        .map(weed => weed.body)
        .filter(filterPoint(params, "active"))
        .map(clean);
      return returnLuaRows(L, weeds);
    });
    lua.lua_setfield(L, envIndex, to_luastring("get_weeds"));

    lua.lua_pushjsfunction(L, () => {
      const params = luaToJs(L, 1) as Partial<Record<string, string | number>>;
      const points = allGenericPoints()
        .map(point => point.body)
        .filter(filterPoint(params, undefined))
        .map(clean);
      return returnLuaRows(L, points);
    });
    lua.lua_setfield(L, envIndex, to_luastring("get_generic_points"));

    ([
      ["get_peripheral", allPeripherals],
      ["get_sensor", allSensors],
    ] as const).forEach(([name, select]) => {
      lua.lua_pushjsfunction(L, () => {
        const params = luaToJs(L, 1) as Record<string, string | number>;
        if (params.label === undefined) { params.label = params.name; }
        const fields = ["id", "pin", "mode", "label", "type"] as const;
        const matches = select().filter(resource => fields.every(field =>
          params[field] === undefined || resource.body[field] === params[field]));
        if (matches.length !== 1) {
          const message = matches.length === 0
            ? `${name}(): No matching ${name.replace("get_", "")} found.`
            : `${name}(): Multiple matches found. Use more specific filters.`;
          actions.push({ type: "send_message", args: ["error", message, "toast"] });
          jsToLua(L, undefined);
          return 1;
        }
        const result = matches[0];
        jsToLua(L, clean({ ...result.body, name: result.body.label }));
        return 1;
      });
      lua.lua_setfield(L, envIndex, to_luastring(name));
    });

    lua.lua_pushjsfunction(L, () => {
      const groupId = luaToJs(L, 1) as number;
      groupBodiesCache[groupId] ||= getGroupPoints(resources, groupId)
        .map(point => point.body).map(clean);
      return returnLuaRows(L, groupBodiesCache[groupId]);
    });
    lua.lua_setfield(L, envIndex, to_luastring("get_group"));

    lua.lua_pushjsfunction(L, () => {
      const groupId = luaToJs(L, 1) as number;
      groupIdsCache[groupId] ||= getGroupPoints(resources, groupId)
        .map(point => point.body.id).map(clean);
      return returnLuaRows(L, groupIdsCache[groupId]);
    });
    lua.lua_setfield(L, envIndex, to_luastring("group"));

    lua.lua_pushjsfunction(L, () => {
      lauxlib.luaL_checktype(L, 1, lua.LUA_TTABLE);
      const sortMethod = luaToJs(L, 2) as PointGroupSortType;
      return luaTableToJs(L, 1, rows => {
        const taggedPoints = (rows as Point[]).map(point => ({
          body: point,
          uuid: uuid(),
        })) as TaggedPoint[];
        const results = sortGroupBy(sortMethod, taggedPoints).map(p => p.body);
        return returnLuaRows(L, results);
      });
    });
    lua.lua_setfield(L, envIndex, to_luastring("sort"));

    lua.lua_pushjsfunction(L, () => {
      const datetimeString = luaToJs(L, 1) as string;
      const unix = new Date(datetimeString).getTime() / 1000;
      jsToLua(L, unix);
      return 1;
    });
    lua.lua_setfield(L, envIndex, to_luastring("to_unix"));

    lua.lua_pushjsfunction(L, () => {
      const cmd = (luaToJs(L, 1) as RpcRequest).body?.[0];
      if (!cmd) { return 0; }
      // Lua move() only queues a command. Resolve its position at expansion.
      if (cmd.kind == "move") {
        actions.push(moveAction(cmd, variables));
        return 0;
      }
      const position = getCurrentPosition();
      if (cmd.kind == "execute") {
        const sequenceId = cmd.args.sequence_id;
        const seqVariables = cmd.body;
        const seqActions = collectDemoSequenceActions(
          depth + 1, resources, sequenceId, seqVariables, [], position,
          getCurrentPinValues());
        actions.push(...seqActions);
      } else {
        const luaActions = runLua(depth, csToLua(cmd), variables, position,
          getCurrentPinValues());
        actions.push(...luaActions);
      }
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("cs_eval"));

    lua.lua_pushjsfunction(L, () => {
      const n = lua.lua_gettop(L);
      const args: string[] = [];
      for (let i = 1; i <= n; i++) {
        args.push(luaToJs(L, i) as string);
      }
      if (Array.isArray(args[2])) {
        args[2] = args[2].join(",");
      }
      actions.push({ type: "send_message", args: args });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("send_message"));

    lua.lua_pushjsfunction(L, () => {
      const jobName = luaToJs(L, 1) as string;

      lua.lua_getfield(L, 2, to_luastring("percent"));
      const percent = luaToJs(L, -1) as number;
      lua.lua_pop(L, 1);

      lua.lua_getfield(L, 2, to_luastring("status"));
      const status = luaToJs(L, -1) as string;
      lua.lua_pop(L, 1);

      lua.lua_getfield(L, 2, to_luastring("time"));
      const time = luaToJs(L, -1) as number;
      lua.lua_pop(L, 1);

      actions.push({
        type: "set_job_progress",
        args: [jobName, percent, status, time],
      });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("set_job_progress"));

    lua.lua_pushjsfunction(L, () => {
      const jobName = luaToJs(L, 1) as string;
      const job = getJob(jobName);
      jsToLua(L, job);
      return 1;
    });
    lua.lua_setfield(L, envIndex, to_luastring("get_job"));

    lua.lua_pushjsfunction(L, () => {
      const jobName = luaToJs(L, 1) as string;
      const params = luaToJs(L, 2) as Partial<PercentageProgress>;
      const time = Date.now();
      const prev = getJob(jobName);
      const existing = prev?.status.toLowerCase() != "complete" ? prev : {};
      const job = { time, ...existing, ...params };
      actions.push({
        type: "set_job_progress",
        args: [jobName, job.percent, job.status, job.time],
      });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("set_job"));

    lua.lua_pushjsfunction(L, () => {
      const args: number[] = [];
      const n = lua.lua_gettop(L);
      if (n == 1) {
        const params = luaToJs(L, 1) as XyzNumber & { speed?: number };
        XYZ.map((axis: Xyz) => args.push(params[axis]));
        if (params.speed !== undefined) { args.push(params.speed); }
      } else {
        for (let i = 1; i <= n; i++) {
          args.push(luaToJs(L, i) as number);
        }
      }
      actions.push({ type: "move_absolute", args: args });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("move_absolute"));

    lua.lua_pushjsfunction(L, () => {
      const n = lua.lua_gettop(L);
      const args: number[] = [];
      for (let i = 1; i <= n; i++) {
        args.push(luaToJs(L, i) as number);
      }
      actions.push({ type: "move_relative", args: args });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("move_relative"));

    lua.lua_pushjsfunction(L, () => {
      const axis = luaToJs(L, -1) as string;
      actions.push({ type: "find_home", args: [axis] });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("find_home"));

    lua.lua_pushjsfunction(L, () => {
      const axis = luaToJs(L, -1) as string;
      actions.push({ type: "go_to_home", args: [axis] });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("go_to_home"));

    lua.lua_pushjsfunction(L, () => {
      const axis = luaToJs(L, -1) as string;
      const firmwareSettings = getFirmwareSettings();
      const sign = {
        x: 1,
        y: 1,
        z: firmwareSettings.movement_home_up_z ? -1 : 1,
      };
      actions.push({
        type: "move_relative",
        args: [
          axis == "x" ? sign.x * -9999 : 0,
          axis == "y" ? sign.y * -9999 : 0,
          axis == "z" ? sign.z * -9999 : 0,
        ],
      });
      actions.push({
        type: "move_relative",
        args: [
          axis == "x" ? sign.x * 9999 : 0,
          axis == "y" ? sign.y * 9999 : 0,
          axis == "z" ? sign.z * 9999 : 0,
        ],
      });
      actions.push({
        type: "move_relative",
        args: [
          axis == "x" ? sign.x * -9999 : 0,
          axis == "y" ? sign.y * -9999 : 0,
          axis == "z" ? sign.z * -9999 : 0,
        ],
      });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("find_axis_length"));

    lua.lua_pushjsfunction(L, () => {
      const ms = luaToJs(L, 1) as number;
      actions.push({ type: "wait_ms", args: [ms] });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("wait_ms"));

    lua.lua_pushjsfunction(L, () => {
      const key = luaToJs(L, 1) as keyof DeviceAccountSettings;
      const value = key == "mounted_tool_id"
        ? mountedTool()
        : getDeviceAccountSettings(resources).body[key];
      jsToLua(L, value || false);
      return 1;
    });
    lua.lua_setfield(L, envIndex, to_luastring("get_device"));

    lua.lua_pushjsfunction(L, () => {
      const params = luaToJs(L, 1) as object;
      const [key, value] = Object.entries(params)[0];
      if (key == "mounted_tool_id") { mountedToolId = value; }
      actions.push({ type: "update_device", args: [key, value] });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("update_device"));

    lua.lua_pushjsfunction(L, () => {
      jsToLua(L, getSafeZ());
      return 1;
    });
    lua.lua_setfield(L, envIndex, to_luastring("safe_z"));

    lua.lua_pushjsfunction(L, () => {
      jsToLua(L, "");
      return 1;
    });
    lua.lua_setfield(L, envIndex, to_luastring("env"));

    lua.lua_pushjsfunction(L, () => {
      const x = luaToJs(L, 1) as number;
      const y = luaToJs(L, 2) as number;
      jsToLua(L, getSoilHeight(x, y));
      return 1;
    });
    lua.lua_setfield(L, envIndex, to_luastring("soil_height"));

    lua.lua_pushjsfunction(L, () => {
      const arg = luaToJs(L, 1) as string;
      actions.push({ type: "_move", args: [arg], variables });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("_move"));

    lua.lua_pushjsfunction(L, () => {
      actions.push({ type: "take_photo", args: [] });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("take_photo"));

    lua.lua_pushjsfunction(L, () => {
      actions.push({ type: "calibrate_camera", args: [] });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("calibrate_camera"));

    lua.lua_pushjsfunction(L, () => {
      actions.push({ type: "detect_weeds", args: [] });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("detect_weeds"));

    lua.lua_pushjsfunction(L, () => {
      actions.push({ type: "measure_soil_height", args: [] });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("measure_soil_height"));

    lua.lua_pushjsfunction(L, () => {
      const pin = luaToJs(L, 1) as number;
      const toolSensor = allSensors()
        .find(sensor => sensor.body.type == "tool_verification");
      if (pin == 63 || pin === toolSensor?.body.pin) {
        const value = mountedTool() ? 0 : 1;
        actions.push({
          type: "write_pin",
          args: [pin, "digital", value],
        });
        jsToLua(L, value);
        return 1;
      }
      const value = getCurrentPinValues()[pin] ?? 0;
      const mode = lua.lua_gettop(L) > 1 && luaToJs(L, 2) == "analog"
        ? "analog"
        : "digital";
      actions.push({ type: "read_pin", args: [pin, mode] });
      jsToLua(L, value);
      return 1;
    });
    lua.lua_setfield(L, envIndex, to_luastring("read_pin"));

    lua.lua_pushjsfunction(L, () => {
      const pin = luaToJs(L, 1) as number;
      const mode = luaToJs(L, 2) as number;
      const value = luaToJs(L, 3) as number;
      actions.push({ type: "write_pin", args: [pin, mode, value] });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("write_pin"));

    lua.lua_pushjsfunction(L, () => {
      const pin = luaToJs(L, 1) as number;
      actions.push({ type: "toggle_pin", args: [pin] });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("toggle_pin"));

    lua.lua_pushjsfunction(L, () => {
      const lengths = getGardenSize();
      jsToLua(L, lengths);
      return 1;
    });
    lua.lua_setfield(L, envIndex, to_luastring("garden_size"));

    lua.lua_pushjsfunction(L, () => {
      const deviceStatus = getDeviceStatus();
      const position = getCurrentPosition();
      const status = position
        ? {
          ...deviceStatus,
          location_data: {
            ...deviceStatus.location_data,
            position,
          },
        }
        : deviceStatus;
      const n = lua.lua_gettop(L);
      const path: unknown[] = [];
      for (let i = 1; i <= n; i++) {
        path.push(luaToJs(L, i));
      }
      const flatPath = flattenLuaPath(path);
      jsToLua(L, flatPath.length > 0 ? get(status, flatPath) : status);
      return 1;
    });
    lua.lua_setfield(L, envIndex, to_luastring("read_status"));

    loadHelpers(L);
    lua.lua_pushvalue(L, -2);
    lua.lua_setupvalue(L, -2, 1);
    lua.lua_pushjsfunction(L, () => {
      const body = XYZ.map((axis, i) => ({
        kind: "axis_overwrite",
        args: {
          axis, axis_operand: {
            kind: "numeric", args: { number: lua.lua_tonumber(L, i + 1) },
          },
        },
      }));
      actions.push({ type: "_move", args: [JSON.stringify(body)], variables });
      return 0;
    });
    lua.lua_pcall(L, 1, 0, 0);

    lua.lua_pushjsfunction(L, () => {
      actions.push({ type: "emergency_lock", args: [] });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("emergency_lock"));

    lua.lua_pushjsfunction(L, () => {
      actions.push({ type: "emergency_unlock", args: [] });
      return 0;
    });
    lua.lua_setfield(L, envIndex, to_luastring("emergency_unlock"));

    lua.lua_newtable(L);
    lua.lua_pushjsfunction(L, () => {
      const key = luaToJs(L, 2) as string;
      return createRecursiveNotImplemented(L, actions, [key]);
    });
    lua.lua_setfield(L, -2, to_luastring("__index"));
    lua.lua_setmetatable(L, -2);

    const statusLoad = lauxlib.luaL_loadstring(L, to_luastring(luaCode));
    if (statusLoad !== lua.LUA_OK) {
      const errorMsg = `Lua load error: ${luaToJs(L, -1)}`;
      error(errorMsg);
      return;
    }

    lua.lua_pushvalue(L, -2);
    lua.lua_setupvalue(L, -2, 1);
    return { L, actions, envIndex };
  };

type LuaCall = NonNullable<ReturnType<typeof prepareLua>>;

const finishLua = (
  { L, actions, envIndex }: LuaCall, status: unknown, readResult: boolean,
): LuaResult => {
  if (status !== lua.LUA_OK) {
    error(`Lua call error: ${luaToJs(L, -1)}`);
    return { actions: [], returnValue: undefined };
  }
  const returnValue = readResult && lua.lua_gettop(L) > envIndex
    ? luaToJs(L, envIndex + 1)
    : undefined;
  return { actions, returnValue };
};

// Expressions, nested JS callbacks and previews need an immediate result.
const execute = (readResult: boolean, args: Parameters<typeof prepareLua>) => {
  const call = prepareLua(...args);
  if (!call) { return { actions: [], returnValue: undefined }; }
  const status = lua.lua_pcall(call.L, 0, readResult ? 1 : 0, 0);
  return finishLua(call, status, readResult);
};

export const executeLua = (...args: Parameters<typeof prepareLua>): LuaResult =>
  execute(true, args);

// Pause at Lua instruction boundaries so the browser can paint and handle input.
// No device actions are submitted until the whole script has succeeded.
export function* planLua(...args: Parameters<typeof prepareLua>) {
  const call = prepareLua(...args);
  if (!call) { return []; }
  const { L } = call;
  // The caller checks its frame budget between scripts and during long loops.
  yield;
  lua.lua_sethook(L, () => {
    if (lua.lua_isyieldable(L)) {
      lua.lua_yield(L, 0);
    }
  }, lua.LUA_MASKCOUNT, 1000);
  let status = lua.lua_resume(L, undefined, 0);
  while (status === lua.LUA_YIELD) {
    yield;
    status = lua.lua_resume(L, undefined, 0);
  }
  return finishLua(call, status, false).actions;
}

export const runLua = (...args: Parameters<typeof prepareLua>): Action[] =>
  execute(false, args).actions;

export const evalLua = (
  luaCode: string,
  variables: ParameterApplication[] = [],
  currentPosition?: XyzNumber,
): unknown => {
  const code = luaCode.startsWith("return") ? luaCode : `return ${luaCode}`;
  return executeLua(0, code, variables, currentPosition).returnValue;
};
