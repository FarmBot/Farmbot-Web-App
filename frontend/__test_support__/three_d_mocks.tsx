import {
  ASSETS,
  ElectronicsBoxMaterial,
  GantryCornerBracketMaterial,
  MountedIdlerPulleyMaterial,
  PartName,
  SeedTroughAssemblyMaterial,
  SeedTroughHolderMaterial,
  VacuumPumpCoverMaterial,
} from "../three_d_garden/constants";
import * as THREE from "three";
import { Font } from "three-stdlib";
import { readFileSync } from "fs";
import React, { type ReactNode } from "react";
import type { UseSpringProps } from "@react-spring/three";
import type { ThreeElements, ThreeEvent } from "@react-three/fiber";
import type {
  Billboard, Cloud, Clouds, Cone, Cylinder, Extrude, Image, Instance,
  Instances, Plane, Sphere, Torus, Trail, Tube,
} from "@react-three/drei";

export const loadFontForTests = (url: string) =>
  new Font(JSON.parse(readFileSync("public" + url, "utf8")) as Font["data"]);

const GroupForTests = React.forwardRef<THREE.Group, ThreeElements["group"]>(
  (props, ref) => {
    const setRef = React.useCallback((group: THREE.Group | null) => {
      if (group && typeof group.traverse != "function") {
        Object.assign(group, {
          traverse: jest.fn(),
          position: { set: jest.fn() },
        });
      }
      if (typeof ref == "function") {
        ref(group);
      } else if (ref) {
        ref.current = group;
      }
    }, [ref]);
    return ref
      ? <group ref={setRef} {...props} />
      : <group {...props} />;
  });

let mockInstanceId: number | undefined = undefined;
export const setMockInstanceId = (id?: number) => { mockInstanceId = id; };

type Event = ThreeEvent<PointerEvent>;

const injectEvent = (event: Event) => ({
  // @ts-expect-error: This spread always overwrites this property.
  stopPropagation: jest.fn(),
  instanceId: mockInstanceId,
  // @ts-expect-error: This spread always overwrites this property.
  point: { x: 0, y: 0 },
  ...event,
});

// eslint-disable-next-line comma-spacing
const invokeHandler = <E,>(handler: unknown, event: E) => {
  if (typeof handler === "function") {
    (handler as (event: E) => void)(event);
  }
};

const MeshForTests = (props: ThreeElements["mesh"]) =>
  <mesh {...props}
    onPointerMove={(e: Event) => invokeHandler(props.onPointerMove, injectEvent(e))}
    onClick={(e: Event) => invokeHandler(props.onClick, injectEvent(e))}>
    {props.name}
    {props.children}
  </mesh>;

const InstancedMeshForTests =
  React.forwardRef<THREE.InstancedMesh, ThreeElements["instancedMesh"]>(
    (props, ref) =>
      <instancedMesh ref={ref} {...props}
        onPointerMove={(e: Event) => invokeHandler(props.onPointerMove, injectEvent(e))}
        onClick={(e: Event) => invokeHandler(props.onClick, injectEvent(e))}>
        {props.name}
        {props.children}
      </instancedMesh>,
  );

const Stub = (props: Record<string, unknown>) =>
  <div {...props} />;
const StubWithRef = React.forwardRef(
  (props: Record<string, unknown>, ref) =>
    // @ts-expect-error Property does not exist on type JSX.IntrinsicElements
    <div ref={ref} {...props} />,
);
const AmbientLightForTests = (props: Record<string, unknown>) =>
  // @ts-expect-error Property does not exist on type JSX.IntrinsicElements
  <ambientlight {...props} />;
const DirectionalLightForTests = React.forwardRef(
  (props: Record<string, unknown>, ref) => {
    const setRef = React.useCallback((light: HTMLElement | null) => {
      if (light) {
        Object.assign(light, {
          shadow: {
            camera: { updateProjectionMatrix: jest.fn() },
            needsUpdate: false,
          },
        });
      }
      if (typeof ref == "function") {
        ref(light);
      } else if (ref) {
        ref.current = light;
      }
    }, [ref]);
    // @ts-expect-error Property does not exist on type JSX.IntrinsicElements
    return <directionallight ref={setRef} {...props} />;
  },
);
const PointLightForTests = React.forwardRef(
  (props: Record<string, unknown>, ref) =>
    // @ts-expect-error Property does not exist on type JSX.IntrinsicElements
    <pointlight ref={ref} {...props} />,
);
const PrimitiveForTests = (props: Record<string, unknown>) =>
  // @ts-expect-error Property does not exist on type JSX.IntrinsicElements
  <primitive {...props} />;
const AxesHelperForTests = (props: Record<string, unknown>) =>
  // @ts-expect-error Property does not exist on type JSX.IntrinsicElements
  <axeshelper {...props} />;

