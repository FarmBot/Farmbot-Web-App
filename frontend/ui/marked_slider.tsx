import React from "react";
import { Classes, Slider, MultiSlider } from "@blueprintjs/core";
import { TaggedImage } from "farmbot";

export interface MarkedSliderProps<T> {
  min: number;
  max: number;
  labelStepSize: number;
  value: number;
  onChange?(value: number): void
  onRelease?(value: number): void
  labelRenderer(value: number): string;
  items?: T[];
  itemValue(image: T): number;
  itemLabelRenderer?(value: number): string;
  vertical?: boolean;
}

export function MarkedSlider<T = TaggedImage>(props: MarkedSliderProps<T>) {
  return <div className={`sliders ${props.vertical ? "vertical" : ""}`}>
    <SliderMarks {...props} />
    <Slider
      className={`input-slider ${props.vertical ? "vertical" : ""}`}
      vertical={props.vertical}
      min={props.min}
      max={props.max}
      labelStepSize={props.labelStepSize}
      value={props.value}
      onChange={props.onChange}
      onRelease={props.onRelease}
      labelRenderer={props.labelRenderer}
      showTrackFill={false} />
  </div>;
}

function SliderMarks<T>(props: MarkedSliderProps<T>) {
  if (props.vertical || props.itemLabelRenderer) {
    return <MultiSlider
      className={`data-slider ${props.vertical ? "vertical" : ""}`}
      vertical={props.vertical}
      min={props.min}
      max={props.max}
      labelRenderer={props.itemLabelRenderer || false}
      showTrackFill={false}>
      {props.items?.map((item, index) =>
        <MultiSlider.Handle key={index}
          className={"slider-image"}
          type={"start"}
          value={props.itemValue(item)} />)}
    </MultiSlider>;
  }
  // Unlabelled marks are decorative. Measuring each as a draggable handle
  // forces layout for every photo.
  const range = props.max - props.min || 1;
  // The first (oldest) tick is hidden. Composite coincident marks once.
  const counts = new Map<number, number>();
  const values = props.items?.map(props.itemValue) || [];
  values.sort((a, b) => a - b).slice(1).forEach(value =>
    counts.set(value, (counts.get(value) || 0) + 1));
  const tick = [Classes.SLIDER_HANDLE, Classes.START, "slider-image"].join(" ");
  return <div aria-hidden={true}
    className={`${Classes.SLIDER} ${Classes.SLIDER}-unlabeled data-slider ticks`}>
    {[...counts].map(([value, count]) => {
      // Match Blueprint’s midpoint for the 0.55rem tick in sliders.scss.
      const percent = (100 * (value - props.min) / range).toFixed(2);
      return <span key={value} className={tick}
        style={{
          left: `calc(${percent}% - 0.3rem)`,
          opacity: 1 - 0.75 ** count,
        }} />;
    })}
  </div>;
}
