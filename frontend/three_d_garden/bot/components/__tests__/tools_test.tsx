import * as THREE from "three";
import React from "react";
import * as threeFiber from "@react-three/fiber";
import TestRenderer from "react-test-renderer";

const mockRotation = { z: 0 };

const mockRotaryRef = () => {
  const originalUseRef = jest.requireActual("react")
    .useRef as typeof React.useRef;
  let applied = false;
  return jest.spyOn(React, "useRef").mockImplementation(initialValue => {
    if (!applied && initialValue == undefined) {
      applied = true;
      const mesh = {
        material: {
          clone: () => ({
            transparent: false,
            opacity: 1,
            needsUpdate: false,
          }),
        },
      };
      Object.setPrototypeOf(mesh, THREE.Mesh.prototype);
      return {
        current: {
          traverse: (cb: (m: {}) => void) => cb(mesh),
          rotation: mockRotation,
        },
      };
    }
    return originalUseRef(initialValue);
  });
};

import { fireEvent, render } from "@testing-library/react";
import { useGLTF } from "@react-three/drei";
import { INITIAL, INITIAL_POSITION } from "../../../config";
import { ASSETS, LIB_DIR } from "../../../constants";
import * as components from "../../../components";
import { clone } from "lodash";
import {
  convertSlotsWithTools, OpacityFilter, Tools, ToolsProps, toolsPropsEqual,
} from "../tools";
import { getBotKinematics } from "../../kinematics";
import { getToolSlotRenderPosition } from "../tool_slot_position";
import {
  fakeTool, fakeToolSlot,
} from "../../../../__test_support__/fake_state/resources";
import {
  MountStage, ToolPulloutDirection, ToolType,
} from "farmbot/dist/resources/api_resources";
import { Path } from "../../../../internal_urls";
import { Actions } from "../../../../constants";
import { mockDispatch } from "../../../../__test_support__/fake_dispatch";
import * as suctionAnimationModule from "../suction_animation";
import * as wateringAnimationsModule from "../watering_animations";
import * as mapUtil from "../../../../farm_designer/map/util";
import { Mode } from "../../../../farm_designer/map/interfaces";
import {
  curveTextGeometry, disableCustomToolRaycast,
} from "../custom_tool";

