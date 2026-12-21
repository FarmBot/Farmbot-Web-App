import { GardenHidden } from "./visibility";
import { Canvas } from "@react-three/fiber";
import * as ReactThreeFiber from "@react-three/fiber";
import React from "react";
import { ToolType } from "farmbot/dist/resources/api_resources";
import { useSelector, shallowEqual } from "react-redux";
import { Config } from "./config";
import { getUnmirroredBotPosition } from "./bot/bot";
import { validBotLocationData } from "../util/location";
import {
  FarmDesignerViewPrism, GardenModel, getViewPrismCameraProjection,
  GardenModelProps, GardenSectionLayer, ViewPrismBridge, VIEW_PRISM_VIEWPORT_SIZE,
} from "./garden_model";
import { NORMAL_CAMERA_FOV } from "./camera";
import { noop } from "lodash";
import { AddPlantProps } from "./bed";
import {
  McuParams, TaggedGenericPointer, TaggedImage, TaggedPoint, TaggedPointGroup,
  TaggedSensor,
  TaggedSensorReading,
  TaggedDevice,
  TaggedFbosConfig,
  TaggedSequence,
  TaggedTool,
  TaggedWeedPointer,
  TaggedPeripheral,
  TaggedSceneObject,
} from "farmbot";
import { SlotWithTool } from "../resources/interfaces";
import { TaggedPlant } from "../farm_designer/map/interfaces";
import { ThreeDGardenPlant, usePreloadGarden } from "./garden";
import { perfMark, usePerfRenderCount } from "../performance/perf";
import { BotState, UserEnv } from "../devices/interfaces";
import { Everything, MovementState, TimeSettings } from "../interfaces";
import { PeripheralValues } from
  "../farm_designer/map/layers/farmbot/bot_trail";
import { HighlightProvider } from "./elements";
import {
  PanelCameraController, PanelCameraStore,
} from "./panel_camera";
import { filterSectionIntersections } from "./section";
import {
  hoverSelectionFromDesigner, ThreeDObjectSelectionLayer,
  ThreeDObjectSelectionLayerProps,
} from "./selection";
import { Actions } from "../constants";
import type { NativeJogEncoderVisibility } from
  "./bot/native_jog_controls";
import { safePointerEvents } from "./pointer_events";
import { setupGardenRenderer } from "./shadow_cache";
import { ModelEdges } from "./model_edges";
import {
  ToolScenePreviewContext, ToolScenePreviewRenderer,
} from "./tool_scene_preview";
import { gardenPlantIconAtlas } from "./garden/plant_icon_atlas";

const sectionAwareEvents: typeof ReactThreeFiber.events = store => ({
  ...safePointerEvents(store),
  filter: filterSectionIntersections,
});

export interface ThreeDGardenProps {
  bot: BotState;
  config: Config;
  panelCameraStore: PanelCameraStore;
  threeDPlants: ThreeDGardenPlant[];
  plants?: TaggedPlant[];
  addPlantProps: AddPlantProps;
  mapPoints: TaggedGenericPointer[];
  weeds: TaggedWeedPointer[];
  toolSlots?: SlotWithTool[];
  tools?: TaggedTool[];
  sequences?: TaggedSequence[];
  fbosConfig?: TaggedFbosConfig;
  timeSettings?: TimeSettings;
  botOnline?: boolean;
  arduinoBusy?: boolean;
  movementState?: MovementState;
  defaultAxes?: string;
  noUTM?: boolean;
  deviceAccount?: TaggedDevice;
  firmwareSettings?: McuParams;
  encoderVisibility?: NativeJogEncoderVisibility;
  mountedToolId?: number;
  mountedToolType?: ToolType;
  allPoints?: TaggedPoint[];
  groups?: TaggedPointGroup[];
  images?: TaggedImage[];
  sensorReadings?: TaggedSensorReading[];
  sensors?: TaggedSensor[];
  peripherals?: TaggedPeripheral[];
  peripheralValues?: PeripheralValues;
  env?: UserEnv;
  set3DConfigValue?(key: keyof Config, value: string): void;
  sceneObjects: TaggedSceneObject[];
}

interface ViewPrismViewportProps {
  bridgeRef: React.RefObject<ViewPrismBridge | null>;
}

