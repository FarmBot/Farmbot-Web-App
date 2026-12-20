import * as panels from "../../panel_loaders";
import React from "react";
import { fireEvent, render } from "@testing-library/react";
import { NavLinks } from "../nav_links";
import { NavLinksProps } from "../interfaces";
import {
  fakeDesignerState, fakeHelpState,

} from "../../__test_support__/fake_designer_state";
import { Path } from "../../internal_urls";
import { Actions } from "../../constants";
import { mockDispatch } from "../../__test_support__/fake_dispatch";
import { fakeState } from "../../__test_support__/fake_state";
import { store } from "../../redux/store";
import * as configStorageActions from "../../config_storage/actions";
import * as selectors from "../../resources/selectors";
import * as tours from "../../help/tours";

let mockState = fakeState();
let getStateSpy: jest.SpyInstance;
let getWebAppConfigValueSpy: jest.SpyInstance;
let selectAllFarmwareInstallationsSpy: jest.SpyInstance;
let maybeBeaconSpy: jest.SpyInstance;
const originalPathname = location.pathname;

describe("<NavLinks />", () => {
  beforeEach(() => {
    mockState = fakeState();
    getStateSpy = jest.spyOn(store, "getState")
      .mockImplementation(() => mockState);
    getWebAppConfigValueSpy = jest.spyOn(configStorageActions,
      "getWebAppConfigValue")
      .mockImplementation(() => () => false);
    selectAllFarmwareInstallationsSpy = jest.spyOn(selectors,
      "selectAllFarmwareInstallations")
      .mockImplementation(() => []);
    maybeBeaconSpy = jest.spyOn(tours, "maybeBeacon")
      .mockImplementation(() => "");
  });

  afterEach(() => {
    getStateSpy.mockRestore();
    getWebAppConfigValueSpy.mockRestore();
    selectAllFarmwareInstallationsSpy.mockRestore();
    maybeBeaconSpy.mockRestore();
    location.pathname = originalPathname;
  });

  const fakeProps = (): NavLinksProps => ({
    close: jest.fn(() => jest.fn()),
    alertCount: 1,
    helpState: fakeHelpState(),
    dispatch: jest.fn(),
    designer: fakeDesignerState(),
  });

  const plantsLink = (container: ParentNode) => {
    const link = container.querySelector("img[title='Plants']")?.closest("a");
    if (!link) { throw new Error("Plants link not found."); }
    return link;
  };

  it("preloads on sustained hover or focus without navigating", () => {
    jest.useFakeTimers();
    const preload = jest.spyOn(panels, "preloadPanel").mockReturnValue(undefined);
    try {
      const p = fakeProps();
      p.designer.panelOpen = false;
      const link = plantsLink(render(<NavLinks {...p} />).container);
      fireEvent.pointerOver(link);
      fireEvent.pointerOut(link);
      jest.advanceTimersByTime(100);
      expect(preload).not.toHaveBeenCalled();
      fireEvent.pointerOver(link);
      jest.advanceTimersByTime(100);
      expect(preload).toHaveBeenCalledWith("Plants", Path.plants());
      fireEvent.focus(link);
      expect(preload).toHaveBeenCalledTimes(2);
      expect(p.dispatch).not.toHaveBeenCalled();
    } finally {
      preload.mockRestore();
      jest.useRealTimers();
    }
  });

  it("shows titles and the active panel for the current route", () => {
    const p = fakeProps();
    p.designer.panelOpen = true;
    location.pathname = Path.mock(Path.plants());
    const { container, rerender } = render(<NavLinks {...p} />);
    expect(container.querySelector("a.active img")).toHaveAttribute(
      "title", "Plants");
    location.pathname = Path.mock(Path.weeds());
    rerender(<NavLinks {...p} />);
    expect(container.querySelector("a.active img")).toHaveAttribute(
      "title", "Weeds");
    expect(container.querySelector("a.active .nav-link-text"))
      .toHaveAttribute("data-title", "Weeds");
  });

  it("toggles the mobile nav menu", () => {
    const p = fakeProps();
    p.alertCount = 0;
    const { container } = render(<NavLinks {...p} />);
    fireEvent.click(container.querySelector("#map") as Element);
    expect(p.close).toHaveBeenCalled();
    expect(container.textContent).not.toContain("0");
  });

  it("shows indicator", () => {
    const { container } = render(<NavLinks {...fakeProps()} />);
    expect(container.textContent).toContain("1");
  });

  it("clicks map icon", () => {
    const p = fakeProps();
    p.designer.gridPlanting = {
      token: "grid-token",
      gridId: "grid-token",
      gridType: "plant",
      cropSlug: "mint",
      itemName: "Mint",
      defaultSpacing: 250,
    };
    const dispatch = jest.fn();
    p.dispatch = mockDispatch(dispatch);
    const { container } = render(<NavLinks {...p} />);
    fireEvent.click(container.querySelector("#map") as Element);
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.SET_PANEL_OPEN, payload: false,
    });
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.CLEAR_GRID_PLANTING, payload: "grid-token",
    });
  });

  it("shows beacon", () => {
    maybeBeaconSpy.mockImplementation(() => "beacon soft");
    const p = fakeProps();
    p.helpState.currentTour = "gettingStarted";
    p.helpState.currentTourStep = "plants";
    const { container } = render(<NavLinks {...p} />);
    expect(container.innerHTML).toContain("beacon soft");
  });

  it("marks the map active when the side panel is closed", () => {
    location.pathname = Path.mock(Path.plants());
    const p = fakeProps();
    p.designer.panelOpen = false;

    const { container } = render(<NavLinks {...p} />);

    expect(container.querySelector("#map")).toHaveClass("active");
    expect(plantsLink(container)).not.toHaveClass("active");
  });

  it("shows active link", () => {
    location.pathname = Path.mock(Path.plants());
    const { container } = render(<NavLinks {...fakeProps()} />);
    expect(plantsLink(container).className).toContain("active");
  });

  it("clicks active link: closes panel", () => {
    location.pathname = Path.mock(Path.plants());
    const p = fakeProps();
    const dispatch = jest.fn();
    p.dispatch = mockDispatch(dispatch);
    const { container } = render(<NavLinks {...p} />);
    fireEvent.click(plantsLink(container));
    expect(p.close).toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.SET_PANEL_OPEN, payload: false,
    });
  });

  it("opens a panel when the map is active", () => {
    const p = fakeProps();
    p.designer.panelOpen = false;
    const dispatch = jest.fn();
    p.dispatch = mockDispatch(dispatch);
    const { container } = render(<NavLinks {...p} />);
    fireEvent.click(plantsLink(container));
    expect(dispatch).toHaveBeenCalledWith({
      type: Actions.SET_PANEL_OPEN, payload: true,
    });
  });

  it("switches panels and clears the current grid", () => {
    location.pathname = Path.mock(Path.weeds());
    const p = fakeProps();
    p.designer.gridPlanting = {
      token: "grid-token",
      gridId: "grid-token",
      gridType: "plant",
      cropSlug: "mint",
      itemName: "Mint",
      defaultSpacing: 250,
    };
    const { container } = render(<NavLinks {...p} />);
    mockNavigate.mockImplementationOnce((url: string) => {
      location.pathname = Path.mock(url);
    });
    fireEvent.click(plantsLink(container));
    expect(plantsLink(container)).toHaveClass("active");
    expect(p.dispatch).toHaveBeenCalledTimes(1);
    expect(p.close).toHaveBeenCalled();
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.CLEAR_GRID_PLANTING, payload: "grid-token",
    });
  });

  it("shows sensors link", () => {
    getWebAppConfigValueSpy.mockImplementation(() => () => false);
    const p = fakeProps();
    const { container } = render(<NavLinks {...p} />);
    expect(container.innerHTML.toLowerCase()).toContain("sensors");
  });

  it("doesn't show sensors link", () => {
    getWebAppConfigValueSpy.mockImplementation(() => () => true);
    const p = fakeProps();
    const { container } = render(<NavLinks {...p} />);
    expect(container.innerHTML.toLowerCase()).not.toContain("sensors");
  });

  it("doesn't show farmware link", () => {
    selectAllFarmwareInstallationsSpy.mockImplementation(() => []);
    const { container } = render(<NavLinks {...fakeProps()} />);
    expect(container.innerHTML.toLowerCase()).not.toContain("farmware");
  });

  it("shows farmware link", () => {
    mockState.resources.consumers.farmware.firstPartyFarmwareNames = ["included"];
    selectAllFarmwareInstallationsSpy.mockImplementation(() => [{
      body: { package: "custom-farmware" },
    }] as never);
    const { container } = render(<NavLinks {...fakeProps()} />);
    expect(container.innerHTML.toLowerCase()).toContain("farmware");
  });
});
