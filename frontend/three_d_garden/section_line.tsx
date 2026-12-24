import React from "react";
import { Line } from "@react-three/drei";
import { noControlRaycast } from "./controls/events";

interface SectionLineProps {
  id: string;
  points: [number, number, number][];
  color: string;
  opacity: number;
  segments?: boolean;
  dashed?: boolean;
  renderOrder?: number;
}

export const SectionLine = (props: SectionLineProps) => {
  // The dashed center guide also needs fresh distances when its span changes.
  const [a, b] = props.points;
  const span = props.dashed && Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  return <BufferedLine key={`${props.points.length}-${span}`} {...props} />;
};

const BufferedLine = (props: SectionLineProps) => {
  const { points, segments } = props;
  // Drei disposes the material when the points array changes. Move the
  // existing vertices instead while the section follows the bot.
  const [initial] = React.useState(points);
  // eslint-disable-next-line no-null/no-null
  const ref = React.useRef<React.ComponentRef<typeof Line>>(null);
  React.useLayoutEffect(() => {
    const geometry = ref.current?.geometry;
    if (!geometry) { return; }
    const { instanceStart, instanceEnd } = geometry.attributes;
    for (let i = 0; i < instanceStart.count; i++) {
      const index = segments ? i * 2 : i;
      instanceStart.setXYZ(i, ...points[index]);
      instanceEnd.setXYZ(i, ...points[index + 1]);
    }
    instanceStart.needsUpdate = true;
    instanceEnd.needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }, [points, segments]);

  return <Line ref={ref} name={props.id}
    points={initial} segments={segments}
    color={props.color} lineWidth={2}
    dashed={props.dashed} dashSize={25} gapSize={25}
    transparent={true} opacity={props.opacity}
    renderOrder={props.renderOrder}
    raycast={noControlRaycast} />;
};
