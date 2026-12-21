const { install } = require("./probe");
const { resources, routes } = require("./routes");

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

const modals = ".bp6-dialog:visible,[role=dialog]:visible,dialog[open]:visible,#fullscreen-flipper:visible";

async function visit(page, target, ids) {
  // Hotkeys and the command palette can outlive the route that opened them.
  if (await page.locator(modals).count()) {
    await page.keyboard.press("Escape");
    await wait(320);
  }
  await page.evaluate(({ key, ids }) => {
    const store = window.store;
    store.dispatch({ type: "CLOSE_POPUP" });
    store.dispatch({ type: "SET_PANEL_OPEN", payload: true });
    const garden = key.startsWith("gardens/templates") ? ids.saved_garden_id : undefined;
    if (store.getState().resources.consumers.farm_designer.openedSavedGarden !== garden) {
      store.dispatch({ type: "CHOOSE_SAVED_GARDEN", payload: garden });
    }
  }, { key: target.key, ids });
  const persistent = target.persistent && page.locator(target.selector).first();
  if (persistent) {
    target = { ...target, selector: ".farm-designer-panels .plant-inventory-panel" };
  }
  // An already open panel cannot supply a navigation sample.
  if (await page.locator(target.selector).count()) {
    const neutral = target.key === "jobs" ? "plants" : "jobs";
    await page.evaluate(name => window.panelProbe.navigate({
      url: "/app/designer/" + name,
      selector: ".farm-designer-panels ." + (name === "jobs" ? "jobs" : "plant-inventory") + "-panel",
    }), neutral);
  }
  await wait(120);
  const timing = await page.evaluate(t => window.panelProbe.navigate(t), target);
  await wait(310);
  if (persistent) {
    // On narrow screens the open panel hides the map legend.
    if (target.key === "@layers" && !await persistent.isVisible()) {
      await page.evaluate(() =>
        window.store.dispatch({ type: "SET_PANEL_OPEN", payload: false }));
      await wait(310);
    }
    if (!await persistent.isVisible()) { return null; }
  }
  return timing;
}

const sliderValue = el => el.value ?? el.getAttribute("aria-valuenow");
async function perform(page, action, selector) {
  const el = await page.evaluateHandle(({ key, kind, selector }) =>
    window.panelProbe.arm(key, kind, selector), { ...action, selector });
  const options = { timeout: 850 };
  try {
    if (!el.asElement()) { return { status: "unavailable" }; }
    let initial;
    switch (action.kind) {
      case "ArrowLeft":
      case "ArrowRight": {
        // The flipper handles arrow keys bubbling from its focused button.
        const side = action.kind === "ArrowLeft" ? "left" : "right";
        await el.evaluate((e, side) => e.querySelector(".image-flipper-" + side)?.focus(), side);
        await page.keyboard.press(action.kind);
        break;
      }
      case "blur": await el.evaluate(e => e.blur()); break;
      case "scroll":
        await el.evaluate(e => { e.scrollTop = e.scrollHeight; });
        break;
      case "hover":
        await page.mouse.move(1, 1);
        await el.hover(options);
        break;
      case "double": await el.dblclick(options); break;
      case "fill": {
        const value = await el.evaluate((e, fallback) => {
          if (e.type === "number") { return String(Number(e.value) + 1); }
          if (e.type === "date") { return "2030-03-03"; }
          if (e.type === "time") { return "09:30"; }
          if (e.type === "color") { return "#239947"; }
          if (/search|filter/i.test(e.placeholder + e.name)) { return "spi"; }
          return fallback;
        }, action.text);
        await el.fill(value, options);
        break;
      }
      case "select": await el.selectOption({ index: 1 }, options); break;
      case "slide": {
        initial = await el.evaluate(sliderValue);
        const max = await el.evaluate(e => e.getAttribute("aria-valuemax") || e.max || 100);
        await el.press(Number(initial) >= Number(max) ? "ArrowLeft" : "ArrowRight", options);
        break;
      }
      case "adjust":
      case "drag": {
        await el.hover(options);
        const box = await el.boundingBox();
        await page.mouse.down();
        try {
          const vertical = action.kind === "adjust";
          await page.mouse.move(box.x + box.width / 2 + (vertical ? 0 : 32),
            box.y + box.height / 2 + (vertical ? 20 : 0), { steps: 8 });
        } finally { await page.mouse.up(); }
        break;
      }
      default: await el.click(options);
    }
    const timing = await page.evaluate(() => window.panelProbe.end());
    if (action.pullout) { await wait(180); }
    if (action.kind === "slide" && await el.evaluate(sliderValue) === initial) {
      return { ...timing, status: "unchanged" };
    }
    return timing ? { status: "measured", ...timing } : { status: "no event" };
  } catch (error) {
    await page.evaluate(() => window.panelProbe.end()).catch(() => {});
    return { status: error.name === "TimeoutError" ? "obstructed" : "failed",
      detail: error.message.split("\n")[0].slice(0, 110) };
  } finally { await el.dispose(); }
}

