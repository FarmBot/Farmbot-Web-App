import React from "react";
import { TextGeometry } from "three-stdlib";
import { Mesh, MeshBasicMaterial } from "../components";
import { ASSETS } from "../constants";
import { Billboard, Center, useFont } from "@react-three/drei";
import { Text } from "../elements/text";
import {
  ControlRenderOptions, resolveControlRenderOptions,
} from "./theme";
import { controlRaycast } from "./events";
import { ControlPoint } from "./types";

export interface ControlLabelProps extends ControlRenderOptions {
  name?: string;
  children: React.ReactNode;
  position?: ControlPoint;
  fontSize?: number;
  color?: string;
  opacity?: number;
  transparent?: boolean;
  visible?: boolean;
  billboard?: boolean;
  enabled?: boolean;
}

// A numeric label can change on every pointer move. Extrude each digit once
// for the lifetime of the label and space it using the font's advance widths.
const Coordinate = (props: ControlLabelProps) => {
  const font = useFont(ASSETS.fonts.cabinBold);
  const size = props.fontSize || 28;
  const digits = React.useMemo(() => {
    const cache = new Map<string, TextGeometry>();
    const get = (char: string) => {
      let geometry = cache.get(char);
      if (!geometry) {
        geometry = new TextGeometry(char, {
          font, size, height: 0.01, curveSegments: 8,
        });
        cache.set(char, geometry);
      }
      return geometry;
    };
    return { get, dispose: () => cache.forEach(geometry => geometry.dispose()) };
  }, [font, size]);
  React.useEffect(() => digits.dispose, [digits]);
  const options = resolveControlRenderOptions(props);
  let x = 0;
  return <Center name={props.name} renderOrder={options.renderOrder}
    cacheKey={size + ":" + props.children} precise={false}>
    {[...String(props.children)].map((char, i) => {
      const left = x;
      x += font.data.glyphs[char].ha * size / font.data.resolution;
      if (char == " ") { return; }
      return <Mesh key={i} position={[left, 0, 0]} geometry={digits.get(char)}
        raycast={controlRaycast(props.enabled !== false)}>
        <MeshBasicMaterial
          color={props.color || "white"}
          depthTest={options.depthTest}
          depthWrite={options.depthWrite}
          transparent={props.transparent ?? props.opacity !== undefined}
          opacity={props.opacity} />
      </Mesh>;
    })}
  </Center>;
};

const LabelText = (props: ControlLabelProps) => {
  if (Number.isSafeInteger(props.children) ||
    (typeof props.children == "string"
      && /^(?:[XY] )?-?\d+(?:mm|°)$/.test(props.children))) {
    return <Coordinate {...props} />;
  }
  const renderOptions = resolveControlRenderOptions(props);
  return <Text
    name={props.name}
    fontSize={props.fontSize || 28}
    color={props.color || "white"}
    opacity={props.opacity}
    transparent={props.transparent}
    depthTest={renderOptions.depthTest}
    depthWrite={renderOptions.depthWrite}
    renderOrder={renderOptions.renderOrder}
    raycast={controlRaycast(props.enabled !== false)}
    rotation={[0, 0, 0]}
    position={[0, 0, 0]}>
    {props.children}
  </Text>;
};

export const ControlLabel = (props: ControlLabelProps) => {
  if (props.visible === false) { return <></>; }
  const position = props.position || [0, 0, 0];
  return props.billboard === false
    ? <group position={position}><LabelText {...props} /></group>
    : <Billboard follow={true} position={position}>
      <LabelText {...props} />
    </Billboard>;
};
