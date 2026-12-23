import React from "react";
import { Xyz, LocationName, Dictionary, McuParams, McuParamName } from "farmbot";
import { fullLocationData, trim } from "../../util";
import { isNumber, ceil, range } from "lodash";
import { t } from "../../i18next_wrapper";
import { ValidLocationData } from "../../util/location";
import { BotLocationData } from "../../devices/interfaces";
import { XYZ } from "../../devices/constants";

const HEIGHT = 50;
const HISTORY_LENGTH_SECONDS = 120;
const MAX_SAMPLES = 200;
const BORDER_WIDTH = 15;
const BORDERS = BORDER_WIDTH * 2;
const MAX_X = HISTORY_LENGTH_SECONDS;
const DEFAULT_Y_MAX = 100;

const COLOR_LOOKUP: Dictionary<string> = {
  x: "red", y: "green", z: "blue"
};
const LINEWIDTH_LOOKUP: Dictionary<number> = {
  position: 0.5, scaled_encoders: 0.25, load: 0.5,
};

export enum MotorPositionHistory {
  array = "motorPositionHistoryArray",
}

type EveryLocationName = LocationName | "load" | "axis_states";

type Entry = {
  timestamp: number,
  locationData: ValidLocationData,
};

type Paths = Record<EveryLocationName, Record<Xyz, string>>;

// Reuse the parsed snapshot until storage is cleared or replaced.
let snapshot: { json: string, entries: Entry[] } | undefined;

const getArray = (): Entry[] => {
  const json = sessionStorage.getItem(MotorPositionHistory.array) || "[]";
  if (snapshot?.json !== json) {
    snapshot = { json, entries: JSON.parse(json) };
  }
  return snapshot.entries;
};

const findYLimit = (history: Entry[], keys: LocationName[]) => {
  let limit = DEFAULT_Y_MAX;
  for (const { locationData } of history) {
    for (const key of keys) {
      for (const axis of XYZ) {
        limit = Math.max(limit, Math.abs(locationData[key][axis] || 0) + 1);
      }
    }
  }
  return ceil(limit, -2);
};

export const updateMotorHistoryArray =
  (rawLocationData: BotLocationData): Entry[] => {
    const timestamp = Date.now();
    const history = getArray();
    const locationData = fullLocationData(rawLocationData);
    if (!isNumber(locationData.position.x) ||
      history[history.length - 1]?.timestamp === timestamp) { return history; }

    const cutoff = timestamp - HISTORY_LENGTH_SECONDS * 1000;
    const entries = history.slice(1 - MAX_SAMPLES)
      .filter(entry => entry.timestamp >= cutoff);
    entries.push({ timestamp, locationData });
    const json = JSON.stringify(entries);
    sessionStorage.setItem(MotorPositionHistory.array, json);
    snapshot = { json, entries };
    return entries;
  };

const newPaths = (): Paths => ({
  position: { x: "", y: "", z: "" },
  scaled_encoders: { x: "", y: "", z: "" },
  raw_encoders: { x: "", y: "", z: "" },
  load: { x: "", y: "", z: "" },
  axis_states: { x: "", y: "", z: "" },
});

const getValue = (key: EveryLocationName, axis: Xyz, entry: Entry) => {
  const status = entry.locationData[
    "axis_states" as LocationName][axis] as string | undefined;
  const value = entry.locationData[key][axis];
  if (key == "load" && status == "idle") { return 0; }
  return value;
};

// The axis labels and every trace share one history snapshot and scale.
const getPlotData = (history: Entry[], props: PlotContentProps) => {
  const last = history[history.length - 1];
  const keys = getKeys(props);
  const maxY = props.load ? 100 : findYLimit(history, keys);
  const plotY = (y: number) => -y / maxY * HEIGHT / (props.load ? 1 : 2);
  const paths = newPaths();
  if (last) {
    for (const key of keys) {
      for (const axis of XYZ) {
        const lastPos = getValue(key, axis, last);
        if (!isNumber(lastPos) || !isFinite(lastPos)) { continue; }
        const yStart = -lastPos / maxY * HEIGHT / 2;
        let path = `M ${MAX_X},${yStart} `;
        for (let i = history.length - 1; i >= 0; i--) {
          const entry = history[i];
          const pos = getValue(key, axis, entry);
          if (!isNumber(pos)) { continue; }
          const x = MAX_X - (last.timestamp - entry.timestamp) / 1000;
          path += `L ${x},${plotY(pos)} `;
        }
        paths[key][axis] = path;
      }
    }
  }
  return { paths, keys, maxY, plotY };
};

type PlotData = ReturnType<typeof getPlotData>;

const TitleLegend = (props: PlotContentProps) => {
  const { load } = props;
  const titleY = load ? -(HEIGHT + BORDER_WIDTH / 2) : -(HEIGHT + BORDER_WIDTH) / 2;
  const legendX = HISTORY_LENGTH_SECONDS / 4;
  return <g id="title_with_legend">
    <text fill={COLOR_LOOKUP.x} fontWeight={"bold"}
      x={legendX - 10} y={titleY}>{"X"}</text>
    <text fill={COLOR_LOOKUP.y} fontWeight={"bold"}
      x={legendX} y={titleY}>{"Y"}</text>
    <text fill={COLOR_LOOKUP.z} fontWeight={"bold"}
      x={legendX + 10} y={titleY}>{"Z"}</text>
    <text fontWeight={"bold"}
      x={HISTORY_LENGTH_SECONDS / 2} y={titleY}>
      {load ? t("Load (%)") : t("Position (mm)")}
    </text>
  </g>;
};

