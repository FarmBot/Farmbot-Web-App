import React from "react";
import { useLoader, useThree } from "@react-three/fiber";
import { TaggedImage, TaggedSensor, TaggedSensorReading } from "farmbot";
import { Config, SurfaceDebugOption } from "../config";
import { isNumber } from "lodash";
import {
  Decal, OrthographicCamera, Plane, RenderTexture, useTexture,
} from "@react-three/drei";
import {
  DataTexture, DoubleSide, FramebufferTexture, Plane as ThreePlane,
  PlaneGeometry, RGBAFormat, Texture, TextureLoader, UnsignedByteType, Vector3,
} from "three";
import { ASSETS } from "../constants";
import { Mesh, MeshBasicMaterial } from "../components";
import { soilSurfaceExtents } from "../triangles";
import { getColorFromBrightness, zZero } from "../helpers";
import {
  filterImages, TaggedImagePlus,
} from "../../farm_designer/map/layers/images/image_layer";
import { AddPlantProps } from "../bed";
import { BooleanSetting, StringSetting } from "../../session_keys";
import {
  cropAmount, imageSizeCheck, isRotated, largeCrop,
} from "../../farm_designer/map/layers/images/map_image";
import { forceOnline } from "../../devices/must_be_online";
import { MoistureSurface } from "./moisture_texture";
import { perfCount, perfMeasure } from "../../performance/perf";
import { ErrorBoundary } from "../../error_boundary";
import { UserEnv } from "../../devices/interfaces";
import { Color } from "../../ui";

interface BaseProps {
  config: Config;
  z: number;
  xOffset: number;
  yOffset: number;
}

interface PlaneWrapperProps {
  width: number;
  height: number;
  bedWallThickness: number;
  z: number;
  children: React.ReactNode;
}

const PlaneWrapper = (props: PlaneWrapperProps) =>
  <Plane
    args={[props.width, props.height]}
    onBeforeRender={() => perfCount("soilTextureRenders")}
    position={[
      props.bedWallThickness + props.width / 2,
      props.bedWallThickness + props.height / 2,
      props.z,
    ]}
    scale={[1, 1, 1]}>
    {props.children}
  </Plane>;

export const getMirrorTextureProps =
  (config: Pick<Config, "mirrorX" | "mirrorY">) => ({
    repeat: [
      config.mirrorX ? -1 : 1,
      config.mirrorY ? -1 : 1,
    ] as [number, number],
    offset: [
      config.mirrorX ? 1 : 0,
      config.mirrorY ? 1 : 0,
    ] as [number, number],
  });

export const getImagePosition = (
  config: Pick<Config,
    "mirrorX" | "mirrorY" | "botSizeX" | "botSizeY" | "imgOffsetX" | "imgOffsetY">,
  x: number,
  y: number,
  xOffset: number,
  yOffset: number,
  z: number,
): [number, number, number] => {
  const baseX = config.mirrorX ? config.botSizeX - x : x;
  const baseY = config.mirrorY ? config.botSizeY - y : y;
  return [
    baseX + config.imgOffsetX + xOffset,
    baseY + config.imgOffsetY + yOffset,
    z,
  ];
};

export interface ImageTextureProps extends BaseProps {
  images?: TaggedImage[];
  addPlantProps?: AddPlantProps;
  sensors: TaggedSensor[];
  sensorReadings: TaggedSensorReading[];
  showMoistureReadings: boolean;
  showMoistureMap: boolean;
  env: UserEnv | undefined;
}

const IMAGE_TEXTURE_CONFIG_FIELDS: (keyof Config)[] = [
  "bedLengthOuter",
  "bedWidthOuter",
  "bedWallThickness",
  "bedXOffset",
  "bedYOffset",
  "botSizeX",
  "botSizeY",
  "columnLength",
  "clipImages",
  "cropImages",
  "imgCalZ",
  "imgCenterX",
  "imgCenterY",
  "imgOffsetX",
  "imgOffsetY",
  "imgOrigin",
  "imgRotation",
  "imgScale",
  "interpolationPower",
  "interpolationStepSize",
  "interpolationUseNearest",
  "lightsDebug",
  "mirrorX",
  "mirrorY",
  "showUncroppedCameraView",
  "soilBrightness",
  "surfaceDebug",
  "zGantryOffset",
];

