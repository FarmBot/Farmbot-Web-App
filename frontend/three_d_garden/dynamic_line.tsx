import React from "react";
import { Line, LineProps } from "@react-three/drei";

type DynamicLineProps = Omit<LineProps, "points" | "segments" | "vertexColors"> & {
  points: [number, number, number][];
};

// Drei disposes the line material whenever its points change. Keep the
// material and replace only the buffers as the path changes.
export const DynamicLine = (props: DynamicLineProps) => {
  const [initial] = React.useState(props.points);
  // eslint-disable-next-line no-null/no-null
  const ref = React.useRef<React.ComponentRef<typeof Line>>(null);
  React.useLayoutEffect(() => {
    const line = ref.current;
    if (!line) { return; }
    line.geometry.dispose();
    line.geometry.setPositions(props.points.flat());
    line.computeLineDistances();
  }, [props.points]);
  return <Line {...props} ref={ref} points={initial} />;
};
