import { readFileSync } from "node:fs";
import { dirname, extname, relative, resolve } from "node:path";
import ts from "typescript";
import { excludeRegExp, fileExtensions } from "./config.json";

const exclusions = excludeRegExp.map(pattern => new RegExp(pattern));
const include = (path: string) => !exclusions.some(pattern => pattern.test(path));
const options: ts.CompilerOptions = {
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  resolveJsonModule: true,
  jsx: ts.JsxEmit.React,
};

export const dependencyGraph = (directory: string) => {
  const root = resolve(directory);
  const graph = new Map<string, Set<string>>();
  const cache = ts.createModuleResolutionCache(root, path => path, options);

  const visit = (file: string): string => {
    const key = relative(root, file);
    if (graph.has(key)) { return key; }
    const dependencies = new Set<string>();
    graph.set(key, dependencies);
    if (!fileExtensions.includes(extname(file).slice(1))) { return key; }

    const source = ts.preProcessFile(readFileSync(file, "utf8"));
    for (const { fileName } of source.importedFiles) {
      if (!fileName.startsWith(".")) { continue; }
      const { resolvedModule } =
        ts.resolveModuleName(fileName, file, options, ts.sys, cache);
      // TypeScript leaves static assets such as .bin imports unresolved.
      const path = resolvedModule?.resolvedFileName ?? resolve(dirname(file), fileName);
      if (ts.sys.fileExists(path)) { dependencies.add(visit(path)); }
    }
    return key;
  };

  for (const extension of fileExtensions) {
    const files = new Bun.Glob("**/*." + extension).scanSync({
      cwd: root, absolute: true,
    });
    for (const file of files) { visit(file); }
  }

  // A hidden node can lead to visible dependencies outside the target directory.
  return Object.fromEntries([...graph.keys()].filter(include).sort()
    .map(key => [key, [...graph.get(key)!].filter(include).sort()]));
};

if (import.meta.main) {
  console.log(JSON.stringify(dependencyGraph(Bun.argv[2])));
}