const IMAGE_TEXTURE_SETTING_FIELDS = [
  BooleanSetting.crop_images,
  BooleanSetting.clip_image_layer,
  BooleanSetting.show_images,
  StringSetting.photo_filter_begin,
  StringSetting.photo_filter_end,
] as const;

const imageTextureConfigFieldsEqual = (prev: Config, next: Config) =>
  IMAGE_TEXTURE_CONFIG_FIELDS.every(field => prev[field] === next[field]);

const photoLayerKey = (props: ImageTextureProps) => {
  const designer = props.addPlantProps?.designer;
  return [
    designer?.hiddenImages.join(","),
    designer?.hideUnShownImages || designer?.alwaysHighlightImage
      ? designer.shownImages.join(",")
      : undefined,
    designer?.hideUnShownImages,
    designer?.alwaysHighlightImage,
    designer?.showPhotoImages,
    designer?.showCalibrationImages,
    designer?.showDetectionImages,
    designer?.showHeightImages,
  ].join(":");
};

const imageTextureSettingFieldsEqual = (
  prev: ImageTextureProps,
  next: ImageTextureProps,
) =>
  prev.addPlantProps === next.addPlantProps
  || (prev.addPlantProps?.designer.hoveredMapImage
    === next.addPlantProps?.designer.hoveredMapImage
    && photoLayerKey(prev) === photoLayerKey(next)
    && IMAGE_TEXTURE_SETTING_FIELDS.every(field =>
      prev.addPlantProps?.getConfigValue(field)
      === next.addPlantProps?.getConfigValue(field)));

const imageTexturePropsEqual = (
  prev: Readonly<ImageTextureProps>,
  next: Readonly<ImageTextureProps>,
) =>
  prev.images === next.images
  && prev.sensors === next.sensors
  && prev.sensorReadings === next.sensorReadings
  && prev.showMoistureReadings === next.showMoistureReadings
  && prev.showMoistureMap === next.showMoistureMap
  && prev.xOffset === next.xOffset
  && prev.yOffset === next.yOffset
  && prev.z === next.z
  && prev.env?.["CAMERA_CALIBRATION_camera_z"]
  === next.env?.["CAMERA_CALIBRATION_camera_z"]
  && imageTextureConfigFieldsEqual(prev.config, next.config)
  && imageTextureSettingFieldsEqual(prev, next);

export const splitFilteredImages = (filteredImages: TaggedImagePlus[]) => {
  const imageArray: TaggedImagePlus[] = [];
  const lastImageArray: TaggedImagePlus[] = [];
  for (const image of filteredImages) {
    if (image.highlighted) {
      lastImageArray.push(image);
    } else {
      imageArray.push(image);
    }
  }
  return { imageArray, lastImageArray };
};

const photoKey = (image: TaggedImage) =>
  `${image.uuid}:${image.body.attachment_url}`;

interface PhotoLayer {
  mip: number;
  redraw: () => void;
  maps: Map<string, Texture>;
}

const PhotoLayerContext = React.createContext<PhotoLayer | undefined>(undefined);

type SoilTextureProps = React.ComponentProps<typeof RenderTexture> & {
  order: ReadonlyMap<string, number>;
  mip: number;
};

const SoilTexture = ({ order, mip, ...props }: SoilTextureProps) => {
  // A photo can finish loading after RenderTexture's two frames.
  const [, redraw] = React.useReducer(count => count + 1, 0);
  const canvas = useThree(state => state.gl.domElement);
  const [maps, setMaps] = React.useState(() => new Map<string, Texture>());
  React.useEffect(() => {
    const restore = () => {
      // The lost context already released its textures. Rebuild from the photos.
      maps.clear();
      setMaps(new Map());
    };
    canvas?.addEventListener("webglcontextrestored", restore);
    return () => canvas?.removeEventListener("webglcontextrestored", restore);
  }, [canvas, maps]);
  // Keep filtered photos ready for reuse until they leave this garden.
  const layer = React.useMemo(() => ({ redraw, mip, maps }), [mip, maps]);
  React.useLayoutEffect(() => {
    maps.forEach((map, key) => {
      if (!order.has(key)) {
        map.dispose();
        maps.delete(key);
      }
    });
  }, [maps, order]);
  React.useLayoutEffect(() => () => {
    maps.forEach(map => map.dispose());
    maps.clear();
  }, [maps]);
  return <PhotoLayerContext.Provider value={layer}>
    <RenderTexture {...props} />
  </PhotoLayerContext.Provider>;
};

