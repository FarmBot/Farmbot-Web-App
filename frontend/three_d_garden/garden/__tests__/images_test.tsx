let mockDemo = false;
import React from "react";
import { SpecialStatus } from "farmbot";
import { useThree } from "@react-three/fiber";
import * as drei from "@react-three/drei";
import { act, render, screen } from "@testing-library/react";
import TestRenderer from "react-test-renderer";
import {
  createCircleCropMask,
  extraRotation, getImagePosition, getMirrorTextureProps,
  get3DImageCrop, getPhotoMap, getImageClippingPlanes,
  ImageTexture, ImageTextureProps, splitFilteredImages,
} from "../images";
import { INITIAL, SurfaceDebugOption } from "../../config";
import { clone } from "lodash";
import {
  fakeImage, fakeSensor, fakeSensorReading, fakeWebAppConfig,
} from "../../../__test_support__/fake_state/resources";
import { fakeAddPlantProps } from "../../../__test_support__/fake_props";
import * as mustBeOnline from "../../../devices/must_be_online";
import {
  DoubleSide, FramebufferTexture, PlaneGeometry, Texture, TextureLoader, Vector3,
} from "three";
import { soilSurfaceExtents } from "../../triangles";
import * as components from "../../components";
import * as imageLayer from
  "../../../farm_designer/map/layers/images/image_layer";

let loader: jest.SpyInstance;
const hooks = useThree as unknown as jest.Mock;
const defaultHooks = hooks.getMockImplementation();
beforeEach(() => {
  loader = jest.spyOn(TextureLoader.prototype, "loadAsync")
    .mockImplementation(url => {
      const texture = new Texture<HTMLImageElement>();
      if (url != "mock_load_error") { texture.image = new Image(2, 2); }
      return Promise.resolve(texture);
    });
  jest.spyOn(mustBeOnline, "forceOnline").mockImplementation(() => mockDemo);
});

afterEach(() => {
  loader.mockRestore();
  hooks.mockImplementation(defaultHooks);
  mockDemo = false;
});

const flushPhotos = () => act(async () => { await Promise.resolve(); });

