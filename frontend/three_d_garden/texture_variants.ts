import { useLoader } from "@react-three/fiber";
import { Texture, TextureLoader, type Wrapping } from "three";

export interface TextureVariantOptions {
  wrapS?: Wrapping;
  wrapT?: Wrapping;
  repeat?: [number, number];
  offset?: [number, number];
  rotation?: number;
}

const textureVariantCache = new WeakMap<Texture, Map<string, Texture>>();

export const textureVariantKey = (options: TextureVariantOptions): string =>
  [
    options.wrapS ?? "",
    options.wrapT ?? "",
    options.repeat?.join(",") ?? "",
    options.offset?.join(",") ?? "",
    options.rotation ?? "",
  ].join("|");

export const getTextureVariant = (
  baseTexture: Texture,
  options: TextureVariantOptions,
): Texture => {
  const key = textureVariantKey(options);
  const variants = textureVariantCache.get(baseTexture) || new Map<string, Texture>();
  const existing = variants.get(key);
  if (existing) { return existing; }

  // Texture.copy marks its source dirty. Copy settings before sharing the
  // pixels so a new UV transform doesn't upload the same image again.
  const texture = new Texture();
  texture.copy({ ...baseTexture, source: texture.source } as Texture);
  texture.source = baseTexture.source;
  if (options.wrapS != undefined) { texture.wrapS = options.wrapS; }
  if (options.wrapT != undefined) { texture.wrapT = options.wrapT; }
  if (options.repeat) { texture.repeat.set(...options.repeat); }
  if (options.offset) { texture.offset.set(...options.offset); }
  if (options.rotation != undefined) { texture.rotation = options.rotation; }

  variants.set(key, texture);
  textureVariantCache.set(baseTexture, variants);
  return texture;
};

export const useTextureVariant = (
  url: string,
  options: TextureVariantOptions,
): Texture => {
  // Let the renderer upload the variant on use and keep the base image on CPU.
  const baseTexture = useLoader(TextureLoader, url);
  return getTextureVariant(baseTexture, options);
};
