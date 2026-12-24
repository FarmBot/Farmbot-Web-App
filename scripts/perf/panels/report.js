const fs = require("node:fs");
const path = require("node:path");

const budget = 100;
const hitch = 50;

function percentile(values, fraction) {
  const sorted = values.filter(Number.isFinite).toSorted((a, b) => a - b);
  if (fraction === .5 && sorted.length && sorted.length % 2 === 0) {
    const mid = sorted.length / 2;
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[Math.ceil(fraction * sorted.length) - 1];
}

function stats(rows) {
  const actions = rows.flatMap(r => r.actions);
  const measured = actions.filter(a => a.status === "measured");
  const fast = measured.filter(a => a.ms <= budget && a.gap <= hitch);
  const counts = {};
  for (const a of actions) { counts[a.status] = (counts[a.status] || 0) + 1; }
  return {
    ready: rows.filter(r => r.status === "measured").length,
    visits: rows.length, discovered: actions.length, measured: measured.length,
    fast: fast.length, counts, p95: percentile(measured.map(a => a.ms), .95),
    slow: measured.filter(a => a.ms > 200).length,
    gap: percentile(measured.map(a => a.gap), 1),
  };
}

const label = a => [...a.path, a.kind + " " + a.name].join(" → ");
const text = value => String(value ?? "—")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("|", "&#124;").replaceAll("\n", " ");
const color = (n, limit) => n > 2 * limit ? "bad" : n > limit ? "warn" : "";
const duration = (ms, limit = budget) =>
  `<td class="${color(ms, limit)}">${text(ms)}</td>`;
const ratio = (a, b) => b ? Math.round(100 * a / b) + "%" : "—";
const escapeList = list => list.map(text).join(" · ");

function priorities(rows) {
  const groups = new Map();
  for (const row of rows) {
    const add = (key, title, sample) => {
      const id = JSON.stringify([row.profile, row.key, key]);
      if (!groups.has(id)) {
        groups.set(id, { panel: row.key, profile: row.profile, title, samples: [] });
      }
      groups.get(id).samples.push(sample);
    };
    if (row.status === "measured" && !row.retried && row.navigation) {
      add("visit", "Open panel", row.navigation);
    }
    for (const a of row.actions) {
      if (a.status === "measured") { add([a.path, a.kind, a.key], label(a), a); }
    }
  }
  return [...groups.values()].map(({ samples, ...group }) => ({
    ...group, n: samples.length,
    misses: samples.filter(a => a.ms > budget || a.gap > hitch).length,
    ms: percentile(samples.map(a => a.ms), .5),
    worst: percentile(samples.map(a => a.ms), 1),
    gap: percentile(samples.map(a => a.gap), 1),
  })).filter(a => a.worst > budget || a.gap > hitch)
    .sort((a, b) => b.ms - a.ms || b.gap - a.gap);
}

function summarize(report) {
  const profiles = report.config.profiles.map(profile => {
    const subset = report.rows.filter(r => r.profile === profile);
    return [profile, stats(subset)];
  });
  return { budgets: { inputMs: budget, gapMs: hitch },
    profiles: Object.fromEntries(profiles), priorities: priorities(report.rows) };
}

const state = report => report.complete ? "" : " · INCOMPLETE";
const notes = r => [r.retried && "Reloaded to retry", r.detail, ...r.errors, ...r.blocked].filter(Boolean);
function markdown(report) {
  const { config, revision, chrome, rows } = report;
  const lines = [
    "# FarmBot panel latency" + state(report), "",
    `Build \`${revision}\` · Chrome ${chrome} · ${config.cpu}× CPU slowdown · ${report.started}`, "",
    "| Profile | Ready visits | Timed / discovered | Coverage | Within both budgets | p95 ms | Worst gap ms |",
    "|---|---:|---:|---:|---:|---:|---:|",
  ];
  for (const profile of config.profiles) {
    const s = stats(rows.filter(r => r.profile === profile));
    lines.push(`| ${profile} | ${s.ready}/${s.visits} | ${s.measured}/${s.discovered} | ${ratio(s.measured, s.discovered)} | ${ratio(s.fast, s.measured)} | ${text(s.p95)} | ${text(s.gap)} |`);
  }
  lines.push("", "## Slowest samples", "",
    "| Profile | Panel | Interaction path | Over / runs | Median ms | Worst ms | Worst gap ms |",
    "|---|---|---|---:|---:|---:|---:|");
  for (const a of priorities(rows).slice(0, 30)) {
    lines.push(`| ${a.profile} | ${a.panel} | ${text(a.title)} | ${a.misses}/${a.n} | ${a.ms} | ${a.worst} | ${a.gap} |`);
  }
  lines.push("", "## Panel inventory", "",
    "| Profile | Trial | Route | Status | Open ms | Timed / discovered | p95 ms | Gap ms | Issues |",
    "|---|---:|---|---|---:|---:|---:|---:|---|");
  for (const r of rows) {
    const s = stats([r]);
    lines.push(`| ${r.profile} | ${r.trial} | ${r.key} | ${r.status} | ${text(r.navigation?.ms)} | ${s.measured}/${s.discovered} | ${text(s.p95)} | ${text(s.gap)} | ${escapeList(notes(r))} |`);
  }
  return lines.concat("", "Timing measures a second animation frame after input or destination readiness. Action budgets are 100 ms to respond and 50 ms between frames. Counts include repeated trials. A missing measurement is a coverage gap. See the HTML for paths, outcomes and limits.", "").join("\n");
}

function html(report) {
  const { config, revision, chrome, rows } = report;
  const profiles = config.profiles.map(profile => {
    const subset = rows.filter(r => r.profile === profile);
    const s = stats(subset);
    const sizes = Object.entries(subset[0]?.sizes || {}).map(([k, n]) => n + " " + (k === "regimen" ? "regimen entries" : k));
    const conditions = report.profiles?.[profile] || config;
    return `<section><h2>${text(profile)}</h2>
      <p>${escapeList(sizes)}</p>
      <small>${conditions.only ? conditions.only.length + " selected routes" : "Full route inventory"} · depth ${conditions.depth} · ${conditions.limit} actions per route plus blur</small>
      <div class="score">
        <span><b>${ratio(s.measured, s.discovered)}</b> Control coverage</span>
        <span><b>${ratio(s.fast, s.measured)}</b> Within budget</span>
        <span><b>${text(s.p95)} ms</b> p95 input</span>
        <span><b>${s.ready}/${s.visits}</b> Ready visits</span>
      </div>
      <p>${s.measured} of ${s.discovered} control paths timed · ${s.slow} over 200 ms</p>
      <small>${escapeList(Object.entries(s.counts).map(([k, n]) => k + " " + n))}</small>
      </section>`;
  }).join("");
  const slow = priorities(rows).map(a =>
    `<tr data-profile="${text(a.profile)}" data-gap="${a.gap}" data-ms="${a.ms}"
    data-worst="${a.worst}" data-misses="${a.misses}"><td>${text(a.profile)}</td>
    <td>${text(a.panel)}</td><td>${text(a.title)}</td><td>${a.misses}/${a.n}</td>
    ${duration(a.ms)}${duration(a.worst)}${duration(a.gap, hitch)}</tr>`).join("");
  const inventory = rows.map(r => {
    const s = stats([r]);
    const details = r.actions.map(a => {
      const notes = [a.detail, ...(a.errors || []), a.changed === false && "No panel DOM change observed"].filter(Boolean);
      return `<tr data-profile="${text(r.profile)}" data-status="${text(a.status)}"
        class="${a.status === "measured" && (a.ms > budget || a.gap > hitch) ? "slow" : ""}">
        <td title="${text(a.key)}">${text(label(a))}</td><td>${a.instances}</td>
        <td>${text(a.status)}</td>${duration(a.ms)}${duration(a.gap, hitch)}
        <td>${escapeList(notes)}</td></tr>`;
    }).join("");
    return `<details data-profile="${text(r.profile)}" data-ready="${text(r.status)}"
      data-slow="${r.navigation?.ms > budget || r.navigation?.gap > hitch}">
      <summary><strong>${text(r.key)}</strong> · ${text(r.profile)} #${r.trial}
      <span>${r.status !== "measured" ? text(r.status) : r.navigation ? r.navigation.ms + (r.retried ? " ms on retry" : " ms open") : "Persistent"}
      · ${s.measured}/${s.discovered} timed · p95 ${text(s.p95)} ms
      · ${s.measured - s.fast} over budget
      ${r.errors.length || r.blocked.length ? " · ⚠" : ""}</span></summary>
      <p>${escapeList(notes(r))}
      ${r.navigation ? `First destination frame ${r.navigation.first} ms · peak gap ${r.navigation.gap} ms · redirect frames ${r.navigation.redirects}` : ""}</p>
      <table><thead><tr><th>Interaction path</th><th>Instances</th><th>Status</th>
      <th>Input ms</th><th>Gap ms</th><th>Notes</th></tr></thead><tbody>${details}</tbody></table></details>`;
  }).join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>FarmBot · Panel latency</title>
  <style>
  body{font:15px/1.5 system-ui;background:#f4f7f6;color:#163633;margin:auto;padding:24px;max-width:1300px}
  h1,h2,p{margin:6px 0 12px}h2{margin-top:22px}section,details,nav{border:1px solid #ccdcd8;background:white;border-radius:9px;padding:12px 18px;margin:9px 0;overflow:auto}
  .profiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,490px),1fr));gap:10px}
  section h2{margin:0;text-transform:capitalize}b{display:block;font-size:1.7em;color:#096852}
  .score{display:grid;grid-template-columns:repeat(4,1fr);font-size:13px;gap:8px;margin:10px 0}
  @media(max-width:550px){.score{grid-template-columns:repeat(2,1fr)}}
  p,small{color:#46625d}nav{position:sticky;top:0;z-index:1;background:#163633;color:white}
  input,select,button{font:inherit;color:#163633;background:white;padding:6px 9px;border-radius:5px;border:none;margin:4px}
  summary,button{cursor:pointer}summary span{float:right}table{border-collapse:collapse;background:white;width:100%;font-variant-numeric:tabular-nums}
  th,td{text-align:left;padding:8px;border-bottom:1px solid #e0e9e6;overflow-wrap:anywhere}th{background:#deebe6;white-space:nowrap}
  td.warn{background:#fff1cc;color:#874700}td.bad{background:#ffe2d7;color:#9a2000;font-weight:bold}
  .scroll{max-height:460px;overflow:auto}#priority td:nth-child(2){min-width:185px}
  thead{position:sticky;top:0}
  @media(max-width:800px){summary span{display:block;float:none}body{padding:10px}}
  </style><h1>FarmBot · Panel latency${state(report)}</h1>
  <p>${text(revision)} · Chrome ${text(chrome)} · ${config.cpu}× CPU slowdown · ${text(report.started)}</p>
  <div class="profiles">${profiles}</div>
  <p>Coverage counts measured control paths across visits, including repeated trials.
  Identical list controls are sampled once per signature. Disabled, blocked and untried controls stay in the denominator.
  Input measures event delivery to the second animation frame. Gap is the longest frame interval during the first 150 ms or through the second frame, whichever is later.
  Budgets are ${budget} ms for input and ${hitch} ms for gaps. The p95 covers different inputs. Timings alone cannot establish a successful edit or completed network request.</p>
  <nav>Filter <input type="search" placeholder="Panel, control or issue" aria-label="Search">
  <select aria-label="Profile"><option value="">All profiles</option>${config.profiles.map(v => "<option>" + text(v) + "</option>").join("")}</select>
  <select aria-label="Panel rows"><option value="">All panel rows</option><option value="slow">Over budget</option><option value="missing">Coverage gaps</option></select>
  <button>Expand panels</button></nav>
  <h2>Latency priorities</h2>
  <label>Sort by <select id="order">
    <option value="ms">Median response</option><option value="gap">Worst frame gap</option>
    <option value="worst">Worst response</option><option value="misses">Budget misses</option>
  </select></label>
  <p>Over / runs counts samples exceeding either budget. Retried opens stay in the inventory. Confirm single samples with repeated runs before tuning.</p>
  <div class="scroll"><table><thead><tr><th>Profile</th><th>Panel</th><th>Path</th><th>Over / runs</th><th>Median ms</th><th>Worst ms</th><th>Gap ms</th></tr></thead>
  <tbody id="priority">${slow}</tbody></table></div>
  <h2>Panel inventory</h2>${inventory}
  <script>
  const [profile,mode]=document.querySelectorAll("select"), input=document.querySelector("input");
  const order=document.querySelector("#order"), priority=document.querySelector("#priority");
  order.onchange=()=>{
    const key=order.value;
    const rows=[...priority.rows].sort((a,b)=>b.dataset[key]-a.dataset[key]);
    priority.replaceChildren(...rows);
  };
  const panels=document.querySelectorAll("details");
  const button=document.querySelector("button");
  button.onclick=()=>{
    const expand=button.innerText.startsWith("Expand");
    panels.forEach(p=>p.open=expand);
    button.innerText=expand?"Collapse panels":"Expand panels";
  };
  document.querySelector("nav").oninput=()=>{
    const matches=e=>e.textContent.toLowerCase().includes(input.value.toLowerCase());
    const selected=e=>!profile.value||e.dataset.profile===profile.value;
    document.querySelectorAll("#priority tr").forEach(r=>r.hidden=mode.value==="missing"||!selected(r)||!matches(r));
    panels.forEach(p=>{
      const title=matches(p.querySelector("summary"));
      let count=0;
      p.querySelectorAll("tbody tr").forEach(r=>{
        r.hidden=(!title&&!matches(r))||(mode.value==="slow"&&!r.classList.contains("slow"))||
          (mode.value==="missing"&&r.dataset.status==="measured");
        if(!r.hidden)count++;
      });
      p.hidden=!selected(p)||(!count&&!(matches(p)&&(!mode.value||
        (mode.value==="slow"&&p.dataset.slow==="true")||
        (mode.value==="missing"&&p.dataset.ready!=="measured"))));
    });
  };
  </script></html>`;
}

function write(report) {
  fs.mkdirSync(report.config.out, { recursive: true });
  const data = { ...report, summary: summarize(report) };
  fs.writeFileSync(path.join(report.config.out, "results.json"), JSON.stringify(data, null, 2));
  fs.writeFileSync(path.join(report.config.out, "index.html"), html(report));
  fs.writeFileSync(path.join(report.config.out, "summary.md"), markdown(report));
}

module.exports = { stats, priorities, summarize, markdown, html, write };
