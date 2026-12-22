import { afterEach, beforeEach, jest as bunJest, mock as bunMock } from "bun:test";
import { createRequire } from "module";
import { TextEncoder } from "util";
import fs from "fs";
import path from "path";
import { cleanup } from "@testing-library/react";
import * as THREE from "three";
import { RootState } from "@react-three/fiber";

const globalAny = globalThis as typeof globalThis & {
  globalConfig?: Record<string, string>;
  window?: Window & typeof globalThis;
  jest?: typeof bunJest & {
    requireActual?: (specifier: string) => unknown;
    unmock?: (specifier: string) => void;
    isMockFunction?: (fn: unknown) => boolean;
  };
};

const originalDocumentQuerySelector = document.querySelector.bind(document);
const originalInnerWidth = Object.getOwnPropertyDescriptor(window, "innerWidth");
const originalWindowAddEventListener = window.addEventListener;
const originalWindowRemoveEventListener = window.removeEventListener;
const originalSyntaxError = globalThis.SyntaxError;
const restoreWindowEventMethods = () => {
  Object.defineProperty(window, "addEventListener", {
    value: originalWindowAddEventListener,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(window, "removeEventListener", {
    value: originalWindowRemoveEventListener,
    configurable: true,
    writable: true,
  });
};
const ensureSyntaxError = () => {
  const assign = (target: Record<string, unknown> | undefined) => {
    if (!target) { return; }
    Object.defineProperty(target, "SyntaxError", {
      value: originalSyntaxError,
      configurable: true,
      writable: true,
    });
  };
  assign(globalThis);
  assign(globalAny.window as unknown as Record<string, unknown> | undefined);
  const windowCtor = globalAny.window?.constructor as
    | { prototype?: Record<string, unknown> }
    | undefined;
  assign(windowCtor?.prototype);
};

ensureSyntaxError();

if (!globalAny.globalConfig) {
  globalAny.globalConfig = {
    NODE_ENV: "development",
    TOS_URL: "https://farm.bot/tos/",
    PRIV_URL: "https://farm.bot/privacy/",
    LONG_REVISION: "------------",
    SHORT_REVISION: "--------",
    MINIMUM_FBOS_VERSION: "6.0.0",
    FBOS_END_OF_LIFE_VERSION: "0.0.0",
    ROLLBAR_CLIENT_TOKEN: "",
  };
}

if (!globalAny.jest) {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
  globalAny.jest = bunJest as typeof globalAny.jest;
}
globalThis.TextEncoder = TextEncoder;

const withAxiosDefaultExport = (factory: () => unknown) => () => {
  const mockedModule = factory();
  if (!mockedModule || typeof mockedModule !== "object") {
    return mockedModule;
  }
  if ("default" in mockedModule) {
    return mockedModule;
  }
  return {
    __esModule: true,
    ...mockedModule,
    default: mockedModule,
  };
};

if (globalAny.jest?.mock) {
  const originalMock = globalAny.jest.mock.bind(globalAny.jest);
  globalAny.jest.mock = ((specifier: string, factory?: () => unknown) => {
    return specifier === "axios" && typeof factory === "function"
      ? originalMock(specifier,
        withAxiosDefaultExport(factory))
      : originalMock(specifier, factory);
  }) as typeof globalAny.jest.mock;
}

const patchThreeStdlib = () => {
  const esmFiles = [
    "node_modules/three-stdlib/postprocessing/GlitchPass.js",
    "node_modules/three-stdlib/postprocessing/SSAOPass.js",
  ];
  for (const file of esmFiles) {
    const full = path.resolve(process.cwd(), file);
    if (!fs.existsSync(full)) { continue; }
    const content = fs.readFileSync(full, "utf8");
    let updated = content.replace(/,\s*LuminanceFormat\b/g, "");
    updated = updated.replace(/\bLuminanceFormat\b/g, "RedFormat");
    updated = updated.replace(/RedFormat\s*,\s*RedFormat/g, "RedFormat");
    if (updated !== content) {
      fs.writeFileSync(full, updated, "utf8");
    }
  }

  const cjsFiles = [
    "node_modules/three-stdlib/postprocessing/GlitchPass.cjs",
    "node_modules/three-stdlib/postprocessing/SSAOPass.cjs",
  ];
  for (const file of cjsFiles) {
    const full = path.resolve(process.cwd(), file);
    if (!fs.existsSync(full)) { continue; }
    const content = fs.readFileSync(full, "utf8");
    const updated = content.replace(/LuminanceFormat/g, "RedFormat");
    if (updated !== content) {
      fs.writeFileSync(full, updated, "utf8");
    }
  }
};

patchThreeStdlib();

const nativeRequire = createRequire(import.meta.url);

const stackToPath = (line: string): string | undefined => {
  const withParens = line.match(/\((.+):\d+:\d+\)$/);
  if (withParens?.[1]) {
    return withParens[1];
  }
  const withoutParens = line.match(/at (.+):\d+:\d+$/);
  return withoutParens?.[1];
};

const getCallerFile = (): string | undefined => {
  const stack = new Error().stack?.split("\n") ?? [];
  for (const line of stack.slice(2)) {
    if (line.includes("bun_test_setup")) {
      continue;
    }
    const filePath = stackToPath(line.trim());
    if (!filePath) {
      continue;
    }
    if (filePath.includes("node_modules")) {
      continue;
    }
    return filePath.replace("file://", "");
  }
  return undefined;
};

const resolveFromCaller = (specifier: string) => {
  const callerFile = getCallerFile();
  if (!callerFile) {
    return specifier;
  }
  if (specifier.startsWith(".") || specifier.startsWith("/")) {
    return path.resolve(path.dirname(callerFile), specifier);
  }
  return specifier;
};

if (globalAny.jest) {
  if (!globalAny.jest.requireActual) {
    globalAny.jest.requireActual = (specifier: string) => {
      const resolved = resolveFromCaller(specifier);
      return nativeRequire(resolved);
    };
  }
  if (!globalAny.jest.unmock) {
    globalAny.jest.unmock = ((specifier: string) => {
      const resolved = resolveFromCaller(specifier);
      bunMock.module(specifier, () => nativeRequire(resolved));
    }) as typeof globalAny.jest.unmock;
  }
  if (!globalAny.jest.isMockFunction) {
    globalAny.jest.isMockFunction = ((fn: unknown) =>
      typeof fn === "function" && "mock" in fn) as
      typeof globalAny.jest.isMockFunction;
  }
}

nativeRequire("./localstorage");
nativeRequire("./additional_mocks");
nativeRequire("./mock_fbtoaster");
nativeRequire("./mock_i18next");
nativeRequire("./three_d_mocks");
const threeFiber = nativeRequire("@react-three/fiber") as
  typeof import("@react-three/fiber");
nativeRequire("jest-canvas-mock");
nativeRequire("./setup_tests");
const { auth } = nativeRequire("./fake_state/token") as
  typeof import("./fake_state/token");
const { bot } = nativeRequire("./fake_state/bot") as
  typeof import("./fake_state/bot");
const { config } = nativeRequire("./fake_state/config") as
  typeof import("./fake_state/config");
const { draggable } = nativeRequire("./fake_state/draggable") as
  typeof import("./fake_state/draggable");
const { app } = nativeRequire("./fake_state/app") as
  typeof import("./fake_state/app");

const cloneForReset = <T>(value: T): T => structuredClone(value);
const resetMutableFixture = <T extends object>(
  fixture: T,
  baseline: T,
) => {
  const mutableFixture = fixture as Record<string, unknown>;
  Object.keys(mutableFixture).forEach(key => {
    delete mutableFixture[key];
  });
  Object.assign(fixture, cloneForReset(baseline));
};

const authBaseline = cloneForReset(auth);
const botBaseline = cloneForReset(bot);
const configBaseline = cloneForReset(config);
const draggableBaseline = cloneForReset(draggable);
const appBaseline = cloneForReset(app);
const globalConfigBaseline = cloneForReset(globalAny.globalConfig ?? {});

const defaultThreeFiberState = () => ({
  clock: { getElapsedTime: jest.fn(() => 0) },
  camera: new THREE.PerspectiveCamera(),
  invalidate: jest.fn(),
  gl: {
    compile: jest.fn(),
    info: {
      render: { calls: 0, triangles: 0, points: 0, lines: 0 },
      memory: { geometries: 0, textures: 0 },
    },
  },
  scene: new THREE.Scene(),
  size: { width: 800, height: 600 },
  pointer: { x: 0, y: 0 },
  raycaster: {
    setFromCamera: jest.fn(),
    intersectObjects: jest.fn(() => []),
  },
});

type MockLike<TArgs extends unknown[] = unknown[], TResult = unknown> = {
  mockImplementation: (impl: (...args: TArgs) => TResult) => unknown;
};

const asMockLike =
  <TArgs extends unknown[], TResult>(
    value: unknown,
  ): MockLike<TArgs, TResult> | undefined =>
    globalAny.jest?.isMockFunction?.(value)
      ? value as MockLike<TArgs, TResult>
      : undefined;

const resetThreeFiberHookMocks = () => {
  const state = { ...defaultThreeFiberState(), get: () => state };

  asMockLike<
    Parameters<typeof threeFiber.useFrame>,
    ReturnType<typeof threeFiber.useFrame>
  >(threeFiber.useFrame)?.mockImplementation((callback) => {
    callback(state as unknown as RootState, 0);
    // eslint-disable-next-line no-null/no-null
    return null;
  });

  asMockLike<
    Parameters<typeof threeFiber.useThree>,
    ReturnType<typeof threeFiber.useThree>
  >(threeFiber.useThree)?.mockImplementation((selector) =>
    selector ? selector(state as unknown as RootState) : state);
};

beforeEach(() => {
  bunJest.clearAllMocks();
  restoreWindowEventMethods();
  resetThreeFiberHookMocks();
  location.search = "";
  resetMutableFixture(auth, authBaseline);
  resetMutableFixture(bot, botBaseline);
  resetMutableFixture(config, configBaseline);
  resetMutableFixture(draggable, draggableBaseline);
  resetMutableFixture(app, appBaseline);
  if (globalAny.globalConfig) {
    resetMutableFixture(globalAny.globalConfig, globalConfigBaseline);
  } else {
    globalAny.globalConfig =
      cloneForReset(globalConfigBaseline);
  }
  globalThis.localStorage?.clear();
  globalThis.sessionStorage?.clear();
  globalAny.window?.localStorage?.clear();
  globalAny.window?.sessionStorage?.clear();
  const globalWithMocks = globalThis as typeof globalThis & {
    mockNavigate?: ReturnType<typeof jest.fn>;
  };
  if (typeof globalWithMocks.mockNavigate === "function") {
    globalWithMocks.mockNavigate.mockClear();
  } else {
    globalWithMocks.mockNavigate = jest.fn(() => jest.fn());
  }
  Object.defineProperty(document, "querySelector", {
    value: originalDocumentQuerySelector,
    configurable: true,
  });
  ensureSyntaxError();
});

afterEach(() => {
  if (originalInnerWidth) {
    Object.defineProperty(window, "innerWidth", originalInnerWidth);
  }
  Object.defineProperty(document, "querySelector", {
    value: originalDocumentQuerySelector,
    configurable: true,
  });
  ensureSyntaxError();
  restoreWindowEventMethods();
  bunJest.restoreAllMocks?.();
  bunJest.useRealTimers?.();
  cleanup();
});