const ImageTextureBase = (props: ImageTextureProps) => {
  const extents = soilSurfaceExtents(props.config);
  const width = extents.x.max - extents.x.min;
  const height = extents.y.max - extents.y.min;
  const textureSize = 1024;
  const textureWidth = width >= height
    ? textureSize
    : Math.max(1, Math.round(textureSize * width / height));
  const textureHeight = height >= width
    ? textureSize
    : Math.max(1, Math.round(textureSize * height / width));
  // The orthographic pass has a fixed texel density independent of garden zoom.
  const dpr = useThree(state => state.viewport?.dpr ?? 1);
  const pixels = dpr * props.config.imgScale
    * Math.max(textureWidth / width, textureHeight / height);
  const mip = pixels > 0 ? Math.max(0, Math.floor(-Math.log2(pixels))) : 0;
  const { bedXOffset, bedYOffset, bedWallThickness } = props.config;
  const soilTexture = useTexture(ASSETS.textures.soil + "?=soilT");
  const blank = props.config.surfaceDebug == SurfaceDebugOption.blank;
  const color = getColorFromBrightness(props.config.soilBrightness);
  const { addPlantProps, images } = props;
  const designer = addPlantProps?.designer;
  const getConfigValue = addPlantProps?.getConfigValue;
  const visible = !!addPlantProps?.getConfigValue(BooleanSetting.show_images);
  const { imageArray, lastImageArray } =
    perfMeasure("imageTextureSetupMs", () => {
      const filteredImages = filterImages({
        visible,
        designer,
        images,
        getConfigValue,
        calibrationZ: props.env?.["CAMERA_CALIBRATION_camera_z"],
      });
      return splitFilteredImages(filteredImages);
    });
  // Remounting a formerly highlighted photo must preserve its stacking order.
  const photoOrder = React.useMemo(() =>
    new Map(images?.map((image, index) => [photoKey(image), -index - 1])), [images]);
  const highlightActive = lastImageArray[0]?.highlighted;
  const commonProps = { width, height, bedWallThickness };
  const mirrorTextureProps = getMirrorTextureProps(props.config);
  const { cropImages, imgRotation, imgCenterX, imgCenterY } = props.config;
  // Rebuild cached maps only when the sampled levels or cropping change.
  return <SoilTexture
    key={[mip, cropImages ? imgRotation : 0, imgCenterX, imgCenterY].join()}
    order={photoOrder}
    mip={mip}
    attach={"map"}
    frames={2}
    width={textureWidth}
    height={textureHeight}
    repeat={mirrorTextureProps.repeat}
    offset={mirrorTextureProps.offset}>
    <OrthographicCamera makeDefault near={10} far={10000}
      left={extents.x.min}
      right={extents.x.max}
      top={extents.y.min}
      bottom={extents.y.max}
      position={[bedXOffset, bedYOffset, 4000]}
      rotation={[0, 0, 0]}
      zoom={1}
      up={[0, 0, 1]} />
    <PlaneWrapper {...commonProps} z={0}>
      <MeshBasicMaterial key={String(blank)} side={DoubleSide} color={color}
        map={blank ? undefined : soilTexture} />
      <Images {...props} images={imageArray} order={photoOrder} />
    </PlaneWrapper>
    {highlightActive &&
      <PlaneWrapper {...commonProps} z={2}>
        <MeshBasicMaterial opacity={0} transparent={true} />
        <Images {...props} images={lastImageArray} />
      </PlaneWrapper>}
    <MoistureSurface
      config={props.config}
      color={"black"}
      radius={10}
      sensors={props.sensors}
      sensorReadings={props.sensorReadings}
      showMoistureReadings={props.showMoistureReadings}
      showMoistureMap={props.showMoistureMap}
      position={[
        props.config.bedXOffset,
        props.config.bedYOffset,
        zZero(props.config),
      ]}
      readingZOverride={2000} />
  </SoilTexture>;
};

