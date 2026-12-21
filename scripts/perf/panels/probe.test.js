const { before, after, test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { install } = require("./probe");
const { crawl, run } = require("./explore");

let browser;
before(async () => {
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome" });
});
after(async () => { await browser.close(); });

const target = { key: "plants", selector: "main", url: "/app/designer/plants" };

async function fixture(t, content) {
  const page = await browser.newPage();
  t.after(() => page.close());
  await page.route("**/*", route => route.fulfill({
    contentType: "text/html", body: '<main>' + content + '</main>',
  }));
  await page.goto("http://localhost:3000/app/designer/plants");
  await page.evaluate(install);
  const dialogs = [], errors = [];
  page.on("dialog", dialog => {
    dialogs.push(dialog.type());
    return dialog.dismiss();
  });
  page.on("pageerror", e => errors.push(e.name));
  return { page, errors, blocked: [], dialogs, settle: async () => true };
}

const limits = { depth: 4, limit: 30 };

test("follows newly enabled controls, reports blocked paths and measures click work", async t => {
  const x = await fixture(t, `
    <button id="more" onclick="this.hidden=true; next.disabled=false">More</button>
    <button disabled id="next" onclick="detailsBox.hidden=false">Next</button>
    <div hidden id="detailsBox">
      <button onclick="const until=performance.now()+60; while(performance.now()<until){}; this.remove()">Apply</button>
    </div>
    <button disabled>Locked</button>
    <a href="https://example.com">Support</a><input type="password">
    <button onclick="confirm('Do this?')">Delete</button>
    <button onclick="throw Error('No')">Reject</button>`);
  const actions = await crawl(x, target, {}, limits);
  const apply = actions.find(a => a.name === "Apply");
  assert.deepEqual(apply.path, ["click More", "click Next"]);
  assert.equal(apply.status, "measured");
  assert.ok(apply.ms >= 58 && apply.gap >= 58 && apply.changed);
  assert.equal(actions.filter(a => a.name === "Locked").length, 1);
  for (const status of ["restricted", "external", "dismissed", "disabled", "error"]) {
    assert.ok(actions.some(a => a.status === status), status);
  }
});

test("reopens dropdowns for sibling options and retains the parent control identity", async t => {
  const x = await fixture(t, `
    <div class="row"><label>Status</label><div class="filter-search">
    <button id="choice" onclick="menu.hidden=false">First</button></div></div>
    <div hidden class="bp6-popover-content" id="menu">
      <button onclick="choice.textContent='Second'; menu.hidden=true">Second</button>
      <button onclick="choice.textContent='Third'; menu.hidden=true">Third</button>
    </div>`);
  const actions = await crawl(x, target, {}, limits);
  assert.equal(actions.length, 3);
  assert.deepEqual(actions.filter(a => a.path.length && a.status === "measured")
    .map(a => a.name), ["Second", "Third"]);
  assert.equal(await x.page.locator("#choice").textContent(), "Third");
});

test("reopens a remounted dropdown without confusing a sibling", async t => {
  const x = await fixture(t, `
    <div><div class="filter-search">
      <button onclick="menu.hidden=false">First</button>
    </div></div>
    <div><div class="filter-search">
      <button onclick="this.textContent='Visited'">Second</button>
    </div></div>
    <div hidden class="bp6-popover-content" id="menu">
      <button onclick="choose(this)">Second</button>
      <button onclick="choose(this)">Third</button>
    </div>
    <script>
      document.body.append(menu);
      function choose(option) {
        const field = document.querySelector('.filter-search');
        const next = field.cloneNode(true);
        next.querySelector('button').textContent = option.textContent;
        field.replaceWith(next);
        menu.hidden = true;
      }
    </script>`);
  const actions = await crawl(x, target, {}, limits);
  assert.deepEqual(actions.filter(a => a.popup && a.status === "measured")
    .map(a => a.name), ["Second", "Third"]);
  assert.deepEqual(await x.page.locator(".filter-search button").allTextContents(),
    ["Third", "Visited"]);
});

test("reopens a popup dropdown when the underlying route changes", async t => {
  const x = await fixture(t, `
    <div class="filter-search">
      <button onclick="menu.hidden=!menu.hidden">Choose</button>
    </div>
    <div hidden class="bp6-popover-content" id="menu">
      <button onclick="history.pushState({}, '', '/app/designer')">One</button>
      <button onclick="menu.hidden=true">Two</button>
      <button onclick="menu.hidden=true">Three</button>
    </div>`);
  const actions = await crawl(x, { ...target, redirect: true }, {}, limits);
  assert.deepEqual(actions.filter(a => a.status === "measured")
    .map(a => a.name), ["Choose", "One", "Two", "Three"]);
});

test("discovers the open menu while other overlays animate out", async t => {
  const x = await fixture(t, `
    <div class="bp6-popover-exit"><button>Closing</button></div>
    <div class="bp6-popover-content"><button>Ready</button></div>`);
  await x.page.evaluate(() => document.body.insertAdjacentHTML("beforeend",
    '<div class="bp6-overlay-exit"><div role="dialog"><button>Leaving</button></div></div>'));
  const controls = await x.page.evaluate(() => window.panelProbe.discover("main"));
  assert.deepEqual(controls.map(c => c.name), ["Ready"]);
});

test("reserves effort for siblings and discloses depth and action limits", async t => {
  const x = await fixture(t, `
    <button onclick="group.hidden=false">Open</button>
    <div id="group" hidden><button>A</button><button>B</button></div>
    <button>Sibling</button>`);
  const limited = await crawl(x, target, {}, { depth: 3, limit: 2 });
  assert.equal(limited.filter(a => a.status === "budget").length, 2);
  assert.equal(limited.find(a => a.name === "Sibling").status, "measured");
  await x.page.evaluate(() => { document.getElementById("group").hidden = true; });
  const shallow = await crawl(x, target, {}, { depth: 1, limit: 4 });
  assert.equal(shallow.filter(a => a.status === "depth").length, 2);
});

test("samples field edits, blur, list representatives and keyboard gestures", async t => {
  const x = await fixture(t, `
    <input placeholder="Name" onblur="confirm('Save?')">
    <input type="range">
    <div class="plant-search-item" role="button">Spinach</div>
    <div class="plant-search-item" role="button">Beet</div>
    <div class="image-flipper"><button class="image-flipper-left">Prev</button>
    <button class="image-flipper-right">Next</button></div>`);
  const actions = await crawl(x, target, {}, limits);
  assert.equal(actions.find(a => a.kind === "blur").status, "dismissed");
  assert.equal(actions.find(a => a.name === "plant-search-item").instances, 2);
  for (const kind of ["fill", "slide", "ArrowLeft", "ArrowRight"]) {
    assert.equal(actions.find(a => a.kind === kind).status, "measured");
  }
});

test("reports a recovered visit after a page error and waits past redirection", async t => {
  const x = await fixture(t, "<h1>Page Error</h1>");
  await x.page.evaluate(() => {
    const index = { byKind: new Proxy({}, { get: () => ({}) }) };
    const resources = { index, consumers: { farm_designer: {} } };
    window.store = { dispatch() {}, getState: () => ({ resources }) };
  });
  x.start = async () => x.page.evaluate(() => {
    document.body.innerHTML = '<div class="farm-designer-panels"></div>';
    window.onpopstate = () => {
      document.querySelector("div").innerHTML =
        '<section class="panel-container plant-inventory-panel">Redirecting...</section>';
      setTimeout(() => { document.querySelector("section").innerHTML = "<button>Ready</button>"; }, 70);
    };
  });
  const rows = [];
  await run(x, { ...limits, only: ["plants", "plants/:plant_id"] }, row => rows.push(row));
  assert.ok(rows[0].retried);
  assert.ok(rows[0].navigation.redirects > 0);
  assert.equal(rows[0].actions[0].name, "Ready");
  assert.equal(rows[1].status, "missing data");
});

test("uses a shallower path to reach a deferred action", async t => {
  const x = await fixture(t, `
    <button onclick="branch.hidden=false">A</button>
    <button id="branch" hidden onclick="child.hidden=false">B</button>
    <button id="child" hidden>C</button>
    <button onclick="child.hidden=true">Reset</button>
    <button onclick="child.hidden=false">D</button>`);
  const actions = await crawl(x, target, {}, { depth: 2, limit: 10 });
  const child = actions.filter(a => a.name === "C");
  assert.equal(child.length, 1);
  assert.equal(child[0].status, "measured");
  assert.deepEqual(child[0].path, ["click D"]);
});

test("distinguishes nested fields and verifies actual slider changes", async t => {
  const x = await fixture(t, `
    <div class="row"><label>Spread</label><div class="row"><button>None</button></div></div>
    <div class="row"><label>Water</label><div class="row"><button>None</button></div></div>
    <span role="slider" aria-valuenow="4" aria-valuemax="4" tabindex="0"
      onkeydown="if(event.key==='ArrowLeft')this.ariaValueNow='3'">Rate</span>
    <span role="slider" aria-valuenow="1" tabindex="0">Fixed</span>`);
  const actions = await crawl(x, target, {}, limits);
  assert.deepEqual(actions.slice(0, 2).map(a => a.name), ["Spread · None", "Water · None"]);
  assert.deepEqual(actions.slice(2).map(a => a.status), ["measured", "unchanged"]);
});

test("starts delegated drags on the draggable child", async t => {
  const x = await fixture(t, `
    <div class="wrapper" style="width:500px;pointer-events:none">
      <span draggable="true" style="pointer-events:auto">Move</span>
      <button disabled draggable="true">Locked</button>
    </div>`);
  await x.page.evaluate(() => {
    document.querySelector(".wrapper").__reactProps$test = { onDragStart() {} };
  });
  const actions = await crawl(x, target, {}, limits);
  const drags = actions.filter(a => a.kind === "drag");
  assert.deepEqual(drags.map(a => [a.name, a.status]),
    [["Move", "measured"], ["Locked", "disabled"]]);
});

test("uses direct section labels and records vertical adjustment from motion", async t => {
  const x = await fixture(t, `
    <div class="points-section open">
      <div class="points-section-header" role="button">
        <label>Soil (1000)</label><button title="Add point">Add</button>
      </div>
    </div>
    <svg class="curve-svg" height="100"><circle cx="30" cy="30" r="10" /></svg>
    <button class="fb-layer-toggle" title="hide 3D">Switch</button>`);
  await x.page.evaluate(() => {
    const circle = document.querySelector("circle");
    circle.__reactProps$test = { onMouseDown() {} };
    window.onmousemove = e => {
      if (e.buttons) { circle.setAttribute("cy", e.clientY); }
    };
  });
  const actions = await crawl(x, target, {}, limits);
  const header = actions.find(a => a.section);
  assert.equal(header.name, "Soil (#)");
  assert.equal(header.expanded, true);
  assert.equal(actions.find(a => a.name === "hide 3D").status, "legacy 2D");
  const move = actions.find(a => a.kind === "adjust");
  assert.equal(move.status, "measured");
  assert.equal(move.changed, true);
});

test("report filters gaps, orders hitches and exposes counts", async t => {
  const { html, summarize } = require("./report");
  const page = await browser.newPage();
  t.after(() => page.close());
  const config = { profiles: ["stress"], depth: 3, limit: 10, cpu: 4 };
  const base = { profile: "stress", trial: 1, key: "plants", status: "measured",
    errors: [], blocked: [], navigation: { first: 10, ms: 120, gap: 40, redirects: 0 } };
  const report = { config, complete: true, rows: [{ ...base, actions: [
    { key: "go", name: "Go", path: [], kind: "click", ms: 20, gap: 210, status: "measured" },
    { key: "stop", name: "Stop", path: [], kind: "click", status: "disabled" },
  ] }] };
  assert.equal(summarize(report).profiles.stress.measured, 1);
  await page.setContent(html(report));
  const first = page.locator("#priority tr").first();
  assert.match(await first.innerText(), /Open panel/);
  await page.locator("#order").selectOption("gap");
  assert.match(await first.innerText(), /click Go/);
  await page.locator("nav button").click();
  await page.getByLabel("Panel rows").selectOption("missing");
  assert.equal(await page.locator("details tbody tr:visible").count(), 1);
  assert.match(await page.locator("details tbody tr:visible").innerText(), /Stop/);
});

test("excludes observations when the water job ends during exploration", async t => {
  const x = await fixture(t, "");
  await x.page.evaluate(() => {
    const index = { byKind: new Proxy({}, { get: () => ({}) }) };
    const resources = { index, consumers: { farm_designer: {} } };
    const job = { percent: 10, status: "Moving" };
    const bot = { hardware: { jobs: { "Watering all 500 plants": job } } };
    window.store = { dispatch() {}, getState: () => ({ resources, bot }) };
    window.onpopstate = () => {
      document.body.innerHTML = '<div class="farm-designer-panels">' +
        '<section class="panel-container plant-inventory-panel"><button>OK</button></section></div>';
      document.querySelector("button").onclick = () => { job.status = "Complete"; };
    };
  });
  const rows = [];
  await run(x, { ...limits, profile: "water", only: ["plants"] }, row => rows.push(row));
  assert.equal(rows[0].status, "demo stopped");
  assert.equal(rows[0].actions[0].status, "unverified");
  assert.equal(require("./report").stats(rows).measured, 0);
});

test("explores the command palette and returns to sibling controls", async t => {
  const x = await fixture(t, `
    <button onclick="palette.showModal()">Commands</button>
    <button onclick="this.textContent='Opened'">Inventory</button>`);
  await x.page.evaluate(() => {
    document.body.insertAdjacentHTML("beforeend",
      '<dialog class="command-palette-dialog" id="palette">' +
      '<button onclick="extra.hidden=false">More</button>' +
      '<button id="extra" hidden>Settings</button></dialog>');
  });
  const actions = await crawl(x, target, {}, limits);
  const settings = actions.find(a => a.name === "Settings");
  assert.equal(settings.status, "measured");
  assert.deepEqual(settings.path, ["click Commands", "click More"]);
  assert.equal(await x.page.locator("dialog[open]").count(), 0);
  assert.equal(await x.page.locator("main button").last().textContent(), "Opened");
});

test("a modal left open on a previous route is closed before timing", async t => {
  const x = await fixture(t, '<div role="dialog">Hotkeys</div>');
  await x.page.evaluate(() => {
    window.onkeydown = e => {
      if (e.key === "Escape") { document.querySelector("[role=dialog]").remove(); }
    };
    const farm_designer = {};
    window.store = { dispatch() {}, getState: () => ({ resources: { consumers: { farm_designer } } }) };
    window.onpopstate = () => {
      if (!document.querySelector("[role=dialog]")) {
        document.body.innerHTML = '<section id="inventory">Ready</section>';
      }
    };
  });
  const timing = await require("./explore").visit(x.page, { ...target, selector: "#inventory" }, {});
  assert.ok(timing);
});

test("exposes layer controls when a mobile panel covers them", async t => {
  const x = await fixture(t, '<section class="garden-map-legend" hidden>Layers</section>');
  await x.page.evaluate(() => {
    const farm_designer = {};
    window.store = {
      dispatch: ({ type, payload }) => {
        if (type === "SET_PANEL_OPEN") {
          document.querySelector("section").hidden = payload;
        }
      },
      getState: () => ({ resources: { consumers: { farm_designer } } }),
    };
    window.onpopstate = () => {
      document.body.insertAdjacentHTML("beforeend",
        '<div class="farm-designer-panels"><div class="plant-inventory-panel">Plants</div></div>');
    };
  });
  const layers = require("./routes").routes({}).find(t => t.key === "@layers");
  const timing = await require("./explore").visit(x.page, layers, {});
  assert.ok(timing);
  assert.ok(await x.page.locator(layers.selector).isVisible());
});