describe("<Tools />", () => {
  let getModeSpy: jest.SpyInstance;
  let suctionAnimationSpy: jest.SpyInstance;
  let wateringAnimationsSpy: jest.SpyInstance;

  beforeEach(() => {
    getModeSpy = jest.spyOn(mapUtil, "getMode").mockReturnValue(Mode.none);
    jest.spyOn(threeFiber, "useFrame")
      .mockImplementation(((callback, _renderPriority) => {
        callback({} as never, 0, undefined);
        // eslint-disable-next-line no-null/no-null
        return null;
      }));
    suctionAnimationSpy = jest.spyOn(suctionAnimationModule, "SuctionAnimations")
      .mockImplementation((() => <></>));
    wateringAnimationsSpy = jest.spyOn(
      wateringAnimationsModule, "WateringAnimations")
      .mockImplementation((() => <></>));
  });

  afterEach(() => {
    getModeSpy.mockRestore();
    mockRotation.z = 0;
  });

  const fakeProps = (): ToolsProps => ({
    config: clone(INITIAL),
    configPosition: clone(INITIAL_POSITION),
    getZ: jest.fn(),
  });

  const configuredUserTools = () => {
    const tool0 = fakeTool();
    tool0.body.id = 1;
    tool0.body.name = "soil sensor";
    tool0.body.type = "soil_sensor";
    const tool1 = fakeTool();
    tool1.body.id = 2;
    tool1.body.name = undefined;
    tool1.body.type = "none";
    const tool2 = fakeTool();
    tool2.body.id = 3;
    tool2.body.name = "weeder";
    tool2.body.type = "weeder";
    const tool3 = fakeTool();
    tool3.body.id = 4;
    tool3.body.name = "seeder";
    tool3.body.type = "seeder";
    const tool5 = fakeTool();
    tool5.body.id = 6;
    tool5.body.name = "seed trough 1";
    tool5.body.type = "seed_trough";
    const tool6 = fakeTool();
    tool6.body.id = 7;
    tool6.body.name = "seed trough 2";
    tool6.body.type = "seed_trough";
    const toolSlot0 = fakeToolSlot();
    toolSlot0.body.tool_id = tool0.body.id;
    toolSlot0.body.pullout_direction = ToolPulloutDirection.NONE;
    const toolSlot1 = fakeToolSlot();
    toolSlot1.body.tool_id = tool1.body.id;
    toolSlot1.body.pullout_direction = ToolPulloutDirection.POSITIVE_X;
    const toolSlot2 = fakeToolSlot();
    toolSlot2.body.tool_id = tool2.body.id;
    toolSlot2.body.pullout_direction = ToolPulloutDirection.POSITIVE_Y;
    const toolSlot3 = fakeToolSlot();
    toolSlot3.body.tool_id = tool3.body.id;
    toolSlot3.body.pullout_direction = ToolPulloutDirection.NEGATIVE_X;
    const toolSlot4 = fakeToolSlot();
    toolSlot4.body.tool_id = undefined;
    toolSlot4.body.pullout_direction = ToolPulloutDirection.NEGATIVE_Y;
    const toolSlot5 = fakeToolSlot();
    toolSlot5.body.tool_id = tool5.body.id;
    toolSlot5.body.mount_stage = MountStage.X;
    const toolSlot6 = fakeToolSlot();
    toolSlot6.body.tool_id = tool6.body.id;
    toolSlot6.body.mount_stage = MountStage.X;
    const toolSlot7 = fakeToolSlot();
    toolSlot7.body.mount_stage = MountStage.Y;
    toolSlot7.body.mount_offset_x = 12;
    toolSlot7.body.mount_offset_y = -34;
    const toolSlot8 = fakeToolSlot();
    toolSlot8.body.mount_stage = MountStage.Z;
    return [
      { toolSlot: toolSlot0, tool: tool0 },
      { toolSlot: toolSlot1, tool: tool1 },
      { toolSlot: toolSlot2, tool: tool2 },
      { toolSlot: toolSlot3, tool: tool3 },
      { toolSlot: toolSlot4, tool: undefined },
      { toolSlot: toolSlot5, tool: tool5 },
      { toolSlot: toolSlot6, tool: tool6 },
      { toolSlot: toolSlot7, tool: undefined },
      { toolSlot: toolSlot8, tool: undefined },
    ];
  };

  const savedToolSlots = (toolTypes: ToolType[]) =>
    toolTypes.map((toolType, index) => {
      const tool = fakeTool();
      tool.body.id = index + 1;
      tool.body.name = `tool-${index}`;
      tool.body.type = toolType;
      const toolSlot = fakeToolSlot();
      toolSlot.body.id = index + 1;
      toolSlot.body.tool_id = tool.body.id;
      toolSlot.body.y = index * 100;
      return { toolSlot, tool };
    });

  interface OpacityMetrics {
    traversals: number;
    clones: number;
    opacities: number[];
  }

  const mockOpacityNodes = (
    meshCounts: number[],
    metrics: OpacityMetrics,
  ) => (node: React.ReactElement) => {
    if (node.type == "mesh") { return new THREE.Mesh(); }
    if (node.type != "group") { return {}; }
    const nodeProps = node.props as { name?: string };
    if (nodeProps.name != "opacity-filter") { return {}; }
    const meshCount = meshCounts.shift() || 0;
    const meshes = Array.from({ length: meshCount }, () => {
      const mesh = new THREE.Mesh();
      const instrumentMaterial = (material: THREE.Material) => {
        const clone = material.clone.bind(material);
        jest.spyOn(material, "clone").mockImplementation(() => {
          metrics.clones++;
          const next = clone();
          instrumentMaterial(next);
          return next;
        });
      };
      instrumentMaterial(mesh.material as THREE.Material);
      return mesh;
    });
    return {
      traverse: (callback: (child: THREE.Object3D) => void) => {
        metrics.traversals++;
        meshes.forEach(mesh => callback(mesh));
        metrics.opacities.push(
          ...meshes.map(mesh => (mesh.material as THREE.Material).opacity),
        );
      },
    };
  };

  it("renders promo tools", () => {
    const { container } = render(<Tools {...fakeProps()} />);
    expect(container).toContainHTML("toolbay5");
  });

  it("moves a tool past another without reattaching their models", () => {
    const p = fakeProps();
    p.toolSlots = savedToolSlots(["seeder", "weeder"]);
    p.mountedToolId = 1;
    const { container, rerender } = render(<Tools {...p} />);
    const slots = () => container.querySelectorAll("[name='slot']");
    const [seeder, weeder] = Array.from(slots());
    const seederMesh = seeder.querySelector("[name='seeder']");
    const weederMesh = weeder.querySelector("[name='weeder']");
    expect(seederMesh).toBeTruthy();
    expect(weederMesh).toBeTruthy();
    const position = seeder.getAttribute("position");
    const moved = savedToolSlots(["seeder", "weeder"]);
    moved[0].toolSlot.body.y = 200;
    rerender(<Tools {...p} toolSlots={moved} />);
    expect(slots()).toHaveLength(2);
    expect(slots()[0]).toBe(seeder);
    expect(slots()[1]).toBe(weeder);
    expect(seeder.querySelector("[name='seeder']")).toBe(seederMesh);
    expect(weeder.querySelector("[name='weeder']")).toBe(weederMesh);
    expect(seeder.getAttribute("position")).not.toEqual(position);
    rerender(<Tools {...p} toolSlots={moved.slice(1)} />);
    expect(slots()[0]).toBe(weeder);
  });

  it("hides offset markers by default and updates the debug toggle", () => {
    const p = fakeProps();
    p.toolSlots = savedToolSlots(["seeder"]);
    const { container, rerender } = render(<Tools {...p} />);
    expect(container.querySelector("[name='mount-offset']")).toBeFalsy();
    rerender(<Tools {...p} config={{ ...p.config, toolDebug: true }} />);
    expect(container.querySelectorAll("[name='mount-offset']")).toHaveLength(2);
    expect(container.querySelectorAll("[name='effector-offset']"))
      .toHaveLength(2);
  });

  it("keeps debug spheres out of raycasting", () => {
    const Mesh = components.Mesh;
    const raycasts: THREE.Mesh["raycast"][] = [];
    const meshSpy = jest.spyOn(components, "Mesh").mockImplementation(props => {
      if (["mount-offset", "effector-offset"].includes(props.name || "") &&
        props.raycast) {
        raycasts.push(props.raycast as THREE.Mesh["raycast"]);
      }
      return <Mesh {...props} />;
    });
    try {
      const p = fakeProps();
      p.config.toolDebug = true;
      p.toolSlots = savedToolSlots(["seeder"]);
      render(<Tools {...p} />);
      expect(raycasts).toHaveLength(4);
      const intersections: THREE.Intersection[] = [];
      raycasts.forEach(raycast => {
        expect(raycast.call(new THREE.Mesh(), new THREE.Raycaster(),
          intersections)).toBeUndefined();
      });
      expect(intersections).toEqual([]);
    } finally {
      meshSpy.mockRestore();
    }
  });

  it.each<[boolean, boolean, boolean, MountStage]>([
    [false, false, true, MountStage.Z],
    [true, true, false, MountStage.Z],
    [false, true, true, MountStage.NONE],
    [true, false, false, MountStage.NONE],
  ])("renders offsets with mirrors=%s,%s negativeZ=%s stage=%s",
    (mirrorX: boolean, mirrorY: boolean, negativeZ: boolean,
      mountStage: MountStage) => {
      const p = fakeProps();
      p.config.toolDebug = true;
      p.config.mirrorX = mirrorX;
      p.config.mirrorY = mirrorY;
      p.config.negativeZ = negativeZ;
      p.toolSlots = savedToolSlots(["seeder"]);
      const { toolSlot, tool } = p.toolSlots[0];
      toolSlot.body.mount_stage = mountStage;
      toolSlot.body.mount_offset_x = 12;
      toolSlot.body.mount_offset_y = -23;
      toolSlot.body.mount_offset_z = 34;
      if (!tool) { throw new Error("Missing test tool"); }
      tool.body.effector_offset_x = 10;
      tool.body.effector_offset_y = -20;
      tool.body.effector_offset_z = 30;
      p.mountedToolId = tool.body.id;
      const { container } = render(<Tools {...p} />);
      const mounts = container.querySelectorAll("[name='mount-offset']");
      const effectors = container.querySelectorAll("[name='effector-offset']");
      const slotPosition = getToolSlotRenderPosition(
        p.config, p.configPosition, p.toolSlots[0]);
      expect(mounts[1].getAttribute("position")).toEqual(
        [slotPosition.x, slotPosition.y, slotPosition.z + 9].join(","));
      mounts.forEach((mount, index) => {
        const origin = (mount.getAttribute("position") || "").split(",").map(Number);
        const effector = (effectors[index].getAttribute("position") || "")
          .split(",").map(Number);
        const xOffset = index == 1 && mirrorX ? -10 : 10;
        const mirrorOffsetY = index == 1 && mirrorY &&
          mountStage == MountStage.NONE;
        const yOffset = mirrorOffsetY ? 20 : -20;
        const zOffset = negativeZ ? 30 : -30;
        expect(effector).toEqual([
          origin[0] + xOffset, origin[1] + yOffset, origin[2] + zOffset,
        ]);
        expect(mount.querySelector("[color]")?.getAttribute("color"))
          .toEqual("#00ffff");
        expect(effectors[index].querySelector("[color]")
          ?.getAttribute("color")).toEqual("#ff00ff");
      });
    });

  it("makes ghost contents translucent and non-interactive", () => {
    const mesh = new THREE.Mesh();
    let view: TestRenderer.ReactTestRenderer | undefined;
    TestRenderer.act(() => {
      view = TestRenderer.create(
        <OpacityFilter interactive={false} opacity={0.5}>
          <mesh />
        </OpacityFilter>,
        {
          createNodeMock: node => node.type == "group"
            ? {
              traverse: (callback: (child: THREE.Object3D) => void) =>
                callback(mesh),
            }
            : {},
        },
      );
    });

    expect((mesh.material as THREE.Material).opacity).toEqual(0.5);
    expect((mesh.material as THREE.Material).transparent).toBeTruthy();
    expect(mesh.raycast(
      {} as THREE.Raycaster,
      [],
    )).toBeUndefined();
    TestRenderer.act(() => view?.unmount());
  });

  it("renders legacy promo toolbays in world coordinates", () => {
    const p = fakeProps();
    p.config.kitVersion = "v1.7";
    const { container } = render(<Tools {...p} />);
    expect(container).toContainHTML("toolbay3");
  });

  it("keeps the promo logo out of raycasting", () => {
    let view: TestRenderer.ReactTestRenderer | undefined;
    TestRenderer.act(() => {
      view = TestRenderer.create(<Tools {...fakeProps()} />);
    });
    const logo = view?.root.find(node => node.props.name == "toolbay5Logo");
    expect(logo?.props.raycast()).toBeUndefined();
    TestRenderer.act(() => view?.unmount());
  });

  it("renders tools in their owning frames", () => {
    const p = fakeProps();
    const stationary = render(<Tools {...p} frame={"stationary"} />);
    expect(stationary.container).toContainHTML("toolbay5");
    expect(stationary.container.querySelectorAll("[name='slot']"))
      .toHaveLength(5);
    expect(stationary.container.querySelector("[name='utm-tool']")).toBeNull();
    stationary.unmount();

    const gantry = render(<Tools {...p} frame={"gantry"} />);
    expect(gantry.container).toContainHTML("seedTrough");
    expect(gantry.container).not.toContainHTML("toolbay5");
    gantry.unmount();

    const zAxis = render(<Tools {...p} frame={"z-axis"} />);
    expect(zAxis.container.querySelector("[name='utm-tool']")).toBeTruthy();
    expect(zAxis.container.querySelector("[name='slot']")).toBeNull();
  });

  it("renders configured slots in their owning frames", () => {
    const p = fakeProps();
    p.toolSlots = configuredUserTools();
    const expectedCounts = [
      ["stationary", 5],
      ["y-axis", 1],
      ["z-axis", 1],
    ] as const;
    expectedCounts.forEach(([frame, count]) => {
      const result = render(<Tools {...p} frame={frame} />);
      expect(result.container.querySelectorAll("[name='slot']"))
        .toHaveLength(count);
      result.unmount();
    });
  });

  it("normalizes resource slots to explicit mount frames", () => {
    const tools = convertSlotsWithTools(configuredUserTools());
    expect(tools.filter(tool => tool.mountFrame == "stationary"))
      .toHaveLength(5);
    expect(tools.filter(tool => tool.mountFrame == "gantry"))
      .toHaveLength(2);
    expect(tools.filter(tool => tool.mountFrame == "y-axis"))
      .toHaveLength(1);
    expect(tools.filter(tool => tool.mountFrame == "z-axis"))
      .toHaveLength(1);
    expect(tools.find(tool => tool.mountFrame == "y-axis"))
      .toEqual(expect.objectContaining({
        mount_offset_x: 12,
        mount_offset_y: -34,
        mount_offset_z: 0,
      }));
    expect(tools.filter(tool => tool.toolType == "seed_trough")
      .map(tool => tool.toolId))
      .toEqual([6, 7]);
    expect(tools.find(tool => tool.toolId == 1)?.toolName)
      .toEqual("soil sensor");
  });

  it.each<[ToolType, boolean | undefined, string, string]>([
    ["watering_nozzle", false, ASSETS.models.wateringNozzleV19,
      "wateringNozzleV19"],
    ["watering_nozzle", true, ASSETS.models.wateringNozzle, "wateringNozzle"],
    ["watering_nozzle", undefined, ASSETS.models.wateringNozzle, "wateringNozzle"],
    ["seeder", false, ASSETS.models.seeder, "seeder"],
  ])("selects %s model for UTM mountability %s", (
    toolType, utmMountable, asset, name,
  ) => {
    const p = fakeProps();
    const tool = fakeTool();
    tool.body.type = toolType;
    tool.body.utm_mountable = utmMountable as boolean;
    const toolSlot = fakeToolSlot();
    toolSlot.body.tool_id = tool.body.id;
    toolSlot.body.pullout_direction = ToolPulloutDirection.NONE;
    toolSlot.body.mount_stage = MountStage.Y;
    p.toolSlots = [{ toolSlot, tool }];
    const Mesh = components.Mesh;
    const meshSpy = jest.spyOn(components, "Mesh")
      .mockImplementation(props => <Mesh {...props} />);
    try {
      const useGltfMock = useGLTF as unknown as jest.Mock;
      useGltfMock.mockClear();
      const { container, rerender } = render(<Tools {...p} />);
      expect(container.querySelector(`[name="${name}"]`)).toBeTruthy();
      expect(convertSlotsWithTools(p.toolSlots)[0].utmMountable)
        .toBe(utmMountable);
      expect(useGLTF).toHaveBeenCalledWith(asset, LIB_DIR);
      if (asset != ASSETS.models.wateringNozzleV19) {
        expect(useGLTF).not.toHaveBeenCalledWith(
          ASSETS.models.wateringNozzleV19, LIB_DIR);
      }
      if (asset == ASSETS.models.wateringNozzleV19) {
        expect(meshSpy).toHaveBeenCalledWith(expect.objectContaining({
          name: "wateringNozzleV19",
          scale: 1000,
          position: [89, 20, 66.31],
          rotation: [0, Math.PI / 2, 0],
        }), undefined);
        expect(useGLTF).not.toHaveBeenCalledWith(
          ASSETS.models.wateringNozzle, LIB_DIR);
        useGltfMock.mockClear();
        rerender(<Tools {...p} config={{ ...p.config, kitVersion: "v1.9" }} />);
        expect(container.querySelector('[name="wateringNozzleV19"]'))
          .toBeTruthy();
      }
    } finally {
      meshSpy.mockRestore();
    }
  });

  it("updates the nozzle when UTM mountability changes", () => {
    const p = fakeProps();
    const tool = fakeTool();
    tool.body.type = "watering_nozzle";
    tool.body.utm_mountable = true;
    const toolSlot = fakeToolSlot();
    p.toolSlots = [{ toolSlot, tool }];
    const { container, rerender } = render(<Tools {...p} />);
    expect(container.querySelector('[name="wateringNozzle"]')).toBeTruthy();
    rerender(<Tools {...p} toolSlots={[{
      toolSlot,
      tool: { ...tool, body: { ...tool.body, utm_mountable: false } },
    }]} />);
    expect(container.querySelector('[name="wateringNozzleV19"]')).toBeTruthy();
    expect(container.querySelector('[name="wateringNozzle"]')).toBeFalsy();
  });

  it.each([
    [ToolPulloutDirection.POSITIVE_X, false, false, 3],
    [ToolPulloutDirection.NEGATIVE_X, false, false, 1],
    [ToolPulloutDirection.POSITIVE_Y, false, false, 4],
    [ToolPulloutDirection.NEGATIVE_Y, false, false, 2],
    [ToolPulloutDirection.POSITIVE_X, true, false, 1],
    [ToolPulloutDirection.POSITIVE_Y, false, true, 2],
  ])("adds a wooden mounting block behind slot %s with mirrors %s/%s",
    (direction, mirrorX, mirrorY, rotation) => {
      const p = fakeProps();
      p.config.mirrorX = mirrorX;
      p.config.mirrorY = mirrorY;
      p.toolSlots = savedToolSlots(["seeder"]);
      p.toolSlots[0].toolSlot.body.pullout_direction = direction;
      p.mountedToolId = 1;
      p.mountedToolType = "seeder";
      const { container } = render(<Tools {...p} />);
      const blocks = container.querySelectorAll(
        "[name=tool-slot-mounting-block]");
      expect(blocks).toHaveLength(1);
      const block = blocks[0];
      expect(block.getAttribute("position")).toEqual("0,-126.07,-106.57");
      expect(block.querySelector("[args]")?.getAttribute("args"))
        .toEqual("100,39,50");
      expect(block.closest("[name=bay]")?.getAttribute("rotation"))
        .toEqual([0, 0, rotation * Math.PI / 2].join(","));
      expect(block.closest("[name=opacity-filter]")).toBeNull();
      expect(threeFiber.useLoader)
        .toHaveBeenCalledWith(THREE.TextureLoader, ASSETS.textures.wood);
    });

  it("matches the bed wood brightness and updates it with the bed", () => {
    const p = fakeProps();
    p.config.bedBrightness = 8;
    p.toolSlots = savedToolSlots(["seeder"]);
    p.toolSlots[0].toolSlot.body.pullout_direction =
      ToolPulloutDirection.POSITIVE_X;
    const { container, rerender } = render(<Tools {...p} />);
    const material = () => container.querySelector(
      "[name=tool-slot-mounting-block] [color]");
    expect(material()?.getAttribute("color")).toEqual("#bbb");
    rerender(<Tools {...p} config={{ ...p.config, bedBrightness: 2 }} />);
    expect(material()?.getAttribute("color")).toEqual("#555");
  });

  it("omits mounting blocks for slots without a bracket", () => {
    const p = fakeProps();
    p.toolSlots = savedToolSlots(["seeder"]);
    p.toolSlots[0].toolSlot.body.pullout_direction = ToolPulloutDirection.NONE;
    const { container } = render(<Tools {...p} />);
    expect(container.querySelector("[name=tool-slot-mounting-block]"))
      .toBeNull();
  });

  it("renders user tools", () => {
    const p = fakeProps();
    const useGltfMock = useGLTF as unknown as jest.Mock;
    useGltfMock.mockClear();
    p.toolSlots = configuredUserTools();
    p.mountedToolId = 3;
    p.mountedToolType = "weeder";
    const { container } = render(<Tools {...p} />);
    expect(container).not.toContainHTML("toolbay3");
    expect(useGltfMock).not.toHaveBeenCalledWith(ASSETS.models.toolbay3, expect.anything());
    expect(useGltfMock.mock.calls
      .filter(([url]) => url == ASSETS.models.toolbay1)).toHaveLength(4);
    expect(container).toContainHTML("soilSensor");
    expect(container).toContainHTML("weeder");
    expect(container).toContainHTML("seeder");
    expect(container).toContainHTML("seedTroughWithAssembly");
  });

  it("renders the custom tool name on the mounted nozzle model", () => {
    const p = fakeProps();
    p.toolSlots = savedToolSlots(["none"]);
    p.mountedToolId = 1;
    p.mountedToolType = "none";
    const { container } = render(<Tools {...p} />);
    expect(container.querySelectorAll(".text")).toHaveLength(2);
  });

  it("curves the custom tool name geometry", () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([
      -10, -5, 0,
      10, -5, 0,
      0, 5, 0,
    ], 3));
    curveTextGeometry(geometry);
    const positions = geometry.getAttribute("position");
    expect(positions.getX(1)).toBeLessThan(10);
    expect(positions.getZ(1)).toBeLessThan(0);
    const curvedPosition = positions.getZ(1);
    curveTextGeometry(geometry);
    expect(positions.getZ(1)).toEqual(curvedPosition);
  });

  it("disables custom tool name raycasting", () => {
    expect(disableCustomToolRaycast()).toBeUndefined();
  });

  it("skips frame callbacks for non-rotary tools", () => {
    const p = fakeProps();
    p.toolSlots = savedToolSlots(["soil_sensor", "weeder", "seeder"]);
    p.mountedToolId = 2;
    p.mountedToolType = "weeder";
    (threeFiber.useFrame as unknown as jest.Mock).mockClear();
    render(<Tools {...p} />);
    expect(threeFiber.useFrame).not.toHaveBeenCalled();
  });

  it("keeps frame callback for active rotary tool", () => {
    const p = fakeProps();
    p.config.tool = "rotary_tool";
    p.config.rotary = 1;
    p.toolSlots = undefined;
    (threeFiber.useFrame as unknown as jest.Mock).mockClear();
    render(<Tools {...p} />);
    expect(threeFiber.useFrame).toHaveBeenCalledTimes(1);
  });

  it("compares only tools inputs that affect rendering", () => {
    const previous = fakeProps();
    previous.toolSlots = configuredUserTools();
    previous.mountedToolId = 3;
    previous.mountedToolType = "weeder";
    previous.dispatch = mockDispatch;
    const unrelatedConfig = {
      ...previous,
      config: { ...previous.config, sun: previous.config.sun + 1 },
    };
    expect(toolsPropsEqual(previous, unrelatedConfig)).toBeTruthy();
    expect(toolsPropsEqual(previous, {
      ...previous,
      mountedToolId: 4,
    })).toBeFalsy();
    expect(toolsPropsEqual(previous, {
      ...previous,
      mountedToolType: "seeder",
    })).toBeFalsy();
    expect(toolsPropsEqual(previous, {
      ...previous,
      configPosition: {
        ...previous.configPosition,
        x: previous.configPosition.x + 1,
      },
    })).toBeFalsy();
    expect(toolsPropsEqual(previous, {
      ...previous,
      config: { ...previous.config, mirrorX: !previous.config.mirrorX },
    })).toBeFalsy();
    expect(toolsPropsEqual(previous, {
      ...previous,
      toolSlots: configuredUserTools(),
    })).toBeFalsy();

    const gantryPrevious = {
      ...previous,
      frame: "gantry" as const,
      config: { ...previous.config, mirrorX: true },
    };
    expect(toolsPropsEqual(gantryPrevious, {
      ...gantryPrevious,
      configPosition: {
        ...gantryPrevious.configPosition,
        x: gantryPrevious.configPosition.x + 1,
      },
    })).toBeFalsy();
  });

  it.each<[ToolType, string]>([
    ["seed_bin", "seedBin"],
    ["seed_tray", "seedTray"],
  ])("uses black material for the v1.2 %s", (toolType, name) => {
    const p = fakeProps();
    p.toolSlots = savedToolSlots([toolType]);
    p.mountedToolType = toolType;
    const { container, rerender } = render(<Tools {...p} />);
    const selector = `[name='${name}'] > [color]`;
    const expectColors = (color: string) => {
      const materials = container.querySelectorAll(selector);
      expect(materials).toHaveLength(2);
      materials.forEach(material =>
        expect(material).toHaveAttribute("color", color));
    };
    expectColors("silver");
    rerender(<Tools {...p} config={{ ...p.config, kitVersion: "v1.2" }} />);
    expectColors("#333");
    rerender(<Tools {...p} config={{ ...p.config, kitVersion: "v1.3" }} />);
    expectColors("silver");
  });

  it.each<[ToolType, string]>([
    ["watering_nozzle", ASSETS.models.wateringNozzle],
    ["seeder", ASSETS.models.seeder],
    ["weeder", ASSETS.models.weeder],
    ["soil_sensor", ASSETS.models.soilSensor],
  ])(
    "recolors the v1.2 %s plastic palette", (toolType, asset) => {
      const p = fakeProps();
      p.toolSlots = [];
      p.mountedToolType = toolType;
      const useGltfMock = useGLTF as jest.MockedFunction<typeof useGLTF<string>>;
      const implementation = useGltfMock.getMockImplementation()!;
      const image = document.createElement("canvas");
      image.width = toolType == "soil_sensor"
        ? 64
        : 32;
      image.height = 4;
      const originalMap = new THREE.CanvasTexture(image);
      const original = new THREE.MeshStandardMaterial({ map: originalMap });
      useGltfMock.mockImplementation((key, ...args) => {
        const model = implementation(key, ...args);
        return key == asset
          ? { ...model, materials: { PaletteMaterial001: original } }
          : model;
      });
      const materials: THREE.MeshStandardMaterial[] = [];
      const Mesh = components.Mesh;
      const meshSpy = jest.spyOn(components, "Mesh")
        .mockImplementation(props => {
          if (props.material instanceof THREE.MeshStandardMaterial) {
            materials.push(props.material);
          }
          return <Mesh {...props} />;
        });
      try {
        const { rerender, unmount } = render(<Tools {...p} />);
        expect(materials.some(material => material.map)).toEqual(true);
        const originalColor = original.color.clone();
        materials.length = 0;
        rerender(<Tools {...p} config={{ ...p.config, kitVersion: "v1.2" }} />);
        expect(materials.length).toBeGreaterThan(0);
        const bodyMaterials = materials.filter(material =>
          material != original && material.map);
        expect(bodyMaterials).toHaveLength(1);
        bodyMaterials.forEach(material => {
          expect(material.color).toEqual(originalColor);
          expect(material.map).not.toBe(originalMap);
          expect(material.map?.source).not.toBe(originalMap.source);
        });
        expect(originalMap.image).toBe(image);
        expect(original.color).toEqual(originalColor);
        materials.length = 0;
        rerender(<Tools {...p} config={{ ...p.config, kitVersion: "v1.3" }} />);
        expect(materials.some(material => material.map)).toEqual(true);
        unmount();
      } finally {
        meshSpy.mockRestore();
        useGltfMock.mockImplementation(implementation);
      }
    },
  );

  it.each([
    ASSETS.models.rotaryToolBase,
    ASSETS.models.rotaryToolImplement,
  ])("recolors the rotary hardware palette: %s", asset => {
    const p = fakeProps();
    p.toolSlots = [];
    p.mountedToolType = "rotary_tool";
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0.005, 1, 0, 0.005, 0, 1, 0.005,
      0, 0, -0.03, 1, 0, -0.03, 0, 1, -0.03,
    ], 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute([
      5.5 / 32, 0.5, 5.5 / 32, 0.5, 5.5 / 32, 0.5,
      5.5 / 32, 0.5, 5.5 / 32, 0.5, 5.5 / 32, 0.5,
    ], 2));
    const image = document.createElement("canvas");
    image.width = 128;
    image.height = 4;
    const original = new THREE.MeshStandardMaterial({
      map: new THREE.CanvasTexture(image),
    });
    const loader = useGLTF as jest.MockedFunction<typeof useGLTF<string>>;
    const implementation = loader.getMockImplementation()!;
    loader.mockImplementation((key, ...args) => {
      const model = implementation(key, ...args);
      return key == asset
        ? {
          ...model,
          nodes: { mesh: new THREE.Mesh(geometry, original) },
          materials: { material: original },
        }
        : model;
    });
    const baseProps: React.ComponentProps<typeof components.Mesh>[] = [];
    const meshName = asset == ASSETS.models.rotaryToolBase
      ? "rotaryToolBase"
      : "rotaryToolImplement";
    const Mesh = components.Mesh;
    const spy = jest.spyOn(components, "Mesh").mockImplementation(props => {
      if (props.name == meshName) { baseProps.push(props); }
      return <Mesh {...props} />;
    });
    try {
      const { unmount } = render(<Tools {...p} />);
      const material = baseProps[0].material as THREE.MeshStandardMaterial;
      expect(material).not.toBe(original);
      const canvas = material.map?.image as HTMLCanvasElement;
      expect(canvas.getContext("2d")?.fillRect)
        .toHaveBeenCalledWith(5 * 4, 0, 4, 4);
      expect(baseProps[0].geometry).toBe(geometry);
      expect(geometry.groups).toHaveLength(0);
      unmount();
    } finally {
      spy.mockRestore();
      loader.mockImplementation(implementation);
    }
  });

  it("reuses static tool models while x position changes", () => {
    const p = fakeProps();
    const useGltfMock = useGLTF as unknown as jest.Mock;
    p.toolSlots = configuredUserTools();
    p.mountedToolId = 3;
    p.mountedToolType = "weeder";
    useGltfMock.mockClear();
    const { rerender } = render(<Tools {...p} />);
    const initialCalls = useGltfMock.mock.calls.length;
    rerender(<Tools
      {...p}
      configPosition={{ ...p.configPosition, x: p.configPosition.x + 10 }} />);
    expect(useGltfMock.mock.calls.length).toEqual(initialCalls);
  });

  it("reuses the moving seeder model across position updates", () => {
    const p = fakeProps();
    const useGltfMock = useGLTF as unknown as jest.Mock;
    p.toolSlots = [];
    p.mountedToolId = 1;
    p.mountedToolType = "seeder";
    useGltfMock.mockClear();
    const { rerender } = render(<Tools {...p} />);
    const initialSeederCalls = useGltfMock.mock.calls
      .filter(([url]) => url == ASSETS.models.seeder).length;

    rerender(<Tools
      {...p}
      configPosition={{ ...p.configPosition, x: p.configPosition.x + 10 }} />);

    expect(useGltfMock.mock.calls
      .filter(([url]) => url == ASSETS.models.seeder).length)
      .toEqual(initialSeederCalls);
  });

  it("updates moving tool positions during bot movement", () => {
    const p = fakeProps();
    const staticTool = fakeTool();
    staticTool.body.id = 1;
    staticTool.body.name = "soil sensor";
    staticTool.body.type = "soil_sensor";
    const gantryTool = fakeTool();
    gantryTool.body.id = 2;
    gantryTool.body.name = "weeder";
    gantryTool.body.type = "weeder";
    const staticSlot = fakeToolSlot();
    staticSlot.body.id = 1;
    staticSlot.body.tool_id = staticTool.body.id;
    staticSlot.body.x = 100;
    staticSlot.body.y = 100;
    const gantrySlot = fakeToolSlot();
    gantrySlot.body.id = 2;
    gantrySlot.body.tool_id = gantryTool.body.id;
    gantrySlot.body.y = 200;
    gantrySlot.body.mount_stage = MountStage.X;
    p.toolSlots = [
      { toolSlot: staticSlot, tool: staticTool },
      { toolSlot: gantrySlot, tool: gantryTool },
    ];
    p.mountedToolId = 2;
    p.mountedToolType = "weeder";

    const { container, rerender } = render(<Tools {...p} />);
    const mountedBefore =
      container.querySelector("[name='utm-tool']")?.getAttribute("position");
    const slotsBefore = Array.from(container.querySelectorAll("[name='slot']"))
      .map(slot => slot.getAttribute("position"));
    rerender(<Tools {...p} configPosition={{
      ...p.configPosition,
      x: p.configPosition.x + 50,
      y: p.configPosition.y + 25,
      z: p.configPosition.z + 5,
    }} />);
    const mountedAfter =
      container.querySelector("[name='utm-tool']")?.getAttribute("position");
    const slotsAfter = Array.from(container.querySelectorAll("[name='slot']"))
      .map(slot => slot.getAttribute("position"));

    expect(mountedAfter).not.toEqual(mountedBefore);
    expect(slotsAfter[0]).toEqual(slotsBefore[0]);
    expect(slotsAfter[1]).not.toEqual(slotsBefore[1]);
  });

  it("uses mirrored xy position for tool slots", () => {
    const p = fakeProps();
    p.config.mirrorX = true;
    p.config.mirrorY = true;
    p.config.botSizeX = 1000;
    p.config.botSizeY = 500;
    const tool = fakeTool();
    tool.body.name = "soil sensor";
    tool.body.id = 2;
    tool.body.type = "soil_sensor";
    const toolSlot = fakeToolSlot();
    toolSlot.body.x = 100;
    toolSlot.body.y = 200;
    toolSlot.body.id = 1;
    toolSlot.body.tool_id = tool.body.id;
    p.toolSlots = [{ toolSlot, tool }];
    const { container } = render(<Tools {...p} />);
    expect(container).toContainHTML("position=\"1250,460,391\"");
  });

  it.each<[ToolPulloutDirection, boolean, boolean, number]>([
    [ToolPulloutDirection.POSITIVE_X, true, false, 1],
    [ToolPulloutDirection.NEGATIVE_X, true, false, 3],
    [ToolPulloutDirection.POSITIVE_Y, false, true, 2],
    [ToolPulloutDirection.NEGATIVE_Y, false, true, 4],
  ])("mirrors pullout direction %s with axes %s %s",
    (direction, mirrorX, mirrorY, rotation) => {
      const p = fakeProps();
      p.config.mirrorX = mirrorX;
      p.config.mirrorY = mirrorY;
      const tool = fakeTool();
      tool.body.name = "soil sensor";
      tool.body.id = 2;
      tool.body.type = "soil_sensor";
      const toolSlot = fakeToolSlot();
      toolSlot.body.id = 1;
      toolSlot.body.tool_id = tool.body.id;
      toolSlot.body.pullout_direction = direction;
      p.toolSlots = [{ toolSlot, tool }];
      const { container } = render(<Tools {...p} />);
      expect(container)
        .toContainHTML(`rotation="0,0,${rotation * Math.PI / 2}"`);
    });

  it("uses mirrored bot x for X-stage tools when mirrorX is active", () => {
    const p = fakeProps();
    p.config.mirrorX = true;
    p.configPosition.x = p.config.botSizeX - p.configPosition.x;
    const tool = fakeTool();
    tool.body.name = "soil sensor";
    tool.body.id = 2;
    tool.body.type = "soil_sensor";
    const toolSlot = fakeToolSlot();
    toolSlot.body.id = 1;
    toolSlot.body.tool_id = tool.body.id;
    toolSlot.body.mount_stage = MountStage.X;
    p.toolSlots = [{ toolSlot, tool }];
    const { container } = render(<Tools {...p} />);
    expect(container).toContainHTML("position=\"1050,-680,391\"");
  });

  it("calculates mount-stage tool slot render positions", () => {
    const config = clone(INITIAL);
    const configPosition = clone(INITIAL_POSITION);
    config.mirrorX = true;
    config.botSizeX = 1000;
    configPosition.x = 200;
    configPosition.y = 300;
    configPosition.z = 40;
    const toolSlot = fakeToolSlot();
    toolSlot.body.x = 100;
    toolSlot.body.y = 200;
    toolSlot.body.z = 30;
    expect(getToolSlotRenderPosition(config, configPosition, {
      toolSlot,
      tool: undefined,
    }).z).toEqual(421);
    toolSlot.body.mount_stage = MountStage.X;
    const xPosition = getToolSlotRenderPosition(config, configPosition, {
      toolSlot,
      tool: undefined,
    });
    expect(xPosition.x).toEqual(550);
    toolSlot.body.mount_offset_x = 25;
    const offsetXPosition = getToolSlotRenderPosition(config, configPosition, {
      toolSlot,
      tool: undefined,
    });
    expect(Math.abs(offsetXPosition.x - xPosition.x)).toEqual(25);
    toolSlot.body.mount_stage = MountStage.Y;
    toolSlot.body.mount_offset_y = -15;
    const yPosition = getToolSlotRenderPosition(config, configPosition, {
      toolSlot,
      tool: undefined,
    });
    expect(yPosition.x).toEqual(offsetXPosition.x);
    expect(yPosition.y).not.toEqual(xPosition.y);
    toolSlot.body.mount_stage = MountStage.Z;
    toolSlot.body.mount_offset_z = 6;
    const zPosition = getToolSlotRenderPosition(config, configPosition, {
      toolSlot,
      tool: undefined,
    });
    expect(zPosition.z).not.toEqual(yPosition.z);
  });

  it("doesn't mirror X-stage tool y when mirrorY is active", () => {
    const p = fakeProps();
    p.config.mirrorY = true;
    p.configPosition.y = p.config.botSizeY - p.configPosition.y;
    const tool = fakeTool();
    tool.body.name = "soil sensor";
    tool.body.id = 2;
    tool.body.type = "soil_sensor";
    const toolSlot = fakeToolSlot();
    toolSlot.body.id = 1;
    toolSlot.body.tool_id = tool.body.id;
    toolSlot.body.mount_stage = MountStage.X;
    p.toolSlots = [{ toolSlot, tool }];
    const { container } = render(<Tools {...p} />);
    expect(container).toContainHTML("position=\"-1050,-680,391\"");
  });

  it("renders vacuum animation when not in toolbay and vacuum", () => {
    const p = fakeProps();
    p.config.vacuum = true;
    const tool = fakeTool();
    tool.body.name = "seeder";
    tool.body.type = "seeder";
    p.toolSlots = [];
    p.mountedToolId = 1;
    p.mountedToolType = "seeder";
    render(<Tools {...p} />);
    expect(suctionAnimationSpy).toHaveBeenCalled();
    expect(suctionAnimationSpy).toHaveBeenCalledWith(
      expect.objectContaining({ zValues: [-50, -80, -95, -100] }),
      undefined,
    );
  });

  it.each<[number, number]>([
    [0, 0],
    [1, 10],
    [-1, -10],
  ])("renders rotary animations when not in toolbay and rotary active: %s",
    (input, expected) => {
      const useRefSpy = mockRotaryRef();
      const dateSpy = jest.spyOn(Date, "now").mockImplementation(() => 1000);
      const p = fakeProps();
      p.config.rotary = input;
      const tool = fakeTool();
      tool.body.name = "rotary tool";
      tool.body.type = "rotary_tool";
      p.toolSlots = [];
      p.mountedToolId = 1;
      p.mountedToolType = "rotary_tool";
      render(<Tools {...p} />);
      expect(mockRotation.z).toEqual(expected);
      dateSpy.mockRestore();
      useRefSpy.mockRestore();
    });

  it.each(["v1.8", "v1.9"])(
    "keeps the stream on a mounted nozzle as Z moves for %s", kitVersion => {
      const p = fakeProps();
      p.config.kitVersion = kitVersion;
      p.config.waterFlow = true;
      p.toolSlots = [];
      p.mountedToolType = "watering_nozzle";
      p.getZ = jest.fn(() => -25);
      const { container, rerender } = render(<Tools {...p} />);
      const nozzle = container.querySelector("[name='utm-tool']");
      const initial = wateringAnimationsSpy.mock.calls.slice(-1)[0][0];
      expect(initial.nozzlePosition.join(","))
        .toEqual(nozzle?.getAttribute("position"));
      expect(p.getZ).toHaveBeenCalledWith(
        p.configPosition.x, p.configPosition.y,
      );
      rerender(<Tools {...p} configPosition={{
        ...p.configPosition, z: p.configPosition.z - 20,
      }} />);
      const moved = wateringAnimationsSpy.mock.calls.slice(-1)[0][0];
      expect(moved.nozzlePosition[2] - initial.nozzlePosition[2]).toEqual(-20);
      expect(moved.nozzleToSoil - initial.nozzleToSoil).toEqual(20);
    });

  it.each(["v1.8", "v1.9"])(
    "uses the %s fallback when no nozzle is mounted", kitVersion => {
      const p = fakeProps();
      p.config.kitVersion = kitVersion;
      p.config.waterFlow = true;
      p.toolSlots = [];
      p.getZ = jest.fn(() => -25);
      const { rerender } = render(<Tools {...p} />);
      expect(wateringAnimationsSpy).toHaveBeenCalledTimes(1);
      const initial = wateringAnimationsSpy.mock.calls[0][0];
      const kinematics = getBotKinematics(p.config, p.configPosition);
      const utm = kinematics.anchors.utm.worldPosition;
      const expected = kitVersion == "v1.9"
        ? [utm[0] - 100, utm[1] + 66, p.config.columnLength + 97]
        : [utm[0], utm[1], utm[2] + 2.5];
      expect(initial.nozzlePosition).toEqual(expected);
      expect(p.getZ).toHaveBeenCalledWith(
        expected[0] - kinematics.machineOrigin[0],
        expected[1] - kinematics.machineOrigin[1],
      );
      rerender(<Tools {...p} configPosition={{
        ...p.configPosition, z: p.configPosition.z - 20,
      }} />);
      const moved = wateringAnimationsSpy.mock.calls.slice(-1)[0][0];
      expect(moved.nozzlePosition[2] - initial.nozzlePosition[2])
        .toEqual(kitVersion == "v1.9" ? 0 : -20);
    });

  it("converts the v1.9 fallback to the enclosing axis frame", () => {
    const p = fakeProps();
    p.config.kitVersion = "v1.9";
    p.config.waterFlow = true;
    p.frame = "z-axis";
    p.toolSlots = [];
    render(<Tools {...p} />);
    const initial = wateringAnimationsSpy.mock.calls[0][0];
    const utm = getBotKinematics(p.config, p.configPosition)
      .anchors.utm.worldPosition;
    expect(initial.nozzlePosition).toEqual([
      -100, 66, p.config.columnLength + 97 - utm[2],
    ]);
  });

  it("prioritizes a fixed nozzle over the mounted nozzle and fallback", () => {
    const p = fakeProps();
    p.config.waterFlow = true;
    p.mountedToolType = "watering_nozzle";
    const tool = fakeTool();
    tool.body.type = "watering_nozzle";
    tool.body.utm_mountable = false;
    const toolSlot = fakeToolSlot();
    toolSlot.body.tool_id = tool.body.id;
    toolSlot.body.mount_stage = MountStage.Y;
    toolSlot.body.mount_offset_x = -90;
    toolSlot.body.mount_offset_y = 30;
    p.toolSlots = [{ toolSlot, tool }];
    const { rerender } = render(<Tools {...p} />);
    expect(wateringAnimationsSpy).toHaveBeenCalledTimes(1);
    const initial = wateringAnimationsSpy.mock.calls[0][0];
    const slotPosition = getToolSlotRenderPosition(
      p.config, p.configPosition, p.toolSlots[0],
    );
    expect(initial.nozzlePosition)
      .toEqual([slotPosition.x, slotPosition.y, slotPosition.z]);
    expect(initial.nozzleRadius).toEqual(9);
    rerender(<Tools {...p} configPosition={{
      ...p.configPosition, x: p.configPosition.x + 10,
    }} />);
    const moved = wateringAnimationsSpy.mock.calls.slice(-1)[0][0];
    expect(moved.nozzlePosition[0] - initial.nozzlePosition[0]).toEqual(10);
  });

  it("updates watering in an axis frame when Z or flow changes", () => {
    const p = fakeProps();
    p.frame = "z-axis";
    p.config.waterFlow = true;
    expect(toolsPropsEqual(p, {
      ...p, configPosition: { ...p.configPosition, z: -123 },
    })).toBeFalsy();
    expect(toolsPropsEqual(p, {
      ...p, config: { ...p.config, waterFlow: false },
    })).toBeFalsy();
  });

  it("keeps the dry nozzle ready without sampling the soil", () => {
    const p = fakeProps();
    p.config.waterFlow = false;
    p.toolSlots = [];
    p.mountedToolId = 1;
    p.mountedToolType = "watering_nozzle";
    render(<Tools {...p} />);
    expect(wateringAnimationsSpy).toHaveBeenCalledTimes(1);
    expect(wateringAnimationsSpy.mock.calls[0][0].waterFlow).toBe(false);
    expect(p.getZ).not.toHaveBeenCalled();
  });

  it("keeps the fallback when a UTM nozzle is stored in the toolbay", () => {
    const p = fakeProps();
    p.config.waterFlow = true;
    const tool = fakeTool();
    tool.body.name = "watering nozzle";
    tool.body.type = "watering_nozzle";
    tool.body.utm_mountable = true;
    const toolSlot = fakeToolSlot();
    toolSlot.body.tool_id = tool.body.id;
    p.toolSlots = [{ toolSlot, tool }];
    render(<Tools {...p} />);
    expect(wateringAnimationsSpy).toHaveBeenCalledTimes(1);
    expect(wateringAnimationsSpy.mock.calls[0][0].nozzlePosition).toEqual(
      getBotKinematics(p.config, p.configPosition)
        .anchors.wateringNozzle.worldPosition,
    );
  });

  it("navigates to tool info", () => {
    const p = fakeProps();
    const dispatch = jest.fn();
    p.dispatch = mockDispatch(dispatch);
    const tool = fakeTool();
    tool.body.name = "soil sensor";
    tool.body.id = 2;
    tool.body.type = "soil_sensor";
    const toolSlot = fakeToolSlot();
    toolSlot.body.id = 1;
    toolSlot.body.tool_id = tool.body.id;
    p.toolSlots = [{ toolSlot, tool }];
    const { container } = render(<Tools {...p} />);
    const slot = container.querySelector("[name='slot']");
    slot && fireEvent.click(slot);
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.SET_PANEL_OPEN, payload: true,
    });
    expect(mockNavigate).toHaveBeenCalledWith(Path.toolSlots("1"));
  });

  it("selects tool slot object instead of navigating when handler is present", () => {
    const p = fakeProps();
    p.dispatch = mockDispatch(jest.fn());
    p.onSelectObject = jest.fn();
    const tool = fakeTool();
    tool.body.name = "soil sensor";
    tool.body.id = 2;
    tool.body.type = "soil_sensor";
    const toolSlot = fakeToolSlot();
    toolSlot.body.id = 1;
    toolSlot.body.tool_id = tool.body.id;
    p.toolSlots = [{ toolSlot, tool }];
    let view: TestRenderer.ReactTestRenderer | undefined;
    TestRenderer.act(() => {
      view = TestRenderer.create(<Tools {...p} />);
    });
    const draggedSlot = view?.root.findAllByProps({ name: "slot" })[0];
    draggedSlot?.props.onClick({ delta: 2, stopPropagation: jest.fn() });
    expect(p.onSelectObject).not.toHaveBeenCalled();
    TestRenderer.act(() => view?.unmount());

    const { container } = render(<Tools {...p} />);
    const slot = container.querySelector("[name='slot']");
    slot && fireEvent.click(slot);
    expect(p.onSelectObject).toHaveBeenCalledWith({ kind: "slot", id: 1 });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("selects UTM object instead of navigating when handler is present", () => {
    const p = fakeProps();
    p.toolSlots = [];
    p.onSelectObject = jest.fn();
    const { container } = render(<Tools {...p} />);
    const utm = container.querySelector("[name='utm-tool']");
    utm && fireEvent.click(utm);
    expect(p.onSelectObject).toHaveBeenCalledWith({ kind: "utm", id: 0 });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("hovers selectable tools", () => {
    const p = fakeProps();
    p.onHoverObject = jest.fn();
    p.onHoverLabel = jest.fn();
    p.toolSlots = configuredUserTools();
    p.toolSlots.forEach((slot, index) => {
      slot.toolSlot.body.id = index + 1;
    });
    const { container } = render(<Tools {...p} />);
    container.querySelectorAll("[name='slot']").forEach(slot => {
      fireEvent.pointerOver(slot);
      fireEvent.pointerOut(slot);
    });
    const utm = container.querySelector("[name='utm-tool']");
    utm && fireEvent.pointerOver(utm);
    utm && fireEvent.pointerOut(utm);
    container.querySelectorAll("group:not([name])").forEach(group => {
      fireEvent.pointerOver(group);
      fireEvent.pointerOut(group);
    });
    expect(p.onHoverObject).toHaveBeenCalledWith(true);
    expect(p.onHoverObject).toHaveBeenCalledWith(false);
    expect(p.onHoverLabel).toHaveBeenCalledWith(expect.objectContaining({
      kind: "slot",
    }));
    expect(p.onHoverLabel).toHaveBeenCalledWith(undefined);
  });

  it("navigates to tools from the mounted UTM tool", () => {
    const p = fakeProps();
    const dispatch = jest.fn();
    p.dispatch = mockDispatch(dispatch);
    p.toolSlots = [];
    const { container } = render(<Tools {...p} />);
    const utm = container.querySelector("[name='utm-tool']");
    utm && fireEvent.click(utm);
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.SET_PANEL_OPEN, payload: true,
    });
    expect(mockNavigate).toHaveBeenCalledWith(Path.tools());
  });

  it("doesn't navigate to tool info", () => {
    const p = fakeProps();
    p.dispatch = undefined;
    const tool = fakeTool();
    tool.body.name = "soil sensor";
    tool.body.id = 2;
    tool.body.type = "soil_sensor";
    const toolSlot = fakeToolSlot();
    toolSlot.body.id = 1;
    toolSlot.body.tool_id = tool.body.id;
    p.toolSlots = [{ toolSlot, tool }];
    const { container } = render(<Tools {...p} />);
    const slot = container.querySelector("[name='slot']");
    slot && fireEvent.click(slot);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("doesn't clone materials for initially opaque tools", () => {
    const p = fakeProps();
    p.toolSlots = savedToolSlots([
      "soil_sensor",
      "weeder",
      "seeder",
      "watering_nozzle",
      "rotary_tool",
      "seed_bin",
      "seed_tray",
    ]);
    p.mountedToolId = 2;
    p.mountedToolType = "weeder";
    const metrics: OpacityMetrics = {
      traversals: 0,
      clones: 0,
      opacities: [],
    };
    let view: TestRenderer.ReactTestRenderer | undefined;
    TestRenderer.act(() => {
      view = TestRenderer.create(<Tools {...p} />, {
        createNodeMock: mockOpacityNodes([
          1, // mounted UTM tool
          2, // soil sensor
          1, // mounted/faded weeder
          1, // seeder
          1, // watering nozzle
          2, // rotary tool
          1, // seed bin
          1, // seed tray
        ], metrics),
      });
    });

    expect(metrics.traversals).toEqual(1);
    expect(metrics.clones).toEqual(1);
    expect(metrics.opacities).toEqual([0.25]);

    TestRenderer.act(() => view?.unmount());
  });

  it("restores opacity when a faded tool becomes opaque", () => {
    const p = fakeProps();
    p.toolSlots = savedToolSlots(["weeder"]);
    p.mountedToolId = 1;
    p.mountedToolType = "weeder";
    const metrics: OpacityMetrics = {
      traversals: 0,
      clones: 0,
      opacities: [],
    };
    let view: TestRenderer.ReactTestRenderer | undefined;
    TestRenderer.act(() => {
      view = TestRenderer.create(<Tools {...p} />, {
        createNodeMock: mockOpacityNodes([
          1, // mounted UTM tool
          1, // mounted/faded weeder
        ], metrics),
      });
    });
    TestRenderer.act(() => {
      view?.update(<Tools {...p} mountedToolId={2} />);
    });

    expect(metrics.traversals).toEqual(2);
    expect(metrics.clones).toEqual(2);
    expect(metrics.opacities).toEqual([0.25, 1]);

    TestRenderer.act(() => view?.unmount());
  });
});
