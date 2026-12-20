import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import * as fiber from "@react-three/fiber";
import { OrthographicCamera, Scene, Vector3 } from "three";
import * as graphics from "../tool_graphics";
import { ToolPreviewPanel, ToolPreviewView } from "../tool_preview_panel";

describe("<ToolPreviewPanel />", () => {
  let canvas: jest.SpiedFunction<typeof fiber.Canvas>;
  let frame: jest.SpiedFunction<typeof fiber.useFrame>;
  let scene: jest.SpiedFunction<typeof graphics.ToolGraphicScene>;
  const invalidate = jest.fn();
  const disconnect = jest.fn();
  const resizeCallbacks = new Map<Element, ResizeObserverCallback>();

  beforeEach(() => {
    invalidate.mockClear();
    disconnect.mockClear();
    resizeCallbacks.clear();
    canvas = jest.spyOn(fiber, "Canvas").mockImplementation(({ children }) =>
      <div>{children}</div>);
    frame = jest.spyOn(fiber, "useFrame").mockImplementation(jest.fn());
    scene = jest.spyOn(graphics, "ToolGraphicScene").mockImplementation(() =>
      <div />);
    jest.spyOn(globalThis, "ResizeObserver").mockImplementation(callback => ({
      disconnect,
      unobserve: jest.fn(),
      observe: target => {
        resizeCallbacks.set(target, callback);
        Object.defineProperties(target, {
          clientWidth: { configurable: true, value: 50 },
          clientHeight: { configurable: true, value: 60 },
        });
        callback([], {} as ResizeObserver);
      },
    }));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("clips the viewports and attaches orbit controls to the preview", () => {
    const { container, unmount } = render(<ToolPreviewPanel hasTools={true}>
      <ToolPreviewView mounted={true} toolType={"seeder"} />
      <ToolPreviewView toolType={"watering_nozzle"} />
    </ToolPreviewPanel>);
    const [mounted, offscreen] = container.querySelectorAll(".tool-graphic-3d");
    jest.spyOn(mounted, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(20, 90, 50, 60));
    jest.spyOn(offscreen, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(20, 340, 50, 60));
    const gl = {
      domElement: { getBoundingClientRect: () => new DOMRect(10, 100, 180, 200) },
      info: { render: { frame: 0 } },
      compile: jest.fn(),
      autoClear: true,
      clear: jest.fn(),
      setClearAlpha: jest.fn(),
      setViewport: jest.fn(),
      setScissor: jest.fn(),
      setScissorTest: jest.fn(),
      render: jest.fn(),
    };
    const state = { gl, invalidate } as unknown as fiber.RootState;
    const canvasProps = canvas.mock.calls[canvas.mock.calls.length - 1][0];
    expect(canvasProps.style?.pointerEvents).toEqual("none");
    canvasProps.onCreated?.(state);
    expect(gl.autoClear).toBe(false);

    fireEvent.scroll(container.querySelector(".tools-panel-content") as Element);
    expect(invalidate).toHaveBeenCalledTimes(1);
    const clear = frame.mock.calls.find(([, priority]) => priority == 1);
    clear?.[0](state, 0);
    const views = frame.mock.calls.filter(([, priority]) => priority == 2);
    for (const [callback] of views.slice(-2)) {
      callback(state, 0);
    }
    expect(gl.compile).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledTimes(2);
    expect(gl.render).not.toHaveBeenCalled();
    for (const [callback] of views.slice(-2)) {
      callback(state, 0);
    }
    expect(gl.setClearAlpha).toHaveBeenCalledWith(0);
    expect(gl.setClearAlpha.mock.invocationCallOrder[0])
      .toBeLessThan(gl.clear.mock.invocationCallOrder[0]);
    expect(gl.clear).toHaveBeenCalledTimes(1);
    expect(gl.setViewport).toHaveBeenCalledWith(10, 150, 50, 60);
    expect(gl.setScissor).toHaveBeenCalledWith(10, 150, 50, 50);
    expect(gl.render).toHaveBeenCalledTimes(1);
    expect(gl.render).toHaveBeenCalledWith(
      expect.any(Scene), expect.any(OrthographicCamera));
    const camera = gl.render.mock.calls[0][1] as OrthographicCamera;
    gl.info.render.frame++;
    jest.spyOn(offscreen, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(20, 160, 50, 60));
    views[views.length - 1][0](state, 0);
    expect(gl.render).toHaveBeenCalledTimes(2);
    expect(camera.position.toArray()).toEqual([200, 0, -35]);
    expect(camera.getWorldDirection(new Vector3())
      .distanceTo(new Vector3(-1, 0, 0))).toBeCloseTo(0);
    expect(scene.mock.calls).toContainEqual([expect.objectContaining({
      toolType: "seeder", orbitTarget: mounted,
      viewportSize: { width: 50, height: 60 },
    }), undefined]);
    unmount();
    expect(disconnect).toHaveBeenCalledTimes(2);
  });

  it("redraws moved slots without reframing their models", () => {
    const panel = (mounted: boolean) =>
      <ToolPreviewPanel hasTools={true}>
        {mounted && <button>Tool action</button>}
        <ToolPreviewView toolType={"seeder"} />
      </ToolPreviewPanel>;
    const { rerender } = render(panel(false));
    const canvasProps = canvas.mock.calls[canvas.mock.calls.length - 1][0];
    canvasProps.onCreated?.({ gl: {}, invalidate } as unknown as fiber.RootState);
    scene.mockClear();
    rerender(panel(true));
    expect(invalidate).toHaveBeenCalled();
    expect(scene).not.toHaveBeenCalled();
  });

  it("updates only the preview whose tool changes", () => {
    const panel = (toolType: "soil_sensor" | "watering_nozzle") =>
      <ToolPreviewPanel hasTools={true}>
        <ToolPreviewView toolType={toolType} />
        <ToolPreviewView toolType={"seeder"} />
      </ToolPreviewPanel>;
    const { rerender } = render(panel("soil_sensor"));
    scene.mockClear();
    rerender(panel("watering_nozzle"));
    expect(scene).toHaveBeenCalledTimes(1);
    expect(scene).toHaveBeenCalledWith(expect.objectContaining({
      toolType: "watering_nozzle",
    }), undefined);
  });

  it("updates scene framing when the preview changes size", () => {
    const { container } = render(<ToolPreviewPanel hasTools={true}>
      <ToolPreviewView toolType={"seeder"} />
    </ToolPreviewPanel>);
    const target = container.querySelector(".tool-graphic-3d");
    if (!target) { throw new Error("Missing tool preview target"); }
    const resize = resizeCallbacks.get(target);
    if (!resize) { throw new Error("Missing tool preview resize callback"); }
    const notifyResize = () => act(() => resize([], {} as ResizeObserver));
    scene.mockClear();
    notifyResize();
    expect(scene).not.toHaveBeenCalled();
    Object.defineProperties(target, {
      clientWidth: { value: 80 },
      clientHeight: { value: 90 },
    });
    notifyResize();
    expect(scene).toHaveBeenLastCalledWith(expect.objectContaining({
      orbitTarget: target,
      viewportSize: { width: 80, height: 90 },
    }), undefined);
  });

  it("releases the single WebGL probe used by all views", () => {
    const loseContext = jest.fn();
    const getExtension = jest.fn(() => ({ loseContext }));
    const getContext = jest.spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockImplementation((() => ({ getExtension })) as never);
    const { rerender } = render(<ToolPreviewPanel hasTools={true}>
      <ToolPreviewView toolType={"seeder"} />
      <ToolPreviewView toolType={"watering_nozzle"} />
    </ToolPreviewPanel>);
    rerender(<ToolPreviewPanel hasTools={true}>
      <ToolPreviewView toolType={"seeder"} />
    </ToolPreviewPanel>);
    expect(getContext).toHaveBeenCalledTimes(1);
    expect(getContext).toHaveBeenCalledWith("webgl2");
    expect(getExtension).toHaveBeenCalledWith("WEBGL_lose_context");
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it("keeps tool controls available when WebGL is unavailable", () => {
    jest.spyOn(graphics, "toolPreviewAvailable").mockReturnValue(false);
    render(<ToolPreviewPanel hasTools={true}>
      <ToolPreviewView toolType={"seeder"} />
      <button>Tool settings</button>
    </ToolPreviewPanel>);
    expect(screen.getByRole("button", { name: "Tool settings" })).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent("3D graphics unavailable");
    expect(canvas).not.toHaveBeenCalled();
  });
});
