const { chromium } = require("playwright");
const { sourceProvenance } = require("../stress_1000_3d_metrics");
const fs = require("node:fs");
const path = require("node:path");
const { parseArgs } = require("node:util");
const { seed, open, build } = require("./demo");
const { run } = require("./explore");
const { routes } = require("./routes");

function options(args) {
  const field = value => ({ type: "string", default: value });
  const { values } = parseArgs({ args, options: {
    profiles: field("standard,stress"), only: field(), depth: field("4"),
    limit: field("80"), runs: field("1"), cpu: field("4"),
    out: field("tmp/perf/panel-coverage"),
  } });
  for (const key of ["depth", "limit", "runs", "cpu"]) {
    values[key] = Number(values[key]);
    if (!Number.isSafeInteger(values[key]) || values[key] < 1) {
      throw Error(key + " must be a positive integer");
    }
  }
  values.profiles = values.profiles.split(",");
  for (const profile of values.profiles) {
    if (!["standard", "stress", "mobile", "water"].includes(profile)) {
      throw Error("Unknown profile " + profile);
    }
  }
  if (values.only) {
    values.only = values.only.split(",");
    const names = routes({}).map(t => t.key);
    for (const name of values.only) {
      if (!names.includes(name)) { throw Error("Unknown panel " + name); }
    }
  }
  return values;
}

async function main() {
  const config = options(process.argv.slice(2));
  fs.mkdirSync(config.out, { recursive: true });
  build();
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome", headless: true,
    args: ["--disable-frame-rate-limit", "--disable-gpu-vsync", "--enable-gpu"],
  });
  const source = sourceProvenance();
  const report = {
    source, revision: source.gitHead?.slice(0, 10) + (source.gitDirty ? " (modified)" : ""),
    complete: false,
    started: new Date().toISOString(), chrome: browser.version(), config, rows: [],
  };
  const file = path.join(config.out, "results.json");
  try {
    for (const profile of config.profiles) {
      for (let trial = 1; trial <= config.runs; trial++) {
        const session = await seed(browser, profile !== "standard");
        const x = await open(browser, session, profile === "mobile");
        try {
          await x.start(config.cpu);
          await run(x, { ...config, profile }, row => {
            report.rows.push({ profile, trial, ...row });
            fs.writeFileSync(file, JSON.stringify(report, null, 2));
            const count = row.actions.filter(a => a.status === "measured").length;
            console.log(profile, trial, row.key, row.status,
              row.navigation?.ms, count + "/" + row.actions.length,
              row.errors, row.blocked);
          });
        } finally { await x.context.close(); }
      }
    }
    report.complete = true;
  } finally {
    await browser.close();
    require("./report").write(report);
  }
}

module.exports = { options };
if (require.main === module) {
  main().catch(error => { console.error(error); process.exitCode = 1; });
}
