import React from "react";
import { filterImages, ImageLayer, ImageLayerProps } from "../image_layer";
import { act, render } from "@testing-library/react";
import {
  fakeImage, fakeWebAppConfig,
} from "../../../../../__test_support__/fake_state/resources";
import {
  fakeMapTransformProps,
} from "../../../../../__test_support__/map_transform_props";
import {
  fakeCameraCalibrationData,
} from "../../../../../__test_support__/fake_camera_data";
import {
  fakeDesignerState,
} from "../../../../../__test_support__/fake_designer_state";
import { MapImage } from "../map_image";

describe("<ImageLayer/>", () => {
  let mockConfig = fakeWebAppConfig();

  beforeEach(() => {
    jest.spyOn(MapImage.prototype, "render")
      .mockImplementation(() => <g className={"map-image"} />);
    mockConfig = fakeWebAppConfig();
    mockConfig.body.photo_filter_begin = "";
    mockConfig.body.photo_filter_end = "";
    mockConfig.body.clip_image_layer = false;
  });

  function fakeProps(): ImageLayerProps {
    const image = fakeImage();
    image.body.meta.z = 0;
    image.body.meta.name = "rotated_image";
    return {
      visible: true,
      images: [image],
      mapTransformProps: fakeMapTransformProps(),
      cameraCalibrationData: fakeCameraCalibrationData(),
      getConfigValue: key => mockConfig.body[key],
      designer: fakeDesignerState(),
    };
  }

  it("shows images", () => {
    const p = fakeProps();
    const { container } = render(<svg><ImageLayer {...p} /></svg>);
    const layer = container.querySelector("#image-layer");
    if (!layer) { throw new Error("Missing image layer"); }
    expect(layer.querySelectorAll(".map-image").length).toEqual(1);
    expect((layer.getAttribute("clip-path") ?? undefined)).toBeUndefined();
  });

  it("handles missing id", () => {
    const p = fakeProps();
    p.images[0].body.id = undefined;
    p.designer.hoveredMapImage = 1;
    p.designer.alwaysHighlightImage = true;
    p.designer.shownImages = [1];
    const { container } = render(<svg><ImageLayer {...p} /></svg>);
    const layer = container.querySelector("#image-layer");
    if (!layer) { throw new Error("Missing image layer"); }
    expect(layer.querySelectorAll(".map-image").length).toEqual(1);
  });

  it("shows hovered image", () => {
    const p = fakeProps();
    p.images[0].body.id = 1;
    p.designer.alwaysHighlightImage = true;
    p.designer.shownImages = [1];
    const { container } = render(<svg><ImageLayer {...p} /></svg>);
    const layer = container.querySelector("#image-layer");
    if (!layer) { throw new Error("Missing image layer"); }
    expect(layer.querySelectorAll(".map-image").length).toEqual(1);
  });

  it("toggles visibility off", () => {
    const p = fakeProps();
    p.visible = false;
    const { container } = render(<svg><ImageLayer {...p} /></svg>);
    const layer = container.querySelector("#image-layer");
    if (!layer) { throw new Error("Missing image layer"); }
    expect(layer.querySelectorAll(".map-image").length).toEqual(0);
  });

  it("filters old images: newer than", () => {
    const p = fakeProps();
    p.images[0].body.created_at = "2018-01-22T05:00:00.000Z";
    mockConfig.body.photo_filter_begin = "2018-01-23T05:00:00.000Z";
    const { container } = render(<svg><ImageLayer {...p} /></svg>);
    const layer = container.querySelector("#image-layer");
    if (!layer) { throw new Error("Missing image layer"); }
    expect(layer.querySelectorAll(".map-image").length).toEqual(0);
  });

  it("filters old images: older than", () => {
    const p = fakeProps();
    p.images[0].body.created_at = "2018-01-24T05:00:00.000Z";
    mockConfig.body.photo_filter_end = "2018-01-23T05:00:00.000Z";
    const { container } = render(<svg><ImageLayer {...p} /></svg>);
    const layer = container.querySelector("#image-layer");
    if (!layer) { throw new Error("Missing image layer"); }
    expect(layer.querySelectorAll(".map-image").length).toEqual(0);
  });

  it("clips layer", () => {
    const p = fakeProps();
    mockConfig.body.clip_image_layer = true;
    const { container } = render(<svg><ImageLayer {...p} /></svg>);
    const layer = container.querySelector("#image-layer");
    if (!layer) { throw new Error("Missing image layer"); }
    expect(layer.getAttribute("clip-path")).toEqual("url(#map-grid-clip-path)");
  });

  it("filters images in reverse order without mutating source order", () => {
    const p = fakeProps();
    const image1 = fakeImage();
    const image2 = fakeImage();
    image1.body.id = 1;
    image2.body.id = 2;
    image1.body.attachment_url = "https://example.com/1.jpg";
    image2.body.attachment_url = "https://example.com/2.jpg";
    p.images = [image1, image2];

    const filtered = filterImages({
      visible: true,
      images: p.images,
      designer: p.designer,
      getConfigValue: p.getConfigValue,
      calibrationZ: "0",
    });

    expect(filtered.map(image => image.body.id)).toEqual([2, 1]);
    expect(p.images.map(image => image.body.id)).toEqual([1, 2]);
  });

  it("doesn't highlight an image with a processing placeholder", () => {
    const p = fakeProps();
    const image = fakeImage();
    image.body.id = 1;
    image.body.attachment_url =
      "/placeholder_farmbot.jpg?text=Processing";
    p.images = [image];
    p.designer.alwaysHighlightImage = true;
    p.designer.shownImages = [1];

    const filtered = filterImages({
      visible: true,
      images: p.images,
      designer: p.designer,
      getConfigValue: p.getConfigValue,
      calibrationZ: "0",
    });

    expect(filtered).toEqual([]);
  });
});