jest.mock("../three_d_garden/components", () => ({
  AmbientLight: AmbientLightForTests,
  DirectionalLight: DirectionalLightForTests,
  Group: React.forwardRef<THREE.Group, ThreeElements["group"]>(
    (props, ref) => props.visible === false
      ? <></>
      : <GroupForTests ref={ref} {...props} />),
  Mesh: (props: ThreeElements["mesh"]) => <MeshForTests {...props} />,
  PointLight: PointLightForTests,
  MeshPhongMaterial: (props: THREE.MeshPhongMaterial) => {
    props.onBeforeCompile?.(
      // eslint-disable-next-line max-len
      // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any
      { uniforms: {}, vertexShader: "", fragmentShader: "" } as any,
      // eslint-disable-next-line max-len
      // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any
      {} as any);
    // @ts-expect-error Property does not exist on type JSX.IntrinsicElements
    return <div {...props} />;
  },
  MeshNormalMaterial: Stub,
  InstancedMesh: React.forwardRef<THREE.InstancedMesh, ThreeElements["instancedMesh"]>(
    (props: ThreeElements["instancedMesh"], ref) => {
      const { ref: _ref, ...rest } = props as ThreeElements["instancedMesh"] & {
        ref?: unknown;
      };
      React.useImperativeHandle(ref, () =>
        ({
          matrixWorld: new THREE.Matrix4(),
          updateWorldMatrix: jest.fn(),
          setMatrixAt: jest.fn(),
          setColorAt: jest.fn(),
          instanceMatrix: { needsUpdate: false },
          instanceColor: { needsUpdate: false },
        }) as unknown as THREE.InstancedMesh);
      return <InstancedMeshForTests
        ref={ref}
        {...rest} />;
    },
  ),
  Primitive: PrimitiveForTests,
  BoxGeometry: Stub,
  MeshBasicMaterial: (props: THREE.MeshBasicMaterial) => {
    // eslint-disable-next-line max-len
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any
    props.onBeforeCompile?.(
      // eslint-disable-next-line max-len
      // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any
      { uniforms: {}, vertexShader: "", fragmentShader: "" } as any,
      // eslint-disable-next-line max-len
      // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any
      {} as any);
    // @ts-expect-error Property does not exist on type JSX.IntrinsicElements
    return <div {...props} />;
  },
  AxesHelper: AxesHelperForTests,
  SpotLight: StubWithRef,
  MeshStandardMaterial: StubWithRef,
  Points: Stub,
  BufferGeometry: Stub,
  BufferAttribute: Stub,
  PointsMaterial: StubWithRef,
  PlaneGeometry: StubWithRef,
  LineSegments: StubWithRef,
  LineBasicMaterial: StubWithRef,
  SphereGeometry: Stub,
}));

jest.mock("three/examples/jsm/Addons.js", () => ({
  SVGLoader: class {
    static createShapes: unknown = jest.fn(() => [{ holes: { push: jest.fn() } }]);
    load = jest.fn((_, fn) => fn({ paths: [[0], [1], [2], [3], [4]] }));
  },
  VertexNormalsHelper: class {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    constructor(_mesh: unknown, _size?: number, _color?: number) { }
  },
}));
jest.mock("three/examples/jsm/loaders/SVGLoader.js", () => ({
  SVGLoader: class {
    static createShapes: unknown = jest.fn(() => [{ holes: { push: jest.fn() } }]);
    load = jest.fn((_, fn) => fn({ paths: [[0], [1], [2], [3], [4]] }));
  },
}));
jest.mock("three/examples/jsm/helpers/VertexNormalsHelper.js", () => ({
  VertexNormalsHelper: class {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    constructor(_mesh: unknown, _size?: number, _color?: number) { }
  },
}));

jest.mock("three/examples/jsm/lines/LineSegments2.js", () => ({
  LineSegments2: class {
    name = "";
    frustumCulled = true;
    constructor(
      public geometry: unknown,
      public material: unknown,
    ) { }
  }
}));

jest.mock("three/examples/jsm/lines/LineSegmentsGeometry.js", () => ({
  LineSegmentsGeometry: class {
    attributes: Record<string, unknown> = {};
    setPositions = jest.fn((positions: Float32Array | number[]) => {
      const data = {
        array: positions,
        needsUpdate: false,
        setUsage: jest.fn(),
      };
      const attribute = {
        data,
        set needsUpdate(value: boolean) { data.needsUpdate = value; },
      };
      this.attributes.instanceStart = attribute;
      this.attributes.instanceEnd = attribute;
      return this;
    });
    getAttribute(name: string) { return this.attributes[name]; }
    dispose = jest.fn();
  }
}));

jest.mock("three/examples/jsm/lines/LineMaterial.js", () => ({
  LineMaterial: class {
    resolution = { set: jest.fn() };
    constructor(public options: Record<string, unknown>) { }
    dispose = jest.fn();
  }
}));

