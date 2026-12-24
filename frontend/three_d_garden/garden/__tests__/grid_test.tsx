import React from "react";
import type { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { render } from "@testing-library/react";
import {
  Grid, GridLines, gridLineOffsets, gridLinePositions, gridPropsEqual, GridProps,
} from "../grid";
import * as components from "../../components";
import { noControlRaycast } from "../../controls";
import { INITIAL, PRESETS } from "../../config";
import { clone } from "lodash";
import {
  actRenderer,
  createRenderer,
  unmountRenderer,
} from "../../../__test_support__/test_renderer";

describe("gridLineOffsets()", () => {
  it("calculates offsets", () => {
    expect(gridLineOffsets(50)).toEqual([0, 50]);
    expect(gridLineOffsets(200)).toEqual([0, 100, 200]);
    expect(gridLineOffsets(510)).toEqual([0, 100, 200, 300, 400, 500, 510]);
  });
});

describe("gridLinePositions()", () => {
  it("builds outer and inner positions", () => {
    const config = clone(INITIAL);
    config.botSizeX = 200;
    config.botSizeY = 100;
    const positions = gridLinePositions(config, () => 0);
    expect(positions.outerPositions.length).toEqual(2400);
    expect(positions.innerPositions.length).toEqual(600);
  });
});

describe("<GridLines />", () => {
  it("moves a non-interactive line without replacing its geometry", () => {
    const primitive = jest.spyOn(components, "Primitive");
    const positions = [0, 0, 0, 600, 0, 0];
    const line = (y: number, points = positions) => <GridLines
      name={"crosshair"}
      raycast={noControlRaycast}
      positions={points}
      position={[0, y, 6]}
      color={"white"}
      opacity={0.75}
      linewidth={1.5} />;
    const { rerender, unmount } = render(line(100));
    const first = primitive.mock.calls[0][0].object as LineSegments2;
    rerender(line(200));
    const moved = primitive.mock.calls[1][0];
    expect(moved.position).toEqual([0, 200, 6]);
    expect(moved.raycast).toBe(noControlRaycast);
    expect(moved.object).toBe(first);
    expect(first.geometry.dispose).not.toHaveBeenCalled();
    expect(first.material.dispose).not.toHaveBeenCalled();
    rerender(line(200, [0, 0, 0, 1200, 0, 0]));
    const resized = primitive.mock.calls[2][0].object as LineSegments2;
    expect(resized.material).toBe(first.material);
    expect(first.geometry.dispose).toHaveBeenCalledTimes(1);
    expect(first.material.dispose).not.toHaveBeenCalled();
    unmount();
    expect(resized.geometry.dispose).toHaveBeenCalledTimes(1);
    expect(first.material.dispose).toHaveBeenCalledTimes(1);
    primitive.mockRestore();
  });
});

describe("<Grid />", () => {
  const fakeProps = (): GridProps => ({
    config: clone(INITIAL),
    getZ: () => 0,
    activeFocus: "",
  });

  it("renders", () => {
    const p = fakeProps();
    p.config.grid = true;
    const { container } = render(<Grid {...p} />);
    expect(container).toContainHTML("grid");
  });

  it("skips hidden grid generation", () => {
    const p = fakeProps();
    p.config.grid = false;
    p.getZ = jest.fn(() => 0);
    const { container } = render(<Grid {...p} />);
    expect(container).not.toContainHTML("grid");
    expect(p.getZ).not.toHaveBeenCalled();
  });

  it("skips grid generation in Planter bed focus", () => {
    const p = fakeProps();
    p.config.grid = true;
    p.activeFocus = "Planter bed";
    p.getZ = jest.fn(() => 0);
    const { container } = render(<Grid {...p} />);
    expect(container).not.toContainHTML("grid");
    expect(p.getZ).not.toHaveBeenCalled();
  });

  it("compares grid-relevant config fields", () => {
    const p = fakeProps();
    p.config.grid = true;
    expect(gridPropsEqual(p, {
      ...p,
      config: { ...p.config, sun: p.config.sun + 1 },
    })).toBeTruthy();
    expect(gridPropsEqual(p, {
      ...p,
      config: { ...p.config, botSizeX: p.config.botSizeX + 1 },
    })).toBeFalsy();
    expect(gridPropsEqual(p, {
      ...p,
      activeFocus: "Planter bed",
    })).toBeFalsy();
  });

  it("refreshes focus material binding when grid dimensions change", () => {
    const p = fakeProps();
    p.config.grid = true;
    const wrapper = createRenderer(<Grid {...p} />);
    const findGridGroup = () => wrapper.root.findAll(node =>
      node.props.name == "garden-grid")[0];
    const genesisBindingKey = findGridGroup().props.materialBindingKey;
    p.config = { ...p.config, ...PRESETS["Genesis XL"] };
    actRenderer(() => {
      wrapper.update(<Grid {...p} />);
    });
    expect(findGridGroup().props.materialBindingKey)
      .not.toEqual(genesisBindingKey);
    unmountRenderer(wrapper);
  });
});
