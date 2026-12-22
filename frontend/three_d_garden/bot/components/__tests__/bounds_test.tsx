import React from "react";
import { fireEvent, render } from "@testing-library/react";
import { INITIAL, INITIAL_POSITION, PRESETS } from "../../../config";
import { clone } from "lodash";
import {
  areBoundsPropsEqual, Bounds, BoundsProps, getBoundsLinePoints,
  heightPlanePillLength,
} from "../bounds";
import {
  createRenderer, unmountRenderer,
} from "../../../../__test_support__/test_renderer";
import { ControlPillButton } from "../../../controls";
import { zero } from "../../../helpers";

describe("<Bounds />", () => {
  const fakeProps = (): BoundsProps => ({
    config: clone(INITIAL),
    configPosition: clone(INITIAL_POSITION),
  });

  it("skips disabled overlays", () => {
    const { container } = render(<Bounds {...fakeProps()} />);
    expect(container.innerHTML).toEqual("");
  });

  it.each(["beamLength", "columnLength", "zAxisLength"] as const)(
    "labels the selected %s measurement", field => {
      const p = fakeProps();
      p.config.distanceIndicator = field;
      p.config[field] = 1234;
      const { container } = render(<Bounds {...p} />);
      expect(container.textContent?.match(/1234mm/g)).toHaveLength(4);
      expect(container.querySelectorAll(".cone")).toHaveLength(2);
    });

  it("shows the Z dimension independently of the selected measurement", () => {
    const p = fakeProps();
    p.config.zDimension = true;
    const { container, rerender } = render(<Bounds {...p} />);
    expect(container.querySelectorAll(".cone")).toHaveLength(2);
    rerender(<Bounds {...p}
      config={{ ...p.config, distanceIndicator: "beamLength" }} />);
    expect(container.querySelectorAll(".cone")).toHaveLength(4);
    rerender(<Bounds {...p} />);
    expect(container.querySelectorAll(".cone")).toHaveLength(2);
  });

  it("renders bounds", () => {
    const p = fakeProps();
    p.config.bounds = true;
    p.onSelectObject = jest.fn();
    const { container } = render(<Bounds {...p} />);
    expect(container).toContainHTML("bounds");
    expect(container).toHaveTextContent("Safe height");
    expect(container).toHaveTextContent("Min soil");
    expect(container).toHaveTextContent("Max soil");
    expect(container).toContainHTML("safe-height-highlight");
    expect(container).toContainHTML("soil-height-highlight");
    const wrapper = createRenderer(<Bounds {...p} />);
    const pills = wrapper.root.findAllByType(ControlPillButton);
    pills.forEach(pill => {
      expect(pill.props.rotation)
        .toEqual([Math.PI / 2, Math.PI / 2, 0]);
      pill.props.onClick();
    });
    expect(pills.find(pill => pill.props.name == "safe-height-pill")
      ?.props.length).toEqual(heightPlanePillLength("Safe height", 24));
    expect(heightPlanePillLength("A much longer translation", 24))
      .toBeGreaterThan(heightPlanePillLength("Safe height", 24));
    expect(p.onSelectObject).toHaveBeenCalledTimes(3);
    unmountRenderer(wrapper);
  });

  it("omits top bounds edges when safe height is zero", () => {
    const config = fakeProps().config;
    const top = zero(config).z;
    const topSegments = (points: ReturnType<typeof getBoundsLinePoints>) =>
      points.reduce((count, point, index) => index % 2 == 0
        && point[2] == top
        && points[index + 1]?.[2] == top
        ? count + 1
        : count, 0);

    expect(topSegments(getBoundsLinePoints(config))).toEqual(0);
    config.safeHeight = -100;
    expect(topSegments(getBoundsLinePoints(config))).toEqual(4);
  });

  it("opens the safe height popup", () => {
    const p = fakeProps();
    p.config.bounds = true;
    p.onSelectObject = jest.fn();
    const { container } = render(<Bounds {...p} />);
    const pill = container.querySelector("[name='safe-height-pill']");
    if (!pill) { throw new Error("Safe height pill not found"); }
    fireEvent.pointerDown(pill);
    fireEvent.pointerUp(pill);
    fireEvent.click(pill);
    expect(p.onSelectObject).toHaveBeenCalledWith({
      kind: "safeHeight",
      id: 0,
    });
  });

  it("opens the soil height popup from both soil planes", () => {
    const p = fakeProps();
    p.config.bounds = true;
    p.onSelectObject = jest.fn();
    const { container } = render(<Bounds {...p} />);
    ["min-soil-pill", "max-soil-pill"].map(name => {
      const pill = container.querySelector(`[name='${name}']`);
      if (!pill) { throw new Error(`${name} not found`); }
      fireEvent.pointerDown(pill);
      fireEvent.pointerUp(pill);
      fireEvent.click(pill);
    });
    expect(p.onSelectObject).toHaveBeenCalledTimes(2);
    expect(p.onSelectObject).toHaveBeenNthCalledWith(
      1, { kind: "soilHeight", id: 1 });
    expect(p.onSelectObject).toHaveBeenNthCalledWith(
      2, { kind: "soilHeight", id: 0 });
  });

  it("skips unrelated enabled overlay config churn", () => {
    const p = fakeProps();
    p.config = {
      ...clone(PRESETS["Genesis XL"]),
      bounds: true,
      zDimension: true,
      distanceIndicator: "beamLength",
    };
    const { container, rerender } = render(<Bounds {...p} />);
    const initialHTML = container.innerHTML;

    rerender(<Bounds
      {...p}
      config={{
        ...p.config,
        grid: !p.config.grid,
        stats: !p.config.stats,
      }} />);

    expect(container.innerHTML).toEqual(initialHTML);
  });

  it("updates zDimension when position changes", () => {
    const p = fakeProps();
    p.config = {
      ...clone(PRESETS["Genesis XL"]),
      zDimension: true,
    };
    const { container, rerender } = render(<Bounds {...p} />);
    const initialLabel = container.querySelector(".text")?.textContent;

    rerender(<Bounds
      {...p}
      configPosition={{
        ...p.configPosition,
        z: p.configPosition.z + 100,
      }} />);

    expect(container.querySelector(".text")?.textContent)
      .not.toEqual(initialLabel);
  });

  it("updates distance indicator endpoints when position changes", () => {
    const p = fakeProps();
    p.config = {
      ...clone(PRESETS["Genesis XL"]),
      distanceIndicator: "beamLength",
    };
    const { container, rerender } = render(<Bounds {...p} />);
    const initialPosition = container
      .querySelector("group[position]")
      ?.getAttribute("position");

    rerender(<Bounds
      {...p}
      configPosition={{
        ...p.configPosition,
        x: p.configPosition.x + 100,
      }} />);

    expect(container.querySelector("group[position]")?.getAttribute("position"))
      .not.toEqual(initialPosition);
  });

  it("updates distance indicator endpoints when config changes", () => {
    const p = fakeProps();
    p.config = {
      ...clone(PRESETS["Genesis XL"]),
      distanceIndicator: "beamLength",
    };
    const { container, rerender } = render(<Bounds {...p} />);
    expect(container).toContainHTML("3000mm");

    rerender(<Bounds
      {...p}
      config={{
        ...p.config,
        beamLength: 2000,
      }} />);

    expect(container).toContainHTML("2000mm");
  });

  it("compares position using the active indicator dependencies", () => {
    const p = fakeProps();
    p.config.bounds = true;
    const move = (axis: keyof typeof p.configPosition) => ({
      ...p,
      configPosition: {
        ...p.configPosition,
        [axis]: p.configPosition[axis] + 1,
      },
    });
    expect(areBoundsPropsEqual(p, move("x"))).toBeTruthy();
    expect(areBoundsPropsEqual(p, {
      ...p,
      onSelectObject: jest.fn(),
    })).toBeFalsy();
    p.config.zDimension = true;
    expect(areBoundsPropsEqual(p, move("x"))).toBeTruthy();
    expect(areBoundsPropsEqual(p, move("z"))).toBeFalsy();
    p.config.distanceIndicator = "beamLength";
    expect(areBoundsPropsEqual(p, move("x"))).toBeFalsy();
    expect(areBoundsPropsEqual(p, move("y"))).toBeTruthy();
    p.config.distanceIndicator = "zAxisLength";
    expect(areBoundsPropsEqual(p, move("y"))).toBeFalsy();
  });
});