async function sample(x, action, selector) {
  const { errors, blocked, dialogs, page } = x;
  const e = errors.length, b = blocked.length, d = dialogs.length;
  const result = await perform(page, action, selector);
  if (!await x.settle()) { result.status = "pending"; }
  if (errors.length > e || await page.evaluate(() => window.panelProbe.broken())) {
    result.errors = errors.slice(e);
    result.status = "error";
  }
  if (dialogs.length > d) { result.status = "dismissed"; }
  if (blocked.length > b) { result.status = "blocked"; }
  return result;
}

async function crawl(x, target, ids, options, results = []) {
  const { page } = x;
  const { selector } = target;
  const scan = () => page.evaluate(s => window.panelProbe.discover(s), selector);

  const seen = new Map();
  const origin = page.url();
  let attempts = 0;
  const restore = async path => {
    // A closed dropdown can usually be reopened without remounting the panel.
    // A redirected popup can stay open while the panel behind it closes.
    if (path.at(-1)?.dropdown && (page.url() === origin || target.redirect) &&
      (await scan()).some(a => a.key === path.at(-1).key)) {
      path = path.slice(-1);
    } else if (!await visit(page, target, ids)) {
      return [];
    }
    for (const step of path) {
      const list = await scan();
      const control = list.find(c => c.key === step.key && !c.reason);
      if (!control) { return []; }
      if (step.section && step.expanded !== control.expanded) { continue; }
      if ((await sample(x, step, selector)).status !== "measured") { return []; }
    }
    return scan();
  };
  // Explore controls revealed by the last input before moving to its siblings.
  // Replaying the prefix recovers a branch when an option closes its menu.
  const walk = async (path, choices, ancestors = new Map(), reserve = 0) => {
    const known = new Map(ancestors);
    for (const c of choices) { known.set(c.key, c.reason); }
    const priority = a => a.pullout && !a.expanded ? 0 : a.section && a.expanded ? 6 : a.leaves ? 5 :
      a.section ? 3 : a.dropdown ? 4 : a.kind === "scroll" ? 2 : 1;
    const ordered = choices.toSorted((a, b) => priority(a) - priority(b));
    let remaining = ordered.filter(a => !a.reason).length;
    for (const action of ordered) {
      if (!action.reason) { remaining--; }
      const id = action.popup ? path.map(a => a.key).concat(action.key).join(" > ") : action.key;
      const signature = action.reason ? id + " " + action.reason : id;
      const previous = seen.get(signature);
      const skip = action.reason || (path.length >= options.depth ? "depth" :
        attempts >= options.limit - reserve ? "budget" : undefined);
      if (previous && (skip || !["budget", "depth"].includes(previous.status))) { continue; }
      const row = { ...action, path: path.map(a => a.kind + " " + a.name), status: skip };
      if (previous) { results[results.indexOf(previous)] = row; }
      else { results.push(row); }
      seen.set(signature, row);
      if (skip) { continue; }
      attempts++;
      if (action.kind === "fill") {
        action.text = "Test " + target.key.replace(/[^a-z]+/gi, " ") + attempts;
      }
      let before = await scan();
      const trigger = path.at(-1);
      const inPopup = target.redirect && trigger?.dropdown &&
        before.some(a => a.key === trigger.key && !a.reason);
      if ((!inPopup && page.url() !== origin) ||
        !before.some(a => a.key === action.key)) {
        before = await restore(path);
      }
      if (!before.some(a => a.key === action.key && !a.reason)) {
        row.status = "unavailable";
        continue;
      }
      Object.assign(row, await sample(x, action, selector));
      if (row.detail?.includes("not attached")) {
        const replay = await restore(path);
        if (replay.some(a => a.key === action.key && !a.reason)) {
          delete row.detail;
          Object.assign(row, await sample(x, action, selector));
        }
      }
      if (row.status !== "measured" || page.url() !== origin) { continue; }
      const branch = [...path, action];
      if (action.kind === "fill" && !/search|filter/i.test(action.name)) {
        const blur = { ...action, kind: "blur", path: [...row.path, "fill " + action.name] };
        Object.assign(blur, await sample(x, blur, selector));
        results.push(blur);
        if (blur.status !== "measured" || page.url() !== origin) { continue; }
        branch.push(blur);
      }
      const after = await scan();
      const prior = new Map(before.map(a => [a.key, a.reason]));
      const added = after.filter(a =>
        (!prior.has(a.key) || prior.get(a.key) && !a.reason) &&
        (!known.has(a.key) || known.get(a.key) && !a.reason));
      if (action.kind === "scroll") {
        await page.evaluate(() => {
          const scroller = document.querySelector(".farm-designer-panels");
          if (scroller) { scroller.scrollTop = 0; }
        });
        await wait(100);
      }
      if (added.length) {
        // Leave room for sibling controls, even in a menu with many options.
        const spare = Math.max(0, options.limit - attempts - reserve);
        await walk(branch, added, known, reserve + Math.min(remaining, Math.ceil(spare / 2)));
      }
      if (added.some(a => a.popup)) {
        // Keep a parent dialog open while exploring its child menus.
        const menu = ".bp6-popover-content:visible";
        if (await page.locator(action.popup ? menu : menu + "," + modals).count()) {
          await page.keyboard.press("Escape");
          await wait(140);
        }
      }
      if (action.kind === "fill" && /search|filter/i.test(action.name) && page.url() === origin) {
        await page.evaluate(() => {
          const el = document.activeElement;
          if (el?.matches("input")) {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "");
            el.dispatchEvent(new Event("input", { bubbles: true }));
          }
        });
        await wait(120);
      }
    }
  };
  await walk([], await scan());
  return results;
}

