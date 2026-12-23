import React from "react";
import { animated, useSpring } from "@react-spring/three";
import { Html } from "@react-three/drei";
import { Group } from "./components";
import { Object3D } from "three";
import { createFocusMaterialBinding } from "./focus_transition";
import { perfEnabled } from "../performance/perf";
import { ThreeElements, useThree } from "@react-three/fiber";

const AnimatedGroup = animated(Group);

export const THREE_D_LOAD_STEPS = [
  { id: "environment", label: "Loading environment" },
  { id: "bed", label: "Loading bed and soil" },
  { id: "grid", label: "Loading grid" },
  { id: "plants", label: "Loading plants" },
  { id: "weeds", label: "Loading weeds" },
  { id: "points", label: "Loading points" },
  { id: "farmbot", label: "Loading FarmBot" },
  { id: "details", label: "Loading scene details" },
] as const;

export const THREE_D_LOAD_PROGRESS_FADE_MS = 300;

export type ThreeDLoadStepId = typeof THREE_D_LOAD_STEPS[number]["id"];
type ReadyStepTimes = Partial<Record<ThreeDLoadStepId, number>>;
type StepDependencies = Record<ThreeDLoadStepId, ThreeDLoadStepId[]>;

export const THREE_D_LOAD_STEP_DEPENDENCIES: StepDependencies = {
  environment: [],
  bed: ["environment"],
  grid: ["bed"],
  plants: ["bed"],
  weeds: ["bed"],
  points: ["bed"],
  farmbot: ["bed"],
  details: ["grid", "farmbot"],
};

interface ReadyAction {
  step: ThreeDLoadStepId;
  elapsed: number;
}

const readyStepReducer =
  (state: ReadyStepTimes, action: ReadyAction): ReadyStepTimes =>
    state[action.step] === undefined
      ? { ...state, [action.step]: action.elapsed }
      : state;

const now = () =>
  typeof performance == "undefined" ? Date.now() : performance.now();

export interface ThreeDLoadProgress {
  readyStepTimes: ReadyStepTimes;
  currentStep: typeof THREE_D_LOAD_STEPS[number] | undefined;
  progress: number;
  complete: boolean;
  markStep(step: ThreeDLoadStepId): void;
  isStepAllowed(step: ThreeDLoadStepId): boolean;
}

const rounded = (value: number | undefined) => Math.round(value || 0);

const hasLocalStorage = () => typeof localStorage !== "undefined";

export const threeDLoadLogEnabled = () =>
  perfEnabled()
  || (hasLocalStorage()
    && localStorage.getItem("THREE_D_LOAD_LOGS") == "true");

export const useThreeDLoadProgress = (): ThreeDLoadProgress => {
  const startTimeRef = React.useRef(now());
  const loggedRef = React.useRef(false);
  const [readyStepTimes, dispatch] =
    React.useReducer(readyStepReducer, {} as ReadyStepTimes);

  const markStep = React.useCallback((step: ThreeDLoadStepId) => {
    dispatch({ step, elapsed: now() - startTimeRef.current });
  }, []);

  const isStepAllowed = React.useCallback((step: ThreeDLoadStepId) => {
    return THREE_D_LOAD_STEP_DEPENDENCIES[step]
      .every(stepId => readyStepTimes[stepId] !== undefined);
  }, [readyStepTimes]);

  let readyStepCount = 0;
  let currentStep: typeof THREE_D_LOAD_STEPS[number] | undefined;
  for (const step of THREE_D_LOAD_STEPS) {
    if (readyStepTimes[step.id] !== undefined) {
      readyStepCount++;
    } else if (currentStep === undefined) {
      currentStep = step;
    }
  }
  const complete = readyStepCount == THREE_D_LOAD_STEPS.length;
  const progress = readyStepCount / THREE_D_LOAD_STEPS.length * 100;

  React.useEffect(() => {
    if (!complete || loggedRef.current || !threeDLoadLogEnabled()) { return; }
    loggedRef.current = true;
    let totalElapsed = 0;
    THREE_D_LOAD_STEPS.forEach(step => {
      const elapsed = readyStepTimes[step.id] || 0;
      totalElapsed = Math.max(totalElapsed, elapsed);
      console.log(`[3D load] ${step.label}: ${rounded(elapsed)}ms`);
    });
    console.log(`[3D load] Total: ${rounded(totalElapsed)}ms`);
  }, [complete, readyStepTimes]);

  return React.useMemo(() => ({
    readyStepTimes,
    currentStep,
    progress,
    complete,
    markStep,
    isStepAllowed,
  }), [
    complete,
    currentStep,
    isStepAllowed,
    markStep,
    progress,
    readyStepTimes,
  ]);
};

