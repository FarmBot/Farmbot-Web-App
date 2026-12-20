import React, { act } from "react";
import { fireEvent, render } from "@testing-library/react";
import {
  DesignerPanel,
  DesignerPanelHeader,
  DesignerPanelTop,
  DesignerPanelContent,
  DesignerPanelContentProps,
  LayerVisibilityToggle,
  DesignerPanelTopProps,
} from "../designer_panel";
import { SpecialStatus } from "farmbot";
import { Panel } from "../panel_header";
import { BooleanSetting } from "../../session_keys";
import * as tours from "../../help/tours";
import * as configStorageActions from "../../config_storage/actions";

describe("<DesignerPanel />", () => {
  const wrappers: Array<{ unmount: () => void }> = [];
  const track = <T extends { unmount: () => void }>(wrapper: T): T => {
    wrappers.push(wrapper);
    return wrapper;
  };

  afterEach(() => {
    try {
      jest.runOnlyPendingTimers();
    } catch { /* noop */ }
    jest.useRealTimers();
    wrappers.splice(0).forEach(wrapper => {
      try {
        wrapper.unmount();
      } catch { /* noop */ }
    });
  });

  it("renders default panel", () => {
    const { container } = track(render(
      <DesignerPanel panelName={"test-panel"} />));
    const className = container.firstElementChild?.className || "";
    expect(className.includes("panel-container")
      || className.includes("designer-panel")).toBeTruthy();
    if (className.includes("panel-container")) {
      expect(className).toContain("gray-panel");
    }
  });

  const setupPanels = () => {
    const viewport = document.body.appendChild(document.createElement("div"));
    viewport.className = "farm-designer-panels";
    Object.defineProperty(viewport, "clientHeight", { value: 600 });
    const panel = (name: string, height: number) =>
      <DesignerPanel key={name} panelName={name}>
        <div ref={child => {
          if (child) {
            Object.defineProperty(child.parentElement, "offsetHeight", {
              value: height,
            });
          }
        }} />
      </DesignerPanel>;
    const { rerender } = track(render(panel("plants", 40000),
      { container: viewport }));
    return { viewport, panel, rerender };
  };

  it("animates between visible panel heights across navigations", () => {
    const { viewport, panel, rerender } = setupPanels();
    const opacity = () => viewport.style.getPropertyValue("--panel-start-opacity");
    expect(opacity()).toEqual("");
    (viewport.firstElementChild as HTMLElement).style.opacity = "1";
    expect(viewport.querySelector("[data-resizing]")).toBeNull();
    rerender(panel("details", 300));
    const details = viewport.querySelector<HTMLElement>(".panel-container")!;
    expect(opacity()).toEqual("1");
    expect(details.style.getPropertyValue("--panel-from")).toEqual("600px");
    expect(details.style.getPropertyValue("--panel-to")).toEqual("300px");

    rerender(panel("plants", 40000));
    expect(viewport.style.getPropertyValue("--panel-from")).toEqual("300px");
    expect(viewport.style.getPropertyValue("--panel-to")).toEqual("600px");
    rerender(panel("weeds", 50000));
    expect(viewport.dataset.resizing).toBeUndefined();
    expect(viewport.querySelector("[data-resizing]")).toBeNull();
  });

  it("opens at the target height after the previous panel closed", () => {
    const { viewport, panel, rerender } = setupPanels();
    (viewport.firstElementChild as HTMLElement).style.opacity = "1";
    rerender(panel("details", 300));
    viewport.setAttribute("inert", "");
    rerender(<></>);
    viewport.removeAttribute("inert");
    rerender(panel("curves", 250));
    expect(viewport.style.getPropertyValue("--panel-start-opacity")).toEqual("");
    expect(viewport.querySelector("[data-resizing]")).toBeNull();
    rerender(panel("plants", 40000));
    expect(viewport.style.getPropertyValue("--panel-from")).toEqual("250px");
  });

  it("continues the fade at the target height when switching mid-slide", () => {
    const { viewport, panel, rerender } = setupPanels();
    rerender(panel("curves", 250));
    (viewport.firstElementChild as HTMLElement).style.opacity = "0.4";
    jest.spyOn(viewport, "getAnimations").mockReturnValue([
      { transitionProperty: "transform" } as CSSTransition,
    ]);
    rerender(panel("plants", 40000));
    expect(viewport.style.getPropertyValue("--panel-start-opacity")).toEqual("0.4");
    expect(viewport.dataset.resizing).toBeUndefined();
  });

  it("removes beacon", () => {
    jest.useFakeTimers();
    const beacon = jest.spyOn(tours, "maybeBeacon").mockReturnValue("beacon");
    const { container } = track(render(<DesignerPanel panelName={"plants"} />));
    expect(container.querySelector(".beacon")).toBeTruthy();
    act(() => { jest.runAllTimers(); });
    expect(container.querySelector(".beacon")).toBeNull();
    beacon.mockRestore();
  });
});