export const ImageTexture = React.memo(ImageTextureBase, imageTexturePropsEqual);

interface ImagesProps extends BaseProps {
  images: TaggedImagePlus[];
  order?: ReadonlyMap<string, number>;
}

const Images = (props: ImagesProps) => {
  return <>
    {props.images.map(image => {
      const { x, y } = image.body.meta;
      if (isNumber(x) && isNumber(y)) {
        return <React.Suspense key={image.uuid}>
          <ErrorBoundary key={image.body.attachment_url} fallback={<></>}>
            <ImageWrapper
              image={image}
              renderOrder={props.order?.get(photoKey(image)) ?? 0}
              x={x}
              y={y}
              z={props.z}
              xOffset={props.xOffset}
              yOffset={props.yOffset}
              config={props.config} />
          </ErrorBoundary>
        </React.Suspense>;
      }
    })}
  </>;
};

interface ImageWrapperProps {
  image: TaggedImagePlus;
  renderOrder: number;
  x: number;
  y: number;
  z: number;
  config: Config;
  xOffset: number;
  yOffset: number;
}

const IMAGE_WRAPPER_CONFIG_FIELDS: (keyof Config)[] = [
  "botSizeX",
  "botSizeY",
  "clipImages",
  "cropImages",
  "imgCenterX",
  "imgCenterY",
  "imgOffsetX",
  "imgOffsetY",
  "imgOrigin",
  "imgRotation",
  "imgScale",
  "lightsDebug",
  "mirrorX",
  "mirrorY",
];

const imageWrapperConfigFieldsEqual = (prev: Config, next: Config) =>
  IMAGE_WRAPPER_CONFIG_FIELDS.every(field => prev[field] === next[field]);

const imageWrapperImagesEqual = (
  prev: TaggedImagePlus,
  next: TaggedImagePlus,
) =>
  prev.uuid === next.uuid
  && prev.highlighted === next.highlighted
  && prev.body.attachment_url === next.body.attachment_url
  && prev.body.meta.name === next.body.meta.name;

const usesDemoSoilTexture = (image: TaggedImagePlus) =>
  image.body.attachment_url.endsWith("/soil.png");

const imageWrapperPropsEqual = (
  prev: Readonly<ImageWrapperProps>,
  next: Readonly<ImageWrapperProps>,
) =>
  !usesDemoSoilTexture(prev.image)
  && !usesDemoSoilTexture(next.image)
  && prev.renderOrder === next.renderOrder
  && prev.x === next.x
  && prev.y === next.y
  && prev.z === next.z
  && prev.xOffset === next.xOffset
  && prev.yOffset === next.yOffset
  && imageWrapperImagesEqual(prev.image, next.image)
  && imageWrapperConfigFieldsEqual(prev.config, next.config);

type ImageClippingConfig = Pick<Config,
  "botSizeX" | "botSizeY" | "clipImages">;

export const getImageClippingPlanes = (
  config: ImageClippingConfig,
): ThreePlane[] | undefined =>
  config.clipImages
    ? [
      new ThreePlane(new Vector3(1, 0, 0), 0),
      new ThreePlane(new Vector3(-1, 0, 0), config.botSizeX),
      new ThreePlane(new Vector3(0, 1, 0), 0),
      new ThreePlane(new Vector3(0, -1, 0), config.botSizeY),
    ]
    : undefined;

const CIRCLE_MASK_SIZE = 64;
const IMAGE_HIGHLIGHT_BORDER_WIDTH = 10;

export const createCircleCropMask = () => {
  const data = new Uint8Array(CIRCLE_MASK_SIZE * CIRCLE_MASK_SIZE * 4);
  const center = (CIRCLE_MASK_SIZE - 1) / 2;
  const radius = CIRCLE_MASK_SIZE / 2;
  for (let y = 0; y < CIRCLE_MASK_SIZE; y++) {
    for (let x = 0; x < CIRCLE_MASK_SIZE; x++) {
      const distance = Math.hypot(x - center, y - center);
      const value = Math.round(255 * Math.max(
        0,
        Math.min(1, radius - distance),
      ));
      const index = (y * CIRCLE_MASK_SIZE + x) * 4;
      data[index] = value;
      data[index + 1] = value;
      data[index + 2] = value;
      data[index + 3] = value;
    }
  }
  const texture = new DataTexture(
    data,
    CIRCLE_MASK_SIZE,
    CIRCLE_MASK_SIZE,
    RGBAFormat,
    UnsignedByteType,
  );
  texture.needsUpdate = true;
  return texture;
};

