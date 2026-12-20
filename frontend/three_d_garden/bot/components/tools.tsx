import React from "react";
import * as THREE from "three";
import { useGLTF, useTexture } from "@react-three/drei";
import { getColorFromBrightness, threeSpace, zZero } from "../../helpers";
import { Config, PositionConfig } from "../../config";
import type { GLTF } from "three-stdlib";
import {
  ASSETS, HOVER_OBJECT_MODES, LIB_DIR, PartName, RenderOrder,
  SeedTroughAssemblyMaterial,
} from "../../constants";
import {
  SoilSensorFull, SoilSensorModel,
  SeedTroughAssemblyFull, SeedTroughAssemblyModel,
  SeedTroughHolderFull, SeedTroughHolderModel,
} from "../parts";
import {
  BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshPhongMaterial, PlaneGeometry,
  SphereGeometry,
} from "../../components";
import { SlotWithTool } from "../../../resources/interfaces";
import { isUndefined, sortBy } from "lodash";
import { Xyz } from "farmbot";
import {
  MountStage, ToolPulloutDirection, ToolType,
} from "farmbot/dist/resources/api_resources";
import { useNavigate } from "react-router";
import { Path } from "../../../internal_urls";
import { setPanelOpen3D } from "../../panel_actions";
import { getMode } from "../../../farm_designer/map/util";
import { Mode } from "../../../farm_designer/map/interfaces";
import { resolveMountPosition } from "../../../tools/mount_stage";
import { PROMO_TOOLS } from "../../../promo/tools";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import { Model } from "../../model_mesh";
import { WateringAnimations } from "./watering_animations";
import { SuctionAnimations } from "./suction_animation";
import { Highlight } from "../../elements";
import {
  ThreeDObjectHoverHandler, ThreeDObjectHoverLabelHandler,
  ThreeDObjectSelection,
  ThreeDObjectSelectionHandler,
} from "../../selection_types";
import {
  getToolPositionHelpers, getToolRenderPosition, ToolPositionHelpers,
} from "./tool_slot_position";
import { clickWasDragged } from "../../click_event";
import { getBotKinematics } from "../kinematics";
import { getBotVersion } from "../bot_versions";
import { useToolHardware, useToolMaterials } from "../tool_hardware";
import { letteredToolGeometry } from "../tool_lettering";
import { frontSideMaterial } from "../../geometry_batching";
import { CustomToolModel } from "./custom_tool";
import { useTextureVariant } from "../../texture_variants";

const distinguishableBlack = "#333";

type Toolbay3 = GLTF & {
  nodes: {
    [PartName.toolbay3]: THREE.Mesh;
    [PartName.toolbay3Logo]: THREE.Mesh;
  };
  materials: never;
}
type Toolbay5 = GLTF & {
  nodes: {
    [PartName.toolbay5]: THREE.Mesh;
  };
  materials: never;
}
type Toolbay1 = GLTF & {
  nodes: {
    [PartName.toolbay1]: THREE.Mesh;
    [PartName.toolbay1Logo]: THREE.Mesh;
  };
  materials: never;
}
type WateringNozzle = GLTF & {
  nodes: { [PartName.wateringNozzle]: THREE.Mesh };
  materials: { PaletteMaterial001: THREE.MeshStandardMaterial };
}
type WateringNozzleV19 = GLTF & {
  nodes: { [PartName.wateringNozzleV19]: THREE.Mesh };
  materials: { PaletteMaterial001: THREE.MeshStandardMaterial };
}
type SeedBin = GLTF & {
  nodes: { [PartName.seedBin]: THREE.Mesh };
  materials: never;
}
type SeedTray = GLTF & {
  nodes: { [PartName.seedTray]: THREE.Mesh };
  materials: never;
}
type SeedTrough = GLTF & {
  nodes: { [PartName.seedTrough]: THREE.Mesh };
  materials: { [SeedTroughAssemblyMaterial.two]: THREE.MeshStandardMaterial };
}
type Seeder = GLTF & {
  nodes: { [PartName.seeder]: THREE.Mesh };
  materials: { PaletteMaterial001: THREE.MeshStandardMaterial };
}
type Weeder = GLTF & {
  nodes: { [PartName.weeder]: THREE.Mesh };
  materials: { PaletteMaterial001: THREE.MeshStandardMaterial };
}

export interface ToolsProps {
  config: Config;
  configPosition: PositionConfig;
  toolSlots?: SlotWithTool[];
  mountedToolId?: number | undefined;
  mountedToolType?: ToolType | undefined;
  dispatch?: Function;
  getZ(x: number, y: number): number;
  onSelectObject?: ThreeDObjectSelectionHandler;
  onHoverObject?: ThreeDObjectHoverHandler;
  onToolSlotHoverObject?: ThreeDObjectHoverHandler;
  onHoverLabel?: ThreeDObjectHoverLabelHandler;
  frame?: "all" | ToolMountFrame;
}

export type ToolMountFrame = "stationary" | "gantry" | "y-axis" | "z-axis";

export interface ThreeDTool {
  id?: number | undefined;
  x: number;
  y: number;
  z: number;
  mount_offset_x: number;
  mount_offset_y: number;
  mount_offset_z: number;
  effector_offset_x?: number;
  effector_offset_y?: number;
  effector_offset_z?: number;
  toolId: number | undefined;
  toolName?: string | undefined;
  toolType: ToolType | undefined;
  utmMountable?: boolean;
  toolPulloutDirection: ToolPulloutDirection;
  firstTrough?: boolean;
  mountStage: MountStage;
  mountFrame: ToolMountFrame;
}