jest.mock("@react-three/fiber", () => ({
  Canvas: (props: {
    children: ReactNode,
    onCreated: Function,
  }) => {
    props.onCreated?.({
      gl: { localClippingEnabled: false }, scene: new THREE.Scene(),
    });
    return <div>{props.children}</div>;
  },
  createPortal: (children: ReactNode) => <>{children}</>,
  events: jest.fn(() => ({ enabled: true })),
  useLoader: jest.fn(() => new THREE.Texture()),
  addEffect: jest.fn(),
  applyProps: jest.fn(),
  useFrame: jest.fn(x => x({
    clock: { getElapsedTime: jest.fn(() => 0) },
    camera: new THREE.PerspectiveCamera(),
    gl: {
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
  })),
  useThree: jest.fn((selector?: (state: unknown) => unknown) => {
    const state = {
      get: () => state,
      invalidate: jest.fn(),
      gl: {
        compile: jest.fn(),
        info: {
          render: { calls: 0, triangles: 0, points: 0, lines: 0 },
          memory: { geometries: 0, textures: 0 },
        },
      },
      scene: new THREE.Scene(),
      pointer: { x: 0, y: 0 },
      camera: new THREE.PerspectiveCamera(),
      raycaster: {
        setFromCamera: jest.fn(),
        intersectObjects: jest.fn(() => []),
      },
      size: { width: 800, height: 600 },
    };
    return selector ? selector(state) : state;
  }),
  extend: jest.fn(),
}));

jest.mock("@react-spring/three", () => ({
  __esModule: true,
  useSpring: (props: UseSpringProps) => {
    const springProps = typeof props == "function"
      ? (props as Function)()
      : props;
    const onRest = springProps.onRest;
    React.useEffect(() => {
      onRest?.();
    }, [onRest]);
    const resolvedTo =
      springProps.to && typeof springProps.to == "object"
        ? springProps.to
        : {};
    const api = {
      start: jest.fn(() => Promise.resolve()),
      set: jest.fn(),
    };
    return [{ ...springProps, ...springProps.from, ...resolvedTo }, api];
  },

  // mocks for `<animated.mesh...` and similar:
  //   animated: {
  //     mesh: ({ children }: { children: ReactNode }) =>
  //       <div className={"animated"}>{children}</div>,
  //     meshPhongMaterial: () => <div />,
  //     group: ({ children }: { children: ReactNode }) =>
  //       <div className={"group"}>{children}</div>,
  //     pointLight: () => <div />,
  //   },

  // mocks for `const AnimatedMesh = animated(Mesh); ... <AnimatedMesh...`:
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  animated: (P: any) => P,
}));

jest.mock("@react-three/drei", () => {
  const useGLTF = jest.fn((key: string) => ({
    [ASSETS.models.crossSlide]: {
      nodes: {
        Cable_Carrier_Spacer_Block: {} as THREE.Mesh,
        mesh0_mesh: {} as THREE.Mesh,
        mesh0_mesh_1: {} as THREE.Mesh,
        mesh0_mesh_2: {} as THREE.Mesh,
        mesh0_mesh_3: {} as THREE.Mesh,
        mesh0_mesh_4: {} as THREE.Mesh,
        mesh0_mesh_5: {} as THREE.Mesh,
        mesh0_mesh_6: {} as THREE.Mesh,
        mesh0_mesh_7: {} as THREE.Mesh,
        mesh0_mesh_8: {} as THREE.Mesh,
        mesh0_mesh_9: {} as THREE.Mesh,
        mesh0_mesh_10: {} as THREE.Mesh,
        mesh0_mesh_11: {} as THREE.Mesh,
        mesh0_mesh_12: {} as THREE.Mesh,
        mesh0_mesh_13: {} as THREE.Mesh,
        mesh0_mesh_14: {} as THREE.Mesh,
        mesh0_mesh_15: {} as THREE.Mesh,
        mesh0_mesh_16: {} as THREE.Mesh,
        mesh0_mesh_17: {} as THREE.Mesh,
        mesh0_mesh_18: {} as THREE.Mesh,
        mesh0_mesh_19: {} as THREE.Mesh,
        mesh0_mesh_20: {} as THREE.Mesh,
        mesh0_mesh_21: {} as THREE.Mesh,
        mesh0_mesh_22: {} as THREE.Mesh,
        mesh0_mesh_23: {} as THREE.Mesh,
        mesh0_mesh_24: {} as THREE.Mesh,
        mesh0_mesh_25: {} as THREE.Mesh,
        mesh0_mesh_26: {} as THREE.Mesh,
        mesh0_mesh_27: {} as THREE.Mesh,
        mesh0_mesh_28: {} as THREE.Mesh,
        mesh0_mesh_29: {} as THREE.Mesh,
        mesh0_mesh_30: {} as THREE.Mesh,
        mesh0_mesh_31: {} as THREE.Mesh,
        mesh0_mesh_32: {} as THREE.Mesh,
        mesh0_mesh_33: {} as THREE.Mesh,
        mesh0_mesh_34: {} as THREE.Mesh,
        mesh0_mesh_35: {} as THREE.Mesh,
        mesh0_mesh_36: {} as THREE.Mesh,
        mesh0_mesh_37: {} as THREE.Mesh,
        mesh0_mesh_38: {} as THREE.Mesh,
        mesh0_mesh_39: {} as THREE.Mesh,
        mesh134_mesh: {} as THREE.Mesh,
        mesh134_mesh_1: {} as THREE.Mesh,
        mesh134_mesh_2: {} as THREE.Mesh,
        mesh134_mesh_3: {} as THREE.Mesh,
        mesh134_mesh_4: {} as THREE.Mesh,
        mesh134_mesh_5: {} as THREE.Mesh,
        mesh134_mesh_6: {} as THREE.Mesh,
        mesh134_mesh_7: {} as THREE.Mesh,
        mesh134_mesh_8: {} as THREE.Mesh,
        mesh134_mesh_9: {} as THREE.Mesh,
        mesh134_mesh_10: {} as THREE.Mesh,
        mesh134_mesh_11: {} as THREE.Mesh,
        mesh134_mesh_12: {} as THREE.Mesh,
        mesh134_mesh_13: {} as THREE.Mesh,
        mesh134_mesh_14: {} as THREE.Mesh,
        mesh134_mesh_15: {} as THREE.Mesh,
        mesh134_mesh_16: {} as THREE.Mesh,
        mesh134_mesh_17: {} as THREE.Mesh,
        mesh152_mesh: {} as THREE.Mesh,
        mesh152_mesh_1: {} as THREE.Mesh,
        mesh152_mesh_2: {} as THREE.Mesh,
        mesh152_mesh_3: {} as THREE.Mesh,
        mesh152_mesh_4: {} as THREE.Mesh,
        mesh152_mesh_5: {} as THREE.Mesh,
        mesh152_mesh_6: {} as THREE.Mesh,
        mesh152_mesh_7: {} as THREE.Mesh,
        mesh152_mesh_8: {} as THREE.Mesh,
        mesh152_mesh_9: {} as THREE.Mesh,
        mesh152_mesh_10: {} as THREE.Mesh,
        mesh152_mesh_11: {} as THREE.Mesh,
        mesh152_mesh_12: {} as THREE.Mesh,
        mesh152_mesh_13: {} as THREE.Mesh,
        mesh152_mesh_14: {} as THREE.Mesh,
        mesh152_mesh_15: {} as THREE.Mesh,
        mesh152_mesh_16: {} as THREE.Mesh,
        mesh169_mesh: {} as THREE.Mesh,
        mesh169_mesh_1: {} as THREE.Mesh,
        mesh169_mesh_2: {} as THREE.Mesh,
        mesh169_mesh_3: {} as THREE.Mesh,
        mesh169_mesh_4: {} as THREE.Mesh,
        mesh169_mesh_5: {} as THREE.Mesh,
        mesh169_mesh_6: {} as THREE.Mesh,
        mesh169_mesh_7: {} as THREE.Mesh,
        mesh169_mesh_8: {} as THREE.Mesh,
        mesh169_mesh_9: {} as THREE.Mesh,
        mesh169_mesh_10: {} as THREE.Mesh,
        mesh169_mesh_11: {} as THREE.Mesh,
        mesh169_mesh_12: {} as THREE.Mesh,
        mesh169_mesh_13: {} as THREE.Mesh,
        mesh169_mesh_14: {} as THREE.Mesh,
        mesh169_mesh_15: {} as THREE.Mesh,
        mesh169_mesh_16: {} as THREE.Mesh,
        mesh169_mesh_17: {} as THREE.Mesh,
        mesh187_mesh: {} as THREE.Mesh,
        mesh187_mesh_1: {} as THREE.Mesh,
        mesh187_mesh_2: {} as THREE.Mesh,
        mesh187_mesh_3: {} as THREE.Mesh,
        mesh187_mesh_4: {} as THREE.Mesh,
        mesh187_mesh_5: {} as THREE.Mesh,
        mesh187_mesh_6: {} as THREE.Mesh,
        mesh187_mesh_7: {} as THREE.Mesh,
        mesh187_mesh_8: {} as THREE.Mesh,
        mesh187_mesh_9: {} as THREE.Mesh,
        mesh187_mesh_10: {} as THREE.Mesh,
        mesh187_mesh_11: {} as THREE.Mesh,
        mesh187_mesh_12: {} as THREE.Mesh,
        mesh187_mesh_13: {} as THREE.Mesh,
        mesh187_mesh_14: {} as THREE.Mesh,
        mesh187_mesh_15: {} as THREE.Mesh,
        mesh203_mesh: {} as THREE.Mesh,
        mesh203_mesh_1: {} as THREE.Mesh,
        mesh203_mesh_2: {} as THREE.Mesh,
        mesh203_mesh_3: {} as THREE.Mesh,
        mesh203_mesh_4: {} as THREE.Mesh,
        mesh203_mesh_5: {} as THREE.Mesh,
        mesh203_mesh_6: {} as THREE.Mesh,
        mesh203_mesh_7: {} as THREE.Mesh,
        mesh203_mesh_8: {} as THREE.Mesh,
        mesh203_mesh_9: {} as THREE.Mesh,
        mesh203_mesh_10: {} as THREE.Mesh,
        mesh203_mesh_11: {} as THREE.Mesh,
        mesh203_mesh_12: {} as THREE.Mesh,
        mesh203_mesh_13: {} as THREE.Mesh,
        mesh217_mesh: {} as THREE.Mesh,
        mesh217_mesh_1: {} as THREE.Mesh,
        mesh217_mesh_2: {} as THREE.Mesh,
        mesh217_mesh_3: {} as THREE.Mesh,
        mesh217_mesh_4: {} as THREE.Mesh,
        mesh217_mesh_5: {} as THREE.Mesh,
      },
      materials: {
        PaletteMaterial001: {} as THREE.MeshStandardMaterial,
      },
    },
    [ASSETS.models.crossSlideV19]: {
      nodes: {
        [PartName.crossSlideV19]: {} as THREE.Mesh,
      },
      materials: {
        PaletteMaterial001: {} as THREE.MeshStandardMaterial,
      },
    },
    [ASSETS.models.gantryWheelPlate]: {
      nodes: {
        Gantry_Wheel_Plate: {} as THREE.Mesh,
        mesh141_mesh: {} as THREE.Mesh,
        mesh141_mesh_1: {} as THREE.Mesh,
        mesh141_mesh_2: {} as THREE.Mesh,
        mesh141_mesh_3: {} as THREE.Mesh,
        mesh141_mesh_4: {} as THREE.Mesh,
        mesh141_mesh_5: {} as THREE.Mesh,
        mesh141_mesh_6: {} as THREE.Mesh,
        mesh141_mesh_7: {} as THREE.Mesh,
        mesh141_mesh_8: {} as THREE.Mesh,
        mesh141_mesh_9: {} as THREE.Mesh,
        mesh141_mesh_10: {} as THREE.Mesh,
        mesh141_mesh_11: {} as THREE.Mesh,
        mesh141_mesh_12: {} as THREE.Mesh,
        mesh141_mesh_13: {} as THREE.Mesh,
        mesh141_mesh_14: {} as THREE.Mesh,
        mesh141_mesh_15: {} as THREE.Mesh,
        mesh141_mesh_16: {} as THREE.Mesh,
        mesh141_mesh_17: {} as THREE.Mesh,
        mesh159_mesh: {} as THREE.Mesh,
        mesh159_mesh_1: {} as THREE.Mesh,
        mesh159_mesh_2: {} as THREE.Mesh,
        mesh159_mesh_3: {} as THREE.Mesh,
        mesh159_mesh_4: {} as THREE.Mesh,
        mesh159_mesh_5: {} as THREE.Mesh,
        mesh159_mesh_6: {} as THREE.Mesh,
        mesh159_mesh_7: {} as THREE.Mesh,
        mesh159_mesh_8: {} as THREE.Mesh,
        mesh159_mesh_9: {} as THREE.Mesh,
        mesh159_mesh_10: {} as THREE.Mesh,
        mesh159_mesh_11: {} as THREE.Mesh,
        mesh159_mesh_12: {} as THREE.Mesh,
        mesh159_mesh_13: {} as THREE.Mesh,
        mesh159_mesh_14: {} as THREE.Mesh,
        mesh159_mesh_15: {} as THREE.Mesh,
        mesh159_mesh_16: {} as THREE.Mesh,
        mesh176_mesh: {} as THREE.Mesh,
        mesh176_mesh_1: {} as THREE.Mesh,
        mesh176_mesh_2: {} as THREE.Mesh,
        mesh176_mesh_3: {} as THREE.Mesh,
        mesh176_mesh_4: {} as THREE.Mesh,
        mesh176_mesh_5: {} as THREE.Mesh,
        mesh176_mesh_6: {} as THREE.Mesh,
        mesh176_mesh_7: {} as THREE.Mesh,
        mesh176_mesh_8: {} as THREE.Mesh,
        mesh176_mesh_9: {} as THREE.Mesh,
        mesh176_mesh_10: {} as THREE.Mesh,
        mesh176_mesh_11: {} as THREE.Mesh,
        mesh176_mesh_12: {} as THREE.Mesh,
        mesh176_mesh_13: {} as THREE.Mesh,
        mesh176_mesh_14: {} as THREE.Mesh,
        mesh176_mesh_15: {} as THREE.Mesh,
        mesh192_mesh: {} as THREE.Mesh,
        mesh192_mesh_1: {} as THREE.Mesh,
        mesh192_mesh_2: {} as THREE.Mesh,
        mesh192_mesh_3: {} as THREE.Mesh,
        mesh192_mesh_4: {} as THREE.Mesh,
        mesh192_mesh_5: {} as THREE.Mesh,
        mesh192_mesh_6: {} as THREE.Mesh,
        mesh192_mesh_7: {} as THREE.Mesh,
        mesh192_mesh_8: {} as THREE.Mesh,
        mesh192_mesh_9: {} as THREE.Mesh,
        mesh192_mesh_10: {} as THREE.Mesh,
        mesh192_mesh_11: {} as THREE.Mesh,
        mesh192_mesh_12: {} as THREE.Mesh,
        mesh192_mesh_13: {} as THREE.Mesh,
        mesh206_mesh: {} as THREE.Mesh,
        mesh206_mesh_1: {} as THREE.Mesh,
        mesh206_mesh_2: {} as THREE.Mesh,
        mesh206_mesh_3: {} as THREE.Mesh,
        mesh206_mesh_4: {} as THREE.Mesh,
        mesh206_mesh_5: {} as THREE.Mesh,
        mesh206_mesh_6: {} as THREE.Mesh,
        mesh206_mesh_7: {} as THREE.Mesh,
        mesh206_mesh_8: {} as THREE.Mesh,
        mesh206_mesh_9: {} as THREE.Mesh,
        mesh206_mesh_10: {} as THREE.Mesh,
        mesh206_mesh_11: {} as THREE.Mesh,
        mesh206_mesh_12: {} as THREE.Mesh,
        mesh206_mesh_13: {} as THREE.Mesh,
        mesh206_mesh_14: {} as THREE.Mesh,
        mesh206_mesh_15: {} as THREE.Mesh,
        mesh206_mesh_16: {} as THREE.Mesh,
        mesh206_mesh_17: {} as THREE.Mesh,
      },
      materials: {
        PaletteMaterial001: {} as THREE.MeshStandardMaterial,
      },
    },
    [ASSETS.models.gantryWheelPlateV19]: {
      nodes: {
        Gantry_Wheel_Plate: {} as THREE.Mesh,
      },
      materials: {
        PaletteMaterial001: {} as THREE.MeshStandardMaterial,
      },
    },
    [ASSETS.models.rotaryToolBase]: {
      nodes: { mesh: {} as THREE.Mesh },
      materials: { material: {} as THREE.MeshStandardMaterial },
    },
    [ASSETS.models.rotaryToolImplement]: {
      nodes: { mesh: {} as THREE.Mesh },
      materials: { material: {} as THREE.MeshStandardMaterial },
    },
    [ASSETS.models.soilSensor]: {
      nodes: {
        Soil_Sensor: {} as THREE.Mesh,
        mesh0_mesh: {} as THREE.Mesh,
        mesh0_mesh_1: {} as THREE.Mesh,
        mesh0_mesh_2: {} as THREE.Mesh,
        mesh0_mesh_3: {} as THREE.Mesh,
        mesh0_mesh_4: {} as THREE.Mesh,
        mesh0_mesh_5: {} as THREE.Mesh,
        mesh0_mesh_6: {} as THREE.Mesh,
        mesh0_mesh_7: {} as THREE.Mesh,
        mesh0_mesh_8: {} as THREE.Mesh,
        mesh0_mesh_9: {} as THREE.Mesh,
        mesh0_mesh_10: {} as THREE.Mesh,
        mesh0_mesh_11: {} as THREE.Mesh,
        mesh0_mesh_12: {} as THREE.Mesh,
        mesh0_mesh_13: {} as THREE.Mesh,
        mesh0_mesh_14: {} as THREE.Mesh,
        mesh0_mesh_15: {} as THREE.Mesh,
        mesh0_mesh_16: {} as THREE.Mesh,
        mesh0_mesh_17: {} as THREE.Mesh,
        mesh0_mesh_18: {} as THREE.Mesh,
        mesh0_mesh_19: {} as THREE.Mesh,
        mesh0_mesh_20: {} as THREE.Mesh,
        mesh0_mesh_21: {} as THREE.Mesh,
        mesh0_mesh_22: {} as THREE.Mesh,
        mesh0_mesh_23: {} as THREE.Mesh,
        mesh0_mesh_24: {} as THREE.Mesh,
        mesh0_mesh_25: {} as THREE.Mesh,
        mesh584_mesh: {} as THREE.Mesh,
        mesh584_mesh_1: {} as THREE.Mesh,
        mesh584_mesh_2: {} as THREE.Mesh,
        mesh584_mesh_3: {} as THREE.Mesh,
        mesh584_mesh_4: {} as THREE.Mesh,
        mesh584_mesh_5: {} as THREE.Mesh,
        mesh584_mesh_6: {} as THREE.Mesh,
        mesh584_mesh_7: {} as THREE.Mesh,
        mesh584_mesh_8: {} as THREE.Mesh,
        mesh584_mesh_9: {} as THREE.Mesh,
        mesh584_mesh_10: {} as THREE.Mesh,
        mesh584_mesh_11: {} as THREE.Mesh,
        mesh584_mesh_12: {} as THREE.Mesh,
        mesh584_mesh_13: {} as THREE.Mesh,
        mesh584_mesh_14: {} as THREE.Mesh,
        mesh584_mesh_15: {} as THREE.Mesh,
        mesh584_mesh_16: {} as THREE.Mesh,
        mesh584_mesh_17: {} as THREE.Mesh,
      },
      materials: {
        PaletteMaterial001: {} as THREE.MeshStandardMaterial,
      },
    },
    [ASSETS.models.seedTrough]: {
      nodes: { Seed_Trough: {} as THREE.Mesh },
      materials: {
        [SeedTroughAssemblyMaterial.two]: {} as THREE.MeshStandardMaterial,
      },
    },
    [ASSETS.models.seedTroughAssembly]: {
      nodes: {
        mesh0_mesh: {} as THREE.Mesh,
        mesh0_mesh_1: {} as THREE.Mesh,
        Seed_Trough: {} as THREE.Mesh,
      },
      materials: {
        [SeedTroughAssemblyMaterial.zero]: {} as THREE.MeshStandardMaterial,
        [SeedTroughAssemblyMaterial.one]: {} as THREE.MeshStandardMaterial,
        [SeedTroughAssemblyMaterial.two]: {} as THREE.MeshStandardMaterial,
      },
    },
    [ASSETS.models.seedTroughHolder]: {
      nodes: {
        Seed_Trough_Holder_Mount_Plate: {} as THREE.Mesh,
        M5_x_10mm_Screw: {} as THREE.Mesh,
      },
      materials: {
        [SeedTroughHolderMaterial.zero]: {} as THREE.MeshStandardMaterial,
        [SeedTroughHolderMaterial.one]: {} as THREE.MeshStandardMaterial,
      },
    },
    [ASSETS.models.vacuumPump]: {
      nodes: { [PartName.vacuumPump]: {} as THREE.Mesh },
      materials: { PaletteMaterial001: {} as THREE.MeshStandardMaterial },
    },
    [ASSETS.models.vacuumPumpV19]: {
      nodes: { [PartName.vacuumPump]: {} as THREE.Mesh },
      materials: { PaletteMaterial001: {} as THREE.MeshStandardMaterial },
    },
    [ASSETS.models.vacuumPumpCover]: {
      nodes: {
        M5_x_10mm_Screw: {} as THREE.Mesh,
        Vacuum_Pump_Cover: {} as THREE.Mesh,
      },
      materials: {
        [VacuumPumpCoverMaterial.zero]: {} as THREE.MeshStandardMaterial,
        [VacuumPumpCoverMaterial.one]: {} as THREE.MeshStandardMaterial,
      },
    },
    [ASSETS.models.leftBracket]: {
      nodes: { [PartName.leftBracket]: {} as THREE.Mesh },
    },
    [ASSETS.models.leftBracketV19]: {
      nodes: { [PartName.leftBracket]: {} as THREE.Mesh },
      materials: {
        PaletteMaterial001: {} as THREE.MeshStandardMaterial,
      },
    },
    [ASSETS.models.rightBracket]: {
      nodes: { [PartName.rightBracket]: {} as THREE.Mesh },
    },
    [ASSETS.models.rightBracketV19]: {
      nodes: {
        [PartName.gantryCornerBracketNutBar]: {} as THREE.Mesh,
        [PartName.rightBracket]: {} as THREE.Mesh,
      },
      materials: {
        [GantryCornerBracketMaterial.hardware]:
          {} as THREE.MeshStandardMaterial,
        [GantryCornerBracketMaterial.bracket]:
          {} as THREE.MeshStandardMaterial,
      },
    },
    [ASSETS.models.beltClip]: {
      nodes: { [PartName.beltClip]: {} as THREE.Mesh },
    },
    [ASSETS.models.zStop]: {
      nodes: { [PartName.zStop]: {} as THREE.Mesh },
    },
    [ASSETS.models.mountedIdlerPulley]: {
      nodes: {
        [PartName.mountedIdlerPulleyMount]: {} as THREE.Mesh,
        [PartName.mountedIdlerPulleyLocknut]: {} as THREE.Mesh,
        [PartName.mountedIdlerPulleyShim]: {} as THREE.Mesh,
        [PartName.mountedIdlerPulleyBearing]: {} as THREE.Mesh,
      },
      materials: {
        [MountedIdlerPulleyMaterial.mount]: {} as THREE.MeshStandardMaterial,
        [MountedIdlerPulleyMaterial.locknut]: {} as THREE.MeshStandardMaterial,
        [MountedIdlerPulleyMaterial.shim]: {} as THREE.MeshStandardMaterial,
        [MountedIdlerPulleyMaterial.bearing]: {} as THREE.MeshStandardMaterial,
      },
    },
    [ASSETS.models.mountedIdlerPulleyGantry]: {
      nodes: {
        [PartName.mountedIdlerPulleyMount]: {} as THREE.Mesh,
        [PartName.mountedIdlerPulleyLocknut]: {} as THREE.Mesh,
        [PartName.mountedIdlerPulleyShim]: {} as THREE.Mesh,
        [PartName.mountedIdlerPulleyBearing]: {} as THREE.Mesh,
      },
      materials: {
        [MountedIdlerPulleyMaterial.mount]: {} as THREE.MeshStandardMaterial,
        [MountedIdlerPulleyMaterial.locknut]: {} as THREE.MeshStandardMaterial,
        [MountedIdlerPulleyMaterial.shim]: {} as THREE.MeshStandardMaterial,
        [MountedIdlerPulleyMaterial.bearing]: {} as THREE.MeshStandardMaterial,
      },
    },
    [ASSETS.models.utm]: {
      nodes: { [PartName.utm]: {} as THREE.Mesh },
      materials: { PaletteMaterial001: {} as THREE.MeshStandardMaterial },
    },
    [ASSETS.models.ccSupportHorizontal]: {
      nodes: { [PartName.ccSupportHorizontal]: {} as THREE.Mesh },
    },
    [ASSETS.models.ccSupportVertical]: {
      nodes: { [PartName.ccSupportVertical]: {} as THREE.Mesh },
    },
    [ASSETS.models.housingVertical]: {
      nodes: { [PartName.housingVertical]: {} as THREE.Mesh },
    },
    [ASSETS.models.horizontalMotorHousing]: {
      nodes: { [PartName.horizontalMotorHousing]: {} as THREE.Mesh },
      materials: { PaletteMaterial001: {} as THREE.MeshStandardMaterial },
    },
    [ASSETS.models.zAxisMotorMount]: {
      nodes: { [PartName.zAxisMotorMount]: {} as THREE.Mesh },
      materials: { PaletteMaterial001: {} as THREE.MeshStandardMaterial },
    },
    [ASSETS.models.toolbay3]: {
      nodes: {
        [PartName.toolbay3]: {} as THREE.Mesh,
        [PartName.toolbay3Logo]: {} as THREE.Mesh,
      },
    },
    [ASSETS.models.toolbay5]: {
      nodes: {
        [PartName.toolbay5]: {} as THREE.Mesh,
      },
    },
    [ASSETS.models.toolbay1]: {
      nodes: {
        [PartName.toolbay1]: {} as THREE.Mesh,
        [PartName.toolbay1Logo]: {} as THREE.Mesh,
      },
    },
    [ASSETS.models.seeder]: {
      nodes: { [PartName.seeder]: {} as THREE.Mesh },
      materials: { PaletteMaterial001: {} as THREE.MeshStandardMaterial },
    },
    [ASSETS.models.weeder]: {
      nodes: { [PartName.weeder]: {} as THREE.Mesh },
      materials: { PaletteMaterial001: {} as THREE.MeshStandardMaterial },
    },
    [ASSETS.models.seedTray]: {
      nodes: { [PartName.seedTray]: {} as THREE.Mesh },
    },
    [ASSETS.models.seedBin]: {
      nodes: { [PartName.seedBin]: {} as THREE.Mesh },
    },
    [ASSETS.models.wateringNozzleV19]: {
      nodes: { [PartName.wateringNozzleV19]: {} as THREE.Mesh },
      materials: { PaletteMaterial001: {} as THREE.MeshStandardMaterial },
    },
    [ASSETS.models.wateringNozzle]: {
      nodes: { [PartName.wateringNozzle]: {} as THREE.Mesh },
      materials: { PaletteMaterial001: {} as THREE.MeshStandardMaterial },
    },
    [ASSETS.models.pi]: {
      nodes: { [PartName.pi]: {} as THREE.Mesh },
      materials: { PaletteMaterial001: {} as THREE.MeshStandardMaterial },
    },
    [ASSETS.models.farmduino]: {
      nodes: { [PartName.farmduino]: {} as THREE.Mesh },
      materials: { PaletteMaterial001: {} as THREE.MeshStandardMaterial },
    },
    [ASSETS.models.cameraMountHalf]: {
      nodes: { [PartName.cameraMountHalf]: {} as THREE.Mesh },
    },
    [ASSETS.models.solenoid]: {
      nodes: { [PartName.solenoid]: {} as THREE.Mesh },
      materials: { PaletteMaterial001: {} as THREE.MeshStandardMaterial },
    },
    [ASSETS.models.solenoidV19]: {
      nodes: { [PartName.solenoidV19]: {} as THREE.Mesh },
      materials: { PaletteMaterial001: {} as THREE.MeshStandardMaterial },
    },
    [ASSETS.models.xAxisCCMount]: {
      nodes: { [PartName.xAxisCCMount]: {} as THREE.Mesh },
    },
    [ASSETS.models.box]: {
      nodes: {
        Electronics_Box: {
          geometry: jest.fn(),
          material: { color: { set: jest.fn() } },
        },
        Electronics_Box_Gasket: {
          geometry: jest.fn(),
          material: { color: { set: jest.fn() } },
        },
        Electronics_Box_Lid: {
          geometry: jest.fn(),
          material: { color: { set: jest.fn() } },
        },
      },
      materials: {
        [ElectronicsBoxMaterial.box]: {
          color: { set: jest.fn() },
          transparent: false,
        },
        [ElectronicsBoxMaterial.gasket]: {
          color: { set: jest.fn() },
          transparent: false,
        },
        [ElectronicsBoxMaterial.lid]: {
          color: { set: jest.fn() },
          transparent: false,
        },
      },
    },
    [ASSETS.models.btn]: {
      nodes: {
        ["Push_Button_-_Red"]: {
          geometry: jest.fn(),
          material: { color: { set: jest.fn() } },
        },
      },
      materials: {
        [ElectronicsBoxMaterial.button]: {
          color: { set: jest.fn() },
          transparent: false,
        },
      },
    },
    [ASSETS.models.led]: {
      nodes: {
        LED: {
          geometry: jest.fn(),
          material: { color: { set: jest.fn() } },
        },
      },
      materials: {
        [ElectronicsBoxMaterial.led]: {
          color: { set: jest.fn() },
          transparent: false,
        },
      },
    },
  }[key]));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (useGLTF as any).preload = jest.fn();
  return {
    useGLTF,
    shaderMaterial: jest.fn(),
    Instances: (props: React.ComponentProps<typeof Instances>) =>
      <div className={"instances"}>{props.children}</div>,
    Instance: (props: React.ComponentProps<typeof Instance>) =>
      <div className={"instance"}>{props.name}</div>,
    RoundedBox: ({ name }: { name: string }) =>
      <div className={"cylinder"}>{name}</div>,
    Plane: (props: React.ComponentProps<typeof Plane>) =>
      // @ts-expect-error geometry props not assignable to div
      <div className={"plane"} {...props}>{props.name} {props.url}
        {props.children}
      </div>,
    Decal: (props: React.ComponentProps<typeof Plane>) =>
      // @ts-expect-error geometry props not assignable to div
      <div className={"decal"} {...props}>{props.name}</div>,
    Cylinder: (props: React.ComponentProps<typeof Cylinder>) =>
      // @ts-expect-error geometry props not assignable to div
      <div className={"cylinder"} {...props}>
        {props.name}
        {props.children}
      </div>,
    Cone: (props: React.ComponentProps<typeof Cone>) =>
      // @ts-expect-error geometry props not assignable to div
      <div className={"cone"} {...props}>
        {props.name}
        {props.children}
      </div>,
    Torus: (props: React.ComponentProps<typeof Torus>) =>
      // @ts-expect-error geometry props not assignable to div
      <div className={"torus"} {...props}>
        {props.name}
        {props.children}
      </div>,
    Sphere: (props: React.ComponentProps<typeof Sphere>) =>
      // @ts-expect-error geometry props not assignable to div
      <div className={"sphere" + (props.name ?? "")} {...props}>
        {props.children}
      </div>,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Box: (props: any) =>
      <div className={"box" + props.name} {...props}>{props.children}</div>,
    Extrude: ({
      name,
      children,
      ...props
    }: React.ComponentProps<typeof Extrude>) =>
      // @ts-expect-error geometry props not assignable to div
      <div
        className={"extrude"}
        data-extrude-name={name}
        {...props}>
        {name}
        {children}
      </div>,
    Line: ({ name }: { name: string }) =>
      <div className={"line"}>{name}</div>,
    Edges: ({ name }: { name: string }) =>
      <div className={"edges"}>{name}</div>,
    Trail: (props: React.ComponentProps<typeof Trail>) =>
      <div className={"trail"}>{props.children} {props.attenuation?.(2)}</div>,
    Tube: (props: React.ComponentProps<typeof Tube>) =>
      // @ts-expect-error geometry props not assignable to div
      <div className={"tube"} {...props}>{props.children}</div>,
    Center: ({ children }: { children: ReactNode }) =>
      <div className={"center"}>{children}</div>,
    Text3D: ({ children }: { children: ReactNode }) =>
      <div className={"text"}>{children}</div>,
    Detailed: ({ children }: { children: ReactNode }) =>
      <div className={"detailed"}>{children}</div>,
    Html: ({ children, style }: {
      children: ReactNode,
      style?: React.CSSProperties,
    }) =>
      <div className={"html"} style={style}>{children}</div>,
    PerspectiveCamera: ({ name }: { name: string }) =>
      <div className={"perspective-camera"}>{name}</div>,
    useCursor: jest.fn(),
    useFont: Object.assign(loadFontForTests, { preload: jest.fn() }),
    useTexture: Object.assign(jest.fn(url => {
      const makeTexture = () => {
        const texture = {
          wrapS: "",
          wrapT: "",
          rotation: 0,
          repeat: { set: jest.fn() },
          offset: { set: jest.fn() },
          image: url == "mock_load_error"
            ? undefined
            : { height: 2, width: 2 },
          source: url == "mock_load_error"
            ? undefined
            : { data: { height: 2, width: 2 } },
          clone: () => makeTexture(),
        };
        return texture;
      };
      return makeTexture();
    }), { preload: jest.fn() }),
    RenderTexture: (
      props: { children: ReactNode, frames?: number },
    ) =>
      <div className={"render-texture"} data-frames={props.frames}>
        {props.children}
      </div>,
    GizmoHelper: ({ name, children }: {
      name: string,
      children?: ReactNode,
    }) => <div className={"gizmo-helper"}>{name}{children}</div>,
    GizmoViewcube: (props: {
      name?: string,
      onClick?: Function,
    }) => <div className={"gizmo-view-cube"}
      onClick={props.onClick as React.MouseEventHandler}>{props.name}</div>,
    OrbitControls: ({ name }: { name: string }) =>
      <div className={"orbit-controls"}>{name}</div>,
    Circle: ({ name, children }: { name: string, children: ReactNode }) =>
      <div className={"circle" + name}>{children}</div>,
    Stats: ({ name }: { name: string }) =>
      <div className={"stats"}>{name}</div>,
    StatsGl: ({ name }: { name: string }) =>
      <div className={"statsGl"}>{name}</div>,
    Billboard: (props: React.ComponentProps<typeof Billboard>) =>
      // @ts-expect-error geometry props not assignable to div
      <div className={"billboard" + (props.name ?? "")} {...props}>
        {props.children}
      </div>,
    Image: (props: React.ComponentProps<typeof Image>) =>
      // @ts-expect-error geometry props not assignable to div
      <div className={"image"} {...props}>{props.name} {props.url}</div>,
    Clouds: (props: React.ComponentProps<typeof Clouds>) =>
      // @ts-expect-error geometry props not assignable to div
      <div className={"clouds"} {...props}>{props.children}</div>,
    Cloud: (props: React.ComponentProps<typeof Cloud>) =>
      // @ts-expect-error geometry props not assignable to div
      <div className={"cloud"} {...props} />,
    OrthographicCamera: ({ name }: { name: string }) =>
      <div className={"orthographic-camera"}>{name}</div>,
    useHelper: jest.fn(),
  };
});
