import React from "react";
import { render } from "@testing-library/react";
import * as drei from "@react-three/drei";
import { Mesh, MeshBasicMaterial } from "three";
import * as threeFiber from "@react-three/fiber";
import { SharedLabelMaterial, Text, textPropsEqual, TextProps } from "../text";
import {
  createRenderer, unmountRenderer,
} from "../../../__test_support__/test_renderer";
import { noControlRaycast } from "../../controls";

describe("<Text />", () => {
  const fakeProps = (): TextProps => ({
    children: "text",
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    fontSize: 10,
    color: "black",
  });

  it("renders", () => {
    const { container } = render(<Text {...fakeProps()} />);
    expect(container).toContainHTML("text");
    const foreground = createRenderer(<Text
      {...fakeProps()}
      transparent={true}
      depthTest={false}
      depthWrite={false}
      raycast={noControlRaycast} />);
    const material = foreground.root.find(node =>
      node.type == "div" && node.props.color == "black");
    const text = foreground.root.find(node =>
      node.props.font && node.props.raycast == noControlRaycast);
    expect(material.props.transparent).toEqual(true);
    expect(material.props.depthTest).toEqual(false);
    expect(material.props.depthWrite).toEqual(false);
    expect(text.props.raycast).toBe(noControlRaycast);
    unmountRenderer(foreground);
  });

  it("prepares the text shader once when the layer is ready", () => {
    const state = (threeFiber.useThree as jest.Mock)();
    const three = jest.spyOn(threeFiber, "useThree")
      .mockImplementation(selector => selector
        ? selector(state as threeFiber.RootState)
        : state);
    const getUniforms = jest.fn();
    const dispose = jest.fn();
    state.gl.compile.mockImplementation((mesh: Mesh) => {
      mesh.geometry.addEventListener("dispose", dispose);
      state.gl.info.programs = [{ getUniforms }];
    });
    const label = (preload: boolean, children?: string) =>
      <SharedLabelMaterial preload={preload}>
        {children}
      </SharedLabelMaterial>;
    const { rerender } = render(label(false));
    expect(state.gl.compile).not.toHaveBeenCalled();
    rerender(label(true));
    const [mesh, camera, scene] = state.gl.compile.mock.calls[0];
    expect(mesh.material).toBeInstanceOf(MeshBasicMaterial);
    expect(mesh.geometry.attributes.position).toBeDefined();
    expect(mesh.geometry.attributes.normal).toBeDefined();
    expect(camera).toBe(state.camera);
    expect(scene).toBe(state.scene);
    rerender(label(true, "Spinach"));
    expect(state.gl.compile).toHaveBeenCalledTimes(1);
    expect(getUniforms).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(1);
    three.mockRestore();
  });

  it("keeps a white label material between hovers until its layer unmounts", () => {
    const text = jest.spyOn(drei, "Text3D");
    const current = () => text.mock.calls[text.mock.calls.length - 1][0].material;
    const label = (props: Partial<TextProps>) =>
      <SharedLabelMaterial>
        <Text {...fakeProps()} color={"white"} {...props} />
      </SharedLabelMaterial>;
    const { rerender, unmount } = render(label({ children: "Beet" }));
    const material = current() as MeshBasicMaterial;
    expect(material.color.getHexString()).toEqual("ffffff");
    const dispose = jest.fn();
    material.addEventListener("dispose", dispose);
    const other = render(label({ children: "Weed" }));
    expect(current()).toBeInstanceOf(MeshBasicMaterial);
    expect(current()).not.toBe(material);
    other.unmount();
    rerender(<SharedLabelMaterial>{undefined}</SharedLabelMaterial>);
    rerender(label({ children: "Carrot" }));
    expect(current()).toBe(material);
    [
      { color: "blue" }, { transparent: true }, { opacity: 0.4 },
      { depthTest: false }, { depthWrite: false },
    ].forEach(style => {
      rerender(label(style));
      expect(current()).toBeUndefined();
    });
    expect(dispose).not.toHaveBeenCalled();
    unmount();
    expect(dispose).toHaveBeenCalledTimes(1);
    text.mockRestore();
  });

  it("compares rendered text inputs", () => {
    const p = fakeProps();
    expect(textPropsEqual(p, {
      ...p,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
    })).toBeTruthy();
    expect(textPropsEqual(p, {
      ...p,
      children: "other",
    })).toBeFalsy();
    expect(textPropsEqual(p, {
      ...p,
      position: [0, 1, 0],
    })).toBeFalsy();
    expect(textPropsEqual(p, {
      ...p,
      rotation: [0, 0, 1],
    })).toBeFalsy();
    expect(textPropsEqual(p, {
      ...p,
      visible: false,
    })).toBeFalsy();
    expect(textPropsEqual(p, {
      ...p,
      depthTest: false,
    })).toBeFalsy();
    expect(textPropsEqual(p, {
      ...p,
      depthWrite: false,
    })).toBeFalsy();
    expect(textPropsEqual(p, {
      ...p,
      transparent: true,
    })).toBeFalsy();
    expect(textPropsEqual(p, {
      ...p,
      opacity: 0.5,
    })).toBeFalsy();
    expect(textPropsEqual(p, {
      ...p,
      raycast: noControlRaycast,
    })).toBeFalsy();
  });
});