const TOOLS_CONFIG_FIELDS: (keyof Config)[] = [
  "bedBrightness",
  "bedLengthOuter",
  "bedWallThickness",
  "bedWidthOuter",
  "bedXOffset",
  "bedYOffset",
  "botSizeX",
  "columnLength",
  "kitVersion",
  "mirrorX",
  "mirrorY",
  "negativeZ",
  "rotary",
  "sizePreset",
  "tool",
  "toolDebug",
  "vacuum",
  "waterFlow",
  "zGantryOffset",
];

const toolPositionsEqual = (prev: ToolsProps, next: ToolsProps) => {
  const frame = prev.frame || "all";
  if (frame == "all" || prev.config.waterFlow) {
    return prev.configPosition.x === next.configPosition.x &&
      prev.configPosition.y === next.configPosition.y &&
      prev.configPosition.z === next.configPosition.z;
  }
  if (frame == "gantry" && prev.config.mirrorX) {
    return prev.configPosition.x === next.configPosition.x;
  }
  return true;
};

export const toolsPropsEqual = (prev: ToolsProps, next: ToolsProps) => {
  return prev.toolSlots === next.toolSlots &&
    prev.mountedToolId === next.mountedToolId &&
    prev.mountedToolType === next.mountedToolType &&
    prev.dispatch === next.dispatch &&
    prev.getZ === next.getZ &&
    prev.onSelectObject === next.onSelectObject &&
    prev.onHoverObject === next.onHoverObject &&
    prev.onToolSlotHoverObject === next.onToolSlotHoverObject &&
    prev.onHoverLabel === next.onHoverLabel &&
    prev.frame === next.frame &&
    toolPositionsEqual(prev, next) &&
    TOOLS_CONFIG_FIELDS.every(field =>
      prev.config[field] === next.config[field]);
};

export const convertSlotsWithTools =
  (slotsWithTools: SlotWithTool[]): ThreeDTool[] => {
    let troughIndex = 0;
    // eslint-disable-next-line complexity
    return sortBy(slotsWithTools, "toolSlot.body.y").map(swt => {
      const toolType = swt.tool?.body.type;
      if (toolType == "seed_trough") { troughIndex++; }
      const mountStage = swt.toolSlot.body.mount_stage;
      let mountFrame: ToolMountFrame = "stationary";
      if (mountStage == MountStage.X) { mountFrame = "gantry"; }
      if (mountStage == MountStage.Y) { mountFrame = "y-axis"; }
      if (mountStage == MountStage.Z) { mountFrame = "z-axis"; }
      return {
        id: swt.toolSlot.body.id,
        x: swt.toolSlot.body.x,
        y: swt.toolSlot.body.y,
        z: swt.toolSlot.body.z,
        mount_offset_x: swt.toolSlot.body.mount_offset_x ?? 0,
        mount_offset_y: swt.toolSlot.body.mount_offset_y ?? 0,
        mount_offset_z: swt.toolSlot.body.mount_offset_z ?? 0,
        effector_offset_x: swt.tool?.body.effector_offset_x ?? 0,
        effector_offset_y: swt.tool?.body.effector_offset_y ?? 0,
        effector_offset_z: swt.tool?.body.effector_offset_z ?? 0,
        toolId: swt.tool?.body.id,
        toolName: swt.tool?.body.name,
        toolType,
        utmMountable: swt.tool?.body.utm_mountable,
        toolPulloutDirection: swt.toolSlot.body.pullout_direction,
        firstTrough: troughIndex < 2,
        mountStage,
        mountFrame,
      };
    });
  };

interface PromoToolbay3Props {
  config: Config;
  local?: boolean;
}

const PromoToolbay3 = (props: PromoToolbay3Props) => {
  const {
    bedLengthOuter, bedWidthOuter, bedWallThickness,
  } = props.config;
  const toolbay3 = useGLTF(ASSETS.models.toolbay3, LIB_DIR) as unknown as Toolbay3;
  return <Group name={"toolbay3"}>
    {((props.config.sizePreset == "Jr") ? [0] : [-200, 200]).map(yPosition =>
      <Group key={yPosition}>
        {[
          { node: PartName.toolbay3, color: distinguishableBlack, id: "toolbay3" },
          { node: PartName.toolbay3Logo, color: "white", id: "toolbay3Logo" },
        ].map(part =>
          <Mesh name={part.id} key={part.id}
            position={props.local
              ? [
                105 + bedWallThickness - props.config.bedXOffset,
                yPosition + bedWidthOuter / 2 - props.config.bedYOffset,
                50,
              ]
              : [
                threeSpace(105 + bedWallThickness, bedLengthOuter),
                threeSpace(yPosition + bedWidthOuter / 2, bedWidthOuter),
                50,
              ]}
            rotation={[0, 0, -Math.PI / 2]}
            scale={1000}
            geometry={
              toolbay3.nodes[part.node as keyof Toolbay3["nodes"]].geometry}>
            <MeshPhongMaterial color={part.color} />
          </Mesh>)}
      </Group>)}
  </Group>;
};

