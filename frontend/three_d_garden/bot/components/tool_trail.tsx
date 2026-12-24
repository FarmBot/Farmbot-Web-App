import React from "react";
import { createPortal, useFrame, useThree } from "@react-three/fiber";
import { MeshLineGeometry, MeshLineMaterial } from "meshline";
import { Mesh, Object3D, Vector2, Vector3 } from "three";
import { Primitive } from "../../components";

const samples = 1000;

const createTrail = () => {
  const geometry = new MeshLineGeometry();
  const material = new MeshLineMaterial({ resolution: new Vector2() });
  const mesh = new Mesh(geometry, material);
  // The trail moves through world space without rebuilding its bounds.
  mesh.frustumCulled = false;
  mesh.visible = false;
  const last = new Vector3();
  let remaining = 0;

  const update = (position: Vector3) => {
    if (!geometry.attributes.position) {
      geometry.setPoints(new Array<Vector3>(samples).fill(position), t => t ** 3);
      last.copy(position);
      return;
    }
    if (!last.equals(position)) {
      last.copy(position);
      remaining = samples;
    }
    if (!remaining) { return; }
    geometry.advance(position);
    mesh.visible = --remaining > 0;
  };

  const setStyle = (color: string, perspective: boolean) => {
    material.color.set(color);
    material.lineWidth = perspective ? 50 : 0.01;
  };

  return { mesh, update, setStyle };
};

interface ToolTrailProps {
  target: React.RefObject<Object3D>;
  perspective: boolean;
  color: string;
}

export const ToolTrail = ({ target, perspective, color }: ToolTrailProps) => {
  const size = useThree(state => state.size);
  const scene = useThree(state => state.scene);
  const [{ mesh, update, setStyle }] = React.useState(createTrail);
  React.useLayoutEffect(() => {
    mesh.material.resolution.set(size.width, size.height);
    setStyle(color, perspective);
  }, [mesh, size, setStyle, color, perspective]);
  React.useLayoutEffect(() => () => {
    mesh.geometry.dispose();
    mesh.material.dispose();
  }, [mesh]);
  // The detached tool target already stores the mount's world coordinates.
  useFrame(() => update(target.current.position));
  return createPortal(<Primitive object={mesh} name={"tool-trail"} />, scene);
};
