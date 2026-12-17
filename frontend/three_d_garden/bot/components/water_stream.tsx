import React from "react";
import { Tube } from "@react-three/drei";
import { Mesh, MeshPhongMaterial } from "../../components";
import {
  Curve, TextureLoader, RepeatWrapping, Texture, Vector3,
} from "three";
import * as threeFiber from "@react-three/fiber";
import { ASSETS } from "../../constants";
import { useManagedTubeGeometry } from "./managed_tube_geometry";

export interface WaterStreamProps extends React.ComponentProps<typeof Tube> {
  waterFlow: boolean;
  waterTexture?: Texture;
}

const WaterFlowTextureContext = React.createContext<Texture | undefined>(undefined);

const loadWaterTexture = () => {
  const texture = new TextureLoader().load(ASSETS.textures.water);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
};

export const useWaterFlowTexture = (waterFlow: boolean): Texture | undefined => {
  // Keep one texture from the first dispense until this bot unmounts.
  const [texture, setTexture] = React.useState(() =>
    waterFlow ? loadWaterTexture() : undefined);
  if (waterFlow && !texture) { setTexture(loadWaterTexture()); }
  // Retry an unsuccessful load on the next dispense.
  if (!waterFlow && texture && !texture.image) { setTexture(undefined); }
  React.useEffect(() => () => texture?.dispose(), [texture]);

  const active = waterFlow ? texture : undefined;
  React.useLayoutEffect(() => { active?.offset.setX(0); }, [active]);
  threeFiber.useFrame((_, delta) => {
    if (active) { active.offset.setX(active.offset.x - delta * 0.05); }
  });

  return active;
};

interface WaterFlowTextureProviderProps {
  waterFlow: boolean;
  children: React.ReactNode;
}

export const WaterFlowTextureProvider =
  (props: WaterFlowTextureProviderProps) => {
    const waterTexture = useWaterFlowTexture(props.waterFlow);
    return <WaterFlowTextureContext.Provider value={waterTexture}>
      {props.children}
    </WaterFlowTextureContext.Provider>;
  };

export const useSharedWaterFlowTexture = () =>
  React.useContext(WaterFlowTextureContext);

export const WaterStream = (props: WaterStreamProps) => {
  const { waterFlow, waterTexture, args, ...meshProps } = props;
  const [path, tubularSegments = 64, radius = 1,
    radialSegments = 8] = args as unknown as [
      Curve<Vector3>, number?, number?, number?,
    ];
  const geometry = useManagedTubeGeometry(
    path,
    tubularSegments,
    radius,
    radialSegments,
    "bot.geometry.tube.solenoidStream",
  );

  return <Mesh
    {...meshProps}
    geometry={geometry}
    castShadow={true}
    receiveShadow={true}
    visible={waterFlow}>
    <MeshPhongMaterial map={waterTexture} />
  </Mesh>;
};