const PromoToolbay5 = (props: PromoToolbay3Props) => {
  const {
    bedLengthOuter, bedWidthOuter, bedWallThickness,
  } = props.config;
  const toolbay5 = useGLTF(ASSETS.models.toolbay5, LIB_DIR) as unknown as Toolbay5;
  const logoTexture = useTexture(ASSETS.other.farmbotLogo);
  return <Group name={"toolbay5"}
    position={props.local
      ? [
        105 + bedWallThickness - props.config.bedXOffset,
        bedWidthOuter / 2 - props.config.bedYOffset,
        50,
      ]
      : [
        threeSpace(105 + bedWallThickness, bedLengthOuter),
        threeSpace(bedWidthOuter / 2, bedWidthOuter),
        50,
      ]}
    rotation={[0, 0, -Math.PI / 2]}>
    <Mesh name={"toolbay5"}
      scale={1000}
      geometry={toolbay5.nodes[PartName.toolbay5].geometry}>
      <MeshPhongMaterial color={distinguishableBlack} />
    </Mesh>
    <Mesh name={"toolbay5Logo"}
      position={[0, -66, -20]}
      rotation={[Math.PI / 4, 0, 0]}
      renderOrder={RenderOrder.plantLabels}
      raycast={() => undefined}>
      <PlaneGeometry args={[77, 77 * 274 / 595]} />
      <MeshBasicMaterial
        map={logoTexture}
        transparent={true}
        alphaTest={0.1}
        depthWrite={false}
        toneMapped={false}
        side={THREE.DoubleSide} />
    </Mesh>
  </Group>;
};

// eslint-disable-next-line complexity
const ToolsBase = (props: ToolsProps) => {
  const frame = props.frame || "all";
  const promoTools = isUndefined(props.toolSlots);
  const mirroredBotX = props.config.mirrorX
    ? props.config.botSizeX - props.configPosition.x
    : props.configPosition.x;
  const mountedToolType = promoTools
    ? props.config.tool || undefined
    : props.mountedToolType;
  const mountedTool = props.toolSlots?.find(slot =>
    slot.tool?.body.id == props.mountedToolId)?.tool;
  const mountedToolName = mountedTool?.body.name;
  const configuredTools = React.useMemo(
    () => isUndefined(props.toolSlots)
      ? undefined
      : convertSlotsWithTools(props.toolSlots),
    [props.toolSlots]);
  const tools = isUndefined(configuredTools)
    ? PROMO_TOOLS(props.config, props.configPosition)
    : configuredTools;
  const fixedWateringNozzle = tools.find(tool =>
    tool.toolType == "watering_nozzle" && tool.utmMountable === false);
  const positionHelpers =
    React.useMemo(() => getToolPositionHelpers(props.config), [props.config]);

  // Choose troughs and nozzles by Y, but keep models attached when slots move.
  const orderedTools = React.useMemo(() =>
    promoTools ? tools : sortBy(tools, "id"), [promoTools, tools]);
  const visibleTools = frame == "all"
    ? orderedTools
    : orderedTools.filter(tool => tool.mountFrame == frame);
  const showMountedTool = frame == "all" || frame == "z-axis";
  const showStationaryToolbay = frame == "all" || frame == "stationary";
  const version = getBotVersion(props.config.kitVersion);

  return <Group name={"tools"}>
    {showMountedTool && <Tool
      wateringSource={!fixedWateringNozzle}
      defaultWateringPosition={mountedToolType != "watering_nozzle"}
      getZ={props.getZ}
      config={props.config}
      botPosition={props.configPosition}
      dispatch={props.dispatch}
      onSelectObject={props.onSelectObject}
      onHoverObject={props.onHoverObject}
      onToolSlotHoverObject={props.onToolSlotHoverObject}
      positionHelpers={positionHelpers}
      mountedToolId={props.mountedToolId}
      mountedToolType={mountedToolType}
      promoTools={promoTools}
      toolType={mountedToolType}
      x={props.configPosition.x}
      y={props.configPosition.y}
      z={props.configPosition.z + (isUndefined(props.toolSlots) ? 1 : -2)}
      mount_offset_x={0}
      mount_offset_y={0}
      mount_offset_z={0}
      effector_offset_x={mountedTool?.body.effector_offset_x ?? 0}
      effector_offset_y={mountedTool?.body.effector_offset_y ?? 0}
      effector_offset_z={mountedTool?.body.effector_offset_z ?? 0}
      toolId={props.mountedToolId}
      toolName={mountedToolName}
      utmMountable={mountedTool?.body.utm_mountable}
      toolPulloutDirection={ToolPulloutDirection.NONE}
      mountStage={MountStage.Z}
      mountFrame={"z-axis"}
      renderFrame={frame}
      onHoverLabel={props.onHoverLabel}
      inToolbay={false} />}
    {showStationaryToolbay && isUndefined(props.toolSlots) &&
      (version.promoToolbay == "five-slot"
        ? <PromoToolbay5 config={props.config} local={frame != "all"} />
        : <PromoToolbay3 config={props.config} local={frame != "all"} />)}
    {visibleTools.map((tool, i) => {
      const position = resolveMountPosition(tool, {
        x: mirroredBotX,
        y: props.configPosition.y,
        z: props.configPosition.z,
      }, tool.mountStage);
      return <Tool key={tool.id ?? `preview-${i}`}
        wateringSource={tool === fixedWateringNozzle}
        getZ={props.getZ}
        config={props.config}
        botPosition={props.configPosition}
        dispatch={props.dispatch}
        onSelectObject={props.onSelectObject}
        onHoverObject={props.onHoverObject}
        onToolSlotHoverObject={props.onToolSlotHoverObject}
        onHoverLabel={props.onHoverLabel}
        positionHelpers={positionHelpers}
        mountedToolId={props.mountedToolId}
        mountedToolType={mountedToolType}
        promoTools={promoTools}
        renderFrame={frame}
        {...tool}
        x={position.x}
        y={tool.mountStage == MountStage.X
          ? position.y - props.config.bedYOffset
          : position.y}
        z={position.z}
        inToolbay={true} />;
    })}
  </Group>;
};

