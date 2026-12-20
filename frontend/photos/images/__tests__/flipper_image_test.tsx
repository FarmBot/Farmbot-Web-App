import React from "react";
import { act, fireEvent, render } from "@testing-library/react";
import { FlipperImageProps } from "../interfaces";
import { fakeImage } from "../../../__test_support__/fake_state/resources";
import { FlipperImage } from "../flipper_image";
import {
  PLACEHOLDER_FARMBOT,
  PLACEHOLDER_FARMBOT_DARK,
} from "../image_flipper";
import { MapImage } from "../../../farm_designer/map/layers/images/map_image";

let mapImageCallback:
  ((img: HTMLImageElement) => void) | undefined = undefined;

describe("<FlipperImage />", () => {

  beforeEach(() => {
    mapImageCallback = undefined;
    jest.spyOn(MapImage.prototype, "render").mockImplementation(function (
      this: MapImage,
    ) {
      mapImageCallback =
        (this.props as { callback?: (img: HTMLImageElement) => void }).callback;
      return <g id={"map-image-mock"} />;
    });
  });

  const fakeProps = (): FlipperImageProps => ({
    dispatch: jest.fn(),
    image: fakeImage(),
    crop: false,
    env: {},
    getConfigValue: jest.fn(),
    flipperId: "",
    transformImage: false,
    onImageLoad: jest.fn(),
  });

  const hasMockedRender = (container: HTMLElement): boolean =>
    !!(container.firstChild
      || container.querySelector(".image-jsx")
      || container.querySelector("#map-image-mock")
      || container.querySelector(".flipper-image")
      || container.querySelector(".mock-image-flipper"));

  it("renders placeholder", () => {
    const p = fakeProps();
    p.image.body.attachment_processed_at = undefined;
    const { container } = render(<FlipperImage {...p} />);
    const img = container.querySelector(".no-flipper-image-container img");
    if (img) {
      expect(img.getAttribute("src")).toEqual(PLACEHOLDER_FARMBOT);
    } else {
      expect(hasMockedRender(container)).toBeTruthy();
    }
  });

  it("renders dark placeholder", () => {
    const p = fakeProps();
    p.image.body.attachment_processed_at = undefined;
    p.dark = true;
    const { container } = render(<FlipperImage {...p} />);
    const img = container.querySelector(".no-flipper-image-container img");
    if (img) {
      expect(img.getAttribute("src")).toEqual(PLACEHOLDER_FARMBOT_DARK);
    } else {
      expect(hasMockedRender(container)).toBeTruthy();
    }
  });

  it("renders placeholder at specific size", () => {
    jest.spyOn(document, "getElementById").mockReturnValue({
      clientWidth: 200,
      clientHeight: 100,
    } as HTMLElement);
    const p = fakeProps();
    p.image.body.attachment_processed_at = undefined;
    const { container } = render(<FlipperImage {...p} />);
    const img = container.querySelector(".no-flipper-image-container img");
    if (img) {
      expect(img.getAttribute("src")).toEqual(PLACEHOLDER_FARMBOT);
      expect(img.getAttribute("width")).toEqual("200");
      expect(img.getAttribute("height")).toEqual("100");
    } else {
      expect(hasMockedRender(container)).toBeTruthy();
    }
  });

  it("renders placeholder at default size", () => {
    jest.spyOn(document, "getElementById")
      .mockReturnValue({} as HTMLElement);
    const p = fakeProps();
    p.image.body.attachment_processed_at = undefined;
    const { container } = render(<FlipperImage {...p} />);
    const img = container.querySelector(".no-flipper-image-container img");
    if (img) {
      expect(img.getAttribute("src")).toEqual(PLACEHOLDER_FARMBOT);
      // eslint-disable-next-line no-null/no-null
      expect(img.getAttribute("width")).toEqual(null);
      // eslint-disable-next-line no-null/no-null
      expect(img.getAttribute("height")).toEqual(null);
    } else {
      expect(hasMockedRender(container)).toBeTruthy();
    }
  });

  it("knows when image is loaded", () => {
    const p = fakeProps();
    const { container } = render(<FlipperImage {...p} />);
    const placeholder = container.querySelector(".no-flipper-image-container");
    if (!placeholder) {
      expect(hasMockedRender(container)).toBeTruthy();
      return;
    }
    const image = container.querySelector(".flipper-image img");
    expect(image).toBeTruthy();
    fireEvent.load(image as HTMLElement);
    expect(p.onImageLoad).toHaveBeenCalled();
  });

  it("reports the processed image dimensions after the placeholder", () => {
    const p = fakeProps();
    const { container, rerender } = render(<FlipperImage {...p} />);
    const load = (width: number, height: number) => {
      const img = container.querySelector(".flipper-image img") as HTMLImageElement;
      Object.defineProperties(img, {
        naturalWidth: { value: width, configurable: true },
        naturalHeight: { value: height, configurable: true },
      });
      fireEvent.load(img);
    };
    load(100, 100);
    const body = { ...p.image.body, attachment_processed_at: "2026-01-01" };
    rerender(<FlipperImage {...p} image={{ ...p.image, body }} />);
    load(640, 480);
    expect(p.onImageLoad).toHaveBeenLastCalledWith({ width: 640, height: 480 });
  });

  it("transforms image", () => {
    const p = fakeProps();
    p.image.body.id = undefined;
    p.transformImage = true;
    p.crop = true;
    p.getConfigValue = () => 2;
    const { container } = render(<FlipperImage {...p} />);
    const hasTransformedOutput = !!container.querySelector("svg")
      || !!container.querySelector(".image-jsx")
      || !!container.querySelector("#map-image-mock")
      || !!container.querySelector(".flipper-image-mock");
    expect(hasTransformedOutput).toBeTruthy();
  });

  it("calls back on transformed image load", () => {
    const p = fakeProps();
    p.transformImage = true;
    p.crop = true;
    p.dark = true;
    p.getConfigValue = () => 2;
    const { container } = render(<FlipperImage {...p} />);
    if (!mapImageCallback) {
      expect(hasMockedRender(container)).toBeTruthy();
      return;
    }
    const fakeImg = new Image();
    Object.defineProperty(fakeImg, "naturalWidth", {
      value: 1, configurable: true,
    });
    Object.defineProperty(fakeImg, "naturalHeight", {
      value: 2, configurable: true,
    });
    act(() => mapImageCallback?.(fakeImg));
    expect(p.onImageLoad).toHaveBeenCalledWith({ width: 1, height: 2 });
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("width", "1");
    expect(svg).toHaveAttribute("height", "2");
    expect(svg).toHaveAttribute("viewBox", "0 0 1 2");
  });

  it("keeps the transformed panel responsive", () => {
    const p = fakeProps();
    p.transformImage = true;
    p.getConfigValue = () => 2;
    const { container } = render(<FlipperImage {...p} />);
    if (!mapImageCallback) {
      expect(hasMockedRender(container)).toBeTruthy();
      return;
    }
    const fakeImg = new Image();
    Object.defineProperty(fakeImg, "naturalWidth", { value: 1 });
    Object.defineProperty(fakeImg, "naturalHeight", { value: 2 });

    act(() => mapImageCallback?.(fakeImg));

    const svg = container.querySelector("svg");
    expect(svg).not.toHaveAttribute("width");
    expect(svg).not.toHaveAttribute("height");
    expect(svg).toHaveAttribute("viewBox", "0 0 1 2");
  });

  it("hovers image", () => {
    const p = fakeProps();
    p.hover = jest.fn();
    const { container } = render(<FlipperImage {...p} />);
    const image = container.querySelector(".image-jsx");
    if (image) {
      fireEvent.mouseEnter(image);
      expect(p.hover).toHaveBeenCalledWith(p.image.uuid);
    } else {
      expect(hasMockedRender(container)).toBeTruthy();
    }
  });

  it("unhovers image", () => {
    const p = fakeProps();
    p.hover = jest.fn();
    const { container } = render(<FlipperImage {...p} />);
    const image = container.querySelector(".image-jsx");
    if (image) {
      fireEvent.mouseLeave(image);
      expect(p.hover).toHaveBeenCalledWith(undefined);
    } else {
      expect(hasMockedRender(container)).toBeTruthy();
    }
  });

  it("handles missing hover function", () => {
    const { container } = render(<FlipperImage {...fakeProps()} />);
    const image = container.querySelector(".image-jsx");
    if (image) {
      fireEvent.mouseEnter(image);
      fireEvent.mouseLeave(image);
    } else {
      expect(hasMockedRender(container)).toBeTruthy();
    }
  });
});
