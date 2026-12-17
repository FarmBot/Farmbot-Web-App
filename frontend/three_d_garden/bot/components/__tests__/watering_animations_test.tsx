import React from "react";
import { act, render } from "@testing-library/react";
import { BufferAttribute, Texture, TextureLoader } from "three";
import * as components from "../../../components";
import { mergedTubeParts } from "../../../tube_silhouette";
import { WaterSprayGeometry } from "../water_spray_geometry";
import { WaterFlowTextureProvider } from "../water_stream";
import {
  WateringAnimations, wateringAnimationsPropsEqual,
  WateringAnimationsProps,
} from "../watering_animations";

describe("<WateringAnimations />", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  const fakeProps = (): WateringAnimationsProps => ({
    waterFlow: true,
    nozzlePosition: [10, 20, 200],
    nozzleToSoil: -200,
    nozzleRadius: 9,
  });

  it("reuses the mist and restarts the spray delay at each plant", () => {
    jest.useFakeTimers();
    // A hidden Three.js group keeps its children mounted.
    const group = jest.spyOn(components, "Group").mockImplementation(
      ({ visible, children }) => <div hidden={!visible}>{children}</div>);
    const p = fakeProps();
    const dry = <WateringAnimations {...p} waterFlow={false} />;
    const wet = (distance: number) =>
      <WateringAnimations {...p} nozzleToSoil={distance} />;
    const { container, rerender } = render(dry);
    const spray = () => container.querySelector("[name='water-spray']");
    const mist = () => container.querySelector("[name='water-mist']");
    const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
    const clouds = mist();
    expect(clouds).not.toBeVisible();
    expect(clouds?.childElementCount).toEqual(0);
    rerender(wet(-200));
    advance(50);
    expect(spray()).toBeVisible();
    expect(mist()).toBe(clouds);
    expect(clouds).toHaveAttribute("limit", "55");
    const spot = () => clouds?.querySelector("[name='water-spot-mist-cloud']");
    expect(spot()).toHaveAttribute("position", "0,0,-200");
    rerender(dry);
    expect(mist()).toBe(clouds);
    expect(clouds).not.toBeVisible();
    expect(clouds?.childElementCount).toEqual(0);
    expect(spray()).toBeFalsy();
    rerender(wet(-150));
    advance(20);
    rerender(dry);
    rerender(wet(-100));
    advance(49);
    expect(spray()).not.toBeVisible();
    advance(1);
    expect(spray()).toBeVisible();
    expect(mist()).toBe(clouds);
    expect(spot()).toHaveAttribute("position", "0,0,-100");
    expect(clouds?.querySelector("[name='waterfall-mist-cloud']")).toBeVisible();
    group.mockRestore();
  });

  it("shares one animated texture across water streams", () => {
    jest.useFakeTimers();
    const texture = new Texture<HTMLImageElement>();
    const loadTextureSpy = jest.spyOn(TextureLoader.prototype, "load")
      .mockReturnValue(texture);
    const material = jest.spyOn(components, "MeshPhongMaterial");
    const p = fakeProps();
    const { container } = render(<WaterFlowTextureProvider waterFlow={true}>
      <WateringAnimations {...p} />
    </WaterFlowTextureProvider>);
    act(() => { jest.advanceTimersByTime(60); });
    expect(container.querySelectorAll("[name='water-spray']")).toHaveLength(1);
    expect(loadTextureSpy).toHaveBeenCalledTimes(1);
    expect(material.mock.calls[0][0].map).toBe(texture);
    loadTextureSpy.mockRestore();
    material.mockRestore();
  });

  it("updates when the nozzle moves or the soil distance changes", () => {
    const previous = fakeProps();
    expect(wateringAnimationsPropsEqual(previous, fakeProps())).toBeTruthy();
    expect(wateringAnimationsPropsEqual(previous, {
      ...previous, nozzlePosition: [10, 20, 201],
    })).toBeFalsy();
    expect(wateringAnimationsPropsEqual(previous, {
      ...previous, nozzleToSoil: -201,
    })).toBeFalsy();
    expect(wateringAnimationsPropsEqual(previous, {
      ...previous, nozzleRadius: 12.5,
    })).toBeFalsy();
    expect(wateringAnimationsPropsEqual(previous, {
      ...previous, waterFlow: false,
    })).toBeFalsy();
  });
});

describe("WaterSprayGeometry", () => {
  it("batches all 16 curved jets and retains their silhouette sources", () => {
    const spray = new WaterSprayGeometry(9, -200);
    const parts = mergedTubeParts.get(spray);
    const jets = parts?.tubes;
    expect(parts?.solidVertexCount).toEqual(0);
    expect(jets).toHaveLength(16);
    expect(spray.getAttribute("position").count).toEqual(16 * 9 * 7);
    expect(spray.getIndex()?.count).toEqual(16 * 8 * 6 * 6);
    expect(jets?.[0].parameters.path.getPoint(0).toArray()).toEqual([0, 9, 0]);
    expect(jets?.[0].parameters.path.getPoint(1).toArray())
      .toEqual([0, 25, -200]);
    for (const attribute of ["position", "normal", "uv"]) {
      expect(spray.getAttribute(attribute).array.slice(0,
        jets?.[0].getAttribute(attribute).array.length))
        .toEqual(jets?.[0].getAttribute(attribute).array);
    }
    spray.dispose();
  });

  it("deforms the surface and outlines together in reusable buffers", () => {
    const spray = new WaterSprayGeometry(9, -200);
    const position = spray.getAttribute("position") as BufferAttribute;
    const normal = spray.getAttribute("normal") as BufferAttribute;
    const index = spray.getIndex();
    const jets = mergedTubeParts.get(spray)?.tubes;

    spray.update(9, -200);
    expect(position.version).toEqual(0);
    spray.update(12.5, -305);
    expect(spray.getAttribute("position")).toBe(position);
    expect(spray.getAttribute("normal")).toBe(normal);
    expect(spray.getIndex()).toBe(index);
    expect(position.version).toEqual(1);
    expect(normal.version).toEqual(1);
    expect(jets?.[0].parameters.path.getPoint(0).toArray())
      .toEqual([0, 12.5, 0]);
    expect(jets?.[0].parameters.path.getPoint(1).toArray())
      .toEqual([0, 25, -305]);
    const jetPositions = jets?.[0].getAttribute("position").array;
    expect(position.array.slice(0, jetPositions?.length)).toEqual(jetPositions);
    expect(spray.boundingSphere?.radius).toBeGreaterThan(150);
    spray.dispose();
  });
});