export const Tools = React.memo(ToolsBase, toolsPropsEqual);

interface OpacityFilterProps {
  interactive?: boolean;
  opacity: number;
  children?: React.ReactNode;
}

export const OpacityFilter = (props: OpacityFilterProps) => {
  // eslint-disable-next-line no-null/no-null
  const groupRef = React.useRef<THREE.Group>(null);
  const appliedOpacityRef = React.useRef<number | undefined>(undefined);
  React.useLayoutEffect(() => {
    if (props.opacity >= 1 && isUndefined(appliedOpacityRef.current)) { return; }
    const current = groupRef.current as THREE.Group | { traverse?: Function } | null;
    if (current && typeof current.traverse == "function") {
      current.traverse((child: THREE.Object3D) => {
        if (child instanceof THREE.Mesh) {
          child.material = child.material.clone();
          child.material.transparent = true;
          child.material.opacity = props.opacity;
          child.material.needsUpdate = true;
          if (props.interactive === false) {
            child.raycast = () => undefined;
          }
        }
      });
      appliedOpacityRef.current = props.opacity;
    }
  }, [props.interactive, props.opacity]);
  return <Group name={"opacity-filter"} ref={groupRef}>
    {props.children}
  </Group>;
};

const displayedPulloutDirection = (
  toolPulloutDirection: ToolPulloutDirection,
  mirrorX: boolean,
  mirrorY: boolean,
): ToolPulloutDirection => {
  switch (toolPulloutDirection) {
    case ToolPulloutDirection.POSITIVE_X:
      return mirrorX
        ? ToolPulloutDirection.NEGATIVE_X
        : ToolPulloutDirection.POSITIVE_X;
    case ToolPulloutDirection.NEGATIVE_X:
      return mirrorX
        ? ToolPulloutDirection.POSITIVE_X
        : ToolPulloutDirection.NEGATIVE_X;
    case ToolPulloutDirection.POSITIVE_Y:
      return mirrorY
        ? ToolPulloutDirection.NEGATIVE_Y
        : ToolPulloutDirection.POSITIVE_Y;
    case ToolPulloutDirection.NEGATIVE_Y:
      return mirrorY
        ? ToolPulloutDirection.POSITIVE_Y
        : ToolPulloutDirection.NEGATIVE_Y;
    default:
      return toolPulloutDirection;
  }
};

const rotationFactor = (toolPulloutDirection: ToolPulloutDirection) => {
  switch (toolPulloutDirection) {
    case ToolPulloutDirection.POSITIVE_X: return 3;
    case ToolPulloutDirection.POSITIVE_Y: return 4;
    case ToolPulloutDirection.NEGATIVE_X: return 1;
    case ToolPulloutDirection.NEGATIVE_Y: return 2;
  }
};

const TOOL_SLOT_MOUNT_BLOCK_DEPTH = 39;
const TOOL_SLOT_MOUNT_BLOCK_HEIGHT = 50;

const ToolSlotMountingBlock = React.memo((props: { brightness: number }) => {
  const woodTexture = useTextureVariant(ASSETS.textures.wood, {
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    // Match the bed grain scale on the block's normalized box UVs.
    repeat: [100 * 0.0003, TOOL_SLOT_MOUNT_BLOCK_HEIGHT * 0.003],
  });
  // The mounting notch is 50mm above the bottom of the bracket.
  const mountingFaceY = -106.57;
  const mountingNotchZ = -81.57;
  return <Mesh name={"tool-slot-mounting-block"}
    position={[
      0,
      mountingFaceY - TOOL_SLOT_MOUNT_BLOCK_DEPTH / 2,
      mountingNotchZ - TOOL_SLOT_MOUNT_BLOCK_HEIGHT / 2,
    ]}
    castShadow={true} receiveShadow={true}>
    <BoxGeometry args={[
      100, TOOL_SLOT_MOUNT_BLOCK_DEPTH, TOOL_SLOT_MOUNT_BLOCK_HEIGHT,
    ]} />
    <MeshPhongMaterial map={woodTexture}
      color={getColorFromBrightness(props.brightness)} />
  </Mesh>;
});

const Toolbay1ModelBase = () => {
  const toolbay1 = useGLTF(ASSETS.models.toolbay1, LIB_DIR) as unknown as Toolbay1;
  return <>
    <Mesh name={"toolbay1"}
      scale={1000}
      geometry={toolbay1.nodes[PartName.toolbay1].geometry}>
      <MeshPhongMaterial color={distinguishableBlack} />
    </Mesh>
    <Mesh name={"toolbay1-logo"}
      scale={1000}
      geometry={toolbay1.nodes[PartName.toolbay1Logo].geometry}>
      <MeshPhongMaterial color={distinguishableBlack} />
    </Mesh>
  </>;
};
const Toolbay1Model = React.memo(Toolbay1ModelBase);