const CIRCLE_CROP_MASK = createCircleCropMask();
// The orthographic texture already clips photos to the flat soil rectangle.
const PHOTO_PLANE = new PlaneGeometry();

const usePhotoMap = (
  image: TaggedImagePlus, texture: Texture, crop: ImageCrop | undefined,
  visible: boolean,
) => {
  const layer = React.useContext(PhotoLayerContext);
  const key = photoKey(image);
  const mip = usesDemoSoilTexture(image) ? 0 : layer?.mip ?? 0;
  const gl = useThree(state => state.gl);
  const map = React.useMemo(
    () => layer?.maps.get(key)
      ?? getPhotoMap(texture, mip, crop, gl.capabilities?.maxTextureSize),
    [layer, key, texture, mip, crop, gl],
  );
  React.useLayoutEffect(() => {
    if (!visible || !layer || layer.maps.has(key)) { return; }
    if (map instanceof FramebufferTexture) {
      // Keep the two levels sampled by trilinear filtering. A private upload
      // lets us release the full GPU allocation without touching the loader.
      const source = texture.clone();
      source.colorSpace = map.colorSpace;
      try {
        gl.initTexture(source);
        gl.copyTextureToTexture(source, map, undefined, undefined, mip);
        gl.copyTextureToTexture(source, map, undefined, undefined, mip + 1, 1);
      } catch (error) {
        map.dispose();
        throw error;
      } finally {
        source.dispose();
      }
    }
    layer.maps.set(key, map);
    layer.redraw();
  }, [gl, texture, map, mip, layer, key, visible]);
  return map;
};

const ImageWrapperBase = (props: ImageWrapperProps) => {
  const { config } = props;
  const rawUrl = props.image.body.attachment_url;
  const url = (forceOnline() && rawUrl.endsWith("/soil.png"))
    ? "/soil.png"
    : rawUrl;
  const texture = useLoader(TextureLoader, url);
  const i = texture.image as HTMLImageElement | undefined;
  const crop = React.useMemo(() => i
    ? get3DImageCrop({
      enabled: config.cropImages,
      imageRotation: config.imgRotation,
      imageWidth: i.width,
      imageHeight: i.height,
      imageScale: config.imgScale,
    })
    : undefined, [
    config.cropImages,
    config.imgRotation,
    config.imgScale,
    i,
  ]);
  const visible = !!i && (props.image.highlighted ||
    imageSizeCheck({ width: i.width, height: i.height },
      { x: "" + config.imgCenterX, y: "" + config.imgCenterY }));
  const map = usePhotoMap(props.image, texture, crop, visible);
  const { botSizeX, botSizeY, clipImages } = config;
  const clippingPlanes = React.useMemo(
    () => getImageClippingPlanes({ botSizeX, botSizeY, clipImages }),
    [botSizeX, botSizeY, clipImages],
  );
  if (!visible) { return; }
  return perfMeasure("imageWrapperSetupMs", () => {
    const aspect = i.width / i.height;
    const height = i.height * config.imgScale;
    const width = height * aspect;
    const alreadyRotated = isRotated(props.image.body.meta.name);
    const initialRotation = alreadyRotated ? 0 : config.imgRotation;
    const rotation = (initialRotation + extraRotation(config)) * Math.PI / 180;
    const position = getImagePosition(
      config, props.x, props.y, props.xOffset, props.yOffset, props.z);
    const imageWidth = crop?.width || width;
    const imageHeight = crop?.height || height;
    // Changing shader features requires a fresh material, even on a reused mesh.
    const alphaMap = crop?.circle ? CIRCLE_CROP_MASK : undefined;
    const materialKey = `${!!alphaMap}:${clipImages}`;
    // A flat photo can only show one face, even with a mirrored camera.
    const material = <MeshBasicMaterial key={materialKey}
      map={map}
      side={DoubleSide}
      forceSinglePass={true}
      alphaMap={alphaMap}
      transparent={true}
      clippingPlanes={clippingPlanes}
      depthTest={true}
      polygonOffset={true}
      polygonOffsetFactor={-20} />;

    return <>
      {props.image.highlighted &&
        <Decal
          name={"image-border"}
          position={position}
          polygonOffsetFactor={-10}
          rotation={[0, 0, rotation]}
          scale={[
            imageWidth + IMAGE_HIGHLIGHT_BORDER_WIDTH * 2,
            imageHeight + IMAGE_HIGHLIGHT_BORDER_WIDTH * 2,
            1000,
          ]}>
          <MeshBasicMaterial key={materialKey}
            color={Color.orange}
            toneMapped={false}
            side={DoubleSide}
            polygonOffset={true}
            polygonOffsetFactor={-10}
            alphaMap={alphaMap}
            transparent={true}
            clippingPlanes={clippingPlanes}
            depthTest={true} />
        </Decal>}
      {config.lightsDebug
        ? <Decal name={"image"} debug={true} renderOrder={props.renderOrder}
          position={position}
          rotation={[0, 0, rotation]}
          scale={[imageWidth, imageHeight, 1000]}>
          {material}
        </Decal>
        : <Mesh name={"image"} geometry={PHOTO_PLANE}
          renderOrder={props.renderOrder}
          position={position}
          rotation={[0, 0, rotation]}
          scale={[imageWidth, imageHeight, 1]}>
          {material}
        </Mesh>}
    </>;
  });
};

