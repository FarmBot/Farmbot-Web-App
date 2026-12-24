import React from "react";
import { render } from "@testing-library/react";
import * as drei from "@react-three/drei";
import { INITIAL } from "../../config";
import { SelectedObjectOverlay, SelectedObjectRings } from "../overlay";

describe("selection overlay", () => {
  it("moves the crosshairs with the selection and sizes them to the bed", () => {
    const lines = jest.spyOn(drei, "Line");
    const overlay = (x: number, botSizeX = 900) =>
      <SelectedObjectOverlay showCrosshairs={true}
        config={{
          ...INITIAL, botSizeX, botSizeY: 400, bedXOffset: 50, bedYOffset: 50,
          bedLengthOuter: 1000, bedWidthOuter: 500,
        }}
        object={{ worldPosition: [x, 20, 30], ringRadius: 10 }} />;
    const { rerender } = render(overlay(10));
    const [[horizontal], [vertical]] = lines.mock.calls;
    expect(horizontal.points).toEqual([[-450, 0, 0], [450, 0, 0]]);
    expect(vertical.points).toEqual([[0, -200, 0], [0, 200, 0]]);
    lines.mockClear();
    rerender(overlay(100));
    const [[movedX], [movedY]] = lines.mock.calls;
    expect(movedX.points).toBe(horizontal.points);
    expect(movedY.points).toBe(vertical.points);
    expect(movedX.position).toEqual([0, 20, 36]);
    expect(movedY.position).toEqual([100, 0, 36]);
    lines.mockClear();
    rerender(overlay(100, 800));
    expect(lines.mock.calls[0][0].points).toEqual([[-450, 0, 0], [350, 0, 0]]);
    lines.mockRestore();
  });

  it("renders no rings for an empty selection", () => {
    const { container } = render(<SelectedObjectRings objects={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