interface ToolbaySlotProps {
  position: Record<Xyz, number>;
  children?: React.ReactNode;
  toolPulloutDirection: ToolPulloutDirection;
  mounted: boolean;
  id: number | undefined;
  inToolbay: boolean;
  dispatch?: Function;
  config: Config;
  onSelectObject?: ThreeDObjectSelectionHandler;
  onHoverObject?: ThreeDObjectHoverHandler;
  onHoverLabel?: ThreeDObjectHoverLabelHandler;
}

const stopPropagationForSelectedSlot = (
  event: ThreeEvent<MouseEvent>,
  onSelectObject: ThreeDObjectSelectionHandler,
  selection: ThreeDObjectSelection,
) =>
  onSelectObject(selection) !== false && event.stopPropagation?.();

const useToolSlotClick = (props: ToolbaySlotProps) => {
  const navigate = useNavigate();
  return (event: ThreeEvent<MouseEvent>) => {
    if (clickWasDragged(event)) { return; }
    const utmSelection = !props.inToolbay;
    if ((props.id || utmSelection) && (props.dispatch || props.onSelectObject) &&
      ![...HOVER_OBJECT_MODES, Mode.cameraSelection].includes(getMode())) {
      if (props.onSelectObject) {
        const selection: ThreeDObjectSelection = props.id
          ? { kind: "slot", id: props.id }
          : { kind: "utm", id: 0 };
        stopPropagationForSelectedSlot(event, props.onSelectObject, selection);
        return;
      }
      event.stopPropagation?.();
      if (props.id) {
        props.dispatch?.(setPanelOpen3D(true));
        navigate(Path.toolSlots(props.id));
      } else {
        props.dispatch?.(setPanelOpen3D(true));
        navigate(Path.tools());
      }
    }
  };
};

const TOOLBAY_SLOT_Z_OFFSET = -9;
const SEED_TROUGH_SLOT_Z_OFFSET = -40;

const UtmToolHighlight = (props: {
  children: React.ReactElement;
  inToolbay: boolean;
}) =>
  props.inToolbay
    ? props.children
    : <Highlight highlightName={"utm"}>{props.children}</Highlight>;

const ToolbaySlot = (props: ToolbaySlotProps) => {
  const { position, children, toolPulloutDirection, mounted } = props;
  const selectable = !!props.id || !props.inToolbay;
  let selection: ThreeDObjectSelection | undefined = undefined;
  if (props.id) {
    selection = { kind: "slot", id: props.id };
  }
  const rotationMultiplier =
    rotationFactor(displayedPulloutDirection(
      toolPulloutDirection,
      props.config.mirrorX,
      props.config.mirrorY));
  const onClick = useToolSlotClick(props);
  return <UtmToolHighlight inToolbay={props.inToolbay}>
    <Group name={props.inToolbay ? "slot" : "utm-tool"}
      userData={{ toolSlotId: props.id }}
      position={[
        position.x,
        position.y,
        position.z + TOOLBAY_SLOT_Z_OFFSET,
      ]}
      onClick={onClick}
      onPointerOver={() => {
        if (!selectable) { return; }
        props.onHoverObject?.(true);
        props.onHoverLabel?.(selection);
      }}
      onPointerOut={() => {
        if (!selectable) { return; }
        props.onHoverObject?.(false);
        props.onHoverLabel?.(undefined);
      }}>
      {rotationMultiplier &&
        <Group name={"bay"}
          rotation={[0, 0, rotationMultiplier * Math.PI / 2]}>
          <Toolbay1Model />
          {props.inToolbay &&
            <ToolSlotMountingBlock brightness={props.config.bedBrightness} />}
        </Group>}
      <OpacityFilter opacity={mounted ? 0.25 : 1}>
        {children}
      </OpacityFilter>
    </Group>
  </UtmToolHighlight>;
};

interface ToolProps extends ThreeDTool {
  wateringSource: boolean;
  defaultWateringPosition?: boolean;
  getZ(x: number, y: number): number;
  inToolbay: boolean;
  mountedToolId: number | undefined;
  mountedToolType: ToolType | undefined;
  promoTools: boolean;
  config: Config;
  dispatch?: Function;
  onSelectObject?: ThreeDObjectSelectionHandler;
  onHoverObject?: ThreeDObjectHoverHandler;
  onToolSlotHoverObject?: ThreeDObjectHoverHandler;
  onHoverLabel?: ThreeDObjectHoverLabelHandler;
  positionHelpers: ToolPositionHelpers;
  renderFrame: "all" | ToolMountFrame;
  botPosition: PositionConfig;
}

interface ToolModelProps {
  config: Config;
  inToolbay: boolean;
}

const RotaryToolModel = React.memo(
  React.forwardRef<THREE.Mesh>((_props, ref) => {
    const rotaryToolBase =
      useGLTF(ASSETS.models.rotaryToolBase, LIB_DIR) as unknown as Model;
    const rotaryToolImplement =
      useGLTF(ASSETS.models.rotaryToolImplement, LIB_DIR) as unknown as Model;
    const base = useToolHardware(rotaryToolBase.materials.material, "rotaryTool");
    const implement = useToolHardware(
      rotaryToolImplement.materials.material, "rotaryTool");
    return <Group name={"rotaryTool"}
      position={[
        0,
        0,
        10,
      ]}
      rotation={[0, 0, Math.PI / 2]}>
      <Mesh name={"rotaryToolBase"}
        geometry={letteredToolGeometry(
          rotaryToolBase.nodes.mesh.geometry, "rotaryTool", base.material)}
        material={base.material} scale={1000} />
      <Group
        position={[0, -3, -52]}
        rotation={[-10 * Math.PI / 180, 0, 0]}>
        <Mesh name={"rotaryToolImplement"}
          ref={ref}
          geometry={rotaryToolImplement.nodes.mesh.geometry}
          material={implement.material} scale={1000} />
      </Group>
    </Group>;
  }),
);
RotaryToolModel.displayName = "RotaryToolModel";

