import { lauxlib, lua, to_jsstring, to_luastring } from "fengari-web";
import { Action } from "./interfaces";
import { Move, ParameterApplication, RpcRequestBodyItem, WritePin } from "farmbot";
import { maybeFindPeripheralById } from "../../resources/selectors_by_id";
import { store } from "../../redux/store";
import {
  GenericPointer, PlantPointer, Point, ToolSlotPointer, WeedPointer,
} from "farmbot/dist/resources/api_resources";
import moment from "moment";

export const createRecursiveNotImplemented = (
  L: unknown,
  actions: Action[],
  path: string[],
) => {
  lua.lua_newtable(L);
  lua.lua_newtable(L);
  lua.lua_pushjsfunction(L, () => {
    const key = luaToJs(L, 2) as string;
    return createRecursiveNotImplemented(L, actions, [...path, key]);
  });
  lua.lua_setfield(L, -2, to_luastring("__index"));

  lua.lua_pushjsfunction(L, () => {
    const fullPath = path.join(".");
    actions.push({
      type: "send_message",
      args: [
        "error",
        `Lua function "${fullPath}" is not implemented.`,
      ],
    });
    jsToLua(L, false);
    return 1;
  });
  lua.lua_setfield(L, -2, to_luastring("__call"));

  lua.lua_setmetatable(L, -2);
  return 1;
};

export const luaToJs = (L: unknown, idx: number): unknown => {
  const type = lua.lua_type(L, idx);
  switch (type) {
    case lua.LUA_TNIL:
      return undefined;
    case lua.LUA_TBOOLEAN:
      return lua.lua_toboolean(L, idx);
    case lua.LUA_TNUMBER:
      return lua.lua_tonumber(L, idx);
    case lua.LUA_TSTRING:
      return to_jsstring(lua.lua_tostring(L, idx));
    case lua.LUA_TTABLE:
      return luaTableToJs(L, idx);
    default:
      return `<${to_jsstring(lua.lua_typename(L, type))}>`;
  }
};

export const flattenLuaPath = (path: unknown[]): string[] =>
  path.flatMap(item =>
    Array.isArray(item)
      ? flattenLuaPath(item)
      : ["" + item]);

// Lua count hooks cannot interrupt a JavaScript helper. A continuation
// lets the planner return to the browser between batches of table entries.
const pauseRows = (L: unknown, count: number) =>
  count % 64 === 0 && lua.lua_isyieldable(L);

export const luaTableToJs = (
  L: unknown, idx: number, done?: (rows: unknown) => number,
): unknown => {
  lauxlib.luaL_checkstack(L, 2); // key, value
  const absIndex = lua.lua_absindex(L, idx);
  const keyVals: [string | number, unknown][] = [];
  lua.lua_pushnil(L);
  const read = (): unknown => {
    while (lua.lua_next(L, absIndex)) {
      const key = luaToJs(L, -2) as (string | number);
      keyVals.push([key, luaToJs(L, -1)]);
      lua.lua_pop(L, 1);
      if (done && pauseRows(L, keyVals.length)) {
        return lua.lua_yieldk(L, 0, 0, read);
      }
    }
    const result = tableValues(keyVals);
    return done ? done(result) : result;
  };
  return read();
};

const tableValues = (keyVals: [string | number, unknown][]) => {
  const isArrayLike =
    keyVals.every(([k]) => typeof k === "number");
  if (isArrayLike) {
    return keyVals
      .sort(([a], [b]) => (a as number) - (b as number))
      .map(([, v]) => v)
      .filter(v => v !== undefined);
  } else {
    const result: Record<string, unknown> = {};
    for (const [key, value] of keyVals) {
      result["" + key] = value;
    }
    return result;
  }
};

export const jsToLua = (L: unknown, value: unknown): void =>
  pushLuaValue(L, value, new Map());

type LuaProxy = (state: unknown) => void;

export const returnLuaRows = (L: unknown, rows: unknown[]): number => {
  const keys = new Map<string, LuaProxy>();
  lauxlib.luaL_checkstack(L, 2);
  lua.lua_newtable(L);
  let i = 0;
  const write = (): number => {
    while (i < rows.length) {
      pushLuaValue(L, rows[i], keys);
      lua.lua_rawseti(L, -2, ++i);
      if (pauseRows(L, i)) { return lua.lua_yieldk(L, 0, 0, write); }
    }
    return 1;
  };
  return write();
};

const pushLuaValue = (
  L: unknown,
  value: unknown,
  keys: Map<string, LuaProxy>,
): void => {
  if (value === undefined) {
    lua.lua_pushnil(L);
  } else if (typeof value === "boolean") {
    lua.lua_pushboolean(L, value);
  } else if (typeof value === "number") {
    lua.lua_pushnumber(L, value);
  } else if (typeof value === "string") {
    lua.lua_pushliteral(L, value);
  } else if (Array.isArray(value)) {
    lauxlib.luaL_checkstack(L, 2);
    lua.lua_newtable(L);
    for (let i = 0; i < value.length; i++) {
      pushLuaValue(L, value[i], keys);
      lua.lua_rawseti(L, -2, i + 1);
    }
  } else if (typeof value === "object") {
    lauxlib.luaL_checkstack(L, 3); // table, key, value
    lua.lua_newtable(L);
    // Reuse immutable field names across rows, keeping each table independent.
    for (const key in value) {
      const field = (value as Record<string, unknown>)[key];
      if (field === undefined) { continue; }
      const pushKey = keys.get(key);
      if (pushKey) {
        pushKey(L);
      } else {
        lua.lua_pushliteral(L, key);
        keys.set(key, lua.lua_toproxy(L, -1) as LuaProxy);
      }
      pushLuaValue(L, field, keys);
      lua.lua_rawset(L, -3);
    }
  } else {
    pushLuaValue(L, `<${typeof value}>`, keys);
  }
};

