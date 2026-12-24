const { execFileSync } = require("node:child_process");
const path = require("node:path");
const { createDemoSession } = require("../stress_1000_3d");

const origin = "http://localhost:3000";
const assets = path.resolve("tmp/perf/panel-assets");

// Build the current checkout without replacing the running server's bundle.
function build() {
  execFileSync("bun", ["scripts/bun/build.ts"], {
    stdio: "inherit",
    env: {
      ...process.env, NODE_ENV: "production", ASSET_OUTDIR: assets,
      ASSET_JS_ENTRIES: JSON.stringify([
        "frontend/main_app/index.tsx", "frontend/front_page/index.tsx",
      ]),
      ASSET_CSS_ENTRIES: JSON.stringify([
        ["frontend/css/_index.scss", path.join(assets, "css/_index.css")],
      ]),
    },
  });
}

const mqtt = "ws://localhost:3002/ws";

function guest(session) {
  const { user, token } = JSON.parse(session);
  if (!user?.email?.endsWith("@farmbot.guest") || token?.unencoded?.aud !== "GUEST"
    || token.unencoded.iss !== "//localhost:3000" || token.unencoded.mqtt_ws !== mqtt) {
    throw Error("A fresh local guest account is required");
  }
  return token.encoded;
}

async function localContext(browser, options) {
  const context = await browser.newContext({ ...options, serviceWorkers: "block" });
  await context.routeWebSocket("**/*", ws => {
    if (ws.url() === mqtt) { ws.connectToServer(); }
    else { return ws.close(); }
  });
  return context;
}