interface VersionedToolModelProps {
  kitVersion: string;
}

const WateringNozzleToolModel = React.memo((props: VersionedToolModelProps) => {
  const wateringNozzle = useGLTF(
    ASSETS.models.wateringNozzle, LIB_DIR) as unknown as WateringNozzle;
  const { material } = useToolMaterials(
    wateringNozzle.materials.PaletteMaterial001, props.kitVersion, "wateringNozzle");
  return <Mesh name={"wateringNozzle"}
    position={[
      6.25,
      10.875,
      15,
    ]}
    rotation={[0, 0, 2.094 + Math.PI / 2]}
    scale={1000}
    geometry={letteredToolGeometry(
      wateringNozzle.nodes[PartName.wateringNozzle].geometry, "wateringNozzle",
      material)}
    material={material} />;
});

const WateringNozzleV19ToolModel = React.memo(() => {
  const nozzle = useGLTF(
    ASSETS.models.wateringNozzleV19, LIB_DIR) as unknown as WateringNozzleV19;
  // The extracted mesh uses cross-slide coordinates. Put its outlet at the
  // tool origin and point the spray down along -Z (dimensions are in mm).
  return <Mesh name={"wateringNozzleV19"}
    position={[89, 20, 66.31]}
    rotation={[0, Math.PI / 2, 0]}
    scale={1000}
    geometry={nozzle.nodes[PartName.wateringNozzleV19].geometry}
    material={nozzle.materials.PaletteMaterial001} />;
});

const SeedBinToolModel = React.memo((props: VersionedToolModelProps) => {
  const seedBin = useGLTF(ASSETS.models.seedBin, LIB_DIR) as unknown as SeedBin;
  const color = getBotVersion(props.kitVersion).toolColor ?? "silver";
  return <Mesh name={"seedBin"}
    position={[
      0,
      0,
      -4,
    ]}
    rotation={[0, 0, Math.PI / 2]}
    scale={1000}
    geometry={letteredToolGeometry(seedBin.nodes[PartName.seedBin].geometry,
      "seedBin")}>
    <MeshPhongMaterial color={color} vertexColors={true} />
  </Mesh>;
});

const SeedTrayToolModel = React.memo((props: VersionedToolModelProps) => {
  const seedTray = useGLTF(ASSETS.models.seedTray, LIB_DIR) as unknown as SeedTray;
  const color = getBotVersion(props.kitVersion).toolColor ?? "silver";
  return <Mesh name={"seedTray"}
    position={[
      0,
      0,
      -4,
    ]}
    rotation={[0, 0, Math.PI / 2]}
    scale={1000}
    geometry={letteredToolGeometry(seedTray.nodes[PartName.seedTray].geometry,
      "seedTray")}>
    <MeshPhongMaterial color={color} vertexColors={true} />
  </Mesh>;
});

const SoilSensorToolModel = React.memo((props: VersionedToolModelProps) => {
  const soilSensor = useGLTF(ASSETS.models.soilSensor, LIB_DIR) as unknown as SoilSensorFull;
  const { material, hardwareMaterial } = useToolMaterials(
    soilSensor.materials.PaletteMaterial001, props.kitVersion, "soilSensor");
  letteredToolGeometry(soilSensor.nodes.Soil_Sensor.geometry,
    "soilSensor", material);
  return <SoilSensorModel
    model={soilSensor}
    bodyMaterial={material}
    hardwareMaterial={hardwareMaterial}
    name={"soilSensor"}
    position={[
      0,
      0,
      10,
    ]}
    rotation={[0, 0, Math.PI / 2]} />;
});

const SeederToolModel = React.memo((props: ToolModelProps) => {
  const seeder = useGLTF(ASSETS.models.seeder, LIB_DIR) as unknown as Seeder;
  const { material } = useToolMaterials(
    seeder.materials.PaletteMaterial001, props.config.kitVersion, "seeder");
  return <>
    <Mesh name={"seeder"}
      position={[
        0,
        0,
        -5,
      ]}
      rotation={[0, 0, Math.PI / 2]}
      scale={1000}
      geometry={letteredToolGeometry(
        seeder.nodes[PartName.seeder].geometry, "seeder", material)}
      material={material} />
    {!props.inToolbay && props.config.vacuum &&
      <Group position={[20, 0, -30]}>
        <React.Suspense fallback={undefined}>
          <SuctionAnimations zValues={[-50, -80, -95, -100]} />
        </React.Suspense>
      </Group>}
  </>;
}, (prev, next) =>
  prev.inToolbay == next.inToolbay &&
  prev.config.vacuum == next.config.vacuum &&
  prev.config.kitVersion == next.config.kitVersion);

