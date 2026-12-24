import { RepeatWrapping, SRGBColorSpace, Texture, TextureLoader } from "three";
import { renderHook } from "@testing-library/react";
import { useLoader } from "@react-three/fiber";
import {
  getTextureVariant, textureVariantKey, useTextureVariant,
} from "../texture_variants";

describe("texture variants", () => {
  it("builds stable keys", () => {
    expect(textureVariantKey({
      wrapS: RepeatWrapping,
      wrapT: RepeatWrapping,
      repeat: [0.02, 0.05],
      offset: [0.25, 0.5],
      rotation: Math.PI / 2,
    })).toEqual("1000|1000|0.02,0.05|0.25,0.5|1.5707963267948966");
  });

  it("reuses identical variants for the same base texture", () => {
    const baseTexture = new Texture();
    const options = {
      wrapS: RepeatWrapping,
      wrapT: RepeatWrapping,
      repeat: [0.02, 0.05] as [number, number],
    };

    const first = getTextureVariant(baseTexture, options);
    const second = getTextureVariant(baseTexture, options);

    expect(first).toBe(second);
    expect(first).not.toBe(baseTexture);
    expect(first.wrapS).toEqual(RepeatWrapping);
    expect(first.wrapT).toEqual(RepeatWrapping);
    expect(first.repeat.x).toEqual(0.02);
    expect(first.repeat.y).toEqual(0.05);
  });

  it("keeps different variant options isolated", () => {
    const baseTexture = new Texture();

    const first = getTextureVariant(baseTexture, {
      wrapS: RepeatWrapping,
      repeat: [0.02, 0.05],
    });
    const second = getTextureVariant(baseTexture, {
      wrapS: RepeatWrapping,
      repeat: [0.3, 0.3],
    });

    expect(first).not.toBe(second);
    expect(first.repeat.x).toEqual(0.02);
    expect(second.repeat.x).toEqual(0.3);
  });

  it("shares image uploads and copies sampling settings across UV variants", () => {
    const base = new Texture();
    base.colorSpace = SRGBColorSpace;
    base.anisotropy = 4;
    base.needsUpdate = true;
    const version = base.source.version;
    const first = getTextureVariant(base, { repeat: [0.3, 0.5] });
    const second = getTextureVariant(base, { rotation: Math.PI });
    for (const texture of [first, second]) {
      expect(texture.source).toBe(base.source);
      expect(texture.source.version).toEqual(version);
      expect(texture.version).toBeGreaterThan(0);
      expect(texture.colorSpace).toEqual(SRGBColorSpace);
      expect(texture.anisotropy).toEqual(4);
    }
    expect(first.repeat.toArray()).toEqual([0.3, 0.5]);
    expect(second.repeat.toArray()).toEqual([1, 1]);
    expect(second.rotation).toEqual(Math.PI);
  });

  it("loads a base texture and returns a cached variant", () => {
    const base = new Texture();
    (useLoader as unknown as jest.Mock).mockReturnValueOnce(base);
    const options = {
      wrapS: RepeatWrapping,
      wrapT: RepeatWrapping,
      repeat: [0.02, 0.05] as [number, number],
    };
    const url = "/3D/textures/wood.avif";
    const { result } = renderHook(() => useTextureVariant(url, options));

    expect(useLoader).toHaveBeenCalledWith(TextureLoader, url);
    expect(result.current).toBe(getTextureVariant(base, options));
    expect(base.repeat.toArray()).toEqual([1, 1]);
    expect(result.current.repeat.toArray()).toEqual([0.02, 0.05]);
  });
});
