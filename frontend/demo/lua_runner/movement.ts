import { Actions } from "../../constants";
import { store } from "../../redux/store";
import { XyzNumber } from "./interfaces";
import { normalizeMovementSpeed } from "./movement_speed";
import { perfCount } from "../../performance/perf";

const POSITION_EPSILON = 0.01;
// The spring updates every frame. Only sample progress for Redux readouts
// so panel navigation can complete between updates on slower devices.
export const DEMO_POSITION_PUBLISH_INTERVAL_MS = 1000 / 10;

interface ActiveMovement {
  id: number;
  target: XyzNumber;
  speed: XyzNumber;
  onTargetReached(): void;
  fallbackTimer?: ReturnType<typeof setTimeout>;
}

let activeMovement: ActiveMovement | undefined;
const drivers = new Set<() => void>();
let movementId = 0;
let stopVersion = 0;
let renderedPosition: XyzNumber | undefined;
let lastPositionPublishAt: number | undefined;

const publishPosition = (position: XyzNumber) => {
  const now = Date.now();
  // Adjacent moves can share a waypoint. After a dwell, the motor plot
  // needs a fresh departure timestamp even if the position is unchanged.
  if (lastPositionPublishAt !== undefined &&
    now - lastPositionPublishAt < DEMO_POSITION_PUBLISH_INTERVAL_MS) {
    const current = getStorePosition();
    if (current && current.x === position.x && current.y === position.y &&
      current.z === position.z) { return; }
  }
  lastPositionPublishAt = now;
  perfCount("bot.demoPositionPublish");
  store.dispatch({
    type: Actions.DEMO_SET_POSITION,
    payload: position,
  });
};

const publishProgress = (position: XyzNumber) => {
  const now = Date.now();
  if (lastPositionPublishAt === undefined ||
    now - lastPositionPublishAt >= DEMO_POSITION_PUBLISH_INTERVAL_MS) {
    publishPosition(position);
  }
};

const positionsMatch = (a: XyzNumber, b: XyzNumber) =>
  Math.abs(a.x - b.x) < POSITION_EPSILON &&
  Math.abs(a.y - b.y) < POSITION_EPSILON &&
  Math.abs(a.z - b.z) < POSITION_EPSILON;

const getStorePosition = (): XyzNumber | undefined => {
  const position = store.getState().bot.hardware.location_data?.position;
  if (typeof position?.x != "number" ||
    typeof position.y != "number" ||
    typeof position.z != "number") { return undefined; }
  return { x: position.x, y: position.y, z: position.z };
};

const finishMovement = (id: number) => {
  if (activeMovement?.id != id) { return; }
  const movement = activeMovement;
  activeMovement = undefined;
  movement.fallbackTimer && clearTimeout(movement.fallbackTimer);
  renderedPosition = { ...movement.target };
  publishPosition(movement.target);
  movement.onTargetReached();
};

const finishMovementSoon = (movement: ActiveMovement) => {
  movement.fallbackTimer = setTimeout(() =>
    finishMovement(movement.id), 0);
};

export const registerDemoMovementDriver = (
  onStart: () => void = () => undefined,
) => {
  drivers.add(onStart);
  return () => {
    if (!drivers.delete(onStart) || drivers.size) { return; }
    if (activeMovement) {
      finishMovementSoon(activeMovement);
    } else {
      renderedPosition = undefined;
    }
  };
};

export const reportDemoMovementPosition = (position: XyzNumber) => {
  renderedPosition = { ...position };
  if (activeMovement) {
    publishProgress(position);
  }
};

export const reportDemoMovementComplete = (position: XyzNumber) => {
  reportDemoMovementPosition(position);
  if (activeMovement && positionsMatch(position, activeMovement.target)) {
    finishMovement(activeMovement.id);
  }
};

export const startDemoMovement = (
  target: XyzNumber,
  onTargetReached: () => void,
  speed?: XyzNumber,
) => {
  const startingPosition = renderedPosition || getStorePosition();
  const movement: ActiveMovement = {
    id: ++movementId,
    target: { ...target },
    speed: {
      x: normalizeMovementSpeed(speed?.x),
      y: normalizeMovementSpeed(speed?.y),
      z: normalizeMovementSpeed(speed?.z),
    },
    onTargetReached,
  };
  activeMovement = movement;
  publishPosition(startingPosition || target);
  if (!drivers.size ||
    !!startingPosition && positionsMatch(startingPosition, target)) {
    finishMovementSoon(movement);
  } else {
    // The published starting position can be unchanged. Wake the animation
    // drivers directly so they see the target without another UI update.
    drivers.forEach(onStart => onStart());
  }
  return () => {
    if (activeMovement?.id != movement.id) { return; }
    movement.fallbackTimer && clearTimeout(movement.fallbackTimer);
    activeMovement = undefined;
    movementId++;
  };
};

export const cancelDemoMovement = (): XyzNumber | undefined => {
  movementId++;
  stopVersion++;
  activeMovement?.fallbackTimer &&
    clearTimeout(activeMovement.fallbackTimer);
  activeMovement = undefined;
  const position = renderedPosition || getStorePosition();
  renderedPosition = undefined;
  lastPositionPublishAt = undefined;
  return position && { ...position };
};

export const demoMovementActive = () => !!activeMovement;

export const getDemoMovementTarget = (): XyzNumber | undefined =>
  activeMovement && { ...activeMovement.target };

export const getDemoMovementPosition = (): XyzNumber | undefined =>
  renderedPosition && { ...renderedPosition };

export const getDemoMovementSpeed = (): XyzNumber | undefined =>
  activeMovement && { ...activeMovement.speed };

export const getDemoMovementStopVersion = () => stopVersion;
