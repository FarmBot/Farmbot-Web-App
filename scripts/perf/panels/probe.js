// Installed by Playwright in the benchmark tab only.
function install() {
  const overlay = [
    ".bp6-popover-content", ".bp6-dialog", "[role=dialog]",
    ".command-palette-dialog", "#fullscreen-flipper",
  ].join(",");
  const row = [
    ".plant-search-item", ".point-search-item", ".weed-search-item",
    "tbody tr", ".inventory-list > *",
    ".crop-search-item", ".regimen-event", ".farm-event", ".sequence-list-item",
  ].join(",");
  const clean = text => (text || "").trim().replace(/\s+/g, " ")
    .replace(/\d{2,}/g, "#").slice(0, 64);
  const tag = el => el && [...el.classList].find(c =>
    !/^(active|selected|open|hovered|bp6-popover-open)$/.test(c)) || el?.localName || "";
  // Blueprint keeps the outgoing controls in the DOM during its exit animation.
  const visible = el => el.getClientRects().length &&
    !el.closest("[hidden],[inert],.bp6-popover-exit,.bp6-overlay-exit") &&
    getComputedStyle(el).visibility !== "hidden";
  function sectionName(el, root) {
    for (let node = el.parentElement; node && node !== root; node = node.parentElement) {
      const label = node.querySelector(":scope > label, :scope > legend, :scope > .section-header > label");
      if (label?.textContent) { return clean(label.textContent); }
    }
    return "";
  }
  const fields = new Map();
  const dropdownLabels = new WeakMap();
  const broken = () => [...document.querySelectorAll("h1")].some(h => h.textContent === "Page Error");

  // Non-semantic controls (e.g. an inventory row) often only expose a React
  // event handler. Inspect the host element without patching React or the app.
  function discover(selector) {
    const panel = document.querySelector(selector);
    fields.clear();
    if (!panel) { return []; }
    const controls = new Map();
    const roots = new Set([panel, ...document.querySelectorAll(overlay)]);
    for (const root of roots) {
      if (!visible(root) || (root !== panel && (root.contains(panel) || panel.contains(root)))) { continue; }
      for (const el of [root, ...root.querySelectorAll("*")]) {
        if (el.closest(".garden-map-legend:not(.active) > .content")) { continue; }
        const props = el[Object.keys(el).find(k => k.startsWith("__reactProps$"))] || {};
        const kinds = [];
        if (props.onMouseEnter || props.onMouseOver || props.onPointerEnter) {
          kinds.push("hover");
        }
        if (el.matches("[role=slider],input[type=range]")) {
          kinds.push("slide");
        } else if (el.matches("input:not([type=checkbox],[type=radio],[type=button],[type=submit]),textarea,[contenteditable=true]")) {
          kinds.push("fill");
        } else if (el.matches("select")) {
          kinds.push("select");
        } else if (el.matches("button,a[href],input,[role=button],[role=switch],[role=tab],[role=menuitem]") ||
          props.onClick || props.onMouseDown || props.onPointerDown) {
          kinds.push(el.matches(".curve-svg circle") && props.onMouseDown ? "adjust" :
            !props.onClick && props.onMouseDown ? "press" : "click");
        }
        if (el.matches(".image-flipper")) {
          if (el.querySelector(".image-flipper-left")) { kinds.push("ArrowLeft"); }
          if (el.querySelector(".image-flipper-right")) { kinds.push("ArrowRight"); }
        }
        if (props.onDoubleClick) { kinds.push("double"); }
        if (props.onDragStart || el.draggable && !el.matches("img,a")) {
          // Delegated drag handlers wrap the native sources visited below.
          const delegated = !el.draggable &&
            [...el.children].some(child => child.draggable &&
              !child.matches("img,a") && visible(child));
          if (!delegated) { kinds.push("drag"); }
        }
        if (el.matches(".bp6-popover-target") && el.querySelector("button")) { continue; }
        if (!kinds.length || !visible(el)) { continue; }
        const group = el.closest(row);
        const popup = !!el.closest(overlay) && root !== panel;
        const section = el.matches(".section-header,.points-section-header,.sequence-section-header,.expandable-header");
        const heading = section && el.querySelector(":scope > label")?.textContent;
        const text = clean(heading || el.getAttribute("aria-label") || el.title ||
          el.placeholder || el.name || el.querySelector("[title]")?.title ||
          el.textContent || el.parentElement.querySelector("label")?.textContent ||
          (el.matches(".fa") && el.classList[1]) || tag(el));
        const label = group === el ? tag(group) :
          el.matches(".image-flipper") ? "Photos" : text;
        const select = el.matches("button") && el.closest(".filter-search");
        const dropdown = !!select;
        const context = group ? tag(group) : sectionName(el, root);
        let identity = dropdown && context ? "dropdown" : label;
        if (select && !context) {
          // A selection can replace the button and its text. Retain the field's key.
          const field = select.matches(":only-child") ? select.parentElement : select;
          if (!dropdownLabels.has(field)) { dropdownLabels.set(field, label); }
          identity = dropdownLabels.get(field);
        }
        const pullout = el.matches(".menu-pullout");
        for (const kind of kinds) {
          const slider = kind === "slide" && el.matches("[role=slider]");
          const handle = slider && [...el.parentElement.querySelectorAll("[role=slider]")].indexOf(el);
          const key = [popup ? "popup" : "", kind, context,
            tag(el.parentElement), tag(el),
            slider ? "handle" + handle : identity].join("|");
          const match = controls.get(key);
          const link = el.closest("a[href]");
          let reason;
          if (el.closest(".filter-search-heading-item,.bp6-disabled,[aria-disabled=true]") ||
            el.matches(":disabled,[readonly],.pseudo-disabled")) {
            reason = "disabled";
          } else if (link && (link.origin !== location.origin ||
            link.target === "_blank" || link.hasAttribute("download"))) {
            reason = "external";
          } else if (el.matches(".fb-layer-toggle") && text === "hide 3D") {
            reason = "legacy 2D";
          } else if (el.matches("[type=password],[type=file],[type=email],.e-stop") ||
            /logout|log out|password|factory reset|delete account|send email|download|install update|transfer ownership|factory default/i.test(text)) {
            reason = "restricted";
          }
          if (match && (!match.reason || reason)) {
            match.instances++;
            continue;
          }
          const name = context && context !== label ? context + " · " + label : label;
          controls.set(key, {
            key, kind, name, instances: (match?.instances || 0) + 1, reason, popup,
            leaves: !!link || /back|close|delete|remove|start over|add new/i.test(text),
            dropdown, pullout, section: pullout || section,
            expanded: el.matches(".menu-pullout.active") || !!el.closest(".panel-section.open,.points-section.open") ||
              !!el.querySelector(".icon-toggle .fa-minus,:scope > .fa-caret-up"),
          });
          if (!reason) { fields.set(key, el); }
        }
      }
    }
    const scroller = panel.closest(".farm-designer-panels");
    if (scroller && scroller.scrollHeight > scroller.clientHeight * 1.5) {
      const key = "scroll";
      fields.set(key, scroller);
      controls.set(key, { key, kind: "scroll", name: "Scroll to end", instances: 1 });
    }
    return [...controls.values()];
  }

  // Start on delivery of the input, excluding Playwright's actionability wait.
  // The second rAF is a presentation opportunity, not proof of a saved change.
  function arm(key, kind, selector) {
    const el = fields.get(key);
    if (!el?.isConnected || el.matches(":disabled,[readonly]")) { return null; }
    const event = {
      ArrowLeft: "keydown", ArrowRight: "keydown", adjust: "mousemove", press: "mousedown", click: "click", double: "dblclick", hover: "mouseover", blur: "blur",
      fill: "input", select: "input", slide: "keydown", drag: "dragend", scroll: "scroll",
    }[kind];
    let start, previous, response, gap = 0, frames = 0, changed = false;
    const observer = new MutationObserver(() => { changed = true; });
    let finish;
    const done = new Promise(resolve => { finish = resolve; });
    const frame = () => {
      const time = performance.now();
      gap = Math.max(gap, time - previous);
      previous = time;
      if (++frames === 2) { response = time - start; }
      if (frames < 2 || time - start < 150) {
        requestAnimationFrame(frame);
      } else {
        observer.disconnect();
        finish({ ms: Math.round(response), gap: Math.round(gap), changed });
      }
    };
    const begin = () => {
      previous = start = performance.now();
      const panel = document.querySelector(selector);
      const options = { subtree: true, attributes: true, childList: true, characterData: true };
      if (panel) { observer.observe(panel, options); }
      observer.observe(document.body, { childList: true });
      requestAnimationFrame(frame);
    };
    const onDown = () => window.addEventListener(event, begin, { capture: true, once: true });
    if (kind === "adjust") {
      el.addEventListener("mousedown", onDown, { capture: true, once: true });
    } else {
      el.addEventListener(event, begin, { capture: true, once: true });
    }
    window.panelProbe.end = () => {
      window.removeEventListener(event, begin, true);
      el.removeEventListener("mousedown", onDown, true);
      el.removeEventListener(event, begin, true);
      return start === undefined ? null : done;
    };
    return el;
  }

  function navigate({ url, selector, content, redirect: popup }) {
    function readyEditor(panel) {
      if (!content) { return true; }
      if (!panel.querySelector(content)) { return false; }
      const { index, consumers } = window.store.getState().resources;
      const uuid = content === ".regimen-editor-content"
        ? consumers.regimens.currentRegimen : consumers.sequences.current;
      const name = index.references[uuid]?.body.name;
      return name && encodeURIComponent(name.replaceAll(" ", "_")) === url.split("/").at(-1);
    }
    const state = { idx: (history.state?.idx || 0) + 1, key: crypto.randomUUID() };
    const start = performance.now();
    history.pushState(state, "", url);
    dispatchEvent(new PopStateEvent("popstate", { state }));
    return new Promise(resolve => {
      let previous = start, gap = 0, first, ready = false, redirects = 0;
      const frame = () => {
        const now = performance.now();
        gap = Math.max(gap, now - previous);
        previous = now;
        const panel = document.querySelector(selector);
        if (broken()) { resolve(null); return; }
        const redirect = panel?.textContent.includes("Redirecting...");
        if (redirect) { redirects++; }
        if (panel?.offsetHeight && !panel.closest("[inert]") && !redirect && readyEditor(panel) &&
          (popup || location.pathname === url.split("?")[0] ||
            url.endsWith("/gardens/templates") && location.pathname.endsWith("/plants"))) {
          if (ready) {
            resolve({ ms: Math.round(now - start), gap: Math.round(gap),
              first, redirects });
            return;
          }
          ready = true;
          first = Math.round(now - start);
        } else { ready = false; }
        if (now - start > 3000) { resolve(null); return; }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  }

  window.panelProbe = { discover, navigate, arm, broken };
}

module.exports = { install };
