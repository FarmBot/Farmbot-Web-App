import { renderHook } from "@testing-library/react";
import { mockToShapes } from "../../../__test_support__/three_d_mocks";
import { clearBotShapeCache, useBotShapes } from "../bot_shapes";
import { getBotVersion } from "../bot_versions";

describe("useBotShapes()", () => {
  beforeEach(() => {
    clearBotShapeCache();
    mockToShapes.mockClear();
  });

  it.each([
    ["v1.2", "track"],
    ["v1.3", "track"],
    ["v1.7", "track"],
    ["v1.8", "trackV18"],
    ["v1.9", "trackV18"],
  ])("selects the track profile for %s", (kitVersion, trackShape) => {
    expect(getBotVersion(kitVersion).trackShape).toEqual(trackShape);
  });

  it("keeps track profiles separate when switching versions", () => {
    const { result, rerender } = renderHook(
      ({ kitVersion }) => useBotShapes(true, getBotVersion(kitVersion)),
      { initialProps: { kitVersion: "v1.7" } },
    );
    const legacyTrack = result.current.track;
    const legacyBeam = result.current.beam;
    // The SVG fixture supplies five paths for each profile.
    expect(legacyTrack?.holes).toHaveLength(4);
    expect(legacyBeam?.holes).toHaveLength(4);
    expect(result.current.column?.holes).toHaveLength(3);
    expect(result.current.zAxis?.holes).toHaveLength(1);
    expect(mockToShapes).toHaveBeenCalledTimes(16);

    rerender({ kitVersion: "v1.8" });
    const newerTrack = result.current.track;
    expect(newerTrack).toBeDefined();
    expect(newerTrack).not.toBe(legacyTrack);
    expect(result.current.beam).toBe(legacyBeam);
    expect(mockToShapes).toHaveBeenCalledTimes(21);

    rerender({ kitVersion: "v1.7" });
    expect(result.current.track).toBe(legacyTrack);
    expect(mockToShapes).toHaveBeenCalledTimes(21);

    rerender({ kitVersion: "v1.9" });
    expect(result.current.track).toBe(newerTrack);
    expect(result.current.beam).not.toBe(legacyBeam);
    expect(mockToShapes).toHaveBeenCalledTimes(26);
  });

  it("loads tracks only when enabled", () => {
    const { result, rerender } = renderHook(
      ({ tracks }) => useBotShapes(tracks, getBotVersion("v1.8")),
      { initialProps: { tracks: false } },
    );
    expect(result.current.track).toBeUndefined();
    expect(mockToShapes).toHaveBeenCalledTimes(11);
    rerender({ tracks: true });
    expect(result.current.track).toBeDefined();
    expect(mockToShapes).toHaveBeenCalledTimes(16);
  });

  it.each(["v1.7", "v1.8", "v1.9"])(
    "caches and clears the %s track profile", kitVersion => {
      const renderShapes = () => renderHook(() =>
        useBotShapes(true, getBotVersion(kitVersion)));
      const first = renderShapes();
      const track = first.result.current.track;
      first.unmount();
      mockToShapes.mockClear();

      const second = renderShapes();
      expect(second.result.current.track).toBe(track);
      expect(mockToShapes).not.toHaveBeenCalled();
      second.unmount();

      clearBotShapeCache();
      const third = renderShapes();
      expect(third.result.current.track).not.toBe(track);
      expect(mockToShapes).toHaveBeenCalled();
      third.unmount();
    },
  );
});
