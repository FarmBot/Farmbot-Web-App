import { SphereGeometry, TorusGeometry } from "three";
import {
  MARKER_SPHERE_SEGMENTS,
  RADIUS_TORUS_SEGMENTS,
  SPREAD_LEVELS,
} from "../geometry_detail";

const triangleCount = (geometry: SphereGeometry | TorusGeometry) =>
  (geometry.index?.count || 0) / 3;

describe("3D garden geometry detail", () => {
  it("keeps the full diameter at each spread detail level", () => {
    const counts = SPREAD_LEVELS.map(({ segments }) => {
      const spread = new SphereGeometry(1, ...segments);
      spread.computeBoundingBox();
      expect(spread.boundingBox?.min.toArray()).toEqual([-1, -1, -1]);
      expect(spread.boundingBox?.max.toArray()).toEqual([1, 1, 1]);
      return triangleCount(spread);
    });
    expect(counts).toEqual([48, 120, 360, 960]);
  });

  it("uses 224 triangles per marker", () => {
    const marker = new SphereGeometry(1, ...MARKER_SPHERE_SEGMENTS);
    expect(triangleCount(marker)).toEqual(224);
  });

  it("keeps radius rings smooth around their circumference", () => {
    const radius = new TorusGeometry(1, 0.05, ...RADIUS_TORUS_SEGMENTS);

    expect(triangleCount(radius)).toEqual(2048);
    expect(radius.parameters.tubularSegments).toEqual(64);
    expect(radius.parameters.radialSegments).toEqual(16);
  });
});