interface LoadStepReadyProps {
  step: ThreeDLoadStepId;
  markStep(step: ThreeDLoadStepId): void;
}

export const LoadStepReady = (props: LoadStepReadyProps) => {
  const { markStep, step } = props;
  React.useEffect(() => {
    markStep(step);
  }, [markStep, step]);
  return undefined;
};

interface ThreeDLoadProgressOverlayProps {
  progress: ThreeDLoadProgress;
  complete?: boolean;
}

export const ThreeDLoadProgressOverlay =
  (props: ThreeDLoadProgressOverlayProps) => {
    const canvas = useThree(state => state.gl.domElement);
    // Use Canvas's event wrapper from the first mount. Html's default target
    // changes when events connect, recreating a root in the same container.
    const [portal] = React.useState(() => {
      const target = canvas?.parentElement?.parentElement;
      return target
        ? { current: target }
        : undefined;
    });
    const complete = props.complete || props.progress.complete;
    const [mounted, setMounted] = React.useState(!complete);

    React.useEffect(() => {
      if (!complete) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setMounted(true);
        return;
      }
      const timeout = window.setTimeout(() =>
        setMounted(false), THREE_D_LOAD_PROGRESS_FADE_MS);
      return () => window.clearTimeout(timeout);
    }, [complete]);

    if (!mounted) { return undefined; }
    const className = [
      "three-d-load-progress",
      complete ? "three-d-load-progress-complete" : "",
    ].join(" ");
    return <Html portal={portal}
      fullscreen={true} style={{ pointerEvents: "none" }}>
      <div className={className}>
        <div className={"three-d-load-progress-bar"}
          aria-hidden={true}>
          <div className={"three-d-load-progress-fill"}
            style={{ width: `${complete ? 100 : props.progress.progress}%` }} />
        </div>
        <p>{complete ? "Enjoy!" : props.progress.currentStep?.label}</p>
      </div>
    </Html>;
  };

const loadInConfig = {
  tension: 240,
  friction: 30,
};

export const botLoadInConfig = {
  tension: 240,
  friction: 30,
  clamp: true,
};

type LoadInSpringConfig = typeof loadInConfig & {
  clamp?: boolean;
};

const canTraverse = (value: unknown): value is Object3D =>
  !!value
  && typeof value == "object"
  && typeof (value as Object3D).traverse == "function";

interface LoadInGroupProps {
  name: string;
  children: React.ReactNode;
  reveal?: boolean;
  onRest?: () => void;
  onExitRest?: () => void;
  config?: LoadInSpringConfig;
  fromPosition?: [number, number, number];
  toPosition?: [number, number, number];
  fromScale?: number | [number, number, number];
  toScale?: number | [number, number, number];
  fadeIn?: boolean;
  dimmedGroup?: string;
  animateExit?: boolean;
  hideAfterExit?: boolean;
  preserveDepthWrite?: boolean;
}

