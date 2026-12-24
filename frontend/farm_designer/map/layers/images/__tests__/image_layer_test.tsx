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
  const setup = async () => {
    const requests: HTMLImageElement[] = [];
    jest.spyOn(window, "Image").mockImplementation(() => {
      const source = document.createElement("img");
      requests.push(source);
      return source;
    });
    const images = [3, 2, 1].map(id => {
      const image = fakeImage();
      Object.assign(image.body, {
        id, attachment_url: `/${id}.jpg`, created_at: `2025-01-0${id}`,
      });
      image.body.meta.x = id * 1000;
      return image;
    });
    const layer = () =>
      <svg><ImageLayer visible={true} images={images}
        mapTransformProps={fakeMapTransformProps()}
        cameraCalibrationData={fakeCameraCalibrationData()}
        getConfigValue={() => undefined}
        designer={fakeDesignerState()} /></svg>;
    const result = render(layer());
    await act(async () => { await Promise.resolve(); });
    return { requests, ...result };
  };

  it("loads newest first and paints oldest first", async () => {
    const { requests, container } = await setup();
    const urls = () => requests.map(img => img.getAttribute("src"));
    expect(urls()).toEqual(["/3.jpg", "/2.jpg", "/1.jpg"]);
    act(() => requests.forEach(img => {
      img.width = 640;
      img.height = 480;
      img.dispatchEvent(new Event("load"));
    }));
    const painted = Array.from(container.querySelectorAll("#image-layer g"));
    expect(painted.map(el => el.id)).toEqual(["image-1", "image-2", "image-3"]);
  });
});