const WeederToolModel = React.memo((props: VersionedToolModelProps) => {
  const weeder = useGLTF(ASSETS.models.weeder, LIB_DIR) as unknown as Weeder;
  const { material } = useToolMaterials(
    weeder.materials.PaletteMaterial001, props.kitVersion, "weeder");
  return <Mesh name={"weeder"}
    position={[
      -25,
      20,
      10,
    ]}
    rotation={[0, 0, -Math.PI]}
    scale={1000}
    geometry={letteredToolGeometry(
      weeder.nodes[PartName.weeder].geometry, "weeder", material)}
    material={material} />;
});

interface SeedTroughToolModelProps {
  firstTrough?: boolean;
}

const SeedTroughWithAssemblyToolModel = React.memo(() => {
  const seedTroughHolder = useGLTF(
    ASSETS.models.seedTroughHolder, LIB_DIR) as unknown as SeedTroughHolderFull;
  const seedTroughAssembly = useGLTF(
    ASSETS.models.seedTroughAssembly,
    LIB_DIR) as unknown as SeedTroughAssemblyFull;
  return <Group name={"seedTroughWithAssembly"}>
    <SeedTroughAssemblyModel
      model={seedTroughAssembly}
      name={"seedTroughAssembly"}
      position={[3, 5, 30]} />
    <SeedTroughHolderModel
      model={seedTroughHolder}
      name={"seedTroughHolder"} />
  </Group>;
});

const SeedTroughOnlyToolModel = React.memo(() => {
  const seedTrough = useGLTF(ASSETS.models.seedTrough, LIB_DIR) as unknown as SeedTrough;
  return <Mesh name={"seedTrough"}
    position={[
      11.25,
      5,
      30,
    ]}
    scale={1000}
    geometry={seedTrough.nodes[PartName.seedTrough].geometry}
    material={frontSideMaterial(
      seedTrough.materials[SeedTroughAssemblyMaterial.two],
    )} />;
});

const SeedTroughToolModel = React.memo((props: SeedTroughToolModelProps) =>
  props.firstTrough
    ? <SeedTroughWithAssemblyToolModel />
    : <SeedTroughOnlyToolModel />);

interface SeedTroughToolSlotProps extends ToolbaySlotProps {
  firstTrough?: boolean;
}

const SeedTroughToolSlot = (props: SeedTroughToolSlotProps) => {
  const onClick = useToolSlotClick(props);
  const selectable = !!props.id;
  const selection: ThreeDObjectSelection | undefined = props.id
    ? { kind: "slot", id: props.id }
    : undefined;
  return <UtmToolHighlight inToolbay={props.inToolbay}>
    <Group userData={{ toolSlotId: props.id }}
      position={[
        props.position.x - 19,
        props.position.y + 5,
        props.position.z + SEED_TROUGH_SLOT_Z_OFFSET,
      ]}
      rotation={[0, 0, Math.PI / 2]}
      onClick={onClick}
      onPointerOver={() => {
        if (!selectable) { return; }
        props.onHoverObject?.(true);
        props.onHoverLabel?.(selection);
      }}
      onPointerOut={() => {
        if (!selectable) { return; }
        props.onHoverObject?.(false);
        props.onHoverLabel?.(undefined);
      }}>
      <SeedTroughToolModel firstTrough={props.firstTrough} />
    </Group>
  </UtmToolHighlight>;
};

interface ActiveRotaryToolSlotProps extends ToolbaySlotProps {
  rotary: number;
}

const ActiveRotaryToolSlot = (props: ActiveRotaryToolSlotProps) => {
  const rotaryToolImplementRef =
    React.useRef<THREE.Mesh>(undefined as unknown as THREE.Mesh);
  const { rotary, ...slotProps } = props;
  useFrame(() => {
    if (rotaryToolImplementRef.current && rotary) {
      const time = Date.now();
      const speed = rotary > 0 ? 0.01 : -0.01;
      rotaryToolImplementRef.current.rotation.z = time * speed;
    }
  });
  return <ToolbaySlot {...slotProps}>
    <RotaryToolModel ref={rotaryToolImplementRef} />
  </ToolbaySlot>;
};

