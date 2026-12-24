const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { options } = require("./index");
const { panels, routes } = require("./routes");
const { guest } = require("./demo");
const { stats, priorities, html, markdown } = require("./report");

test("inventory covers every designer route in route_config", () => {
  const source = fs.readFileSync("frontend/route_config.tsx", "utf8")
    .split("export const CHILD_ROUTES")[1].split("];")[0];
  const prefix = {
    cropSearch: "plants/crop_search", savedGardens: "gardens",
    plantTemplates: "gardens/templates", farmEvents: "events",
    sceneObjects: "scene_objects", toolSlots: "tool-slots",
    designerSequences: "sequences", designer: "",
  };
  const entries = [...source.matchAll(/path: Path\.(\w+)\((?:"([^"]+)")?\)/g)];
  assert.equal(entries.length, source.match(/path: (?!"\*")/g).length);
  const keys = entries.map(([, name, path]) =>
    [prefix[name] ?? name, path].filter(Boolean).join("/"));
  assert.deepEqual(Object.keys(panels).sort(), keys.sort());
});

test("binds paths to matching fixtures or marks them unavailable", () => {
  const all = routes({ point_id: 4, weed_id: 5, slot_id: 7, tool_id: 9 });
  const url = key => all.find(t => t.key === key)?.url;
  assert.equal(url("weeds/:point_id"), "/app/designer/weeds/5");
  assert.equal(url("points/:point_id"), "/app/designer/points/4");
  assert.equal(url("tools/:tool_id"), "/app/designer/tools/9");
  assert.equal(url("tool-slots/:tool_id"), "/app/designer/tool-slots/7");
  assert.equal(url("plants/:plant_id"), null);
  assert.equal(url("/sequences/:sequence_name"), null);
  assert.equal(url("locations"), undefined);
});

test("restricts targets and requires finite exploration bounds", () => {
  const args = options(["--only", "plants,photos", "--profiles", "water,mobile", "--runs", "2"]);
  assert.deepEqual(args.only, ["plants", "photos"]);
  assert.deepEqual(args.profiles, ["water", "mobile"]);
  assert.equal(args.runs, 2);
  for (const invalid of [["--profiles", "prod"], ["--only", "absent"],
    ["--limit", "0"], ["--depth", "-2"], ["--cpu", "NaN"], ["--runs", "2.5"]]) {
    assert.throws(() => options(invalid));
  }
});

test("requires a guest on the local server and broker", () => {
  const unencoded = { iss: "//localhost:3000", aud: "GUEST", mqtt_ws: "ws://localhost:3002/ws" };
  const session = (overrides, email = "demo@farmbot.guest") => JSON.stringify({
    user: { email }, token: { encoded: "local", unencoded: { ...unencoded, ...overrides } },
  });
  assert.equal(guest(session()), "local");
  for (const other of [{ iss: "//example.com" }, { aud: "USER" }, { mqtt_ws: "ws://example.com" }]) {
    assert.throws(() => guest(session(other)));
  }
  assert.throws(() => guest(session({}, "other@example.com")));
});

const row = (ms, gap, trial) => ({
  key: "photos", status: "measured", profile: "stress", trial, blocked: [], errors: [],
  navigation: { ms: 125, first: 100, gap: 80, redirects: 0 },
  actions: [
    { key: "filter", kind: "fill", path: ["click More"], name: "Filter", status: "measured", ms, gap },
    { key: "save", kind: "click", path: [], name: "Save", status: "error", ms: 1, gap: 1 },
    { key: "upload", kind: "click", path: [], name: "<script>|", status: "restricted" },
  ],
});

test("separates failed and untimed steps from latency and budget totals", () => {
  const rows = [row(100, 50, 1), row(85, 55, 2), row(220, 100, 3)];
  const totals = stats(rows);
  assert.equal(totals.measured, 3);
  assert.equal(totals.discovered, 9);
  assert.equal(totals.fast, 1);
  assert.equal(totals.slow, 1);
  assert.equal(totals.p95, 220);
  assert.equal(totals.gap, 100);
  assert.equal(stats([]).p95, undefined);
  const problems = priorities(rows);
  assert.deepEqual(problems.map(p => [p.title, p.n, p.ms, p.worst]), [
    ["Open panel", 3, 125, 125], ["click More → fill Filter", 3, 100, 220],
  ]);
});

test("reports show gaps and safely display control labels", () => {
  const report = { config: options(["--profiles", "stress"]), rows: [row(90, 52, 1)] };
  const page = html(report);
  assert.match(page, /&lt;script&gt;&#124;/);
  assert.match(page, /1 of 3/);
  assert.match(page, /click More → fill Filter/);
  assert.match(markdown(report), /photos.*1\/3/);
});

test("keeps recovered opens and persistent controls out of open latency", () => {
  const item = row(120, 30, 1);
  const other = row(150, 40, 2);
  delete item.navigation;
  other.retried = true;
  const rows = [item, other];
  const list = priorities(rows);
  assert.equal(list.length, 1);
  assert.equal(list[0].ms, 135);
  assert.equal(list[0].misses, 2);
  const view = html({ rows, config: options(["--profiles", "stress"]) });
  assert.match(view, /Persistent/);
  assert.match(view, /ms on retry/);
});