describe("<ImageTexture />", () => {
  const fakeProps = (): ImageTextureProps => ({
    config: clone(INITIAL),
    images: [],
    z: 0,
    xOffset: 0,
    yOffset: 0,
    sensors: [],
    sensorReadings: [],
    showMoistureReadings: true,
    showMoistureMap: true,
    env: {},
  });

  it("scales portrait soil textures and omits soil in blank mode", () => {
    const p = fakeProps();
    p.config.bedLengthOuter = 1000;
    p.config.bedWidthOuter = 2000;
    p.config.surfaceDebug = SurfaceDebugOption.blank;
    p.showMoistureMap = false;
    p.showMoistureReadings = false;
    const renderTexture = jest.spyOn(drei, "RenderTexture")
      .mockImplementation(({ children, width, height }) =>
        <div data-testid="soil-texture" data-width={width} data-height={height}>
          {children}
        </div>);
    const material = jest.spyOn(components, "MeshBasicMaterial")
      .mockImplementation(({ map }) =>
        <div data-testid="soil-material" data-has-map={!!map} />);
    const { getByTestId, rerender } = render(<ImageTexture {...p} />);
    const extents = soilSurfaceExtents(p.config);
    const width = extents.x.max - extents.x.min;
    const height = extents.y.max - extents.y.min;

    expect(getByTestId("soil-texture")).toHaveAttribute(
      "data-width", String(Math.round(1024 * width / height)));
    expect(getByTestId("soil-texture")).toHaveAttribute("data-height", "1024");
    const blank = getByTestId("soil-material");
    expect(blank).toHaveAttribute("data-has-map", "false");

    rerender(<ImageTexture {...p} config={{
      ...p.config, surfaceDebug: SurfaceDebugOption.none,
    }} />);
    expect(getByTestId("soil-material")).not.toBe(blank);
    expect(getByTestId("soil-material"))
      .toHaveAttribute("data-has-map", "true");
    material.mockRestore();
    renderTexture.mockRestore();
  });

  it("crops photos without changing the source texture", async () => {
    const p = fakeProps();
    p.config.cropImages = true;
    p.config.imgRotation = 20;
    p.config.imgCenterX = 0;
    p.config.imgCenterY = 0;
    const image = fakeImage();
    image.body.meta.x = 1;
    image.body.meta.y = 1;
    image.body.attachment_url = "https://example.com/cropped-image.jpg";
    p.images = [image];
    const addPlantProps = fakeAddPlantProps();
    const webConfig = fakeWebAppConfig();
    webConfig.body.show_images = true;
    webConfig.body.photo_filter_begin = "";
    webConfig.body.photo_filter_end = "";
    addPlantProps.getConfigValue = key => webConfig.body[key];
    p.addPlantProps = addPlantProps;
    const texture = new Texture();
    texture.image = { width: 400, height: 200 };
    p.config.imgScale = 10;
    const cloneTexture = jest.spyOn(texture, "clone");
    loader.mockResolvedValueOnce(texture);

    const material = jest.spyOn(components, "MeshBasicMaterial");
    render(<ImageTexture {...p} />);
    await flushPhotos();

    expect(cloneTexture).toHaveBeenCalledTimes(1);
    const cropped = cloneTexture.mock.results[0].value as Texture;
    const photo = material.mock.calls.find(([props]) => props.map == cropped);
    material.mockRestore();
    expect(photo?.[0]).toMatchObject({ side: DoubleSide, forceSinglePass: true });
    expect(cropped.repeat.x).toBeLessThan(1);
    expect(cropped.offset.x).toBeGreaterThan(0);
    expect(texture.repeat.toArray()).toEqual([1, 1]);
    cloneTexture.mockRestore();
  });

  const setupPhoto = () => {
    const p = fakeProps();
    p.config.bedLengthOuter = 6100;
    p.config.bedWidthOuter = 2810;
    p.config.imgScale = 1;
    p.config.imgCenterX = 0;
    p.config.imgCenterY = 0;
    const image = fakeImage();
    image.body.attachment_url = "/photos/1.jpg";
    image.body.meta.x = 1;
    image.body.meta.y = 1;
    p.images = [image];
    p.addPlantProps = fakeAddPlantProps();
    p.addPlantProps.getConfigValue = key => key == "show_images";
    const texture = new Texture();
    texture.image = { width: 640, height: 480 };
    loader.mockResolvedValue(texture);
    const domElement = document.createElement("canvas");
    const gl = {
      domElement, initTexture: jest.fn(), copyTextureToTexture: jest.fn(),
    };
    hooks.mockImplementation(select => select({ gl, viewport: { dpr: 1 } }));
    return { p, image, texture, gl };
  };

  const stack = () => {
    const { p } = setupPhoto();
    p.images = [3, 2, 1].map(id => {
      const image = fakeImage();
      Object.assign(image.body, {
        id, attachment_url: `/${id}.jpg`, created_at: `2025-01-0${id}`,
        attachment_info: { width: 640, height: 480, content_type: "image/jpeg" },
      });
      image.body.meta.y = id == 2 ? 1000 : 0;
      return image;
    });
    const ap = fakeAddPlantProps();
    ap.getConfigValue = key => key == "show_images";
    return (hiddenImages: number[] = [], hoveredMapImage?: number) =>
      <ImageTexture {...p} addPlantProps={{
        ...ap, designer: { ...ap.designer, hiddenImages, hoveredMapImage },
      }} />;
  };

  it("prioritizes new photos across layers and loads revealed photos", async () => {
    const layer = stack();
    const { rerender } = render(layer([], 3));
    await flushPhotos();
    expect(loader.mock.calls).toEqual([["/3.jpg"], ["/2.jpg"]]);
    rerender(layer([3]));
    await flushPhotos();
    expect(loader.mock.calls).toEqual([["/3.jpg"], ["/2.jpg"], ["/1.jpg"]]);
    expect(screen.getAllByText("image")).toHaveLength(2);
  });

  it("reveals focused photos when the selection changes", async () => {
    const { p, image } = setupPhoto();
    const ap = fakeAddPlantProps();
    ap.getConfigValue = key => key == "show_images";
    const layer = (shownImages: number[]) =>
      <ImageTexture {...p} addPlantProps={{ ...ap, designer: {
        ...ap.designer, hideUnShownImages: true, shownImages,
      } }} />;
    const { rerender } = render(layer([]));
    await flushPhotos();
    expect(loader).not.toHaveBeenCalled();
    rerender(layer([image.body.id || 0]));
    await flushPhotos();
    expect(screen.getByText("image")).toBeInTheDocument();
  });

  it("shows the layer below a failed download", async () => {
    const layer = stack();
    loader.mockRejectedValueOnce(new Error("missing"));
    const warn = jest.spyOn(console, "error").mockImplementation(jest.fn());
    render(layer());
    await flushPhotos();
    warn.mockRestore();
    expect(loader.mock.calls).toEqual([["/3.jpg"], ["/2.jpg"], ["/1.jpg"]]);
    expect(screen.getAllByText("image")).toHaveLength(2);
  });

  it("reuses sampled levels across filters and frees deleted photos", async () => {
    const { p, gl } = setupPhoto();
    p.config.cropImages = false;
    const { rerender } = render(<ImageTexture {...p} />);
    await flushPhotos();
    const map = gl.copyTextureToTexture.mock.calls[0][1];
    const dispose = jest.spyOn(map, "dispose");
    rerender(<ImageTexture {...p} addPlantProps={undefined} />);
    expect(screen.queryByText("image")).toBeNull();
    rerender(<ImageTexture {...p} />);
    expect(screen.getByText("image")).toBeInTheDocument();
    p.config = { ...p.config, imgRotation: 45 };
    rerender(<ImageTexture {...p} />);
    expect(gl.initTexture).toHaveBeenCalledTimes(1);
    expect(dispose).not.toHaveBeenCalled();
    rerender(<ImageTexture {...p} images={[]} />);
    expect(dispose).toHaveBeenCalled();
  });

  it("shares a source across placements until the last one is removed", async () => {
    const { p, image, gl } = setupPhoto();
    const second = fakeImage();
    second.body.attachment_url = image.body.attachment_url;
    second.body.meta.x = 90;
    second.body.meta.y = 10;
    const { rerender } = render(<ImageTexture {...p} images={[image, second]} />);
    await flushPhotos();
    expect(screen.getAllByText("image")).toHaveLength(2);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(gl.initTexture).toHaveBeenCalledTimes(1);
    const dispose = jest.spyOn(gl.copyTextureToTexture.mock.calls[0][1], "dispose");
    rerender(<ImageTexture {...p} images={[second]} />);
    expect(screen.getByText("image")).toBeInTheDocument();
    expect(dispose).not.toHaveBeenCalled();
    rerender(<ImageTexture {...p} images={[]} />);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("skips a pending upload when a photo leaves the garden", async () => {
    const { p, gl } = setupPhoto();
    const { rerender } = render(<ImageTexture {...p} />);
    await Promise.resolve();
    expect(loader).toHaveBeenCalledTimes(1);
    rerender(<ImageTexture {...p} images={[]} />);
    await flushPhotos();
    expect(gl.initTexture).not.toHaveBeenCalled();
    rerender(<ImageTexture {...p} />);
    await flushPhotos();
    expect(loader).toHaveBeenCalledTimes(2);
    expect(gl.initTexture).toHaveBeenCalledTimes(1);
  });

  it("copies both sampled levels and restores them after context loss", async () => {
    const { p, texture, gl } = setupPhoto();
    const upload = texture.clone();
    const release = jest.spyOn(upload, "dispose");
    jest.spyOn(texture, "clone").mockReturnValue(upload);
    const { unmount } = render(<ImageTexture {...p} />);
    await flushPhotos();
    expect(gl.initTexture).toHaveBeenCalledWith(upload);
    const map = gl.copyTextureToTexture.mock.calls[0][1];
    expect(map).toBeInstanceOf(FramebufferTexture);
    expect(map.image).toMatchObject({ width: 160, height: 120 });
    expect(gl.copyTextureToTexture.mock.calls).toEqual([
      [upload, map, undefined, undefined, 2],
      [upload, map, undefined, undefined, 3, 1],
    ]);
    expect(release).toHaveBeenCalled();
    const dispose = jest.spyOn(map, "dispose");
    act(() => { gl.domElement.dispatchEvent(new Event("webglcontextrestored")); });
    await flushPhotos();
    expect(dispose).not.toHaveBeenCalled();
    expect(gl.initTexture).toHaveBeenCalledTimes(2);
    const restored = gl.copyTextureToTexture.mock.calls[2][1];
    expect(restored).not.toBe(map);
    const cleanup = jest.spyOn(restored, "dispose");
    unmount();
    expect(cleanup).toHaveBeenCalled();
  });

  it("retries a failed download when the photo is shown again", async () => {
    const { p, gl } = setupPhoto();
    loader.mockRejectedValueOnce(new Event("error"));
    const warn = jest.spyOn(console, "error").mockImplementation(jest.fn());
    const { rerender } = render(<ImageTexture {...p} />);
    await flushPhotos();
    warn.mockRestore();
    expect(screen.queryByText("image")).toBeNull();
    rerender(<ImageTexture {...p} addPlantProps={undefined} />);
    rerender(<ImageTexture {...p} />);
    await flushPhotos();
    expect(screen.getByText("image")).toBeInTheDocument();
    expect(loader).toHaveBeenCalledTimes(2);
    expect(gl.initTexture).toHaveBeenCalledTimes(1);
  });

  it("only shows a mismatched source while highlighted", async () => {
    const { p, image } = setupPhoto();
    p.config.imgCenterX = 100;
    const ap = fakeAddPlantProps();
    ap.getConfigValue = key => key == "show_images";
    ap.designer.hoveredMapImage = image.body.id;
    const { rerender } = render(<ImageTexture {...p} addPlantProps={ap} />);
    await flushPhotos();
    expect(screen.getByText("image")).toBeInTheDocument();
    rerender(<ImageTexture {...p} />);
    expect(screen.queryByText("image")).toBeNull();
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("releases an incomplete upload and accepts a replacement photo", async () => {
    const { p, image, gl } = setupPhoto();
    const release = jest.fn();
    const warn = jest.spyOn(console, "error").mockImplementation(jest.fn());
    gl.copyTextureToTexture
      .mockImplementationOnce((source: Texture, map: Texture) => {
        source.addEventListener("dispose", release);
        map.addEventListener("dispose", release);
      })
      .mockImplementationOnce(() => { throw new Error("copy failed"); });
    const { rerender } = render(<ImageTexture {...p} />);
    await flushPhotos();
    warn.mockRestore();
    expect(release).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("image")).toBeNull();
    const updated = { ...image, body: {
      ...image.body, attachment_url: "/photos/replacement.jpg",
    } };
    rerender(<ImageTexture {...p} images={[updated]} />);
    await flushPhotos();
    expect(screen.getByText("image")).toBeInTheDocument();
  });

  it("keeps the source resolution for unsuitable mip levels", () => {
    const texture = new Texture();
    texture.image = { width: 641, height: 480 };
    expect(getPhotoMap(texture, 2).image).toBe(texture.image);
    texture.image = { width: 640, height: 4 };
    expect(getPhotoMap(texture, 2).image).toBe(texture.image);
    texture.image = { width: 640, height: 480 };
    expect(getPhotoMap(texture, 2, undefined, 512).image).toBe(texture.image);
  });

  it("updates the photo material when crop and clipping change", async () => {
    const p = fakeProps();
    p.config.imgCenterX = 0;
    p.config.imgCenterY = 0;
    p.config.imgRotation = 45;
    p.config.imgScale = 10;
    p.config.cropImages = true;
    p.config.clipImages = true;
    const image = fakeImage();
    image.body.meta.x = 1;
    image.body.meta.y = 1;
    p.images = [image];
    p.addPlantProps = fakeAddPlantProps();
    p.addPlantProps.getConfigValue = key => key == "show_images";
    const texture = new Texture();
    texture.image = { width: 400, height: 200 };
    loader.mockResolvedValue(texture);
    const material = jest.spyOn(components, "MeshBasicMaterial")
      .mockImplementation(props => props.forceSinglePass
        ? <div data-testid="photo" />
        : <div />);
    const { rerender } = render(<ImageTexture {...p} />);
    await flushPhotos();
    const circular = screen.getByTestId("photo");
    p.config = { ...p.config, cropImages: false };
    rerender(<ImageTexture {...p} />);
    await flushPhotos();
    const clipped = screen.getByTestId("photo");
    expect(clipped).not.toBe(circular);
    p.config = { ...p.config, clipImages: false };
    rerender(<ImageTexture {...p} />);
    expect(screen.getByTestId("photo")).not.toBe(clipped);
    material.mockRestore();
  });

  it("crops camera images when enabled", () => {
    expect(get3DImageCrop({
      enabled: true,
      imageRotation: 20,
      imageWidth: 400,
      imageHeight: 200,
      imageScale: 0.5,
    })).toEqual({
      circle: false,
      width: 153.5,
      height: 53.5,
      repeat: [0.7675, 0.535],
      offset: [0.11625, 0.2325],
    });
    expect(get3DImageCrop({
      enabled: false,
      imageRotation: 20,
      imageWidth: 400,
      imageHeight: 200,
      imageScale: 0.5,
    })).toBeUndefined();
    expect(get3DImageCrop({
      enabled: true,
      imageRotation: 45,
      imageWidth: 400,
      imageHeight: 200,
      imageScale: 0.5,
    })).toEqual(expect.objectContaining({
      circle: true,
      width: 100,
      height: 100,
    }));
  });

  it("applies crop and clipping textures", () => {
    const source = new Texture();
    const cropped = getPhotoMap(source, 0, {
      circle: false,
      width: 100,
      height: 50,
      repeat: [0.5, 0.25],
      offset: [0.25, 0.375],
    });
    expect(cropped).not.toBe(source);
    expect(cropped.repeat.toArray()).toEqual([0.5, 0.25]);
    expect(cropped.offset.toArray()).toEqual([0.25, 0.375]);
    expect(cropped.version).toBeGreaterThan(0);

    const config = { botSizeX: 1000, botSizeY: 500, clipImages: true };
    const planes = getImageClippingPlanes(config) || [];
    expect(planes).toHaveLength(4);
    expect(planes.every(plane =>
      plane.distanceToPoint(new Vector3(500, 250, 0)) >= 0)).toBeTruthy();
    expect(planes.some(plane =>
      plane.distanceToPoint(new Vector3(1001, 250, 0)) < 0)).toBeTruthy();
    expect(getImageClippingPlanes({ ...config, clipImages: false }))
      .toBeUndefined();

    const mask = createCircleCropMask();
    const maskData = mask.image.data as Uint8Array;
    expect(maskData[0]).toEqual(0);
    const center = (32 * 64 + 32) * 4;
    expect(maskData[center]).toEqual(255);
  });

  it("shares one plane across photos and keeps the highlight border", async () => {
    const p = fakeProps();
    p.config.imgCenterX = 0;
    p.config.imgCenterY = 0;
    const img0 = fakeImage();
    img0.body.meta.x = 1;
    img0.body.meta.y = 1;
    img0.body.id = 1;
    const img1 = fakeImage();
    img1.body.meta.x = 1;
    img1.body.meta.y = 1;
    img1.body.id = 2;
    const img2 = fakeImage();
    img2.body.meta.x = 101;
    img2.body.meta.y = 1;
    img2.body.id = 3;
    p.images = [img0, img1, img2];
    const apProps = fakeAddPlantProps();
    apProps.designer.hoveredMapImage = 1;
    const config = fakeWebAppConfig();
    config.body.show_images = true;
    config.body.photo_filter_begin = "";
    config.body.photo_filter_end = "";
    apProps.getConfigValue = x => config.body[x];
    p.addPlantProps = apProps;
    const mesh = jest.spyOn(components, "Mesh");
    const { rerender } = render(<ImageTexture {...p} />);
    await flushPhotos();
    const photos = mesh.mock.calls.map(([props]) => props)
      .filter(props => props.name == "image");
    mesh.mockRestore();
    expect(photos).toHaveLength(3);
    expect(photos[0].geometry).toBeInstanceOf(PlaneGeometry);
    expect(new Set(photos.map(photo => photo.geometry)).size).toEqual(1);
    expect(photos[0].position).not.toEqual(photos[2].position);
    expect(screen.getAllByText("image-border").length).toEqual(1);
    expect(document.querySelector(".render-texture"))
      .toHaveAttribute("data-frames", "1");
    rerender(<ImageTexture {...p} config={{ ...p.config, lightsDebug: true }} />);
    expect(document.querySelectorAll(".decal")).toHaveLength(4);
  });

  it("renders when images missing", () => {
    const p = fakeProps();
    p.images = [];
    render(<ImageTexture {...p} />);
    expect(screen.queryAllByText("image").length).toEqual(0);
  });

  it("counts soil texture renders", () => {
    let view: TestRenderer.ReactTestRenderer | undefined;
    TestRenderer.act(() => {
      view = TestRenderer.create(<ImageTexture {...fakeProps()} />);
    });
    const soilPlane = view?.root.findAllByProps({ className: "plane" })[0];
    expect(soilPlane).toBeDefined();
    soilPlane?.props.onBeforeRender();
    TestRenderer.act(() => view?.unmount());
  });

  it("doesn't render images without coordinates", () => {
    const p = fakeProps();
    p.config.imgCenterX = 0;
    p.config.imgCenterY = 0;
    const img0 = fakeImage();
    img0.body.meta.x = undefined;
    img0.body.meta.y = 1;
    p.images = [img0];
    const apProps = fakeAddPlantProps();
    const config = fakeWebAppConfig();
    config.body.show_images = true;
    config.body.photo_filter_begin = "";
    config.body.photo_filter_end = "";
    apProps.getConfigValue = x => config.body[x];
    p.addPlantProps = apProps;

    render(<ImageTexture {...p} />);

    expect(screen.queryAllByText("image").length).toEqual(0);
  });

  it("doesn't render placeholder images", async () => {
    const p = fakeProps();
    p.config.imgCenterX = 0;
    p.config.imgCenterY = 0;
    const img0 = fakeImage();
    img0.body.meta.x = 1;
    img0.body.meta.y = 1;
    img0.body.attachment_url = "placeholder";
    const img1 = fakeImage();
    img1.body.meta.x = 1;
    img1.body.meta.y = 1;
    img1.body.attachment_url = "mock_load_error";
    const img2 = fakeImage();
    img2.body.meta.x = 1;
    img2.body.meta.y = 1;
    p.images = [img0, img1, img2];
    const apProps = fakeAddPlantProps();
    const config = fakeWebAppConfig();
    config.body.show_images = true;
    config.body.photo_filter_begin = "";
    config.body.photo_filter_end = "";
    apProps.getConfigValue = x => config.body[x];
    p.addPlantProps = apProps;
    render(<ImageTexture {...p} />);
    await flushPhotos();
    expect(screen.getAllByText("image").length).toEqual(1);
  });

  it("doesn't render images that don't match calibration", async () => {
    const p = fakeProps();
    p.config.imgCenterX = 100;
    p.config.imgCenterY = 100;
    const img0 = fakeImage();
    img0.body.meta.x = 1;
    img0.body.meta.y = 1;
    p.images = [img0];
    const apProps = fakeAddPlantProps();
    const config = fakeWebAppConfig();
    config.body.show_images = true;
    config.body.photo_filter_begin = "";
    config.body.photo_filter_end = "";
    apProps.getConfigValue = x => config.body[x];
    p.addPlantProps = apProps;
    render(<ImageTexture {...p} />);
    await flushPhotos();
    expect(screen.queryAllByText("image").length).toEqual(0);
  });

  it("doesn't rotate images that are already rotated", async () => {
    const p = fakeProps();
    p.config.imgCenterX = 0;
    p.config.imgCenterY = 0;
    const img0 = fakeImage();
    img0.body.meta.x = 1;
    img0.body.meta.y = 1;
    img0.body.meta.name = "already_rotated";
    img0.body.id = 1;
    p.images = [img0];
    const apProps = fakeAddPlantProps();
    const config = fakeWebAppConfig();
    config.body.show_images = true;
    config.body.photo_filter_begin = "";
    config.body.photo_filter_end = "";
    apProps.getConfigValue = x => config.body[x];
    p.addPlantProps = apProps;
    render(<ImageTexture {...p} />);
    await flushPhotos();
    expect(screen.queryAllByText("image").length).toEqual(1);
  });

  it("renders one soil frame on mount and another when photos arrive", async () => {
    mockDemo = true;
    const p = fakeProps();
    p.config.imgCenterX = 0;
    p.config.imgCenterY = 0;
    const img0 = fakeImage();
    img0.body.meta.x = 1;
    img0.body.meta.y = 1;
    img0.body.attachment_url = "foo/soil.png";
    p.images = [img0];
    const apProps = fakeAddPlantProps();
    const config = fakeWebAppConfig();
    config.body.show_images = true;
    config.body.photo_filter_begin = "";
    config.body.photo_filter_end = "";
    apProps.getConfigValue = x => config.body[x];
    p.addPlantProps = apProps;
    const renderTexture = jest.spyOn(drei, "RenderTexture");
    render(<ImageTexture {...p} />);
    await flushPhotos();
    expect(screen.getByText("image")).toBeInTheDocument();
    expect(loader).toHaveBeenCalledWith("/soil.png");
    expect(renderTexture.mock.calls.map(([props]) => props.frames))
      .toEqual([1, 1]);
    renderTexture.mockRestore();
  });

  it("reuses the layer on point hover and applies photo visibility", async () => {
    const p = fakeProps();
    p.config.imgCenterX = 0;
    p.config.imgCenterY = 0;
    const image = fakeImage();
    image.body.id = 42;
    image.body.meta.x = 1;
    image.body.meta.y = 1;
    p.images = [image];
    const addPlantProps = fakeAddPlantProps();
    const config = fakeWebAppConfig();
    config.body.show_images = true;
    config.body.photo_filter_begin = "";
    config.body.photo_filter_end = "";
    addPlantProps.getConfigValue = key => config.body[key];
    const { rerender } = render(
      <ImageTexture {...p} addPlantProps={addPlantProps} />);
    await flushPhotos();
    expect(screen.getByText("image")).toBeInTheDocument();

    const designer = { ...addPlantProps.designer, hoveredPoint: "weed" };
    loader.mockClear();
    rerender(<ImageTexture {...p} addPlantProps={{ ...addPlantProps, designer }} />);
    expect(loader).not.toHaveBeenCalled();

    rerender(<ImageTexture {...p} addPlantProps={{
      ...addPlantProps, designer: { ...designer, hiddenImages: [42] },
    }} />);
    expect(screen.queryByText("image")).toBeNull();
  });

  it.each([false, true])("keeps photo order, demo = %s", async demo => {
    mockDemo = demo;
    const p = fakeProps();
    p.config.imgCenterX = 0;
    p.config.imgCenterY = 0;
    p.images = [1, 2, 3].map(id => {
      const image = fakeImage();
      image.body.id = id;
      image.body.attachment_url = demo ? "/soil.png" : `/photos/${id}.jpg`;
      image.body.meta.x = 1;
      image.body.meta.y = 1;
      return image;
    });
    const ap = fakeAddPlantProps();
    ap.getConfigValue = key => key == "show_images" ? true : undefined;
    const layer = (hoveredMapImage?: number) =>
      <ImageTexture {...p} addPlantProps={{
        ...ap, designer: { ...ap.designer, hoveredMapImage },
      }} />;
    const mesh = jest.spyOn(components, "Mesh");
    const { rerender } = render(layer());
    await flushPhotos();
    const target = document.querySelector(".render-texture");
    const orders = () => mesh.mock.calls.map(([props]) => props.renderOrder);
    const [oldest, middle, newest] = orders();
    expect(oldest).toBeLessThan(middle!);
    expect(middle).toBeLessThan(newest!);
    expect(newest).toBeLessThan(0);
    mesh.mockClear();
    rerender(layer(2));
    expect(orders()).toEqual([0]);
    expect(screen.getByText("image-border")).toBeInTheDocument();
    mesh.mockClear();
    rerender(layer());
    expect(orders()).toEqual([middle]);
    mesh.mockClear();
    const next = fakeImage();
    next.body.attachment_url = demo ? "/soil.png" : "/photos/next.jpg";
    next.body.meta.x = 50;
    next.body.meta.y = 60;
    p.images = [next, ...p.images];
    rerender(layer());
    await flushPhotos();
    expect(loader).toHaveBeenCalledTimes(demo ? 1 : 4);
    expect(orders()).toHaveLength(1);
    expect(orders()[0]).toBeGreaterThan(newest!);
    expect(orders()[0]).toBeLessThan(0);
    expect(screen.queryByText("image-border")).toBeNull();
    expect(document.querySelector(".render-texture")).toBe(target);
    mesh.mockRestore();
  });

  it("adds and filters photos without replacing others", async () => {
    const p = fakeProps();
    p.config.imgCenterX = 0;
    p.config.imgCenterY = 0;
    const ap = fakeAddPlantProps();
    ap.getConfigValue = key => key == "show_images" ? true : undefined;
    const [first, second] = [1, 2].map(id => {
      const image = fakeImage();
      image.body.id = id;
      image.body.meta.x = 1;
      image.body.meta.y = 1;
      image.body.attachment_url = `/photos/${id}.jpg`;
      return image;
    });
    const pending = { ...second, body: {
      ...second.body, attachment_url: "/placeholder_farmbot.jpg?text=Processing",
    } };
    const { rerender } = render(<ImageTexture {...p}
      images={[first, pending]} addPlantProps={ap} />);
    await flushPhotos();
    const photo = screen.getByText("image");
    rerender(<ImageTexture {...p} images={[first, second]} addPlantProps={ap} />);
    await flushPhotos();
    expect(screen.getAllByText("image")).toHaveLength(2);
    rerender(<ImageTexture {...p} images={[first, second]} addPlantProps={{
      ...ap, designer: { ...ap.designer, hiddenImages: [2] },
    }} />);
    expect(screen.getByText("image")).toBe(photo);
    const updated = { ...first, body: {
      ...first.body, attachment_url: "/photos/replacement.jpg",
    } };
    rerender(<ImageTexture {...p} images={[updated]} addPlantProps={ap} />);
    await flushPhotos();
    expect(screen.getByText("image")).not.toBe(photo);
  });

  it("refreshes the soil for data changes independently of save state", () => {
    const p = fakeProps();
    const photo = fakeImage();
    const reading = fakeSensorReading();
    const sensor = fakeSensor();
    p.images = [photo];
    p.sensors = [sensor];
    p.sensorReadings = [reading];
    const layer = jest.spyOn(drei, "RenderTexture");
    const { rerender } = render(<ImageTexture {...p} />);
    layer.mockClear();
    p.images = [{ ...photo, specialStatus: SpecialStatus.SAVING }];
    p.sensorReadings = [{ ...reading, specialStatus: SpecialStatus.DIRTY }];
    p.sensors = [{ ...sensor, body: { ...sensor.body, label: "South" } }];
    rerender(<ImageTexture {...p} />);
    expect(layer).not.toHaveBeenCalled();
    p.sensors = [{ ...sensor, body: { ...sensor.body, pin: 91 } }];
    rerender(<ImageTexture {...p} />);
    expect(layer).toHaveBeenCalledTimes(1);
    p.sensorReadings = [{
      ...reading, body: { ...reading.body, value: 735 },
    }];
    rerender(<ImageTexture {...p} />);
    expect(layer).toHaveBeenCalledTimes(2);
    layer.mockRestore();
  });

  it("refreshes moisture overlays on the same soil surface", async () => {
    const { p, image } = setupPhoto();
    image.body.meta.z = 0;
    const filter = jest.spyOn(imageLayer, "filterImages");
    const mesh = jest.spyOn(components, "InstancedMesh")
      .mockImplementation(({ count }) => <div data-testid="layer">{count}</div>);
    const { rerender } = render(<ImageTexture {...p} />);
    await flushPhotos();
    const photo = screen.getByText("image");
    const target = document.querySelector(".render-texture");
    mesh.mockClear();
    p.sensors = [fakeSensor()];
    rerender(<ImageTexture {...p} />);
    expect(mesh).toHaveBeenCalled();
    p.sensorReadings = [fakeSensorReading()];
    rerender(<ImageTexture {...p} />);
    expect(screen.getAllByTestId("layer")).toHaveLength(2);
    expect(screen.getAllByTestId("layer")[0]).toHaveTextContent("1");
    rerender(<ImageTexture {...p} showMoistureMap={false} />);
    expect(screen.getByTestId("layer")).toHaveTextContent("1");
    rerender(<ImageTexture {...p} showMoistureMap={false}
      showMoistureReadings={false} />);
    expect(screen.queryByTestId("layer")).toBeNull();
    expect(document.querySelector(".render-texture")).toBe(target);
    expect(screen.getByText("image")).toBe(photo);
    expect(filter).toHaveBeenCalledTimes(1);
    rerender(<ImageTexture {...p} env={{ CAMERA_CALIBRATION_camera_z: "50" }} />);
    expect(filter).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("image")).toBeNull();
    filter.mockRestore();
    mesh.mockRestore();
  });

  it("memoizes texture setup across unrelated config churn", async () => {
    const p = fakeProps();
    p.config.imgCenterX = 0;
    p.config.imgCenterY = 0;
    const img0 = fakeImage();
    img0.body.meta.x = 1;
    img0.body.meta.y = 1;
    p.images = [img0];
    const apProps = fakeAddPlantProps();
    const config = fakeWebAppConfig();
    config.body.show_images = true;
    config.body.photo_filter_begin = "";
    config.body.photo_filter_end = "";
    apProps.getConfigValue = x => config.body[x];
    p.addPlantProps = apProps;
    const mesh = jest.spyOn(components, "Mesh");
    const { rerender } = render(<ImageTexture {...p} />);
    await flushPhotos();
    mesh.mockClear();
    rerender(<ImageTexture {...p} config={{
      ...p.config,
      heading: p.config.heading + 10,
      label: "unrelated config churn",
    }} />);
    expect(mesh).not.toHaveBeenCalled();
    rerender(<ImageTexture {...p} config={{
      ...p.config,
      mirrorX: !p.config.mirrorX,
    }} />);

    expect(mesh).toHaveBeenCalled();
    mesh.mockRestore();
  });

  it("reuses image wrappers across soil brightness churn", async () => {
    const p = fakeProps();
    p.config.imgCenterX = 0;
    p.config.imgCenterY = 0;
    const img0 = fakeImage();
    img0.body.meta.x = 1;
    img0.body.meta.y = 1;
    img0.body.attachment_url = "https://example.com/image-0.jpg";
    const img1 = fakeImage();
    img1.body.meta.x = 2;
    img1.body.meta.y = 2;
    img1.body.attachment_url = "https://example.com/image-1.jpg";
    p.images = [img0, img1];
    const apProps = fakeAddPlantProps();
    const config = fakeWebAppConfig();
    config.body.show_images = true;
    config.body.photo_filter_begin = "";
    config.body.photo_filter_end = "";
    apProps.getConfigValue = x => config.body[x];
    p.addPlantProps = apProps;
    const mesh = jest.spyOn(components, "Mesh");

    const { rerender } = render(<ImageTexture {...p} />);
    await flushPhotos();
    mesh.mockClear();
    rerender(<ImageTexture {...p} config={{
      ...p.config,
      soilBrightness: p.config.soilBrightness + 1,
    }} />);
    const callsAfterSoilChurn = mesh.mock.calls.length;
    rerender(<ImageTexture {...p} config={{
      ...p.config,
      imgScale: p.config.imgScale + 0.1,
    }} />);

    expect(callsAfterSoilChurn).toEqual(0);
    expect(mesh.mock.calls.length).toBeGreaterThan(callsAfterSoilChurn);
    mesh.mockRestore();
  });
});

describe("splitFilteredImages()", () => {
  it("separates highlighted images in existing order", () => {
    const img0 = fakeImage();
    const img1 = fakeImage();
    const img2 = fakeImage();
    const images = [
      { ...img0, highlighted: false },
      { ...img1, highlighted: true },
      { ...img2, highlighted: false },
    ];

    const result = splitFilteredImages(images);

    expect(result.imageArray).toEqual([images[0], images[2]]);
    expect(result.lastImageArray).toEqual([images[1]]);
  });
});

describe("extraRotation()", () => {
  it.each<[string, number]>([
    ["TOP_LEFT", 90],
    ["TOP_RIGHT", -180],
    ["BOTTOM_LEFT", 0],
    ["BOTTOM_RIGHT", -90],
  ])("returns extra rotation amount for %s", (value, result) => {
    const config = clone(INITIAL);
    config.imgOrigin = value;
    expect(extraRotation(config)).toEqual(result);
  });
});

describe("getMirrorTextureProps()", () => {
  it("returns mirrored repeat and offset", () => {
    const config = clone(INITIAL);
    config.mirrorX = true;
    config.mirrorY = true;
    expect(getMirrorTextureProps(config)).toEqual({
      repeat: [-1, -1],
      offset: [1, 1],
    });
  });
});

describe("getImagePosition()", () => {
  it("pre-mirrors image position while keeping offsets", () => {
    const config = clone(INITIAL);
    config.botSizeX = 1000;
    config.botSizeY = 500;
    config.imgOffsetX = 10;
    config.imgOffsetY = 20;
    config.mirrorX = true;
    config.mirrorY = true;
    expect(getImagePosition(config, 100, 200, 30, 40, 5))
      .toEqual([940, 360, 5]);
  });
});
