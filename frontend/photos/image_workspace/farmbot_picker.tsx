import React from "react";
import { FarmbotPickerProps } from "./interfaces";
import { Color } from "../../ui";

const selectedCSS: React.CSSProperties = {
  position: "absolute",
  border: "2px solid white",
  boxShadow: "0 0 5px 2px rgba(0, 0, 0, 0.3)",
  zIndex: 2
};

const unselectedCSS: React.CSSProperties = {
  position: "absolute",
  borderWidth: "5px 0 5px 0",
  borderColor: Color.lightGray,
  borderStyle: "solid",
  background: "rgba(0, 0, 0, 0.3)",
  boxShadow: "0 0 15px 2px rgba(0, 0, 0, 0.3) inset"
};

export function getHueBoxes(
  hue: number[], inverted: boolean): React.CSSProperties[] {
  /**
   *  d0     d1     d2     d3  <- divider positions
   *  .--------------------.
   *  | box0 | box1 | box2 |
   *  '--------------------'
   *     w0     w1     w2     <- widths
   */
  function n(h: number) { return ((h * 2) / 360) * 100; } // normalize
  const d = [0, n(Math.min(...hue)), n(Math.max(...hue)), 100];
  const boxWidths = [d[1], d[2] - d[1], d[3] - d[2]];
  const selected = [inverted, !inverted, inverted];
  return boxWidths.map(function (w, i) {
    const [top, height, left, width] =
      [0, 100, d[i], w].map(x => `${Math.round(x)}%`);
    return {
      top, height, left, width, ...(selected[i] ? selectedCSS : unselectedCSS)
    };
  });
}

/** The sliders control the ranges. These gradients only preview them. */
export function FarmbotColorPicker({ h, s, v, invertHue }: FarmbotPickerProps) {
  // The camera uses 0–180 for hue. CSS uses 0–360 degrees.
  const hue = invertHue ? 0 : h[0] + h[1];
  const percent = (value: number) => `${value / 255 * 100}%`;
  return <div id="farmbot-color-picker">
    <div style={{ width: "100%", paddingBottom: "5rem" }} />
    <div id="hue" style={{
      position: "relative",
      width: "100%",
      paddingBottom: "4rem",
      backgroundImage: "linear-gradient(to right, #f00, #ff0 17%, " +
        "#0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00)",
    }}>
      {getHueBoxes(h, !!invertHue)
        .map((box, i) => <div key={i} style={box} />)}
    </div>
    <div style={{ width: "100%", paddingBottom: "1rem" }} />
    <div id="saturation" style={{
      position: "relative",
      width: "100%",
      paddingBottom: "12rem",
      overflow: "hidden",
      backgroundColor: `hsl(${hue}, 100%, 50%)`,
      backgroundImage: "linear-gradient(to top, #000, transparent), " +
        "linear-gradient(to right, #fff, transparent)",
    }}>
      <div style={{
        ...selectedCSS,
        left: percent(s[0]),
        width: percent(s[1] - s[0]),
        top: percent(255 - v[1]),
        height: percent(v[1] - v[0]),
      }} />
    </div>
  </div>;
}
