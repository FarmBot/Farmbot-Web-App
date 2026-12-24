import React from "react";
import { act, render } from "@testing-library/react";
import { useFrame } from "@react-three/fiber";
import {
  buildXAxisBeltPath, buildYAxisBeltPath, buildZAxisBeltPath,
  buildBeltGeometry, XAxisBelt, XAxisBeltPair, YAxisBelt, ZAxisBelt,
  xAxisBeltPairPropsEqual, xAxisBeltPropsEqual, yAxisBeltPropsEqual,
  zAxisBeltPropsEqual,
} from "../belts";
import { BufferAttribute, BufferGeometry, Vector3 } from "three";
import { BeltPath, InvalidBeltPathError } from "../belt_path";
import { MutableBeltGeometry } from "../components/mutable_routing_geometry";
import * as components from "../../components";

describe("belts", () => {
  it.each([0, 700, 1230])("builds routes at axis position %s", position => {
    expect(buildXAxisBeltPath("v1.9", 500, 2987, position)
      .getSegments()).not.toHaveLength(0);
    expect(buildYAxisBeltPath("v1.9", 1500, 1230, position)
      .getSegments()).not.toHaveLength(0);
    expect(buildZAxisBeltPath(1230, 500, position, -200)
      .getSegments()).not.toHaveLength(0);
  });

  it("preserves higher tessellation for larger pulley arcs", () => {
    const path = (radius: number) => new BeltPath()
      .start(-100, 0, 0)
      .pulley(0, 0, 0, radius, -1)
      .end(100, 0, 0);
    const smallPulley = buildBeltGeometry(path(2));
    const largePulley = buildBeltGeometry(path(20));

    expect(largePulley.getAttribute("position").count)
      .toBeGreaterThan(smallPulley.getAttribute("position").count);
    smallPulley.dispose();
    largePulley.dispose();
  });

  it("renders the Y-axis belt as one continuous extrusion", () => {
    const { container, rerender } = render(<YAxisBelt
      beamLength={1500}
      botSizeY={1230}
      x={0}
      y={700}
      position={[1, 2, 3]} />);

    expect(container.querySelector("group")?.getAttribute("name"))
      .toEqual("yBelt");
    expect(container.querySelector("group")?.getAttribute("position"))
      .toContain("1,2,3");
    expect(container.querySelectorAll("mesh[name^='yBeltSegment']"))
      .toHaveLength(1);
    expect(container).toContainHTML("yBeltSegment0");

    rerender(<YAxisBelt
      beamLength={1500}
      botSizeY={1230}
      x={0}
      y={701}
      position={[1, 2, 3]} />);
    expect(container.querySelectorAll("mesh[name^='yBeltSegment']"))
      .toHaveLength(1);
  });

  it.each(["x1Belt", "x2Belt"] as const)("renders %s", name => {
    const { container } = render(<XAxisBelt
      name={name}
      position={[4, 5, 6]}
      length={2987}
      x={300}
      columnLength={500} />);

    expect(container.querySelector("group")?.getAttribute("name"))
      .toEqual(name);
    expect(container.querySelectorAll(`mesh[name^='${name}Segment']`))
      .toHaveLength(1);
    expect(container).toContainHTML(`${name}Segment0`);
  });

  it("renders the static X pair and Z belt", () => {
    const { container } = render(<>
      <XAxisBeltPair
        positions={[[1, 2, 3], [4, 5, 6]]}
        length={2987}
        x={300}
        columnLength={500} />
      <ZAxisBelt
        botSizeY={1230}
        botSizeZ={500}
        negativeZ={false}
        position={[7, 8, 9]}
        x={0}
        y={700}
        z={-200} />
    </>);

    expect(container.querySelectorAll("mesh")).toHaveLength(3);
  });

  it("compares scalar values instead of position tuple identity", () => {
    const x = {
      name: "x1Belt" as const,
      position: [1, 2, 3] as [number, number, number],
      length: 100,
      x: 10,
      columnLength: 20,
    };
    expect(xAxisBeltPropsEqual(x, { ...x, position: [1, 2, 3] }))
      .toBeTruthy();
    expect(xAxisBeltPropsEqual(x, { ...x, x: 11 })).toBeFalsy();

    const y = {
      beamLength: 100,
      botSizeY: 200,
      x: 0,
      y: 10,
      position: [1, 2, 3] as [number, number, number],
    };
    expect(yAxisBeltPropsEqual(y, { ...y, position: [1, 2, 3] }))
      .toBeTruthy();
    expect(yAxisBeltPropsEqual(y, { ...y, position: [2, 2, 3] }))
      .toBeFalsy();

    const pair = {
      positions: [[1, 2, 3], [4, 5, 6]] as [
        [number, number, number],
        [number, number, number],
      ],
      length: 100,
      x: 10,
      columnLength: 20,
    };
    expect(xAxisBeltPairPropsEqual(pair, {
      ...pair,
      positions: [[1, 2, 3], [4, 5, 6]],
    })).toBeTruthy();
  });

  it.each([yAxisBeltPropsEqual, zAxisBeltPropsEqual])(
    "compares frame belt offsets independently of movement", compare => {
      const props = {
        beamLength: 1500,
        botSizeY: 1230,
        botSizeZ: 500,
        negativeZ: true,
        x: 100,
        y: 200,
        z: -100,
        position: [71, -100, 599] as [number, number, number],
        positionRef: { current: { x: 300, y: 200, z: -100 } },
      };
      expect(compare(props, { ...props })).toBeTruthy();
      expect(compare(props, {
        ...props, x: 200, position: [171, -100, 599],
      })).toBeTruthy();
      expect(compare(props, {
        ...props, position: [72, -100, 599],
      })).toBeFalsy();
      expect(compare(props, {
        ...props, position: [71, -99, 599],
      })).toBeFalsy();
      expect(compare(props, {
        ...props, position: [71, -100, 600],
      })).toBeFalsy();
    });

  it("compares static Z belt positions", () => {
    const props = {
      botSizeY: 1230,
      botSizeZ: 500,
      negativeZ: true,
      x: 100,
      y: 200,
      z: -100,
      position: [71, -100, 599] as [number, number, number],
    };
    expect(zAxisBeltPropsEqual(props, { ...props })).toBeTruthy();
    expect(zAxisBeltPropsEqual(props, {
      ...props, position: [72, -100, 599],
    })).toBeFalsy();
  });

  it.each([
    new InvalidBeltPathError("Invalid route"),
    new Error("Unexpected geometry failure"),
  ])("retries failed frame updates: %s", error => {
    const callbacks: Parameters<typeof useFrame>[0][] = [];
    (useFrame as jest.Mock).mockImplementation(
      (callback: Parameters<typeof useFrame>[0]) => {
        callbacks.push(callback);
      });
    const positionRef = { current: { x: 300, y: 0, z: 0 } };
    const { unmount } = render(<XAxisBelt
      name={"x1Belt"} position={[4, 5, 6]} positionRef={positionRef}
      length={2987} x={300} columnLength={500} />);
    const update = jest.spyOn(MutableBeltGeometry.prototype, "update")
      .mockImplementationOnce(() => { throw error; });
    const frame = () => act(() => callbacks.forEach(callback =>
      callback({} as never, 0)));
    try {
      positionRef.current = { x: 301, y: 0, z: 0 };
      if (error instanceof InvalidBeltPathError) {
        expect(frame).not.toThrow();
      } else {
        expect(frame).toThrow(error);
      }
      expect(update).toHaveBeenCalledTimes(1);
      expect(frame).not.toThrow();
      expect(update).toHaveBeenCalledTimes(2);
      frame();
      expect(update).toHaveBeenCalledTimes(2);
    } finally {
      unmount();
      update.mockRestore();
      (useFrame as jest.Mock).mockReset();
    }
  });

  it("releases geometry on replacement and unmount", () => {
    const disposeSpy = jest.spyOn(BufferGeometry.prototype, "dispose");
    const props = {
      name: "x1Belt" as const,
      position: [4, 5, 6] as [number, number, number],
      length: 2987,
      x: 300,
      columnLength: 500,
    };
    const { rerender, unmount } = render(<XAxisBelt {...props} />);
    rerender(<XAxisBelt {...props} x={301} />);
    expect(disposeSpy).toHaveBeenCalled();
    const replacementDisposals = disposeSpy.mock.calls.length;
    unmount();
    expect(disposeSpy).toHaveBeenCalledTimes(replacementDisposals + 1);
    disposeSpy.mockRestore();
  });

  it.each(["v1.8", "v1.9"])(
    "keeps %s belts aligned when movement precedes mounting", kitVersion => {
      const callbacks: Parameters<typeof useFrame>[0][] = [];
      (useFrame as jest.Mock).mockImplementation(
        (callback: Parameters<typeof useFrame>[0]) => {
          callbacks.push(callback);
        });
      const positionRef = { current: { x: 300, y: 700, z: -200 } };
      const { container, unmount } = render(<>
        <YAxisBelt beamLength={1500} botSizeY={1230}
          kitVersion={kitVersion} x={0} y={0}
          position={[-29, -100, 599]} positionRef={positionRef} />
        <ZAxisBelt botSizeY={1230} botSizeZ={500} negativeZ={true}
          x={0} y={0} z={0}
          position={[-29, -100, 599]} positionRef={positionRef} />
      </>);
      const groups = ["yBelt", "zBelt"].map(name => {
        const group = container.querySelector(`group[name='${name}']`);
        expect(group?.getAttribute("position")).toEqual("271,-100,599");
        const object = group as unknown as { position: Vector3 };
        object.position = new Vector3();
        return object;
      });
      positionRef.current = { x: 450, y: 800, z: -250 };
      act(() => callbacks.forEach(callback => callback({} as never, 0)));
      groups.forEach(group => {
        expect(group.position.toArray()).toEqual([421, -100, 599]);
      });
      unmount();
      (useFrame as jest.Mock).mockReset();
    });

  it("updates the moving belt and its outline in the render frame", () => {
    const frameCallbacks: Parameters<typeof useFrame>[0][] = [];
    (useFrame as jest.Mock).mockImplementation(
      (callback: Parameters<typeof useFrame>[0]) => {
        frameCallbacks.push(callback);
        return undefined;
      });
    const positionRef = {
      current: { x: -50, y: 0, z: 0 },
    };
    const meshSpy = jest.spyOn(components, "Mesh");
    const { container, unmount } = render(<XAxisBelt
      name={"x1Belt"}
      position={[4, 5, 6]}
      positionRef={positionRef}
      length={2987}
      x={300}
      columnLength={500} />);
    const { geometry } = meshSpy.mock.calls[0][0];
    if (!(geometry instanceof MutableBeltGeometry)) {
      throw new Error("Missing moving belt geometry");
    }
    const disposeSpy = jest.spyOn(geometry, "dispose");
    const disposeEdges = jest.spyOn(geometry.modelEdgeGeometry, "dispose");
    const position = geometry.modelEdgeGeometry.getAttribute("position");
    const version = (position as BufferAttribute).version;
    const group = container.querySelector("group") as unknown as {
      position: Vector3;
    };
    group.position = new Vector3();
    positionRef.current = { x: 301, y: 0, z: 0 };

    act(() => frameCallbacks.forEach(callback =>
      callback({} as never, 0)));

    expect(disposeSpy).not.toHaveBeenCalled();
    expect(disposeEdges).not.toHaveBeenCalled();
    expect(geometry.modelEdgeGeometry.getAttribute("position")).toBe(position);
    expect((position as BufferAttribute).version).toBeGreaterThan(version);
    for (const x of [-15, 401]) {
      positionRef.current = { x, y: 0, z: 0 };
      act(() => frameCallbacks.forEach(callback =>
        callback({} as never, 0)));
      expect(position.getX(0)).toBeCloseTo(0);
      expect(position.getX(7)).toBeCloseTo(x + 50);
    }
    unmount();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    expect(disposeEdges).toHaveBeenCalledTimes(1);
    meshSpy.mockRestore();
    disposeSpy.mockRestore();
    (useFrame as jest.Mock).mockReset();
  });
});