// eslint-disable-next-line complexity
const ToolBase = (props: ToolProps) => {
  const {
    toolPulloutDirection, inToolbay, id, mountedToolId, mountedToolType,
    config, dispatch,
  } = props;
  const mountedById = !!mountedToolId && props.toolId == mountedToolId;
  const mountedByType = props.promoTools &&
    !!mountedToolType && props.toolType == mountedToolType;
  const mounted = inToolbay && (mountedById || mountedByType);
  const worldPosition =
    getToolRenderPosition(config, props, inToolbay, props.positionHelpers);
  const kinematics = getBotKinematics(config, props.botPosition);
  const frameOrigin = (() => {
    switch (props.renderFrame) {
      case "stationary": return kinematics.machineOrigin;
      case "gantry": return [
        kinematics.machineOrigin[0] + kinematics.gantryPosition[0],
        kinematics.machineOrigin[1] + kinematics.gantryPosition[1],
        kinematics.machineOrigin[2] + kinematics.gantryPosition[2],
      ];
      case "y-axis": return [
        kinematics.machineOrigin[0] + kinematics.gantryPosition[0]
        + kinematics.crossSlidePosition[0],
        kinematics.machineOrigin[1] + kinematics.gantryPosition[1]
        + kinematics.crossSlidePosition[1],
        kinematics.machineOrigin[2] + kinematics.gantryPosition[2]
        + kinematics.crossSlidePosition[2],
      ];
      case "z-axis": return kinematics.anchors.utm.worldPosition;
      case "all": return [0, 0, 0];
    }
  })();
  const position = {
    x: worldPosition.x - frameOrigin[0],
    y: worldPosition.y - frameOrigin[1],
    z: worldPosition.z - frameOrigin[2],
  };
  const onHoverObject = inToolbay
    ? props.onToolSlotHoverObject || props.onHoverObject
    : props.onHoverObject;
  const common: ToolbaySlotProps = {
    mounted, position, toolPulloutDirection, id, inToolbay, config, dispatch,
    onSelectObject: props.onSelectObject,
    onHoverObject,
    onHoverLabel: props.onHoverLabel,
  };
  const toolModel = <ToolModel {...common}
    toolType={props.toolType}
    toolName={props.toolName}
    utmMountable={props.utmMountable}
    firstTrough={props.firstTrough} />;
  const nozzleWorld = props.defaultWateringPosition
    ? kinematics.anchors.wateringNozzle.worldPosition
    : [
      worldPosition.x,
      worldPosition.y,
      worldPosition.z + TOOLBAY_SLOT_Z_OFFSET,
    ];
  let nozzleRadius = 12.5;
  if (props.utmMountable === false || (props.defaultWateringPosition &&
    getBotVersion(config.kitVersion).number == "v1.9")) {
    nozzleRadius = 9;
  }
  const model = <>
    {toolModel}
    {props.wateringSource && <React.Suspense fallback={undefined}>
      <WateringAnimations
        waterFlow={config.waterFlow}
        nozzlePosition={[
          nozzleWorld[0] - frameOrigin[0],
          nozzleWorld[1] - frameOrigin[1],
          nozzleWorld[2] - frameOrigin[2],
        ]}
        nozzleToSoil={config.waterFlow
          ? zZero(config) + props.getZ(
            nozzleWorld[0] - kinematics.machineOrigin[0],
            nozzleWorld[1] - kinematics.machineOrigin[1],
          ) - nozzleWorld[2]
          : 0}
        nozzleRadius={nozzleRadius} />
    </React.Suspense>}
  </>;
  if (!config.toolDebug) { return model; }
  const effectorPosition = getToolRenderPosition(config, {
    ...props,
    x: props.x + (props.effector_offset_x ?? 0),
    y: props.y + (props.effector_offset_y ?? 0),
    z: props.z + (props.effector_offset_z ?? 0),
  }, inToolbay, props.positionHelpers);
  return <>
    {model}
    {[
      { name: "mount-offset", color: "#00ffff", radius: 8, position },
      {
        name: "effector-offset", color: "#ff00ff", radius: 5,
        position: {
          x: effectorPosition.x - frameOrigin[0],
          y: effectorPosition.y - frameOrigin[1],
          z: effectorPosition.z - frameOrigin[2],
        },
      },
    ].map(marker =>
      <Mesh key={marker.name} name={marker.name}
        position={[marker.position.x, marker.position.y, marker.position.z]}
        renderOrder={RenderOrder.plantLabels}
        raycast={() => undefined}>
        <SphereGeometry args={[marker.radius, 16, 16]} />
        <MeshBasicMaterial color={marker.color} toneMapped={false}
          depthTest={false} depthWrite={false} />
      </Mesh>)}
  </>;
};

interface ToolPreviewModelProps extends ToolbaySlotProps {
  toolType: ToolType | undefined;
  utmMountable?: boolean;
  toolName?: string;
  firstTrough?: boolean;
}

// eslint-disable-next-line complexity
export const ToolModel = (props: ToolPreviewModelProps) => {
  const { config, inToolbay } = props;
  const common = props;
  switch (props.toolType) {
    case "rotary_tool":
      return inToolbay
        ? <ToolbaySlot {...common}>
          <RotaryToolModel />
        </ToolbaySlot>
        : <ActiveRotaryToolSlot
          {...common}
          rotary={props.config.rotary} />;
    case "watering_nozzle":
      return <ToolbaySlot {...common}>
        {props.utmMountable === false
          ? <WateringNozzleV19ToolModel />
          : <WateringNozzleToolModel kitVersion={config.kitVersion} />}
      </ToolbaySlot>;
    case "seed_bin":
      return <ToolbaySlot {...common}>
        <SeedBinToolModel kitVersion={config.kitVersion} />
      </ToolbaySlot>;
    case "seed_tray":
      return <ToolbaySlot {...common}>
        <SeedTrayToolModel kitVersion={config.kitVersion} />
      </ToolbaySlot>;
    case "soil_sensor":
      return <ToolbaySlot {...common}>
        <SoilSensorToolModel kitVersion={config.kitVersion} />
      </ToolbaySlot>;
    case "seeder":
      return <ToolbaySlot {...common}>
        <SeederToolModel config={props.config} inToolbay={inToolbay} />
      </ToolbaySlot>;
    case "weeder":
      return <ToolbaySlot {...common}>
        <WeederToolModel kitVersion={config.kitVersion} />
      </ToolbaySlot>;
    case "seed_trough":
      return <SeedTroughToolSlot
        {...common}
        firstTrough={props.firstTrough} />;
    case "none":
      return <ToolbaySlot {...common}>
        <CustomToolModel toolName={props.toolName} />
      </ToolbaySlot>;
    default:
      return <ToolbaySlot {...common} />;
  }
};

const Tool = React.memo(ToolBase);
