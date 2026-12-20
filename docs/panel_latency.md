# Panel interaction coverage

Run from the repo root with Bun, Node 22+, Chrome and the development stack
running (web and worker, database and MQTT). Each profile and trial creates a
**new disposable local guest**. Use a development server on `localhost:3000`
with its WebSocket broker on `localhost:3002`. No login or migration is needed.

```sh
# Explore the full route inventory on two desktop profiles.
bun run perf:panels

# Include mobile layout and active bot motion. Allow more exploration per panel.
bun run perf:panels --profiles standard,stress,mobile,water --depth 6 --limit 200

# Repeat a finding on fresh accounts.
bun run perf:panels --profiles stress,water --only plants,plants/:plant_id,photos --runs 3 --out tmp/perf/recheck

# Check the inventory, discovery logic, timing and report without a server.
node --test scripts/perf/panels/*.test.js
```

| Option | Default | Meaning |
|---|---|---|
| `--profiles` | `standard,stress` | Run in order, one at a time |
| `--only` | all | Comma-separated route keys from the report, including literal placeholders |
| `--limit` | 80 | Maximum attempted actions per visit, plus field blurs and replay |
| `--depth` | 4 | Maximum path length to explore, starting at 1 |
| `--runs` | 1 | Trials per profile |
| `--cpu` | 4 | Chrome CPU slowdown factor. Use 1 for native speed |
| `--out` | `tmp/perf/panel-coverage` | Report directory. A new run replaces its reports |

The script builds production frontend assets into `tmp/perf/panel-assets`
and serves them only to its own browser. It uses the running local server
for API requests and the current checkout for the UI. Leave the machine
idle and run one benchmark at a time. Chrome runs headless with the frame
limit and GPU vsync disabled. Set `CHROME_CHANNEL` to another installed
Playwright Chromium channel if needed.

| Profile | Workload |
|---|---|
| standard | Genesis XL, 1440 × 900, eight regimen entries |
| stress | Stress 1000, 1440 × 900, 480 regimen entries and a recurring event |
| mobile | Stress data, 390 × 844 viewport, touch available, desktop Chrome |
| water | Stress data with the demo's Water All job running on desktop |

Each trial adds a saved garden, a template and a scene object. The report
shows starting resource counts. Stress uses the app's seeded photos. Its
point count exceeds the local creation limit, so some saves return HTTP 422.
Use standard for those paths. Water checks the job before opening each route
and after the crawl. It can be moving or dispensing at different samples.

## Reading the report

Open `index.html` directly. Filter by profile, search for a route or control,
then expand a panel to see each path. Sort priorities by median latency, worst response, worst frame gap or missed budgets. Use **Over budget** to find slow
responses and **Coverage gaps** to see what still needs testing.
`summary.md` lists priority paths and every panel. `results.json` contains
configuration, timings, statuses, per-profile aggregates and ranked paths.
The script checkpoints raw rows after every visit. An interrupted sweep
has `complete: false`. Avoid sharing a raw report without checking labels
and errors for local details.

- **Open** starts at a history transition, waits for the destination's
  selector, then the next animation frame. The first matching frame and
  visible redirect frames are recorded. Reload retries are flagged separately.
- **Input** runs from event delivery to the second animation frame. This
  excludes the driver's wait for an actionable element. **Gap** is the longest
  frame interval during the first 150 ms or through that second frame,
  whichever comes later. These are opportunities to present feedback. They
  cannot prove that pixels changed or that an async operation finished.
- **Coverage** divides timed control paths by discovered paths. Navigation is
  counted separately. A passing sample needs input ≤100 ms and gap ≤50 ms.
  These are triage thresholds. The p95 combines different inputs. Priorities
  group repeated observations by profile, route and path. Inspect the median,
  worst case and number of misses before optimizing.
- Errors, restricted controls, dismissed dialogs, missing data, unobserved
  events, timeouts and depth or action limits stay visible. A console or
  request error during a step can also come from background work. Pending
  API writes are given up to 2.5 seconds after input to report errors.
  Recheck an isolated route if the result depends on an earlier edit.

## Coverage boundaries

The inventory follows the designer's route definitions plus the sequence
page, logs, navigation and map layers. A test checks the route list against
`frontend/route_config.tsx`. The crawler walks native and accessible controls,
React host handlers and open overlays. It tries edits, clicks, hover, scroll,
keyboard and drag gestures, then follows newly revealed or enabled controls.
It replays action paths when menus close. Repeated list controls with the same
signature share one observation and show their instance count.

This is bounded exploration. It samples representative inputs and cannot
enumerate every typed value, state combination, gesture or hidden handler.
React host detection depends on the browser build's private props key.
Fresh accounts isolate trials. Within a trial, edits can affect later visits.
External documentation is shell-only. Shared sequence previews and unseeded
resources are listed as missing data. The crawler dismisses browser dialogs,
skips sensitive inputs and external links, and limits HTTP writes to local
demo resources. It does not approve destructive confirmations, exercise
real hardware or inspect cross-origin frames.
