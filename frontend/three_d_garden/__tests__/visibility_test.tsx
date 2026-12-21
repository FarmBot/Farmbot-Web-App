import React from "react";
import { fireEvent, render } from "@testing-library/react";
import { GardenHidden, useGardenEscape } from "../visibility";

describe("useGardenEscape()", () => {
  it("reserves Escape for a visible garden popup", () => {
    const close = jest.fn();
    const Popup = () => {
      useGardenEscape(true, close);
      return undefined;
    };
    const view = (hidden: boolean) => <GardenHidden.Provider value={hidden}>
      <Popup />
    </GardenHidden.Provider>;
    const { rerender } = render(view(false));
    const escape = () => fireEvent.keyDown(window, { key: "Escape" });
    expect(escape()).toBe(false);
    rerender(view(true));
    expect(escape()).toBe(true);
    expect(close).toHaveBeenCalledTimes(1);
    rerender(view(false));
    expect(escape()).toBe(false);
    expect(close).toHaveBeenCalledTimes(2);
  });
});