export const ViewPrismViewport = (props: ViewPrismViewportProps) => {
  const viewPrismCamera = getViewPrismCameraProjection(
    VIEW_PRISM_VIEWPORT_SIZE,
    NORMAL_CAMERA_FOV,
  );
  return <div
    className={"view-prism-viewport"}
    style={{
      width: VIEW_PRISM_VIEWPORT_SIZE,
      height: VIEW_PRISM_VIEWPORT_SIZE,
    }}
    aria-hidden={true}>
    <Canvas
      events={safePointerEvents}
      frameloop="demand"
      gl={{ alpha: true }}
      camera={{
        position: [0, 0, viewPrismCamera.distance],
        fov: NORMAL_CAMERA_FOV,
        near: viewPrismCamera.near,
        far: viewPrismCamera.far,
      }}>
      <FarmDesignerViewPrism bridgeRef={props.bridgeRef} />
    </Canvas>
  </div>;
};

// Keep inventory highlights responsive without updating the entire canvas.
const DesignerSelection = (props: ThreeDObjectSelectionLayerProps) => {
  const hover = useSelector((state: Everything) => {
    const { hoveredPlant, hoveredPoint, hoveredPlantListItem, hoveredToolSlot } =
      state.resources.consumers.farm_designer;
    return {
      plantUUID: hoveredPlant.plantUUID, hoveredPoint,
      hoveredPlantListItem, hoveredToolSlot,
    };
  }, shallowEqual);
  const selected = React.useMemo(() => hoverSelectionFromDesigner(
    { ...hover, hoveredPlant: { plantUUID: hover.plantUUID } },
    props.plants, props.points, props.weeds, props.toolSlots),
  [hover, props.plants, props.points, props.weeds, props.toolSlots]);
  return <ThreeDObjectSelectionLayer {...props}
    panelSelection={selected || props.panelSelection} />;
};

const DesignerSection = (
  props: React.ComponentProps<typeof GardenSectionLayer>,
) => {
  const { x, y, width } = useSelector((state: Everything) => {
    const { threeDSectionCenter, threeDSectionWidth } =
      state.resources.consumers.farm_designer;
    const { x, y } = threeDSectionCenter;
    return { x, y, width: threeDSectionWidth };
  }, shallowEqual);
  return <GardenSectionLayer {...props} designer={props.designer && {
    ...props.designer, threeDSectionCenter: { x, y }, threeDSectionWidth: width,
  }} />;
};

type DesignerModelProps = Omit<GardenModelProps, "configPosition"> & {
  bot: BotState;
};

const DesignerGardenModel = (props: DesignerModelProps) => {
  // Other bot updates already arrive with the scene props, including pin changes.
  const location_data = useSelector((state: Everything) =>
    state.bot.hardware.location_data);
  const bot = React.useMemo(() => ({
    ...props.bot, hardware: { ...props.bot.hardware, location_data },
  }), [props.bot, location_data]);
  const { x, y, z } = validBotLocationData(location_data).position;
  const current = React.useMemo(() => ({ x, y, z }), [x, y, z]);
  const { config } = props;
  const position = React.useMemo(() => getUnmirroredBotPosition(config, {
    x: x || 0, y: y || 0, z: z || 0,
  }), [config, x, y, z]);
  // Keep visible icons and their selection records together as textures load.
  const snapshot = React.useMemo(() => ({
    plants: props.plants, threeDPlants: props.threeDPlants,
  }), [props.plants, props.threeDPlants]);
  const { plants, threeDPlants } = React.useDeferredValue(snapshot);
  const plantIconAtlas = React.useMemo(() =>
    gardenPlantIconAtlas(threeDPlants), [threeDPlants]);
  return <GardenModel {...props}
    SectionLayer={DesignerSection}
    SelectionLayer={DesignerSelection}
    bot={bot}
    currentBotLocation={current}
    configPosition={position}
    plants={plants}
    threeDPlants={threeDPlants}
    plantIconAtlas={plantIconAtlas} />;
};

// Take over the final draw while keeping the scene clock and textures alive.
const SkipGardenDraw = () => {
  ReactThreeFiber.useFrame(noop, 1);
  return undefined;
};

