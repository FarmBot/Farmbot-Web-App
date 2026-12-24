import React from "react";
import { useLoader } from "@react-three/fiber";
import { Texture, TextureLoader } from "three";
import {
  PLANT_ICON_ATLAS_CELL_HEIGHT,
  PLANT_ICON_ATLAS_CELL_WIDTH,
  PLANT_ICON_ATLAS_COLUMNS,
  PLANT_ICON_ATLAS_FRAMES,
  PLANT_ICON_ATLAS_ICON_SLUGS,
  PLANT_ICON_ATLAS_TEXTURE_HEIGHT,
  PLANT_ICON_ATLAS_TEXTURE_WIDTH,
  PLANT_ICON_ATLAS_URL,
} from "./generated_plant_icon_atlas";
import {
  PROMO_PLANT_ICON_ATLAS_CELL_HEIGHT,
  PROMO_PLANT_ICON_ATLAS_CELL_WIDTH,
  PROMO_PLANT_ICON_ATLAS_COLUMNS,
  PROMO_PLANT_ICON_ATLAS_FRAMES,
  PROMO_PLANT_ICON_ATLAS_ICON_SLUGS,
  PROMO_PLANT_ICON_ATLAS_TEXTURE_HEIGHT,
  PROMO_PLANT_ICON_ATLAS_TEXTURE_WIDTH,
  PROMO_PLANT_ICON_ATLAS_URL,
} from "./generated_promo_plant_icon_atlas";

export interface PlantIconAtlasFrame {
  atlasUrl: string;
  textureWidth: number;
  textureHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PlantIconTextureTransform {
  offset: [number, number];
  repeat: [number, number];
}

export type PlantIconAtlas = Record<string, PlantIconAtlasFrame>;

interface GeneratedPlantIconAtlas {
  atlasUrl: string;
  textureWidth: number;
  textureHeight: number;
  cellWidth: number;
  cellHeight: number;
  columns: number;
  iconSlugs: string;
  frames: readonly (readonly [string, number, number, number, number])[];
}

export const GENERIC_PLANT_ICON = "/crops/icons/generic-plant.avif";
export const GENERIC_WEED_ICON = "/crops/icons/generic-weed.avif";

const fullPlantIconAtlas: GeneratedPlantIconAtlas = {
  atlasUrl: PLANT_ICON_ATLAS_URL,
  textureWidth: PLANT_ICON_ATLAS_TEXTURE_WIDTH,
  textureHeight: PLANT_ICON_ATLAS_TEXTURE_HEIGHT,
  cellWidth: PLANT_ICON_ATLAS_CELL_WIDTH,
  cellHeight: PLANT_ICON_ATLAS_CELL_HEIGHT,
  columns: PLANT_ICON_ATLAS_COLUMNS,
  iconSlugs: PLANT_ICON_ATLAS_ICON_SLUGS,
  frames: PLANT_ICON_ATLAS_FRAMES,
};

const promoPlantIconAtlas: GeneratedPlantIconAtlas = {
  atlasUrl: PROMO_PLANT_ICON_ATLAS_URL,
  textureWidth: PROMO_PLANT_ICON_ATLAS_TEXTURE_WIDTH,
  textureHeight: PROMO_PLANT_ICON_ATLAS_TEXTURE_HEIGHT,
  cellWidth: PROMO_PLANT_ICON_ATLAS_CELL_WIDTH,
  cellHeight: PROMO_PLANT_ICON_ATLAS_CELL_HEIGHT,
  columns: PROMO_PLANT_ICON_ATLAS_COLUMNS,
  iconSlugs: PROMO_PLANT_ICON_ATLAS_ICON_SLUGS,
  frames: PROMO_PLANT_ICON_ATLAS_FRAMES,
};

const compactAtlasFrames = (atlas: GeneratedPlantIconAtlas) =>
  atlas.iconSlugs.split(",").map((slug, index) => [
    `/crops/icons/${slug}.avif`,
    (index % atlas.columns) * atlas.cellWidth,
    Math.floor(index / atlas.columns) * atlas.cellHeight,
    atlas.cellWidth,
    atlas.cellHeight,
  ] as const);

const plantIconAtlasFrames = (atlas: GeneratedPlantIconAtlas) =>
  atlas.iconSlugs
    ? compactAtlasFrames(atlas)
    : atlas.frames;

const buildPlantIconAtlas = (
  atlas: GeneratedPlantIconAtlas,
): PlantIconAtlas => {
  const frames = plantIconAtlasFrames(atlas);
  const atlasUrl = `${atlas.atlasUrl}?v=${frames.length}`;
  return Object.fromEntries(
    frames.map(([icon, x, y, width, height]) => [
      icon,
      {
        atlasUrl,
        textureWidth: atlas.textureWidth,
        textureHeight: atlas.textureHeight,
        x,
        y,
        width,
        height,
      },
    ]),
  );
};

export const PLANT_ICON_ATLAS = buildPlantIconAtlas(fullPlantIconAtlas);

export const PROMO_PLANT_ICON_ATLAS =
  buildPlantIconAtlas(promoPlantIconAtlas);

// Each unbatched species costs one draw call. A handful of 500px icons
// uses much less texture memory than either atlas, even for thousands of plants.
export const INDIVIDUAL_ICONS: PlantIconAtlas = {};
const MAX_INDIVIDUAL_ICONS = 4;
// A few more draws are worth avoiding the 326 MiB full atlas with mipmaps.
const MAX_EXTRA_ICONS = 16;

export const gardenPlantIconAtlas = (plants: readonly { icon: string }[]) => {
  const icons = new Set(plants.map(plant => plant.icon));
  if (icons.size <= MAX_INDIVIDUAL_ICONS) { return INDIVIDUAL_ICONS; }
  const extraIcons = [...icons].filter(icon => !PROMO_PLANT_ICON_ATLAS[icon]);
  return extraIcons.length <= MAX_EXTRA_ICONS
    ? PROMO_PLANT_ICON_ATLAS
    : PLANT_ICON_ATLAS;
};

export const getPlantIconTextureUrl = (
  icon: string,
  atlas: PlantIconAtlas = PLANT_ICON_ATLAS,
): string =>
  atlas[icon]?.atlasUrl || icon;

export const getPlantIconTextureTransform =
  (
    icon: string,
    atlas: PlantIconAtlas = PLANT_ICON_ATLAS,
  ): PlantIconTextureTransform | undefined => {
    const frame = atlas[icon];
    if (!frame) { return undefined; }
    return {
      offset: [
        frame.x / frame.textureWidth,
        1 - ((frame.y + frame.height) / frame.textureHeight),
      ],
      repeat: [
        frame.width / frame.textureWidth,
        frame.height / frame.textureHeight,
      ],
    };
  };

export const getPlantIconTexture = (
  baseTexture: Texture,
  icon: string,
  atlas: PlantIconAtlas = PLANT_ICON_ATLAS,
) => {
  const transform = getPlantIconTextureTransform(icon, atlas);
  const texture = baseTexture.clone();
  if (transform) {
    texture.offset.set(...transform.offset);
    texture.repeat.set(...transform.repeat);
  }
  return texture;
};

// Keep the loader's image cached. Three shares the GPU allocation between
// clones of the same source and frees it when the last one is disposed.
export const usePlantIconTexture = (icon: string, atlas = INDIVIDUAL_ICONS) => {
  const source = useLoader(TextureLoader, getPlantIconTextureUrl(icon, atlas));
  const texture = React.useMemo(() => getPlantIconTexture(source, icon, atlas),
    [source, icon, atlas]);
  React.useEffect(() => () => texture.dispose(), [texture]);
  return texture;
};