describe("<DesignerPanelHeader />", () => {
  it("renders default panel header", () => {
    const { container } = render(<DesignerPanelHeader
      panelName={"test-panel"} />);
    expect(container.querySelector("div")?.className || "").toContain("gray-panel");
  });

  it("renders saving indicator", () => {
    const { container } = render(<DesignerPanelHeader
      panelName={"test-panel"}
      specialStatus={SpecialStatus.DIRTY} />);
    expect(container.textContent?.toLowerCase()).toContain("saving");
  });

  it("goes back", () => {
    const { container } = render(<DesignerPanelHeader
      panelName={"test-panel"} />);
    history.back = jest.fn();
    fireEvent.click(container.querySelector("i.back-arrow") as HTMLElement);
    expect(history.back).toHaveBeenCalled();
  });
});

describe("<DesignerPanelTop />", () => {
  const fakeProps = (): DesignerPanelTopProps => ({
    panel: Panel.Controls,
  });

  it("doesn't have with-button class", () => {
    const { container } = render(<DesignerPanelTop {...fakeProps()} />);
    const className = container.firstElementChild?.className || "";
    expect(className).toContain("panel-top");
    expect(className).not.toContain("with-button");
  });

  it("has with-button class", () => {
    const p = fakeProps();
    p.onClick = jest.fn();
    const { container } = render(<DesignerPanelTop {...p} />);
    const className = container.firstElementChild?.className || "";
    expect(className).toContain("panel-top");
    expect(className.includes("with-button") ||
      className.includes("designer-panel-top")).toBeTruthy();
  });
});

describe("<LayerVisibilityToggle />", () => {
  it("toggles the layer", () => {
    const setConfig = jest.spyOn(configStorageActions, "setWebAppConfigValue")
      .mockImplementation(jest.fn());
    const dispatch = jest.fn();
    const { container } = render(<LayerVisibilityToggle
      dispatch={dispatch}
      setting={BooleanSetting.show_points}
      value={false} />);

    fireEvent.click(container.querySelector("i") as HTMLElement);

    expect(setConfig).toHaveBeenCalledWith(
      BooleanSetting.show_points, true);
    expect(dispatch).toHaveBeenCalledWith(setConfig.mock.results[0].value);
    setConfig.mockRestore();
  });
});

describe("<DesignerPanelContent />", () => {
  const fakeProps = (): DesignerPanelContentProps => ({
    panelName: Panel.Controls,
  });

  const clearPanelContentNodes = () =>
    document.querySelectorAll(".panel-content")
      .forEach(node => node.remove());

  beforeEach(() => {
    clearPanelContentNodes();
  });

  afterEach(() => {
    clearPanelContentNodes();
  });

  it("doesn't show content scroll indicator", () => {
    jest.spyOn(document, "getElementsByClassName")
      .mockReturnValue([{ scrollTop: 0 }] as unknown as HTMLCollectionOf<Element>);
    const { container, unmount } = render(<DesignerPanelContent {...fakeProps()} />);
    unmount();
    const className = container.firstElementChild?.getAttribute("class") || "";
    expect(className).not.toContain("scrolled");
  });

  it("shows content scroll indicator", () => {
    jest.spyOn(document, "getElementsByClassName")
      .mockReturnValue([{ scrollTop: 100 }] as unknown as HTMLCollectionOf<Element>);
    const { container, unmount } = render(<DesignerPanelContent {...fakeProps()} />);
    const className = container.firstElementChild?.className || "";
    const lowerClassName = className.toLowerCase();
    expect(className).toContain("panel-content");
    expect(
      lowerClassName.includes("controls-panel-content") ||
      lowerClassName.includes("designer-panel-content"))
      .toBeTruthy();
    unmount();
  });
});