async function seed(browser, heavy) {
  const line = "genesis_xl_1.8" + (heavy ? "_stress_1000" : "");
  const context = await browser.newContext({ serviceWorkers: "block" });
  let session;
  try {
    // The provisioning helper needs only a same-origin page and the two endpoints.
    await context.route("**/*", async route => {
      const url = route.request().url();
      if (url === origin + "/demo") {
        return route.continue();
      }
      if (![origin + "/api/demo_account", origin + "/api/global_config"].includes(url)) {
        return route.abort();
      }
      const response = await route.fetch({ maxRedirects: 0 });
      if (url.endsWith("/global_config") && (await response.json()).MQTT_WS !== mqtt) {
        return route.abort();
      }
      return route.fulfill({ response });
    });
    session = await createDemoSession(context, origin, line);
  } finally { await context.close(); }
  const authorization = guest(session);
  const api = async (name, body) => {
    const response = await fetch(origin + "/api/" + name, {
      method: body ? "POST" : "GET", redirect: "error",
      headers: {
        Authorization: authorization,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) { throw Error(name + " returned " + response.status); }
    return response.json();
  };
  const sequences = await api("sequences");
  const sequence = sequences.find(s => /^water all$/i.test(s.name));
  if (!sequence) { throw Error("Demo missing Water All"); }
  const garden = await api("saved_gardens", { name: "Panel garden" });
  await api("plant_templates", {
    name: "Spinach", openfarm_slug: "spinach", saved_garden_id: garden.id,
    x: 500, y: 200, radius: 50,
  });
  await api("scene_objects", {
    name: "Bench", texture: "none", color: "#876543", shape: "box", show: true,
    x_origin: "home", y_origin: "home", z_origin: "world",
    x_center: 1200, y_center: -400, z_base: 0,
    x_size: 900, y_size: 300, z_size: 450, rotation: 0,
  });
  const regimen_items = [];
  for (let i = 0; i < (heavy ? 480 : 8); i++) {
    regimen_items.push({ sequence_id: sequence.id, time_offset: 3600000 * i });
  }
  await api("regimens", { name: "Irrigation", color: "blue", regimen_items });
  const date = days => new Date(Date.now() + days * 86400000).toISOString();
  await api("farm_events", {
    executable_type: "Sequence", executable_id: sequence.id,
    start_time: date(1), end_time: date(heavy ? 61 : 2),
    repeat: 1, time_unit: "daily",
  });
  return session;
}

async function open(browser, session, mobile) {
  guest(session);
  const context = await localContext(browser, {
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: mobile, acceptDownloads: false,
  });
  await context.addInitScript(({ origin, session }) => {
    if (location.origin === origin) {
      localStorage.setItem("session", session);
      localStorage.setItem("FB_PERF_BENCHMARK", "true");
    }
  }, { origin, session });
  const blocked = [];
  const collections = new Set([
    "points", "curves", "plant_templates", "saved_gardens", "point_groups",
    "tools", "regimens", "sequences", "farm_events", "scene_objects",
    "sensor_readings", "web_app_config", "farmware_envs", "logs", "images",
    "sensors", "peripherals", "pin_bindings", "folders", "wizard_step_results",
    "alerts", "fbos_config",
  ]);
  await context.route("**/*", async route => {
    const request = route.request();
    const { origin: host, pathname } = new URL(request.url());
    if (host !== origin) {
      if (["https://cdnjs.cloudflare.com", "https://fonts.googleapis.com",
        "https://fonts.gstatic.com"].includes(host) &&
        ["stylesheet", "font"].includes(request.resourceType())) {
        return route.continue();
      }
      return route.abort();
    }
    if (pathname.match(/^\/api\/device(?:\/\d+)?\/?$/) && request.method() === "PUT") {
      return route.continue();
    }
    if (/^\/assets\/dist\/css\/blueprint-icons-\d+\.\w+$/.test(pathname)) {
      return route.fulfill({ path: path.resolve("node_modules/@blueprintjs/icons/lib/css",
        path.basename(pathname)) });
    }
    if (pathname.startsWith("/assets/dist/") && !pathname.includes("monaco")) {
      const file = path.resolve(assets, pathname.slice("/assets/dist/".length));
      if (file.startsWith(assets + path.sep) && /\.(js|css)$/.test(file)) {
        return route.fulfill({ path: file });
      }
    }
    // Never forward administrative actions from an auto-discovered control.
    const resource = pathname.match(/^\/api\/(\w+)(?:\/[0-9,]*)?$/)?.[1];
    const snapshot = request.method() === "POST" && /^\/api\/saved_gardens\/+snapshot$/.test(pathname);
    if (request.method() !== "GET" && !snapshot && !collections.has(resource)) {
      blocked.push(request.method() + " " + pathname.split("/")[2]);
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  context.on("page", popup => { if (popup !== page) { popup.close().catch(() => {}); } });
  const dialogs = [];
  page.on("dialog", dialog => {
    dialogs.push(dialog.type());
    return dialog.dismiss();
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", error => errors.push((error.name || "Exception") + " in panel"));
  page.on("console", message => {
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
      errors.push("Console error: " + message.text().split(/https?:|@|\n/)[0].slice(0, 80));
    }
  });
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === origin && response.status() >= 400) {
      errors.push(response.status() + " " + url.pathname.slice(0, 90));
    }
  });
  const pending = new Set();
  page.on("request", request => {
    if (request.method() !== "GET" && request.url().startsWith(origin + "/api/")) {
      pending.add(request);
    }
  });
  page.on("requestfinished", request => pending.delete(request));
  page.on("requestfailed", request => pending.delete(request));
  const settle = async () => {
    // Give writes a chance to surface failures outside the timing window.
    const deadline = Date.now() + 2500;
    while (pending.size && Date.now() < deadline) { await page.waitForTimeout(40); }
    return !pending.size;
  };
  const cdp = await context.newCDPSession(page);
  const start = async cpu => {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    try {
      await page.goto(origin + "/app/designer/plants", {
        waitUntil: "domcontentloaded", timeout: 30000,
      });
      await page.waitForFunction(() => window.__fbPerf?.marks.three_d_full_ready?.length,
        null, { timeout: 60000 });
      await page.waitForTimeout(750);
    } finally {
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
    }
  };
  return { page, context, errors, blocked, dialogs, start, settle };
}

module.exports = { open, seed, build, guest };
