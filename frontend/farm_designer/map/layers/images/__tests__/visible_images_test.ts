import { fakeImage } from "../../../../../__test_support__/fake_state/resources";
import { visibleImages } from "../visible_images";

const jpeg = { width: 640, height: 480, content_type: "image/jpeg" };
const placement = {
  centerX: 320, centerY: 240, imageScale: 1, imageRotation: 0,
  mirrored: false, crop: false,
};
const photo = (id: number, x = 0, y = 0, info: Partial<typeof jpeg> = jpeg) => {
  const image = fakeImage();
  Object.assign(image.body, {
    id, meta: { x, y }, attachment_url: `/${id}.jpg`, attachment_info: info,
  });
  return { ...image, highlighted: false };
};
const failed = new Set<string>();

describe("visibleImages", () => {
  it("requires full coverage across both axes and preserves paint order", () => {
    const bottom = photo(1);
    const top = [photo(2, -320), photo(3, 320, -240), photo(4, 320, 240)];
    const all = [bottom, ...top];
    expect(visibleImages(all, placement, failed)).toEqual(top);
    top[2].body.meta.y = 240.1;
    expect(visibleImages(all, placement, failed)).toEqual(all);
    top[2].body.meta.y = 240;
    expect(visibleImages(all, placement, failed, 2)).toEqual(all);
    expect(visibleImages(all, placement, new Set(["/3.jpg"]))).toEqual(all);
  });

  it("keeps exposed, highlighted and uncertain photos", () => {
    const bottom = photo(1);
    const top = photo(2);
    const both = [bottom, top];
    bottom.highlighted = true;
    expect(visibleImages(both, placement, failed)).toEqual(both);
    bottom.highlighted = false;
    for (const other of [
      photo(2, 0, 0, { ...jpeg, content_type: "image/png" }),
      photo(2, 0, 0, { ...jpeg, width: 720 }),
      photo(2, NaN), photo(2, 0, -480), photo(2, 640),
    ]) {
      const all = [bottom, other];
      expect(visibleImages(all, placement, failed)).toEqual(all);
    }
    expect(visibleImages(both, { ...placement, imageScale: 0 }, failed))
      .toEqual(both);
  });

  it("uses conservative limits for older calibrated photos", () => {
    const bottom = photo(1, 0, 0, {});
    const top = [-105, 105].flatMap(x => [-105, 105].map(y =>
      photo(2, x, y, { content_type: "image/jpeg" })));
    const all = [bottom, ...top];
    expect(visibleImages(all, placement, failed)).toEqual(top);
    expect(visibleImages(all, { ...placement, centerX: 0 }, failed)).toEqual(all);
    expect(visibleImages(all, { ...placement, svgSwap: true }, failed)).toEqual(all);
    expect(visibleImages(all, { ...placement, centerY: 5 }, failed)).toEqual(all);
  });

  it("respects the camera turn, pre-rotated photos and cropped corners", () => {
    const bottom = photo(1);
    const pair = [photo(2, 0, -300), photo(3, 0, 300)];
    const all = [bottom, ...pair];
    expect(visibleImages(all, placement, failed)).toEqual(all);
    expect(visibleImages(all, { ...placement, turn: true }, failed)).toEqual(pair);
    const rotated = { ...placement, imageRotation: 90 };
    expect(visibleImages(all, rotated, failed)).toEqual(pair);
    const svg = { ...rotated, crop: true, svgSwap: false };
    expect(visibleImages(all, svg, failed)).toEqual(pair);
    pair[0].body.meta.name = "rotated";
    expect(visibleImages(all, rotated, failed)).toEqual(all);
    const clipped = { ...placement, imageRotation: 45, crop: true };
    expect(visibleImages(all, clipped, failed)).toEqual(all);
    expect(visibleImages(all, { ...clipped, imageRotation: 10, svgSwap: true },
      failed)).toEqual(all);
  });

  it("protects the translucent rim of a circular crop", () => {
    const circle = { ...placement, centerX: 0, imageRotation: 45, crop: true };
    const bottom = photo(1);
    const top = photo(2);
    const small = photo(3, 0, 0, { ...jpeg, width: 120, height: 120 });
    expect(visibleImages([small, bottom, top], circle, failed))
      .toEqual([bottom, top]);
  });

  it("compares matching SVG clips and protects edges at different pivots", () => {
    const bottom = photo(1);
    const top = photo(2);
    const svg = { ...placement, crop: true, imageRotation: 1, svgSwap: false };
    expect(visibleImages([bottom, top], svg, failed)).toEqual([top]);
    const taller = photo(3, 0, 0, { ...jpeg, height: 481 });
    const mixed = [bottom, taller];
    expect(visibleImages(mixed, { ...svg, imageRotation: 0 }, failed))
      .toEqual(mixed);
    const tiny = { ...svg, imageScale: 0.0001 };
    expect(visibleImages([bottom, top], tiny, failed)).toEqual([bottom, top]);
  });

  it("keeps seams visible when an odd SVG pivot rounds up", () => {
    const svg = { ...placement, crop: true, imageRotation: -90, svgSwap: false };
    const odd = { ...jpeg, width: 639 };
    const stack = [photo(1, 0, 0, odd), photo(2, 0, -319.5, odd),
      photo(3, 0, 319.5, odd)];
    expect(visibleImages(stack, svg, failed)).toEqual(stack);
  });

  it("preserves a gap between clips at fractional SVG scale", () => {
    const svg = { ...placement, crop: true, svgSwap: false,
      imageScale: 0.56607, imageRotation: -27.48 };
    const stack = [photo(1), photo(2, -129.5), photo(3, 129.5)];
    expect(visibleImages(stack, svg, failed)).toEqual(stack);
  });

  it("compares rotated photos in the same camera coordinates", () => {
    const bottom = photo(1);
    const top = photo(2);
    const tilted = { ...placement, imageRotation: -7, crop: true };
    expect(visibleImages([bottom, top], tilted, failed)).toEqual([top]);
    expect(visibleImages([bottom, top], { ...tilted, mirrored: true, turn: true },
      failed)).toEqual([top]);
  });
});