describe("SVG photo loading", () => {
  const setup = async (highlightZ?: number, legacy = false) => {
    const requests: HTMLImageElement[] = [];
    jest.spyOn(window, "Image").mockImplementation(() => {
      const source = document.createElement("img");
      requests.push(source);
      return source;
    });
    const positions = legacy
      ? [[105, 105], [-105, 105], [105, -105], [-105, -105], [0, 0]]
      : [[0, 0], [1000, 0], [0, 0]];
    const images = positions.map(([x, y], index) => {
      const id = positions.length - index;
      const image = fakeImage();
      Object.assign(image.body, {
        id, attachment_url: `/${id}.jpg`, created_at: `2025-01-0${id}`,
        attachment_info: legacy
          ? { content_type: "image/jpeg" }
          : { width: 640, height: 480, content_type: "image/jpeg" },
      });
      image.body.meta = { x, y, z: 0 };
      return image;
    });
    const calibration = fakeCameraCalibrationData();
    calibration.calibrationZ = "0";
    const designer = fakeDesignerState();
    if (highlightZ != undefined) {
      designer.hoveredMapImage = 3;
      images[0].body.meta.z = highlightZ;
    }
    const layer = (hiddenImages: number[] = [], center = calibration.center) =>
      <svg><ImageLayer visible={true} images={images}
        mapTransformProps={fakeMapTransformProps()}
        cameraCalibrationData={{ ...calibration, center }}
        getConfigValue={() => undefined}
        designer={{ ...designer, hiddenImages }} /></svg>;
    const result = render(layer());
    await act(async () => { await Promise.resolve(); });
    return { requests, layer, ...result };
  };

  it("loads newest first and reveals the next layer when filtered", async () => {
    const { requests, container, rerender, layer } = await setup();
    const urls = () => requests.map(img => img.getAttribute("src"));
    expect(urls()).toEqual(["/3.jpg", "/2.jpg"]);
    act(() => requests.forEach(img => {
      img.width = 640;
      img.height = 480;
      img.dispatchEvent(new Event("load"));
    }));
    const painted = Array.from(container.querySelectorAll("#image-layer g"));
    expect(painted.map(el => el.id)).toEqual(["image-2", "image-3"]);
    rerender(layer([3]));
    await Promise.resolve();
    expect(urls()).toEqual(["/3.jpg", "/2.jpg", "/1.jpg"]);
  });

  it("does not hide a photo under a highlight at the wrong Z", async () => {
    const { requests } = await setup(100);
    expect(requests.map(img => img.getAttribute("src")))
      .toEqual(["/2.jpg", "/1.jpg"]);
  });

  it("rechecks the loaded size when the calibration changes", async () => {
    const { requests, layer, rerender } = await setup(undefined, true);
    act(() => requests.forEach((img, i) => {
      img.width = i ? 640 : 320;
      img.height = i ? 480 : 240;
      img.dispatchEvent(new Event("load"));
    }));
    rerender(layer([], { x: "320", y: "240" }));
    await Promise.resolve();
    expect(requests).toHaveLength(6);
    const bottom = requests[5];
    expect(bottom.getAttribute("src")).toEqual("/1.jpg");
    act(() => {
      bottom.width = 640;
      bottom.height = 480;
      bottom.dispatchEvent(new Event("load"));
    });
    expect(document.querySelector("#image-5")).toBeNull();
    expect(document.querySelector("#image-1")).toBeInTheDocument();
  });

  it("hides the fallback once a retry succeeds", async () => {
    const { requests, layer, rerender } = await setup();
    act(() => { requests[0].dispatchEvent(new Event("error")); });
    await Promise.resolve();
    rerender(layer([3]));
    rerender(layer());
    await Promise.resolve();
    const retry = requests[3];
    expect(retry.getAttribute("src")).toEqual("/3.jpg");
    act(() => {
      retry.width = 640;
      retry.height = 480;
      retry.dispatchEvent(new Event("load"));
    });
    expect(document.querySelectorAll("#image-layer image")).toHaveLength(2);
  });

  it.each(["error", "load"])("reveals photos under an invalid cover (%s)",
    async event => {
      const { requests } = await setup();
      act(() => { requests[0].dispatchEvent(new Event(event)); });
      await Promise.resolve();
      expect(requests[2].getAttribute("src")).toEqual("/1.jpg");
    });
});
