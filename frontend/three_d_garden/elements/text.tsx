import React from "react";
import { Center, Text3D } from "@react-three/drei";
import { MeshBasicMaterial as ThreeMeshBasicMaterial } from "three";
import { ThreeElements } from "@react-three/fiber";
import { ASSETS, RenderOrder } from "../constants";
import { MeshBasicMaterial } from "../components";

export interface TextProps {
  children: React.ReactNode;
  position: [number, number, number];
  rotation: [number, number, number];
  fontSize: number;
  color: string;
  name?: string;
  visible?: boolean;
  renderOrder?: RenderOrder | number;
  thickness?: number;
  depthTest?: boolean;
  depthWrite?: boolean;
  transparent?: boolean;
  opacity?: number;
  raycast?: ThreeElements["mesh"]["raycast"];
}

const sameVector = (
  prev: [number, number, number],
  next: [number, number, number],
) =>
  prev[0] === next[0] &&
  prev[1] === next[1] &&
  prev[2] === next[2];

export const textPropsEqual = (prev: TextProps, next: TextProps) =>
  prev.children === next.children &&
  prev.fontSize === next.fontSize &&
  prev.color === next.color &&
  prev.name === next.name &&
  prev.visible === next.visible &&
  prev.renderOrder === next.renderOrder &&
  prev.thickness === next.thickness &&
  prev.depthTest === next.depthTest &&
  prev.depthWrite === next.depthWrite &&
  prev.transparent === next.transparent &&
  prev.opacity === next.opacity &&
  prev.raycast === next.raycast &&
  sameVector(prev.position, next.position) &&
  sameVector(prev.rotation, next.rotation);

const LabelMaterialContext =
  React.createContext<ThreeMeshBasicMaterial | undefined>(undefined);

// Keep the shader alive while the pointer moves between labels.
export const SharedLabelMaterial = (props: { children: React.ReactNode }) => {
  const [material] = React.useState(() => new ThreeMeshBasicMaterial());
  React.useEffect(() => () => material.dispose(), [material]);
  return <LabelMaterialContext.Provider value={material}>
    {props.children}
  </LabelMaterialContext.Provider>;
};

const TextBase = (props: TextProps) => {
  const shared = React.useContext(LabelMaterialContext);
  const material = props.color == "white"
    && props.depthTest === undefined
    && props.depthWrite === undefined
    && props.transparent === undefined
    && props.opacity === undefined
    ? shared
    : undefined;
  return <Center
    name={props.name}
    visible={props.visible}
    renderOrder={props.renderOrder}
    position={props.position}>
    <Text3D
      material={material}
      font={ASSETS.fonts.cabinBold}
      size={props.fontSize}
      height={props.thickness || 0.01}
      rotation={props.rotation}
      raycast={props.raycast}>
      {props.children}
      {!material &&
        <MeshBasicMaterial
          color={props.color}
          depthTest={props.depthTest}
          depthWrite={props.depthWrite}
          transparent={props.transparent ?? props.opacity !== undefined}
          opacity={props.opacity} />}
    </Text3D>
  </Center>;
};

export const Text = React.memo(TextBase, textPropsEqual);