export const moveAction = (
  move: Move,
  variables: ParameterApplication[],
): Action => ({
  type: "_move", args: [JSON.stringify(move.body || [])], variables,
});

export const writePinAction = (args: WritePin["args"]): Action | undefined => {
  const pin = typeof args.pin_number == "object"
    ? maybeFindPeripheralById(
      store.getState().resources.index, args.pin_number.args.pin_id)?.body.pin
    : args.pin_number;
  if (pin === undefined) { return undefined; }
  const mode = args.pin_mode ? "analog" : "digital";
  return { type: "write_pin", args: [pin, mode, args.pin_value] };
};

// eslint-disable-next-line complexity
export const csToLua = (command: RpcRequestBodyItem): string => {
  const { kind, args, body } = command;
  switch (kind) {
    case "emergency_lock":
      return "emergency_lock()";
    case "emergency_unlock":
      return "emergency_unlock()";
    case "find_home":
      return `find_home("${args.axis}")`;
    case "home":
      return `go_to_home("${args.axis}")`;
    case "wait":
      return `wait(${args.milliseconds})`;
    case "send_message":
      return `send_message("${args.message_type}", "${args.message}")`;
    case "take_photo":
      return "take_photo()";
    case "execute_script":
      if (args.label == "plant-detection") {
        return "detect_weeds()";
      }
      if (args.label == "Measure Soil Height") {
        return "measure_soil_height()";
      }
      return "";
    case "move_relative":
      return `move_relative(${args.x}, ${args.y}, ${args.z}, ${args.speed})`;
    case "move_absolute":
      const lKind = args.location.kind;
      if (lKind == "coordinate") {
        const cArgs = args.location.args;
        return `move_absolute(${cArgs.x}, ${cArgs.y}, ${cArgs.z}, ${args.speed})`;
      }
      return `toast("move_absolute ${lKind} is not implemented", "error")`;
    case "move":
      const jsonString = JSON.stringify(JSON.stringify(body || []));
      return `_move(${jsonString})`;
    case "write_pin":
      const action = writePinAction(args);
      if (!action) { return ""; }
      const [pin, mode, value] = action.args;
      return `write_pin(${pin}, "${mode}", ${value})`;
    case "toggle_pin":
      return `toggle_pin(${args.pin_number})`;
    case "lua":
      return args.lua;
    default:
      return `toast("celeryscript ${kind} is not implemented", "error")`;
  }
};

export const clean = <T>(data: T): T => {
  if (!data || typeof data !== "object") { return data; }
  const result = { ...data } as Record<string, unknown>;
  for (const key of Object.keys(result)) {
    result[key] ??= undefined;
  }
  return result as T;
};

type AllPoint = Omit<GenericPointer, "pointer_type">
  & Omit<PlantPointer, "pointer_type">
  & Omit<ToolSlotPointer, "pointer_type">
  & Omit<WeedPointer, "pointer_type">;

export const filterPoint = (
  params: Partial<Record<string, string | number>>,
  stage: string | undefined,
  // eslint-disable-next-line complexity
) => (p: Point) => {
  const point = p as unknown as AllPoint;
  const plantStage = (params.plant_stage || stage) as string | undefined;
  const openfarmSlug = params.openfarm_slug as string | undefined;
  const minRadius = params.min_radius as number | undefined;
  const maxRadius = params.max_radius as number | undefined;
  const minAge = params.min_age as number | undefined;
  const maxAge = params.max_age as number | undefined;
  const color = params.color as string | undefined;
  const atSoilLevel = params.at_soil_level as string | undefined;
  const age = () => {
    if (!point.planted_at) { return 0; }
    return Math.ceil(moment().diff(moment(point.planted_at), "days"));
  };

  const stageFilter = plantStage == undefined || point.plant_stage == plantStage;
  const slugFilter = openfarmSlug ==
    undefined || point.openfarm_slug == openfarmSlug;
  const minRadiusFilter = minRadius == undefined || point.radius >= minRadius;
  const maxRadiusFilter = maxRadius == undefined || point.radius <= maxRadius;
  const minAgeFilter = minAge == undefined || age() >= minAge;
  const maxAgeFilter = maxAge == undefined || age() <= maxAge;
  const colorFilter = color == undefined || point.meta.color == color;
  const soilLevelFilter = atSoilLevel == undefined
    || point.meta.at_soil_level == atSoilLevel
    || (atSoilLevel == "false" && point.meta.at_soil_level == undefined);

  return stageFilter
    && slugFilter
    && minRadiusFilter
    && maxRadiusFilter
    && minAgeFilter
    && maxAgeFilter
    && colorFilter
    && soilLevelFilter;
};
