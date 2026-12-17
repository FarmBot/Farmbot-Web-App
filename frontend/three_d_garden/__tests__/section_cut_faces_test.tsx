import React from "react";
import { render } from "@testing-library/react";
import * as drei from "@react-three/drei";
import { clone } from "lodash";
import {
  Box3, BufferGeometry, InterleavedBufferAttribute, Plane, Vector3,
} from "three";
import { LineGeometry, LineSegmentsGeometry } from "three-stdlib";
import { INITIAL, INITIAL_POSITION } from "../config";
import {
  getSectionCutGeometries, getSectionNearPosition,
  getSectionObjectCutGeometries, getSectionSoilCutLinePoints,
  getSectionBoundsCutLines, SectionCutFaces,
} from "../section_cut_faces";
import { getSectionClippingPlanes, SECTION_CLIPPING_EXEMPT } from "../section";
import {
  createRenderer, unmountRenderer,
} from "../../__test_support__/test_renderer";
import { getColorFromBrightness, zZero } from "../helpers";
import { ASSETS } from "../constants";
import { useLoader } from "@react-three/fiber";

describe("section cut faces", () => {
  const config = () => {
    const result = clone(INITIAL);
    result.bedLengthOuter = 1000;
    result.bedWidthOuter = 600;
    result.botSizeX = 1000;
    result.botSizeY = 600;
    result.bedWallThickness = 40;
    result.bedHeight = 300;
    result.bedZOffset = 25;
    result.bedXOffset = 0;
    result.bedYOffset = 0;
    result.mirrorX = false;
    result.mirrorY = false;
    return result;
  };

  it("finds the near-plane position", () => {
    expect(getSectionNearPosition(
      new Plane(new Vector3(-1, 0, 0), 125), "x",
    )).toEqual(125);
    expect(getSectionNearPosition(
      new Plane(new Vector3(0, 0, 1), 5), "x",
    )).toEqual(0);
  });

  it("builds bounds and configured height intersections", () => {
    const c = config();
    c.bounds = true;
    c.safeHeight = -50;
    c.minSoilZ = -120;
    c.maxSoilZ = -80;
    const plane = getSectionClippingPlanes(c, "x", 500, 200)[0];
    const lines = getSectionBoundsCutLines(c, "x", plane);
    expect(lines.map(line => line.name)).toEqual([
      "bounds", "safe-height", "min-soil", "max-soil",
    ]);
    expect(lines.find(line => line.name == "safe-height")?.points[0][2])
      .toEqual(zZero(c) - 50);
    const zeroSafeBounds = getSectionBoundsCutLines(
      { ...c, safeHeight: 0 }, "x", plane,
    ).find(line => line.name == "bounds");
    expect(zeroSafeBounds?.segments).toEqual(true);
    expect(zeroSafeBounds?.points.filter((point, index, points) =>
      index % 2 == 0
      && point[2] == zZero(c)
      && points[index + 1]?.[2] == zZero(c))).toHaveLength(0);
    expect(getSectionBoundsCutLines(
      { ...c, bounds: false }, "x", plane,
    )).toEqual([]);
  });

  it("builds terrain and frame cross-sections", () => {
    const c = config();
    const nearPlane = getSectionClippingPlanes(c, "x", 500, 200)[0];
    const geometries = getSectionCutGeometries({
      config: c,
      axis: "x",
      nearPlane,
      getZ: () => -100,
    });

    expect(geometries.bed).toHaveLength(2);
    expect(geometries.bed[0].getAttribute("uv").count)
      .toEqual(geometries.bed[0].getAttribute("position").count);
    geometries.bed.forEach(geometry => geometry.computeBoundingBox());
    expect(geometries.bed[0].boundingBox?.min.toArray())
      .toEqual([-100, -300, -300]);
    expect(geometries.bed[0].boundingBox?.max.toArray())
      .toEqual([-100, -260, 0]);
    expect(geometries.bed[1].boundingBox?.min.toArray())
      .toEqual([-100, 260, -300]);
    expect(geometries.bed[1].boundingBox?.max.toArray())
      .toEqual([-100, 300, 0]);

    const soil = geometries.soil as BufferGeometry;
    soil.computeBoundingBox();
    const soilBounds = soil.boundingBox as Box3;
    expect(soilBounds.min.toArray())
      .toEqual([-100, -260, -300]);
    expect(soilBounds.max.toArray())
      .toEqual([-100, 260, zZero(c) - 100]);
    expect(geometries.soilLine[0]).toEqual([
      -100, -260, zZero(c) - 100,
    ]);
    expect(geometries.soilLine[geometries.soilLine.length - 1]).toEqual([
      -100, 260, zZero(c) - 100,
    ]);
  });

  it("fills an end board and omits objects outside their extents", () => {
    const c = config();
    const endBoard = getSectionCutGeometries({
      config: c,
      axis: "x",
      nearPlane: new Plane(new Vector3(1, 0, 0), 490),
      getZ: () => -100,
    });
    expect(endBoard.bed).toHaveLength(1);
    endBoard.bed[0].computeBoundingBox();
    expect(endBoard.bed[0].boundingBox?.min.y).toEqual(-300);
    expect(endBoard.bed[0].boundingBox?.max.y).toEqual(300);

    const outside = getSectionCutGeometries({
      config: c,
      axis: "x",
      nearPlane: new Plane(new Vector3(1, 0, 0), -40000),
      getZ: () => -100,
    });
    expect(outside).toEqual({
      soil: undefined,
      soilLine: [],
      bed: [],
    });
  });

  it("samples the interpolated soil height along a clipping plane", () => {
    const c = config();
    const points = getSectionSoilCutLinePoints({
      config: c,
      axis: "y",
      nearPlane: getSectionClippingPlanes(c, "y", 300, 200)[0],
      getZ: (x, y) => x / 10 + y / 20,
    });
    expect(points.length).toBeGreaterThan(2);
    points.forEach(point => {
      const x = point[0] + c.bedLengthOuter / 2;
      const y = point[1] + c.bedWidthOuter / 2;
      expect(point[2]).toBeCloseTo(zZero(c) + x / 10 + y / 20);
    });
  });

  it("builds cable carrier and raised-bed support intersections", () => {
    const c = config();
    const position = { ...INITIAL_POSITION, x: 300, y: 700 };
    const xSections = getSectionObjectCutGeometries(
      c,
      position,
      "x",
      new Plane(new Vector3(1, 0, 0), 250),
    );
    expect(xSections.bedCableCarrierSupports).toHaveLength(1);
    expect(xSections.cableCarriers).toHaveLength(3);
    [
      ...xSections.bedCableCarrierSupports,
      ...xSections.cableCarriers,
    ].forEach(geometry => {
      geometry.computeBoundingBox();
      expect(geometry.boundingBox?.min.x).toBeCloseTo(-250);
      expect(geometry.boundingBox?.max.x).toBeCloseTo(-250);
    });

    const xCarrierDepthSection = getSectionObjectCutGeometries(
      c,
      position,
      "y",
      new Plane(new Vector3(0, 1, 0), 325),
    );
    expect(xCarrierDepthSection.bedCableCarrierSupports).toHaveLength(2);
    expect(xCarrierDepthSection.cableCarriers).toHaveLength(1);

    const yCarrierLengthSection = getSectionObjectCutGeometries(
      c,
      position,
      "y",
      new Plane(new Vector3(0, 1, 0), 0),
    );
    expect(yCarrierLengthSection.bedCableCarrierSupports).toHaveLength(0);
    expect(yCarrierLengthSection.cableCarriers).toHaveLength(1);
  });

  it("omits cable carrier intersections when the layer is hidden", () => {
    const c = config();
    c.cableCarriers = false;
    expect(getSectionObjectCutGeometries(
      c,
      INITIAL_POSITION,
      "x",
      new Plane(new Vector3(1, 0, 0), 270),
    )).toEqual({
      bedCableCarrierSupports: [],
      cableCarriers: [],
    });
  });

  it("only renders bed support intersections when the bot is hidden", () => {
    const c = config();
    c.bot = false;
    const geometries = getSectionObjectCutGeometries(
      c,
      INITIAL_POSITION,
      "x",
      new Plane(new Vector3(1, 0, 0), 260),
    );
    expect(geometries.bedCableCarrierSupports).toHaveLength(1);
    expect(geometries.cableCarriers).toHaveLength(0);
  });

  it("renders textured cut faces exempt from clipping", () => {
    const c = config();
    c.bounds = true;
    const planes = getSectionClippingPlanes(c, "x", 340, 200);
    const wrapper = createRenderer(<SectionCutFaces
      config={c}
      configPosition={INITIAL_POSITION}
      axis={"x"}
      nearPlane={planes[0]}
      farPlane={planes[1]}
      clipAll={true}
      opacity={0.4}
      getZ={() => -100} />);
    const group = wrapper.root.findByProps({ name: "section-cut-faces" });
    expect(group.props.userData[SECTION_CLIPPING_EXEMPT]).toEqual(true);
    const bedFaces = wrapper.root.findAll(node =>
      `${node.type}` == "mesh"
      && node.props.name == "section-bed-cut-face");
    expect(bedFaces).toHaveLength(2);
    bedFaces.map(face =>
      expect(face.props.receiveShadow).toEqual(true));
    const cableCarrierFaces = wrapper.root.findAll(node =>
      `${node.type}` == "mesh"
      && node.props.name == "section-cable-carrier-cut-face");
    expect(cableCarrierFaces).toHaveLength(2);
    const supportFaces = wrapper.root.findAll(node =>
      `${node.type}` == "mesh"
      && node.props.name == "section-bed-cc-support-cut-face");
    expect(supportFaces).toHaveLength(1);
    const soilFace = wrapper.root.find(node =>
      `${node.type}` == "mesh"
      && node.props.name == "section-soil-cut-face");
    expect(soilFace.props.receiveShadow).toEqual(true);
    const soilMaterial = wrapper.root.findAll(node =>
      node.props.color == getColorFromBrightness(c.soilBrightness))[0];
    expect(soilMaterial.props.map).toBeDefined();
    const bedMaterial = wrapper.root.findAll(node =>
      node.props.color == getColorFromBrightness(c.bedBrightness))[0];
    expect(bedMaterial.props.map).toBeDefined();
    const loadedTextures = (useLoader as unknown as jest.Mock).mock.calls
      .map(([, url]) => url);
    expect(loadedTextures).toContain(ASSETS.textures.wood);
    expect(loadedTextures).toContain(ASSETS.textures.soil + "?=soilT");
    ["section-soil-near-cut-line", "section-soil-far-cut-line"]
      .forEach(name => {
        const line = wrapper.root.findByProps({ name });
        expect(line.props.opacity).toEqual(0.4);
        expect(line.props.transparent).toEqual(true);
        expect(line.props.raycast()).toBeUndefined();
      });
    ["bounds", "safe-height", "min-soil", "max-soil"].forEach(name => {
      expect(wrapper.root.findByProps({
        name: `section-${name}-near-cut-line`,
      }).props.opacity).toEqual(0.4);
      expect(wrapper.root.findByProps({
        name: `section-${name}-far-cut-line`,
      }).props.opacity).toEqual(0.4);
    });
    unmountRenderer(wrapper);
  });

  it("keeps soil and bounds vertices on the moving cut plane", () => {
    const c = { ...config(), bounds: true, safeHeight: -50 };
    const faces = (center: number, safeHeight = -50) => {
      const planes = getSectionClippingPlanes(c, "x", center, 200);
      return <SectionCutFaces
        config={{ ...c, safeHeight }}
        configPosition={INITIAL_POSITION}
        axis={"x"}
        nearPlane={planes[0]}
        farPlane={planes[1]}
        clipAll={true}
        opacity={1}
        getZ={(x, y) => -(x + y) / 10} />;
    };
    const lines = jest.spyOn(drei, "Line");
    const { rerender } = render(faces(500));
    const line = (id: string) => {
      const [props] = lines.mock.calls.find(([p]) =>
        p.name == `section-${id}-near-cut-line`)!;
      return {
        points: props.points,
        positions: props.points.flat() as number[],
        ref: props.ref as React.RefObject<{ geometry: LineSegmentsGeometry }>,
      };
    };
    const soil = line("soil");
    const bounds = line("bounds");
    const surface = new LineGeometry().setPositions(soil.positions);
    const frame = new LineSegmentsGeometry().setPositions(bounds.positions);
    const start = surface.attributes.instanceStart as InterleavedBufferAttribute;
    const version = start.data.version;
    soil.ref.current = { geometry: surface };
    bounds.ref.current = { geometry: frame };
    lines.mockClear();
    rerender(faces(620));
    expect(line("soil").points).toBe(soil.points);
    expect(start.data.version).toBeGreaterThan(version);
    expect(surface.boundingBox?.min.toArray()).toEqual([20, -260, zZero(c) - 108]);
    expect(surface.boundingBox?.max.toArray()).toEqual([20, 260, zZero(c) - 56]);
    expect(surface.boundingSphere?.center.x).toEqual(20);
    expect(frame.attributes.instanceStart.getX(1)).toEqual(20);
    expect(frame.attributes.instanceEnd.getZ(1)).toEqual(zZero(c));
    expect(frame.attributes.instanceStart.count).toEqual(4);
    lines.mockClear();
    rerender(faces(620, 0));
    expect(line("bounds").points).toHaveLength(6);
    lines.mockRestore();
  });

  it("omits the far soil line when CLIP ALL is off", () => {
    const c = config();
    const planes = getSectionClippingPlanes(c, "x", 500, 200);
    const wrapper = createRenderer(<SectionCutFaces
      config={c}
      configPosition={INITIAL_POSITION}
      axis={"x"}
      nearPlane={planes[0]}
      farPlane={planes[1]}
      clipAll={false}
      opacity={1}
      getZ={() => -100} />);
    expect(wrapper.root.findAllByProps({
      name: "section-soil-near-cut-line",
    })).toHaveLength(1);
    expect(wrapper.root.findAllByProps({
      name: "section-soil-far-cut-line",
    })).toHaveLength(0);
    unmountRenderer(wrapper);
  });
});
