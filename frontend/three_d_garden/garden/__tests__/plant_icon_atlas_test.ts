import { renderHook } from "@testing-library/react";
import {
  usePlantIconTexture, gardenPlantIconAtlas,
  PLANT_ICON_ATLAS, PROMO_PLANT_ICON_ATLAS,
  getPlantIconTexture,
  getPlantIconTextureTransform,
  getPlantIconTextureUrl,
} from "../plant_icon_atlas";
import { Texture } from "three";

describe("gardenPlantIconAtlas()", () => {
  const plants = (...slugs: string[]) =>
    slugs.map(slug => ({ icon: `/crops/icons/${slug}.avif` }));

  it("uses individual textures for repeated crops", () => {
    const crops = plants("beet", "spinach", "beet", "carrot", "basil");
    const atlas = gardenPlantIconAtlas(crops);
    expect(getPlantIconTextureUrl(crops[0].icon, atlas)).toEqual(crops[0].icon);
  });

  it("batches common crops with a separate texture for an extra crop", () => {
    const crops = plants("apple", "spinach", "almond", "artichoke", "apricot");
    const atlas = gardenPlantIconAtlas(crops);
    expect(atlas).toBe(PROMO_PLANT_ICON_ATLAS);
    expect(getPlantIconTextureUrl(crops[0].icon, atlas)).toEqual(crops[0].icon);
    expect(getPlantIconTextureUrl(crops[1].icon, atlas))
      .toContain("/crops/icons/promo-atlas.avif");
  });

  it("uses the compact atlas with up to sixteen distinct extra icons", () => {
    const extras = Object.keys(PLANT_ICON_ATLAS)
      .filter(icon => !PROMO_PLANT_ICON_ATLAS[icon])
      .map(icon => ({ icon }));
    const crops = [...plants("spinach"), ...extras.slice(0, 16), extras[0]];
    expect(gardenPlantIconAtlas(crops)).toBe(PROMO_PLANT_ICON_ATLAS);
    expect(gardenPlantIconAtlas([...crops, extras[16]])).toBe(PLANT_ICON_ATLAS);
  });
});

describe("plant icon atlas helpers", () => {
  const icon = "/crops/icons/mint.avif";

  afterEach(() => {
    delete PLANT_ICON_ATLAS[icon];
  });

  it("falls back to the original icon url", () => {
    delete PLANT_ICON_ATLAS[icon];
    expect(getPlantIconTextureUrl(icon)).toEqual(icon);
    expect(getPlantIconTextureTransform(icon)).toBeUndefined();
  });

  it("resolves atlas url and UV transform", () => {
    PLANT_ICON_ATLAS[icon] = {
      atlasUrl: "/crops/icons/atlas.avif",
      textureWidth: 256,
      textureHeight: 128,
      x: 64,
      y: 16,
      width: 32,
      height: 48,
    };

    expect(getPlantIconTextureUrl(icon)).toEqual("/crops/icons/atlas.avif");
    expect(getPlantIconTextureTransform(icon)).toEqual({
      offset: [0.25, 0.5],
      repeat: [0.125, 0.375],
    });
  });

  it("resolves generated compact atlas frame data", () => {
    const atlasIcon = "/crops/icons/acorn-squash.avif";

    expect(getPlantIconTextureUrl(atlasIcon))
      .toMatch("/crops/icons/atlas.avif");
    expect(getPlantIconTextureTransform(atlasIcon)).toEqual({
      offset: [0, 0.9375],
      repeat: [0.0625, 0.0625],
    });
  });

  it("gets atlas textures per base texture and icon", () => {
    PLANT_ICON_ATLAS[icon] = {
      atlasUrl: "/crops/icons/atlas.avif",
      textureWidth: 256,
      textureHeight: 128,
      x: 64,
      y: 16,
      width: 32,
      height: 48,
    };
    const baseTexture = new Texture();

    const texture = getPlantIconTexture(baseTexture, icon);

    expect(texture.source).toBe(baseTexture.source);
    expect(texture.offset.toArray()).toEqual([0.25, 0.5]);
    expect(texture.repeat.toArray()).toEqual([0.125, 0.375]);
    expect(baseTexture.offset.toArray()).toEqual([0, 0]);
  });
});

describe("usePlantIconTexture()", () => {
  it("releases each texture when its layer changes or unmounts", () => {
    const { result, rerender, unmount } = renderHook(
      (url: string) => usePlantIconTexture(url),
      { initialProps: "/crops/icons/atlas.avif" });
    const releaseAtlas = jest.spyOn(result.current, "dispose");
    rerender("/crops/icons/beet.avif");
    expect(releaseAtlas).toHaveBeenCalledTimes(1);
    const releaseIcon = jest.spyOn(result.current, "dispose");
    unmount();
    expect(releaseIcon).toHaveBeenCalledTimes(1);
  });
});