function watering() {
  return Object.entries(window.store.getState().bot.hardware.jobs).some(([name, job]) =>
    name.startsWith("Watering all ") && job.status !== "Complete" && job.percent < 100);
}

async function run(x, options, save) {
  const { page, errors, blocked } = x;
  await page.addInitScript(install);
  await page.evaluate(install);
  const { ids, sizes } = await page.evaluate(resources);
  const targets = routes(ids);
  const water = options.profile === "water";
  async function prepare(target) {
    if (water && !await page.evaluate(watering)) {
      const editor = targets.find(t => t.key === "sequences/:sequence_name");
      if (!await visit(page, editor, ids)) { throw Error("Water All unavailable"); }
      await page.locator(editor.selector + ' [title="Run"]').first().click();
      await page.waitForFunction(watering, null, { timeout: 15000 });
    }
    const timing = await visit(page, target, ids);
    if (!timing || !await page.locator(target.selector).count() ||
      await page.evaluate(() => window.panelProbe.broken())) {
      throw Error("Destination unavailable or redirected");
    }
    return timing;
  }
  for (const target of targets) {
    if (options.only && !options.only.includes(target.key)) { continue; }
    const row = { key: target.key, actions: [], sizes };
    const e = errors.length, b = blocked.length;
    if (target.shell) { row.detail = "Local shell only. External documentation blocked."; }
    if (!target.url) {
      row.status = "missing data";
    } else {
      try {
        try {
          row.navigation = await prepare(target);
        } catch {
          row.retried = true;
          await x.start(options.cpu);
          row.navigation = await prepare(target);
        }
        if (target.persistent) {
          delete row.navigation;
          row.detail = "Persistent controls on the Plants screen.";
        }
        await crawl(x, target, ids, options, row.actions);
        row.status = "measured";
        if (water && !await page.evaluate(watering)) {
          row.status = "demo stopped";
        }
      } catch (error) {
        row.status = "failed";
        row.detail = error.message.split("\n")[0].slice(0, 110);
      }
    }
    if (water && row.status !== "measured") {
      for (const action of row.actions) {
        if (action.status === "measured") { action.status = "unverified"; }
      }
    }
    row.errors = [...new Set(errors.slice(e))];
    row.blocked = [...new Set(blocked.slice(b))];
    save(row);
  }
}

module.exports = { run, visit, crawl, perform };