const ImageWrapper = React.memo(ImageWrapperBase, imageWrapperPropsEqual);

export interface ImageCrop {
  circle: boolean;
  width: number;
  height: number;
  repeat: [number, number];
  offset: [number, number];
}

interface Get3DImageCropProps {
  enabled: boolean;
  imageRotation: number;
  imageWidth: number;
  imageHeight: number;
  imageScale: number;
}

export const get3DImageCrop = (
  props: Get3DImageCropProps,
): ImageCrop | undefined => {
  if (!props.enabled || !props.imageRotation) { return; }
  const size = { width: props.imageWidth, height: props.imageHeight };
  const crop = cropAmount(props.imageRotation, size);
  const circleCrop = largeCrop(props.imageRotation);
  const croppedWidth = circleCrop
    ? Math.min(size.width, size.height)
    : Math.max(1, size.width - crop);
  const croppedHeight = circleCrop
    ? Math.min(size.width, size.height)
    : Math.max(1, size.height - crop);
  return {
    circle: circleCrop,
    width: croppedWidth * props.imageScale,
    height: croppedHeight * props.imageScale,
    repeat: [croppedWidth / size.width, croppedHeight / size.height],
    offset: [
      (size.width - croppedWidth) / size.width / 2,
      (size.height - croppedHeight) / size.height / 2,
    ],
  };
};

export const getPhotoMap = (
  texture: Texture, mip: number, crop?: ImageCrop, maxSize = Infinity,
) => {
  const divisor = 2 ** mip;
  const image = texture.image as HTMLImageElement | undefined;
  // Rounding a partial level would shift the crop and texture sampling.
  const map = mip > 0 && image && image.width % divisor == 0
    && image.height % divisor == 0
    && Math.min(image.width, image.height) >= divisor * 2
    && Math.max(image.width, image.height) <= maxSize
    ? new FramebufferTexture(image.width / divisor, image.height / divisor)
    : texture.clone();
  map.minFilter = texture.minFilter;
  map.magFilter = texture.magFilter;
  if (crop) {
    map.repeat.set(...crop.repeat);
    map.offset.set(...crop.offset);
  }
  return map;
};

export const extraRotation = (config: Pick<Config, "imgOrigin">) => {
  switch (config.imgOrigin) {
    case "BOTTOM_LEFT":
      return 0;
    case "TOP_RIGHT":
      return -180;
    case "BOTTOM_RIGHT":
      return -90;
    case "TOP_LEFT":
    default:
      return 90;
  }
};
