import React from "react";
import { useFont } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { range } from "lodash";
import {
  Box3, Camera, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion,
  Vector3,
} from "three";
import { Font, TextGeometry } from "three-stdlib";
import { Primitive } from "./components";
import { ASSETS, RenderOrder } from "./constants";

type Positions = [number, number, number][];
const size = 25;

// Each number uses the font's advance widths and is centered on its own bounds.
const layoutDigits = (font: Font, count: number) => {
  const digits = range(10).map(digit => {
    const geometry = new TextGeometry(String(digit), {
      font, size, height: 0.01, curveSegments: 8,
    });
    geometry.computeBoundingBox();
    return {
      geometry,
      bounds: geometry.boundingBox as Box3,
      advance: font.data.glyphs[digit].ha * size / font.data.resolution,
      instances: [] as { index: number, offset: Vector3 }[],
    };
  });
  for (let index = 0; index < count; index++) {
    const bounds = new Box3();
    let x = 0;
    const offsets = [...String(index + 1)].map(char => {
      const digit = digits[Number(char)];
      const offset = new Vector3(x, 0, 0);
      bounds.union(digit.bounds.clone().translate(offset));
      digit.instances.push({ index, offset });
      x += digit.advance;
      return offset;
    });
    const center = bounds.getCenter(new Vector3());
    offsets.forEach(offset => offset.sub(center));
  }
  return digits;
};

export const createOrderLabels = (font: Font, count: number) => {
  const group = new Group();
  group.renderOrder = RenderOrder.plantLabels;
  const material = new MeshBasicMaterial();
  const batches = layoutDigits(font, count).map(({ geometry, instances }) => {
    const mesh = new InstancedMesh(geometry, material, instances.length);
    if (instances.length) { group.add(mesh); }
    return { mesh, instances };
  });

  const cameraRotation = new Quaternion();
  const rotation = new Quaternion();
  const previous = new Quaternion();
  const matrix = new Matrix4();
  const offset = new Vector3();
  const anchor = new Vector3();
  let lastPositions: Positions | undefined;
  const update = (camera: Camera, positions: Positions) => {
    group.getWorldQuaternion(rotation).invert()
      .multiply(camera.getWorldQuaternion(cameraRotation));
    if (lastPositions === positions && previous.angleTo(rotation) < 1e-7) { return; }
    lastPositions = positions;
    previous.copy(rotation);
    matrix.makeRotationFromQuaternion(rotation);
    batches.forEach(({ mesh, instances }) => {
      instances.forEach((instance, i) => {
        anchor.fromArray(positions[instance.index]);
        offset.copy(instance.offset).applyQuaternion(rotation).add(anchor);
        mesh.setMatrixAt(i, matrix.setPosition(offset));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
  };
  const dispose = () => {
    batches.forEach(({ mesh }) => {
      mesh.dispose();
      mesh.geometry.dispose();
    });
    material.dispose();
  };
  return { group, update, dispose };
};

export const GroupOrderLabels = ({ positions }: { positions: Positions }) => {
  const font = useFont(ASSETS.fonts.cabinBold);
  const labels = React.useMemo(() =>
    createOrderLabels(font, positions.length), [font, positions.length]);
  React.useEffect(() => labels.dispose, [labels]);
  useFrame(({ camera }) => labels.update(camera, positions));
  return <Primitive object={labels.group} />;
};
