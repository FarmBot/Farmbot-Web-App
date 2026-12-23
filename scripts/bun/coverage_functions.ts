import {
  existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [source, ...tests] = Bun.argv.slice(2);
if (!source || !/\.[jt]sx?$/.test(source) || !existsSync(source)) {
  console.error("Usage: bun run coverage-functions SOURCE_FILE [TEST_FILES...]");
  process.exit(1);
}

// Run the usual test setup, loading the tracer before any app code. Keep the
// instrumented run separate from the LCOV data used by the Rake coverage checks.
const config = Bun.TOML.parse(readFileSync("bunfig.toml", "utf8")) as {
  test: { preload: string[], coverage: boolean };
};
config.test.preload.unshift("./scripts/bun/trace_functions.ts");
config.test.coverage = false;

const dir = mkdtempSync(join(tmpdir(), "function-coverage-"));
try {
  const path = join(dir, "bunfig.toml");
  writeFileSync(path, Bun.TOML.stringify(config));
  const args = [process.execPath, "test", "--config=" + path, ...tests];
  const result = Bun.spawnSync(args, {
    env: { ...process.env, FUNCTION_COVERAGE_FILE: realpathSync(source) },
    stdio: ["inherit", "inherit", "inherit"],
  });
  process.exitCode = result.exitCode;
} finally {
  rmSync(dir, { recursive: true });
}
