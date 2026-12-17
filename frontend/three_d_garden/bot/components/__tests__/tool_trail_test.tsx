import React from "react";
import { render } from "@testing-library/react";
import { useFrame } from "@react-three/fiber";
import { Mesh, Object3D } from "three";
import { MeshLineGeometry, MeshLineMaterial } from "meshline";
import * as components from "../../../components";
import { ToolTrail } from "../tool_trail";

describe("<ToolTrail />", () => {
  it("advances a tapered path until its last movement ages out", () => {
    const target = { current: new Object3D() };
    target.current.position.set(5, 10, 15);
    const primitive = jest.spyOn(components, "Primitive");
    const { rerender, unmount } = render(<ToolTrail target={target}
      perspective={true} color={"red"} />);
    const mesh = primitive.mock.calls[0][0].object as
      Mesh<MeshLineGeometry, MeshLineMaterial>;
    primitive.mockRestore();
    const frame = (useFrame as jest.Mock).mock.calls[0][0];
    const { geometry, material } = mesh;
    const { position, width } = geometry.attributes;
    expect(mesh.visible).toBe(false);
    expect(position.count).toEqual(2000);
    expect(width.getX(0)).toEqual(0);
    expect(width.getX(1999)).toEqual(1);
    expect(material.lineWidth).toEqual(50);
    target.current.position.x = 20;
    frame();
    expect(mesh.visible).toBe(true);
    expect(position.getX(1997)).toEqual(5);
    expect(position.getX(1999)).toEqual(20);
    rerender(<ToolTrail target={target} perspective={false} color={"yellow"} />);
    expect(material.color.getHexString()).toEqual("ffff00");
    expect(material.lineWidth).toEqual(0.01);
    for (let i = 0; i < 999; i++) { frame(); }
    expect(mesh.visible).toBe(false);
    const advance = jest.spyOn(geometry, "advance");
    frame();
    expect(advance).not.toHaveBeenCalled();
    const freeGeometry = jest.spyOn(geometry, "dispose");
    const freeMaterial = jest.spyOn(material, "dispose");
    unmount();
    expect(freeGeometry).toHaveBeenCalled();
    expect(freeMaterial).toHaveBeenCalled();
  });
});
