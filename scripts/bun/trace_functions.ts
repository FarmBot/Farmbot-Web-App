import { afterAll } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, extname, relative } from "node:path";
import ts from "typescript";

const target = process.env.FUNCTION_COVERAGE_FILE!;
const file = relative(process.cwd(), target);
const functions: string[] = [];
const hits: boolean[] = [];
Object.assign(globalThis, { __functionCoverageHits: hits });

// Bun's LCOV contains function counts only. Track entry into each body, since
// defining an arrow and invoking it can both happen on the same covered line.
const instrument = (code: string) => {
  const source = ts.createSourceFile(target, code, ts.ScriptTarget.Latest, true);
  const edits: [number, string][] = [];
  const visit = (node: ts.Node) => {
    if (ts.isFunctionLike(node) && "body" in node && node.body) {
      const body = node.body as ts.ConciseBody;
      const { line, character } =
        source.getLineAndCharacterOfPosition(node.getStart());
      const parent = node.parent;
      const name = node.name?.getText() ||
        (ts.isConstructorDeclaration(node) ? "constructor" :
          ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent) ||
          ts.isPropertyDeclaration(parent) ? parent.name.getText() : "(anonymous)");
      const hit = "globalThis.__functionCoverageHits[" + functions.length + "]=true";
      functions.push(name + " at " + file + ":" + (line + 1) + ":" + (character + 1));
      if (ts.isBlock(body)) {
        // Leave any directive prologue (e.g. "use strict") at the start.
        const first = body.statements.find(statement =>
          !ts.isExpressionStatement(statement) ||
          !ts.isStringLiteral(statement.expression));
        edits.push([first?.getStart() ?? body.end - 1, ";" + hit + ";"]);
      } else {
        edits.push([body.getStart(), "(" + hit + ","], [body.end, ")"]);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  for (const [offset, text] of edits.sort(([a], [b]) => b - a)) {
    code = code.slice(0, offset) + text + code.slice(offset);
  }
  return code;
};

// Query-suffixed imports (e.g. ?actual) share the same counters.
let contents: string | undefined;
Bun.plugin({
  name: "function-coverage",
  setup(build) {
    // A dot in a cache-busting query looks like an extension to Bun and
    // bypasses onLoad. Escape it without merging independent module instances.
    build.onResolve({ filter: /\?.*\./ }, ({ path, importer }) => {
      const [specifier, query] = path.split("?");
      if (Bun.resolveSync(specifier, dirname(importer)) == target) {
        return { path: target + "?" + query.replaceAll(".", "%2E") };
      }
    });
    build.onLoad({ filter: /\.[jt]sx?(\?.*)?$/ }, ({ path }) => {
      if (path.split("?")[0] != target) { return; }
      contents ??= instrument(readFileSync(target, "utf8"));
      return { contents, loader: extname(target).slice(1) as Bun.Loader };
    });
  },
});

afterAll(() => {
  if (contents == undefined) {
    throw new Error("Tests did not load " + file);
  }
  const missed = functions.filter((_, i) => !hits[i]);
  const covered = functions.length - missed.length;
  process.stdout.write([
    "\nFunction coverage details for " + file,
    "Covered: " + covered + "/" + functions.length,
    missed.length ? "Uncovered functions:" : "All functions covered.",
    ...missed.map(fn => "- " + fn),
    "",
  ].join("\n"));
  if (missed.length) { process.exitCode = 2; }
});