const YAxisLabels = (props: PlotContentProps & { plot: PlotData }) => {
  const { load } = props;
  const { maxY, plotY } = props.plot;
  const positions = load
    ? [maxY, maxY / 4, maxY / 2, maxY * 3 / 4, 0]
    : [maxY, maxY / 2, 0, -maxY / 2, -maxY];
  return <g id="y_axis_labels">
    {positions.map(yPosition => {
      const y = plotY(yPosition);
      return <g key={"y_axis_label_" + yPosition}>
        <text x={MAX_X + BORDER_WIDTH / 2} y={y}>
          {yPosition}
        </text>
        <line x1={0} y1={y} x2={MAX_X} y2={y} strokeWidth={0.1} stroke={"grey"} />
        <text x={-BORDER_WIDTH / 2} y={y}>
          {yPosition}
        </text>
      </g>;
    })}
  </g>;
};

const XAxisLabels = (props: PlotContentProps) => {
  const y = props.load ? BORDER_WIDTH / 3 : HEIGHT / 2 + BORDER_WIDTH / 3;
  return <g id="x_axis_labels">
    <text x={HISTORY_LENGTH_SECONDS / 2} y={y + 5}
      fontStyle={"italic"}>
      {t("seconds ago")}
    </text>
    {range(0, HISTORY_LENGTH_SECONDS + 1, 20).map(secondsAgo =>
      <text key={"x_axis_label_" + secondsAgo}
        x={MAX_X - secondsAgo} y={y}>
        {secondsAgo}
      </text>)}
  </g>;
};

const PlotBackground = (props: PlotContentProps) =>
  <g id="plot_background">
    <rect fill="none" x={0} y={props.load ? -HEIGHT : -HEIGHT / 2}
      width={"100%"} height={"100%"} />
    <line x1={0} y1={0} x2={MAX_X} y2={0} strokeWidth={0.25} stroke={"grey"} />
  </g>;

interface PlotContentProps {
  load?: boolean;
  encoders?: boolean;
}

const getKeys = (props: PlotContentProps) => {
  const positionKeys: LocationName[] = props.encoders
    ? ["position", "scaled_encoders"]
    : ["position"];
  const keys: LocationName[] = props.load ? ["load" as LocationName] : positionKeys;
  return keys;
};

export interface MotorPositionPlotProps extends PlotContentProps {
  firmwareSettings?: McuParams;
}

const PlotLines = (props: MotorPositionPlotProps & { plot: PlotData }) => {
  const { load } = props;
  const { keys, paths, plotY } = props.plot;
  return <g id="plot_lines">
    {keys.map((key: LocationName) =>
      XYZ.map((axis: Xyz) => {
        const color = COLOR_LOOKUP[axis];
        const settingNameLookup: Record<Xyz, McuParamName> = {
          x: "encoder_missed_steps_max_x",
          y: "encoder_missed_steps_max_y",
          z: "encoder_missed_steps_max_z",
        };
        const maxSetting = props.firmwareSettings?.[settingNameLookup[axis]];
        return <g key={key + axis} id={`${axis}-axis`}>
          {load && maxSetting &&
            <line x1={0} y1={plotY(maxSetting)} x2={MAX_X} y2={plotY(maxSetting)}
              strokeDasharray={1} strokeWidth={0.25} stroke={color} />}
          <path fill={"none"}
            stroke={color} strokeWidth={LINEWIDTH_LOOKUP[key]}
            strokeLinecap={"round"} strokeLinejoin={"round"}
            d={paths[key][axis]} />
        </g>;
      }))}
  </g>;
};

export const MotorPositionPlot = (props: MotorPositionPlotProps) =>
  <Plot {...props} history={getArray()} />;

const Plot = React.memo((props: MotorPositionPlotProps & { history: Entry[] }) => {
  const svgYMin = props.load ? -HEIGHT : -HEIGHT / 2;
  const yMin = svgYMin - BORDER_WIDTH;
  const height = HEIGHT + BORDERS;
  const { load, encoders } = props;
  const plotContentProps = { load, encoders };
  const plot = getPlotData(props.history, props);
  return <svg
    className="motor-position-plot-border"
    viewBox={trim(`${-BORDER_WIDTH} ${yMin}
      ${HISTORY_LENGTH_SECONDS + BORDERS} ${height}`)}>
    <TitleLegend {...plotContentProps} />
    <YAxisLabels load={load} plot={plot} />
    <XAxisLabels {...plotContentProps} />
    <svg
      className="motor-position-plot"
      width={HISTORY_LENGTH_SECONDS}
      height={HEIGHT}
      x={0}
      y={svgYMin}
      viewBox={`0 ${svgYMin} ${HISTORY_LENGTH_SECONDS} ${HEIGHT}`}>
      <PlotBackground {...plotContentProps} />
      <PlotLines {...props} plot={plot} />
    </svg>
  </svg>;
});
