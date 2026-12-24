export const MARKER_SPHERE_SEGMENTS = [16, 8] as const;
export const RADIUS_TORUS_SEGMENTS = [16, 64] as const;

// Minimum projected diameter in CSS pixels. Each level shares one draw batch.
export const SPREAD_LEVELS = [
  { pixels: 0, segments: [8, 4] },
  { pixels: 14, segments: [12, 6] },
  { pixels: 44, segments: [20, 10] },
  { pixels: 128, segments: [32, 16] },
] as const;