export const ThreeDGarden = React.memo((props: ThreeDGardenProps) => {
  const hidden = React.useContext(GardenHidden);
  usePreloadGarden(props.config);
  usePerfRenderCount("ThreeDGarden");
  const toolPreview = React.useContext(ToolScenePreviewContext);
  const viewPrismBridgeRef = React.useRef<ViewPrismBridge | null>({});
  React.useEffect(() => {
    perfMark("three_d_garden_mounted");
  }, []);
  const viewRequest = props.addPlantProps.designer.threeDViewRequest;
  React.useEffect(() => {
    if (hidden) { return; }
    consumeViewRequest(
      viewPrismBridgeRef, viewRequest, props.addPlantProps.dispatch);
  }, [hidden, props.addPlantProps.dispatch, viewRequest]);
  return <div className={"three-d-garden"}>
    <div className={"garden-bed-3d-model"}>
      <Canvas
        events={sectionAwareEvents}
        gl={{ alpha: true }}
        style={{ backgroundColor: "#2c362f" }}
        shadows={props.config.lowDetail ? false : "variance"}
        onCreated={state => {
          setupGardenRenderer(state);
          perfMark("canvas_created");
        }}>
        <HighlightProvider highlighted3DObject={
          hidden ? undefined : props.addPlantProps.designer.highlighted3DObject}>
          <DesignerGardenModel
            bot={props.bot}
            config={props.config}
            panelCamera={true}
            panelCameraStore={props.panelCameraStore}
            threeDPlants={props.threeDPlants}
            plants={props.plants}
            activeFocus={""}
            setActiveFocus={noop}
            mapPoints={props.mapPoints}
            weeds={props.weeds}
            toolSlots={props.toolSlots}
            tools={props.tools}
            sequences={props.sequences}
            fbosConfig={props.fbosConfig}
            timeSettings={props.timeSettings}
            botOnline={props.botOnline}
            arduinoBusy={props.arduinoBusy}
            movementState={props.movementState}
            defaultAxes={props.defaultAxes}
            noUTM={props.noUTM}
            deviceAccount={props.deviceAccount}
            firmwareSettings={props.firmwareSettings}
            encoderVisibility={props.encoderVisibility}
            mountedToolId={props.mountedToolId}
            mountedToolType={props.mountedToolType}
            allPoints={props.allPoints}
            groups={props.groups}
            images={props.images}
            sensorReadings={props.sensorReadings}
            sensors={props.sensors}
            peripherals={props.peripherals}
            peripheralValues={props.peripheralValues}
            env={props.env}
            set3DConfigValue={props.set3DConfigValue}
            sceneObjects={props.sceneObjects}
            viewPrismBridgeRef={viewPrismBridgeRef}
            addPlantProps={props.addPlantProps} />
        </HighlightProvider>
        {hidden && <SkipGardenDraw />}
        <ModelEdges batchScene={false} />
        <PanelCameraController store={props.panelCameraStore} />
        {toolPreview && <ToolScenePreviewRenderer bridge={toolPreview}
          animated={!!(props.config.waterFlow || props.config.rotary
            || props.config.vacuum)} />}
      </Canvas>
    </div>
    {props.config.viewCube &&
      <ViewPrismViewport
        bridgeRef={viewPrismBridgeRef} />}
  </div>;
});

ThreeDGarden.displayName = "ThreeDGarden";

export const applyViewRequest = (
  bridgeRef: React.RefObject<ViewPrismBridge | null>,
  request: ThreeDGardenProps["addPlantProps"]["designer"]["threeDViewRequest"],
) => {
  if (!request) { return false; }
  if ("reset" in request) {
    if (!bridgeRef.current?.resetView) { return false; }
    bridgeRef.current.resetView();
    return true;
  }
  if (!bridgeRef.current?.selectDirection) { return false; }
  bridgeRef.current.selectDirection(request.direction);
  return true;
};

export const consumeViewRequest = (
  bridgeRef: React.RefObject<ViewPrismBridge | null>,
  request: ThreeDGardenProps["addPlantProps"]["designer"]["threeDViewRequest"],
  dispatch: Function,
) => {
  if (!applyViewRequest(bridgeRef, request)) { return false; }
  dispatch({ type: Actions.SET_3D_VIEW, payload: undefined });
  return true;
};