export const LoadInGroup = (props: LoadInGroupProps) => {
  const reveal = props.reveal !== false;
  const fromPosition = props.fromPosition || [0, 0, 0];
  const toPosition = props.toPosition || [0, 0, 0];
  const fromScale = props.fromScale || 1;
  const toScale = props.toScale || 1;
  const fromOpacity = props.fadeIn ? 0 : 1;
  const [groupVisible, setGroupVisible] = React.useState(
    reveal || !props.hideAfterExit,
  );
  const groupRef = React.useRef<Object3D | undefined>(undefined);
  const opacityRef = React.useRef(fromOpacity);
  const materialBinding = React.useRef<ReturnType<
    typeof createFocusMaterialBinding
  > | undefined>(undefined);
  const applyOpacity = React.useCallback((opacity: number) => {
    opacityRef.current = opacity;
    if (!props.fadeIn || !canTraverse(groupRef.current)) { return; }
    materialBinding.current ||= createFocusMaterialBinding(groupRef.current, {
      preserveDepthWrite: props.preserveDepthWrite,
    });
    materialBinding.current.apply(opacity);
  }, [props.fadeIn, props.preserveDepthWrite]);
  const setRef = React.useCallback((value: Object3D | null) => {
    groupRef.current = value || undefined;
  }, []);
  const restoreMaterialBinding = React.useCallback(() => {
    materialBinding.current?.restore();
    materialBinding.current = undefined;
  }, []);

  React.useEffect(() => {
    if (!reveal) { return; }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGroupVisible(true);
  }, [reveal]);

  const { position, scale } = useSpring({
    from: {
      position: fromPosition,
      scale: fromScale,
      opacity: fromOpacity,
    },
    to: {
      position: reveal ? toPosition : fromPosition,
      scale: reveal ? toScale : fromScale,
      opacity: reveal ? 1 : fromOpacity,
    },
    immediate: !reveal && !props.animateExit,
    onChange: result => {
      const value = result.value as { opacity?: number };
      applyOpacity(value.opacity ?? 1);
    },
    onRest: () => {
      applyOpacity(reveal ? 1 : fromOpacity);
      if (reveal) {
        restoreMaterialBinding();
        props.onRest?.();
      } else {
        props.onExitRest?.();
        if (props.hideAfterExit) {
          setGroupVisible(false);
        } else {
          restoreMaterialBinding();
        }
      }
    },
    config: props.config || loadInConfig,
  });

  React.useLayoutEffect(() => {
    if (!props.fadeIn) { return; }
    // Layer the entrance fade over the dimmed materials, then unwind in
    // reverse order even when the group becomes fully opaque mid-animation.
    const group = props.dimmedGroup &&
      groupRef.current?.getObjectByName(props.dimmedGroup);
    const dim = group
      ? createFocusMaterialBinding(group, {
        preserveDepthWrite: props.preserveDepthWrite,
      })
      : undefined;
    dim?.apply(0.5);
    if (opacityRef.current < 1) { applyOpacity(opacityRef.current); }
    return () => {
      restoreMaterialBinding();
      dim?.restore();
    };
  }, [
    applyOpacity, props.dimmedGroup, props.fadeIn, props.preserveDepthWrite,
    restoreMaterialBinding,
  ]);

  return <AnimatedGroup
    ref={setRef}
    name={props.name}
    visible={groupVisible}
    position={position as unknown as ThreeElements["group"]["position"]}
    scale={scale as unknown as ThreeElements["group"]["scale"]}>
    {props.children}
  </AnimatedGroup>;
};

interface PopInGroupProps {
  name: string;
  children: React.ReactNode;
  reveal?: boolean;
  onRest?: () => void;
  onExitRest?: () => void;
  distance?: number;
  animateExit?: boolean;
  hideAfterExit?: boolean;
}

export const PopInGroup = (props: PopInGroupProps) =>
  <LoadInGroup
    name={props.name}
    reveal={props.reveal}
    onRest={props.onRest}
    onExitRest={props.onExitRest}
    fromPosition={[0, 0, -(props.distance || 300)]}
    fromScale={[0.96, 0.96, 0.05]}
    animateExit={props.animateExit}
    hideAfterExit={props.hideAfterExit}
    toScale={[1, 1, 1]}>
    {props.children}
  </LoadInGroup>;

interface FallInGroupProps {
  name: string;
  children: React.ReactNode;
  reveal?: boolean;
  onRest?: () => void;
  onExitRest?: () => void;
  config?: LoadInSpringConfig;
  distance?: number;
  fadeIn?: boolean;
  dimmedGroup?: string;
  animateExit?: boolean;
  hideAfterExit?: boolean;
  preserveDepthWrite?: boolean;
}

export const FallInGroup = (props: FallInGroupProps) =>
  <LoadInGroup
    name={props.name}
    reveal={props.reveal}
    onRest={props.onRest}
    onExitRest={props.onExitRest}
    config={props.config}
    fromPosition={[0, 0, props.distance || 3000]}
    fromScale={1.02}
    toScale={1}
    fadeIn={props.fadeIn}
    dimmedGroup={props.dimmedGroup}
    animateExit={props.animateExit}
    hideAfterExit={props.hideAfterExit}
    preserveDepthWrite={props.preserveDepthWrite}>
    {props.children}
  </LoadInGroup>;

interface GridRevealGroupProps {
  name: string;
  children: React.ReactNode;
  reveal?: boolean;
  onRest?: () => void;
}

export const GridRevealGroup = (props: GridRevealGroupProps) =>
  <LoadInGroup
    name={props.name}
    reveal={props.reveal}
    onRest={props.onRest}
    fromScale={[0.001, 0.001, 1]}
    toScale={[1, 1, 1]}
    fadeIn={true}>
    {props.children}
  </LoadInGroup>;
