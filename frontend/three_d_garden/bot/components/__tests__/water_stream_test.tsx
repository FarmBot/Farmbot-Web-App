import React from "react";
import { render, renderHook } from "@testing-library/react";
import * as threeFiber from "@react-three/fiber";
import { LineCurve3, RepeatWrapping, Texture, TextureLoader, Vector3 } from "three";
import {
  createRenderer, unmountRenderer,
} from "../../../../__test_support__/test_renderer";
import { Mesh } from "../../../components";
import {
  WaterFlowTextureProvider,
  WaterStream,
  WaterStreamProps,
  useWaterFlowTexture,
} from "../water_stream";

let frameCallback: (state: unknown, delta: number) => void;
let loadTextureSpy: jest.SpyInstance;
let useFrameSpy: jest.SpyInstance;

describe("<WaterStream />", () => {
  const fakeProps = (): WaterStreamProps => ({
    name: "mock-water-stream",
    args: [],
    waterFlow: true,
    waterTexture: new Texture(),
  });

  beforeEach(() => {
    useFrameSpy = jest.spyOn(threeFiber, "useFrame")
      .mockImplementation(() => undefined as never);
    loadTextureSpy = jest.spyOn(TextureLoader.prototype, "load")
      .mockImplementation(() => new Texture());
  });

  afterEach(() => {
    loadTextureSpy.mockRestore();
    useFrameSpy.mockRestore();
  });

  it("renders when water is flowing", () => {
    expect(() => render(<WaterStream {...fakeProps()} />)).not.toThrow();
    expect(loadTextureSpy).not.toHaveBeenCalled();
    expect(useFrameSpy).not.toHaveBeenCalled();
  });

  it("renders when water flow is disabled", () => {
    const props = { ...fakeProps(), waterFlow: false };
    expect(() => render(<WaterStream {...props} />)).not.toThrow();
    expect(loadTextureSpy).not.toHaveBeenCalled();
    expect(useFrameSpy).not.toHaveBeenCalled();
  });

  it("draws the flowing water inside the tube using the supplied path", () => {
    const path = new LineCurve3(new Vector3(), new Vector3(0, 0, 50));
    const wrapper = createRenderer(<WaterStream {...fakeProps()}
      args={[path, 8, 3, 6]} />);
    const mesh = wrapper.root.findByType(Mesh);
    expect(mesh.props.geometry.parameters).toMatchObject({
      path, tubularSegments: 8, radius: 3, radialSegments: 6,
    });
    expect(mesh.props.args).toBeUndefined();
    expect(mesh.props.visible).toEqual(true);
    unmountRenderer(wrapper);
  });
});

describe("useWaterFlowTexture", () => {
  beforeEach(() => {
    frameCallback = jest.fn() as
      (state: unknown, delta: number) => void;
    loadTextureSpy = jest.spyOn(TextureLoader.prototype, "load")
      .mockImplementation(() => new Texture());
    useFrameSpy = jest.spyOn(threeFiber, "useFrame").mockImplementation(
      (callback) => {
        frameCallback = callback as (state: unknown, delta: number) => void;
        return undefined as never;
      },
    );
  });

  afterEach(() => {
    loadTextureSpy.mockRestore();
    useFrameSpy.mockRestore();
  });

  it("returns undefined texture when static", () => {
    const { result } = renderHook(() => useWaterFlowTexture(false));
    expect(result.current).toBeUndefined();
    expect(loadTextureSpy).not.toHaveBeenCalled();
    expect(useFrameSpy).toHaveBeenCalled();
  });

  it("offsets texture when flowing", () => {
    const { result } = renderHook(() => useWaterFlowTexture(true));
    expect(result.current).toBeDefined();
    expect(loadTextureSpy).toHaveBeenCalledTimes(1);
    expect(result.current!.wrapS).toEqual(RepeatWrapping);
    expect(result.current!.wrapT).toEqual(RepeatWrapping);
    const initialOffset = result.current!.offset.x;
    const delta = 1;
    frameCallback({}, delta);
    expect(result.current!.offset.x).toBe(initialOffset - delta * 0.05);
  });

  it("restarts each dispense on one texture and frees it on unmount", () => {
    const { result, rerender, unmount } = renderHook(
      (flow: boolean) => useWaterFlowTexture(flow), { initialProps: false });
    rerender(true);
    const texture = result.current!;
    texture.image = document.createElement("img");
    const dispose = jest.spyOn(texture, "dispose");
    frameCallback({}, 1);
    rerender(false);
    expect(result.current).toBeUndefined();
    frameCallback({}, 1);
    expect(texture.offset.x).toEqual(-0.05);
    expect(dispose).not.toHaveBeenCalled();
    rerender(true);
    expect(result.current).toBe(texture);
    expect(texture.offset.x).toEqual(0);
    expect(loadTextureSpy).toHaveBeenCalledTimes(1);
    unmount();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("retries a missing image on the next dispense", () => {
    const { result, rerender } = renderHook(
      (flow: boolean) => useWaterFlowTexture(flow), { initialProps: true });
    const dispose = jest.spyOn(result.current!, "dispose");
    rerender(false);
    expect(dispose).toHaveBeenCalledTimes(1);
    rerender(true);
    expect(loadTextureSpy).toHaveBeenCalledTimes(2);
  });
});

describe("<WaterFlowTextureProvider />", () => {
  beforeEach(() => {
    loadTextureSpy = jest.spyOn(TextureLoader.prototype, "load")
      .mockImplementation(() => new Texture());
    useFrameSpy = jest.spyOn(threeFiber, "useFrame")
      .mockImplementation(() => undefined as never);
  });

  afterEach(() => {
    loadTextureSpy.mockRestore();
    useFrameSpy.mockRestore();
  });

  it("doesn't load a texture while water is off", () => {
    render(<WaterFlowTextureProvider waterFlow={false}>
      <div />
    </WaterFlowTextureProvider>);
    expect(loadTextureSpy).not.toHaveBeenCalled();
    expect(useFrameSpy).toHaveBeenCalledTimes(1);
  });

  it("loads one shared animated texture while water is on", () => {
    render(<WaterFlowTextureProvider waterFlow={true}>
      <div />
    </WaterFlowTextureProvider>);
    expect(loadTextureSpy).toHaveBeenCalledTimes(1);
    expect(useFrameSpy).toHaveBeenCalledTimes(1);
  });
});
