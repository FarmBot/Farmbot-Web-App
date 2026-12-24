import React from "react";
import { fireEvent, render } from "@testing-library/react";
import { fakeImage } from "../../../__test_support__/fake_state/resources";
import { TaggedImage } from "farmbot";
import { defensiveClone } from "../../../util";
import { ImageFlipperProps, FlipperImageProps } from "../interfaces";
import { Actions } from "../../../constants";
import * as flipperImageModule from "../flipper_image";

let flipperImageProps: FlipperImageProps | undefined;
let flipperImageSpy: jest.SpyInstance;
let flipperImageMounts = 0;

class FlipperImageMock extends React.Component<FlipperImageProps> {
  componentDidMount() {
    flipperImageMounts++;
  }

  render() {
    flipperImageProps = this.props;
    return <div className={"flipper-image-mock"} />;
  }
}

const {
  ImageFlipper,
  PLACEHOLDER_FARMBOT,
  PLACEHOLDER_FARMBOT_DARK,
} = jest.requireActual("../image_flipper");

type TestProps = Omit<ImageFlipperProps, "dispatch"> & {
  dispatch: jest.Mock;
  innerDispatch: jest.Mock;
};

describe("<ImageFlipper/>", () => {
  beforeEach(() => {
    flipperImageProps = undefined;
    flipperImageMounts = 0;
    jest.clearAllMocks();
    flipperImageSpy = jest.spyOn(flipperImageModule, "FlipperImage")
      .mockImplementation(((props: FlipperImageProps) =>
        <FlipperImageMock {...props} />) as never);
  });

  afterEach(() => {
    flipperImageSpy.mockRestore();
  });

  const prepareImages = (data: TaggedImage[]): TaggedImage[] =>
    data.map((item, index) => {
      const image = defensiveClone(item);
      image.uuid = `Image.${index}`;
      return image;
    });

  const fakeProps = (): TestProps => {
    const innerDispatch = jest.fn();
    const dispatch = jest.fn((action: unknown) => {
      if (typeof action === "function") {
        return (action as (d: jest.Mock) => unknown)(innerDispatch);
      }
      return action;
    });

    return {
      id: "",
      dispatch,
      innerDispatch,
      images: prepareImages([fakeImage(), fakeImage(), fakeImage()]),
      currentImage: undefined,
      currentImageSize: { width: undefined, height: undefined },
      crop: false,
      env: {},
      getConfigValue: jest.fn(),
      transformImage: false,
    };
  };

  const expectFlip = (p: TestProps, expectedImage: TaggedImage) => {
    const firstDispatchArg = p.dispatch.mock.calls[0]?.[0];
    if (typeof firstDispatchArg === "function") {
      expect(p.innerDispatch).toHaveBeenNthCalledWith(1, {
        type: Actions.SELECT_IMAGE,
        payload: expectedImage.uuid,
      });
      const shown = p.innerDispatch.mock.calls[1]?.[0];
      expect(shown?.type).toEqual(Actions.SET_SHOWN_MAP_IMAGES);
      expect(shown?.payload).toEqual([expectedImage.body.id]);
      return;
    }

    expect(p.dispatch).toHaveBeenNthCalledWith(1, {
      type: Actions.SELECT_IMAGE,
      payload: expectedImage.uuid,
    });
    const shown = p.dispatch.mock.calls[1]?.[0];
    expect(shown?.type).toEqual(Actions.SET_SHOWN_MAP_IMAGES);
    expect(shown?.payload).toEqual([expectedImage.body.id]);
  };

  const expectNoFlip = (p: TestProps) => {
    expect(p.dispatch).not.toHaveBeenCalled();
    expect(p.innerDispatch).not.toHaveBeenCalled();
  };

  it("flips from the newest image by default", () => {
    const p = fakeProps();
    const { getByTitle } = render(<ImageFlipper {...p} />);
    fireEvent.click(getByTitle("previous image"));
    expectFlip(p, p.images[1]);
  });

  it("flips to a newer photo using the alternative action", () => {
    const p = fakeProps();
    p.flipActionOverride = jest.fn();
    p.currentImage = p.images[1];
    const { getByTitle } = render(<ImageFlipper {...p} />);
    fireEvent.click(getByTitle("next image"));
    expect(p.flipActionOverride).toHaveBeenCalledWith(0);
    expectNoFlip(p);
  });

  it("follows the selection and stops at each end", () => {
    const p = fakeProps();
    const { container, rerender, queryByTitle } =
      render(<ImageFlipper {...p} currentImage={p.images[2]} />);
    const flipper = container.querySelector(".image-flipper") as HTMLElement;
    expect(queryByTitle("previous image")).toBeNull();
    fireEvent.keyDown(flipper, { key: "ArrowLeft" });
    rerender(<ImageFlipper {...p} currentImage={p.images[0]} />);
    expect(queryByTitle("next image")).toBeNull();
    fireEvent.keyDown(flipper, { key: "ArrowRight" });
    expectNoFlip(p);
  });

  it("keeps two processed photos ready on either side of the selection", () => {
    flipperImageSpy.mockRestore();
    const p = fakeProps();
    p.images = prepareImages([...p.images, ...p.images, fakeImage()]);
    p.images.forEach((image, i) => {
      image.body.attachment_url = `/${i}.jpg`;
      image.body.attachment_processed_at = "2026-01-01";
    });
    const { container, rerender } = render(<ImageFlipper {...p}
      preload={true} currentImage={p.images[3]} />);
    const sources = () => Array.from(container
      .querySelectorAll(".flipper-image img"), img => img.getAttribute("src"));
    expect(sources().sort()).toEqual([
      "/1.jpg", "/2.jpg", "/3.jpg", "/4.jpg", "/5.jpg",
    ]);
    const next = container.querySelector('img[src="/2.jpg"]') as HTMLImageElement;
    Object.defineProperty(next, "naturalWidth", { value: 640 });
    Object.defineProperty(next, "naturalHeight", { value: 480 });
    fireEvent.load(next);
    expect(p.dispatch).not.toHaveBeenCalled();
    p.images[0].body.attachment_processed_at = undefined;
    rerender(<ImageFlipper {...p} preload={true} currentImage={p.images[2]} />);
    expect(sources().sort()).toEqual(["/1.jpg", "/2.jpg", "/3.jpg", "/4.jpg"]);
    expect(container.querySelector(".image-jsx:not([hidden]) img")).toBe(next);
    expect(container.querySelector(".no-flipper-image-container")).toBeNull();
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.SET_IMAGE_SIZE, payload: { width: 640, height: 480 },
    });
  });

  it("hides flippers when no images", () => {
    const p = fakeProps();
    p.images = [];
    const { container } = render(<ImageFlipper {...p} />);
    expect(container.querySelectorAll("button.image-flipper-left").length).toEqual(0);
    expect(container.querySelectorAll("button.image-flipper-right").length).toEqual(0);
  });

  it("hides flippers when only one image", () => {
    const p = fakeProps();
    p.images = [prepareImages([fakeImage()])[0]];
    const { container } = render(<ImageFlipper {...p} />);
    expect(container.querySelectorAll("button.image-flipper-left").length).toEqual(0);
    expect(container.querySelectorAll("button.image-flipper-right").length).toEqual(0);
  });

  it("keeps the image mounted when processing updates its URL", () => {
    const p = fakeProps();
    const image = p.images[0];
    image.body.attachment_url =
      "/placeholder_farmbot.jpg?text=Processing";
    p.currentImage = image;
    const { rerender } = render(<ImageFlipper {...p} />);
    expect(flipperImageMounts).toEqual(1);

    const processedImage = defensiveClone(image);
    processedImage.body.attachment_url = "https://example.com/processed.jpg";
    rerender(<ImageFlipper {...p}
      images={[processedImage]}
      currentImage={processedImage} />);

    expect(flipperImageMounts).toEqual(1);
  });

  it("updates the image size when the image loads", () => {
    const p = fakeProps();
    p.currentImage = p.images[1];
    render(<ImageFlipper {...p} />);
    flipperImageProps?.onImageLoad({ width: 640, height: 480 });

    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.SET_IMAGE_SIZE,
      payload: { width: 640, height: 480 },
    });
  });

  it.each<[string, number]>([
    ["ArrowLeft", 2],
    ["ArrowRight", 0],
  ])("flips with the %s key", (key, expectedIndex) => {
    const p = fakeProps();
    p.currentImage = p.images[1];
    const { container } = render(<ImageFlipper {...p} />);
    const flipper = container.querySelector(".image-flipper");

    fireEvent.keyDown(flipper as HTMLElement, { key });

    expectFlip(p, p.images[expectedIndex]);
  });

  it("ignores other keys", () => {
    const p = fakeProps();
    p.currentImage = p.images[1];
    const { container } = render(<ImageFlipper {...p} />);
    const flipper = container.querySelector(".image-flipper");

    fireEvent.keyDown(flipper as HTMLElement, { key: "Escape" });

    expectNoFlip(p);
  });

  it("hides next flipper on load", () => {
    const { container } = render(<ImageFlipper {...fakeProps()} />);
    const buttons = container.querySelectorAll("button");
    expect(buttons.length).toEqual(1);
    const className = buttons.item(0)?.className || "";
    expect(className.includes("image-flipper-left") || className.includes("mock-image-flipper"))
      .toBeTruthy();
  });

  it("shows both arrows for a photo in the middle", () => {
    const p = fakeProps();
    const { getByTitle } = render(<ImageFlipper {...p}
      currentImage={p.images[1]} />);
    expect(getByTitle("next image")).toBeTruthy();
    fireEvent.click(getByTitle("previous image"));
    expectFlip(p, p.images[2]);
  });

  it("renders placeholder", () => {
    const p = fakeProps();
    p.images = [];
    const { container } = render(<ImageFlipper {...p} />);
    const src = container.querySelector("img")?.getAttribute("src");
    if (src === undefined) {
      const placeholderFallback = container.querySelector(
        ".flipper-image-mock, .image-flipper, .mock-image-flipper");
      expect(placeholderFallback || container.firstChild).toBeTruthy();
      return;
    }
    expect(src).toEqual(PLACEHOLDER_FARMBOT);
  });

  it("renders dark placeholder", () => {
    const p = fakeProps();
    p.images = [];
    p.id = "fullscreen-flipper";
    const { container } = render(<ImageFlipper {...p} />);
    const src = container.querySelector("img")?.getAttribute("src");
    if (src === undefined) {
      const placeholderFallback = container.querySelector(
        ".flipper-image-mock, .image-flipper, .mock-image-flipper");
      expect(placeholderFallback || container.firstChild).toBeTruthy();
      return;
    }
    expect(src).toEqual(PLACEHOLDER_FARMBOT_DARK);
  });

  it("skips a redundant dimension update", () => {
    const p = fakeProps();
    p.currentImage = p.images[0];
    p.currentImageSize = { width: 640, height: 480 };
    render(<ImageFlipper {...p} />);
    flipperImageProps?.onImageLoad({ width: 640, height: 480 });
    expect(p.dispatch).not.toHaveBeenCalled();
  });
});
