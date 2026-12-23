import React from "react";
import { render } from "@testing-library/react";
import { FarmbotColorPicker, getHueBoxes } from "../farmbot_picker";
import { FarmbotPickerProps } from "../interfaces";

describe("<FarmbotColorPicker />", () => {
  it("shows the selected saturation and value ranges over the hue", () => {
    const props: FarmbotPickerProps = {
      h: [30, 90], s: [51, 204], v: [51, 153],
    };
    const { container, rerender } = render(<FarmbotColorPicker {...props} />);
    const hue = container.querySelector<HTMLElement>("#hue")!;
    const saturation = container.querySelector<HTMLElement>("#saturation")!;
    expect(hue.style.backgroundImage).toContain("linear-gradient(to right");
    expect(saturation.style.backgroundImage).toContain("linear-gradient(to top");
    expect(saturation.style.backgroundColor).toEqual("hsl(120, 100%, 50%)");
    const box = saturation.querySelector("div")!;
    expect(box.style.left).toEqual("20%");
    expect(box.style.width).toEqual("60%");
    expect(box.style.top).toEqual("40%");
    expect(box.style.height).toEqual("40%");

    rerender(<FarmbotColorPicker {...props} invertHue={true} />);
    expect(saturation.style.backgroundColor).toEqual("hsl(0, 100%, 50%)");
  });
});

describe("getHueBoxes()", () => {
  function verifyBox(
    box: React.CSSProperties,
    left: string,
    width: string,
    background: string | undefined) {
    expect(box.left).toEqual(left);
    expect(box.width).toEqual(width);
    expect(box.background).toEqual(background);
  }
  it("returns box css", () => {
    const boxes = getHueBoxes([30, 90], false);
    verifyBox(boxes[0], "0%", "17%", "rgba(0, 0, 0, 0.3)");
    verifyBox(boxes[1], "17%", "33%", undefined);
    verifyBox(boxes[2], "50%", "50%", "rgba(0, 0, 0, 0.3)");
  });

  it("returns box css: inverted hue", () => {
    const boxes = getHueBoxes([30, 90], true);
    verifyBox(boxes[0], "0%", "17%", undefined);
    verifyBox(boxes[1], "17%", "33%", "rgba(0, 0, 0, 0.3)");
    verifyBox(boxes[2], "50%", "50%", undefined);
  });
});
