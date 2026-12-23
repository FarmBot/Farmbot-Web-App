let mockIsMobile = false;
const originalPathname = location.pathname;
const originalTitle = document.title;

import React from "react";
import { act, fireEvent } from "@testing-library/react";
import {
  mapStateToProps, NavBar as ConnectedNavBar, navStateEqual, RawNavBar as NavBar,
} from "../index";
import { Provider } from "react-redux";
import { createStore, Store, UnknownAction } from "redux";
import { TaggedResource } from "farmbot";
import { bot } from "../../__test_support__/fake_state/bot";
import { NavBarProps } from "../interfaces";
import {
  buildResourceIndex, fakeDevice,
} from "../../__test_support__/resource_index_builder";
import { fakeTimeSettings } from "../../__test_support__/fake_time_settings";
import {
  fakeDesignerState,
  fakeHelpState, fakeMenuOpenState,
} from "../../__test_support__/fake_designer_state";
import { Path } from "../../internal_urls";
import { NavigationContext } from "../../routes_helpers";
import { fakePercentJob } from "../../__test_support__/fake_bot_data";
import {
  fakeFbosConfig, fakeFirmwareConfig, fakePeripheral, fakeSequence,
  fakeTelemetry, fakeTool, fakeUser, fakeWebAppConfig, fakeWebcamFeed,
  fakeWizardStepResult,
} from "../../__test_support__/fake_state/resources";
import { app } from "../../__test_support__/fake_state/app";
import { Actions } from "../../constants";
import { cloneDeep } from "lodash";
import { renderWithContext } from "../../__test_support__/mount_with_context";
import * as controlsPanelModule from "../../controls/controls";
import * as screenSize from "../../screen_size";
import * as guessTimezone from "../../devices/timezones/guess_timezone";
import * as mustBeOnline from "../../devices/must_be_online";
import * as deviceActions from "../../devices/actions";
import { fakeState } from "../../__test_support__/fake_state";
import {
  commandPaletteShortcut, COMMAND_PALETTE_OPEN_EVENT,
} from "../../command_palette";
import { BooleanSetting } from "../../session_keys";
import { botReducer } from "../../devices/reducer";
import * as movement from "../../demo/lua_runner/movement";
import { restoreDemoMachine } from "../../demo/machine_state";

let isMobileSpy: jest.SpyInstance;
let isDesktopSpy: jest.SpyInstance;
let maybeSetTimezoneSpy: jest.SpyInstance;
let forceOnlineSpy: jest.SpyInstance;
let preloadDemoMovementActionsSpy: jest.SpyInstance;

describe("<NavBar />", () => {
  const mockStoreForProps = (props: NavBarProps) => {
    const state = fakeState();
    state.bot = props.bot;
    state.app = props.appState;
    state.dispatch = props.dispatch;
    const resources: TaggedResource[] = [
      fakeWebAppConfig(),
      props.device,
      ...props.logs,
      ...(props.user ? [props.user] : []),
    ];
    state.resources = buildResourceIndex(resources);
    return {
      getState: () => state,
      dispatch: props.dispatch,
      subscribe: () => () => { },
      replaceReducer: () => undefined,
      [Symbol.observable]: () => ({
        subscribe: () => ({ unsubscribe: () => undefined }),
        [Symbol.observable]() { return this; },
      }),
    } as unknown as Store<ReturnType<typeof fakeState>, UnknownAction>;
  };

  const renderNavBar = (props = fakeProps()) => {
    const mockStore = mockStoreForProps(props);
    return renderWithContext(
      <Provider store={mockStore}>
        <NavBar {...props} />
      </Provider>);
  };

  beforeEach(() => {
    mockIsMobile = false;
    localStorage.removeItem("myBotIs");
    document.body.innerHTML = "";
    isMobileSpy = jest.spyOn(screenSize, "isMobile")
      .mockImplementation(() => mockIsMobile);
    isDesktopSpy = jest.spyOn(screenSize, "isDesktop")
      .mockImplementation(() => !mockIsMobile);
    maybeSetTimezoneSpy = jest.spyOn(guessTimezone, "maybeSetTimezone")
      .mockImplementation(jest.fn());
    forceOnlineSpy = jest.spyOn(mustBeOnline, "forceOnline")
      .mockImplementation(() => false);
    preloadDemoMovementActionsSpy = jest.spyOn(
      deviceActions,
      "preloadDemoMovementActions",
    ).mockImplementation(jest.fn());
  });

  afterEach(() => {
    isMobileSpy.mockRestore();
    isDesktopSpy.mockRestore();
    maybeSetTimezoneSpy.mockRestore();
    forceOnlineSpy.mockRestore();
    preloadDemoMovementActionsSpy.mockRestore();
    localStorage.removeItem("myBotIs");
    document.body.innerHTML = "";
    location.pathname = originalPathname;
    document.title = originalTitle;
  });

  const fakeProps = (): NavBarProps => ({
    timeSettings: fakeTimeSettings(),
    logs: [],
    bot: cloneDeep(bot),
    user: fakeUser(),
    dispatch: jest.fn(),
    getConfigValue: jest.fn(),
    helpState: fakeHelpState(),
    device: fakeDevice(),
    alertCount: 0,
    apiFirmwareValue: undefined,
    authAud: undefined,
    wizardStepResults: [],
    appState: cloneDeep(app),
    sourceFwConfig: jest.fn(),
    sourceFbosConfig: jest.fn(() => ({ value: undefined, consistent: true })),
    firmwareConfig: fakeFirmwareConfig().body,
    resources: buildResourceIndex([]).index,
    menuOpen: fakeMenuOpenState(),
    env: {},
    feeds: [],
    peripherals: [],
    sequences: [],
    designer: fakeDesignerState(),
  });

  it("updates live coordinates and movement progress independently", () => {
    const initial = mockStoreForProps(fakeProps()).getState();
    initial.app.movement = {
      start: { x: 0, y: 0, z: 0 }, distance: { x: 100, y: 0, z: 0 },
    };
    const { hardware } = initial.bot;
    hardware.informational_settings.busy = true;
    const location_data = {
      ...hardware.location_data, position: { x: 25, y: 0, z: 0 },
    };
    const moved = {
      ...initial, bot: { ...initial.bot, hardware: { ...hardware, location_data } },
    };
    expect(navStateEqual(moved, initial)).toBe(true);
    const store = createStore((state = initial, action: UnknownAction) =>
      action.type == "move" ? moved : state);
    const { container } = renderWithContext(
      <Provider store={store}><ConnectedNavBar /></Provider>);
    act(() => { store.dispatch({ type: "move" }); });
    expect(container.querySelector(".nav-coordinates p")?.textContent)
      .toEqual("(25, 0, 0)");
    expect(container.querySelector<HTMLElement>(".movement-progress")
      ?.style.width).toEqual("25%");
  });

  it("updates the open controls and plot with live positions", () => {
    const initial = mockStoreForProps(fakeProps()).getState();
    initial.app.popups.controls = true;
    initial.app.controls.move = true;
    const config = fakeWebAppConfig();
    config.body.show_motor_plot = true;
    initial.resources = buildResourceIndex([config, fakeDevice()]);
    const { hardware } = initial.bot;
    hardware.informational_settings.busy = true;
    initial.app.movement = {
      start: { x: 0, y: 0, z: 0 }, distance: { x: 100, y: 0, z: 0 },
    };
    const store = createStore<typeof initial, UnknownAction>(
      (state = initial, action) => action.type == Actions.DEMO_SET_POSITION
        ? {
          ...state, bot: botReducer(state.bot, {
            type: Actions.DEMO_SET_POSITION, payload: action.payload,
          }),
        }
        : state);
    sessionStorage.clear();
    renderWithContext(<Provider store={store}><ConnectedNavBar /></Provider>);
    const trace = () => document.querySelector(".controls-content #x-axis path");
    expect(trace()).toHaveAttribute("d", "");
    act(() => {
      store.dispatch({
        type: Actions.DEMO_SET_POSITION, payload: { x: 25, y: 0, z: 0 },
      });
    });
    expect(navStateEqual(store.getState(), initial)).toBe(true);
    expect(trace()).toHaveAttribute("d", "M 120,-6.25 L 120,-6.25 ");
    expect(document.querySelector<HTMLElement>(
      ".controls-content .movement-progress")?.style.width).toEqual("25%");
    sessionStorage.clear();
  });

  it("updates open jog controls as the bot goes offline and online", () => {
    const initial = mockStoreForProps(fakeProps()).getState();
    initial.app.popups.controls = true;
    initial.app.controls.move = true;
    initial.bot.hardware.informational_settings.sync_status = "synced";
    initial.bot.hardware.informational_settings.busy = false;
    const { connectivity } = initial.bot;
    connectivity.uptime["bot.mqtt"] = { state: "up", at: 1 };
    const offline = cloneDeep(connectivity);
    offline.uptime["bot.mqtt"] = { state: "down", at: 2 };
    const store = createStore((_state = initial, action: UnknownAction) =>
      action.type == "offline"
        ? { ...initial, bot: { ...initial.bot, connectivity: offline } }
        : initial);
    renderWithContext(<Provider store={store}><ConnectedNavBar /></Provider>);
    const home = () => document.querySelector(".controls-content .move-home-btn");
    expect(home()).not.toHaveClass("pseudo-disabled");
    act(() => { store.dispatch({ type: "offline" }); });
    expect(home()).toHaveClass("pseudo-disabled");
    act(() => { store.dispatch({ type: "online" }); });
    expect(home()).not.toHaveClass("pseudo-disabled");
  });

  it("keeps job progress live and forwards uploads to open controls", () => {
    const initial = mockStoreForProps(fakeProps()).getState();
    initial.app.popups.controls = true;
    const progress = (title: string, type: "image" | "ota") => ({
      ...initial,
      bot: {
        ...initial.bot, demoQueueLength: 7,
        hardware: {
          ...initial.bot.hardware,
          jobs: { [title]: fakePercentJob({ type, percent: 65 }) },
        },
      },
    });
    const working = progress("Update", "ota");
    expect(navStateEqual(working, initial)).toBe(true);
    const store = createStore((state = initial, action: UnknownAction) =>
      action.type == "progress" ? working : state);
    const { container } = renderWithContext(
      <Provider store={store}><ConnectedNavBar /></Provider>);
    act(() => { store.dispatch({ type: "progress" }); });
    expect(container.querySelector(".jobs-button")).toHaveTextContent("65%");
    expect(navStateEqual(progress("/photo.jpg", "image"), working)).toBe(false);
    const app = { ...initial.app, popups: { ...initial.app.popups, jobs: true } };
    expect(navStateEqual({ ...working, app }, { ...initial, app })).toBe(false);
  });

  it("tracks panel links, grid cancellation and time travel during hover", () => {
    const state = fakeState();
    const { resources } = state;
    const { consumers } = resources;
    const designer = consumers.farm_designer;
    const matches = (edits: Partial<typeof designer>) => navStateEqual({
      ...state,
      resources: {
        ...resources,
        consumers: {
          ...consumers,
          farm_designer: { ...designer, hoveredPoint: "point", ...edits },
        },
      },
    }, state);
    expect(matches({})).toBe(true);
    expect(matches({ panelOpen: !designer.panelOpen })).toBe(false);
    expect(matches({ threeDTime: "12:34" })).toBe(false);
    expect(matches({ gridPlanting: {
      token: "a", gridId: "1", itemName: "Kale", defaultSpacing: 200,
    } })).toBe(false);
  });

  it("refreshes navigation when the lock changes", () => {
    const state = fakeState();
    const { hardware } = state.bot;
    const informational_settings = {
      ...hardware.informational_settings, locked: true,
    };
    const bot = { ...state.bot, hardware: { ...hardware, informational_settings } };
    expect(navStateEqual({ ...state, bot }, state)).toBe(false);
  });

  it("has correct parent className", () => {
    const { container } = renderNavBar();
    const navWrapper = container.querySelector(".nav-wrapper");
    expect(navWrapper).toBeTruthy();
    expect(navWrapper?.classList.contains("nav-load-in")).toBeTruthy();
    expect(navWrapper?.classList.contains("red")).toBeFalsy();
    expect(container.querySelector(".connectivity-button.hover")).toBeFalsy();
  });

  it("renders demo account", () => {
    forceOnlineSpy.mockImplementation(() => true);
    const { container } = renderNavBar();
    const text = container.textContent?.toLowerCase() || "";
    expect(text).toContain("using a demo account");
  });

  it("sets demo state when forced online", () => {
    forceOnlineSpy.mockImplementation(() => true);
    const p = fakeProps();
    renderNavBar(p);
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.DEMO_SET_STATE,
      payload: undefined,
    });
    expect(preloadDemoMovementActionsSpy).toHaveBeenCalled();
  });

  it("saves demo moves and the tool without waiting for navigation", () => {
    forceOnlineSpy.mockReturnValue(true);
    localStorage.setItem("session", "{}");
    const p = fakeProps();
    p.user = fakeUser();
    p.user.body.email = "demo@farmbot.guest";
    const tool = { ...fakeTool().body, id: 42 };
    const restored = {
      User: [p.user.body], Device: fakeDevice().body, Tool: [tool],
    };
    p.device.body.mounted_tool_id = tool.id;
    const initial = mockStoreForProps(p).getState();
    const store = createStore<typeof initial, UnknownAction>(
      (state = initial, action) => ({
        ...state, bot: botReducer(state.bot, {
          type: action.type as Actions, payload: action.payload,
        }),
      }));
    const { unmount } = renderWithContext(
      <Provider store={store}><ConnectedNavBar /></Provider>);
    const position = { x: 200, y: 0, z: -55 };
    act(() => {
      store.dispatch({ type: Actions.DEMO_SET_POSITION, payload: position });
    });
    sessionStorage.clear();
    expect(restoreDemoMachine(restored)).toEqual(position);
    expect(restored.Device.mounted_tool_id).toEqual(tool.id);

    act(() => {
      store.dispatch({ type: Actions.DEMO_SET_BUSY, payload: true });
      store.dispatch({
        type: Actions.DEMO_SET_POSITION, payload: { ...position, x: 215 },
      });
    });
    expect(restoreDemoMachine(restored)).toEqual(position);
    const moving = { x: 234.25, y: 18, z: -55 };
    jest.spyOn(movement, "demoMovementActive").mockReturnValue(true);
    const rendered = jest.spyOn(movement, "getDemoMovementPosition")
      .mockReturnValue(moving);
    const hidden = jest.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    expect(restoreDemoMachine(restored)).toEqual(moving);
    hidden.mockRestore();
    const target = { ...position, x: 300 };
    rendered.mockReturnValue(target);
    fireEvent(window, new Event("pagehide"));
    expect(restoreDemoMachine(restored)).toEqual(target);
    act(() => {
      store.dispatch({ type: Actions.DEMO_SET_POSITION, payload: target });
      store.dispatch({ type: Actions.DEMO_SET_BUSY, payload: false });
    });
    expect(restoreDemoMachine(restored)).toEqual(target);
    unmount();
    localStorage.clear();
    localStorage.setItem("session", "{}");
    fireEvent(window, new Event("pagehide"));
    expect(restoreDemoMachine(restored)).toBeUndefined();
  });

  it("doesn't set demo state when not forced online", () => {
    forceOnlineSpy.mockImplementation(() => false);
    const p = fakeProps();
    renderNavBar(p);
    expect(p.dispatch).not.toHaveBeenCalledWith({
      type: Actions.DEMO_SET_STATE,
      payload: undefined,
    });
    expect(preloadDemoMovementActionsSpy).not.toHaveBeenCalled();
  });

  it("displays links", () => {
    const { container } = renderNavBar();
    const text = container.textContent || "";
    [
      "Plants",
      "Sequences",
      "Regimens",
      "Events",
      "Points",
      "Weeds",
      "Photos",
      "Tools",
      "Messages",
      "Help",
      "Settings",
    ].map(string => expect(text).toContain(string));
  });

  it("displays ticker", () => {
    const p = fakeProps();
    p.bot.hardware.informational_settings.sync_status = "synced";
    p.bot.connectivity.uptime["bot.mqtt"] = { state: "up", at: 1 };
    renderNavBar(p);
    expect(document.body.textContent || "").toContain("No logs yet.");
  });

  it("shows popups as open", () => {
    const p = fakeProps();
    p.appState.popups.connectivity = true;
    p.appState.popups.jobs = true;
    p.appState.popups.controls = true;
    const { container } = renderNavBar(p);
    expect(container.querySelector(".connectivity-button.hover")).toBeTruthy();
    expect(container.querySelector(".nav-coordinates.hover")).toBeTruthy();
    expect(container.querySelector(".jobs-button.hover")).toBeTruthy();
    expect(document.querySelector(
      ".connectivity-popover-portal.nav-popover-portal")).toBeTruthy();
    expect(document.querySelector(
      ".controls-popover-portal.nav-popover-portal")).toBeTruthy();
    expect(document.querySelector(
      ".jobs-panel-portal.nav-popover-portal")).toBeTruthy();
  });

  it("opens the command palette from the right nav cluster", () => {
    const open = jest.fn();
    window.addEventListener(COMMAND_PALETTE_OPEN_EVENT, open);
    const { container } = renderNavBar();
    const button = container.querySelector(".command-palette-nav-button");
    expect(button?.textContent)
      .toEqual(`Commands ${commandPaletteShortcut()}`);
    fireEvent.click(button as Element);
    expect(open).toHaveBeenCalledTimes(1);
    window.removeEventListener(COMMAND_PALETTE_OPEN_EVENT, open);
  });

  it("hides command palette shortcut help on mobile", () => {
    mockIsMobile = true;
    const { container } = renderNavBar();
    const button = container.querySelector(".command-palette-nav-button");
    expect(button).toHaveAccessibleName("Commands");
    expect(button).toHaveAttribute("title", "Commands");
    expect(button).toHaveTextContent("");
    expect(button?.querySelector("span")).toBeNull();
    expect(button?.outerHTML).not.toContain(commandPaletteShortcut());
  });

  it("displays movement progress", () => {
    const p = fakeProps();
    p.appState.movement = {
      start: { x: 0, y: 0, z: 0 },
      distance: { x: 0, y: 100, z: 0 },
    };
    p.bot.hardware.location_data.position = { x: 0, y: 50, z: 0 };
    p.bot.hardware.informational_settings.busy = true;
    const { container } = renderNavBar(p);
    expect(container.querySelector(".movement-progress")?.getAttribute("style") || "")
      .toContain("50%");
  });

  it("closes nav menu", () => {
    const setStateSpy = jest.spyOn(
      NavBar.prototype as unknown as { setState: jest.Mock },
      "setState",
    );
    const { container } = renderNavBar();
    const icon = container.querySelector(".mobile-menu-icon") as HTMLElement;
    expect(icon).toBeTruthy();
    fireEvent.click(icon);
    expect(setStateSpy).toHaveBeenCalledWith({ mobileMenuOpen: true });
    fireEvent.click(container.querySelector(".mobile-menu-icon") as HTMLElement);
    expect(setStateSpy).toHaveBeenCalledWith({ mobileMenuOpen: false });
    setStateSpy.mockRestore();
  });

  it("silently sets user timezone as needed", () => {
    const p = fakeProps();
    p.device = fakeDevice({ timezone: undefined });
    renderNavBar(p);
    expect(maybeSetTimezoneSpy).toHaveBeenCalledWith(p.dispatch, p.device);
  });

  it("toggles state value", () => {
    const setStateSpy = jest.spyOn(
      NavBar.prototype as unknown as { setState: jest.Mock },
      "setState",
    );
    const { container } = renderNavBar();
    const icon = container.querySelector(".mobile-menu-icon") as HTMLElement;
    expect(document.querySelector(".mobile-menu.active")).toBeFalsy();
    fireEvent.click(icon);
    expect(document.querySelector(".mobile-menu.active")).toBeTruthy();
    fireEvent.click(document.querySelector(
      ".mobile-menu.active .shop-link") as HTMLElement);
    expect(setStateSpy).toHaveBeenLastCalledWith({ mobileMenuOpen: false });
    setStateSpy.mockRestore();
  });

  it("toggles popup", () => {
    const p = fakeProps();
    const { container } = renderNavBar(p);
    fireEvent.click(container.querySelector(".connectivity-button") as Element);
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.TOGGLE_POPUP, payload: "connectivity",
    });
    fireEvent.click(container.querySelector(".nav-coordinates") as Element);
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.TOGGLE_POPUP, payload: "controls",
    });
    fireEvent.click(container.querySelector(".jobs-button") as Element);
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.TOGGLE_POPUP, payload: "jobs",
    });
  });

  it("navigates from the desktop bar with the mobile menu closed", () => {
    location.pathname = Path.mock(Path.weeds());
    const { container } = renderNavBar();
    const plants = container.querySelector(
      ".top-menu-container .nav-links img[title='Plants']");
    fireEvent.click(plants!);
    expect(mockNavigate).toHaveBeenCalledWith(Path.plants());
    expect(document.querySelector(".mobile-menu.active")).toBeFalsy();
  });

  it("shows the current panel in the document title", () => {
    location.pathname = Path.mock(Path.plants());
    const p = fakeProps();
    const { rerender } = renderNavBar(p);
    expect(document.title).toEqual("Farm designer: Plants - FarmBot");
    location.pathname = Path.mock(Path.weeds());
    rerender(
      <NavigationContext.Provider value={mockNavigate}>
        <Provider store={mockStoreForProps(p)}>
          <NavBar {...p} />
        </Provider>
      </NavigationContext.Provider>);
    expect(document.title).toEqual("Farm designer: Weeds - FarmBot");
  });

  it("displays connectivity saucer", () => {
    mockIsMobile = true;
    const p = fakeProps();
    p.device.body.name = "broccolibot";
    const { container } = renderNavBar(p);
    expect(container.querySelectorAll(".diagnosis-indicator.nav").length)
      .toEqual(1);
    expect(container.textContent?.toLowerCase()).not.toContain("broccolibot");
  });

  it("displays connectivity saucer and button", () => {
    mockIsMobile = false;
    const p = fakeProps();
    p.device.body.name = "broccolibot";
    const { container } = renderNavBar(p);
    expect(container.querySelectorAll(".diagnosis-indicator.nav").length)
      .toEqual(1);
    expect(container.textContent?.toLowerCase()).toContain("broccolibot");
  });

  it("displays default device name when none is provided", () => {
    const props = fakeProps();
    props.device.body.name = "";
    const { container } = renderNavBar(props);
    expect(container.textContent || "").toContain("FarmBot");
  });

  it("displays setup button", () => {
    const { container } = renderNavBar();
    const setupButton = container.querySelector(".setup-button") as HTMLAnchorElement;
    expect(setupButton).toBeTruthy();
    expect(setupButton).toHaveTextContent(/^Setup: 0%$/);
    fireEvent.click(setupButton);
    expect(mockNavigate).toHaveBeenCalledWith(Path.setup());
  });

  it("displays setup button: small screens", () => {
    mockIsMobile = true;
    const { container } = renderNavBar();
    expect(container.querySelector(".setup-button")?.textContent?.toLowerCase())
      .toEqual("setup");
  });

  it("doesn't display setup button when complete", () => {
    const p = fakeProps();
    p.device.body.setup_completed_at = "123";
    const { container } = renderNavBar(p);
    expect(container.querySelector(".setup-button")).toBeNull();
  });

  it("displays time travel button without device coordinates", () => {
    const p = fakeProps();
    p.getConfigValue = () => true;
    p.device.body.lat = undefined;
    p.device.body.lng = undefined;
    const { container } = renderNavBar(p);
    expect(container.querySelector(".time-travel-button")).toBeTruthy();
  });

  it("displays navbar visual warning for support tokens", () => {
    const p = fakeProps();
    p.authAud = "staff";
    const { container } = renderNavBar(p);
    expect(container.querySelector(".nav-wrapper")?.classList.contains("red"))
      .toBeTruthy();
  });

  it("displays active job", () => {
    mockIsMobile = false;
    const p = fakeProps();
    p.bot.hardware.jobs = { "job title": fakePercentJob() };
    const { container } = renderNavBar(p);
    expect(container.textContent?.toLowerCase()).toContain("99%");
    expect(container.textContent?.toLowerCase()).toContain("job title");
  });

  it("displays active job on small screens", () => {
    mockIsMobile = true;
    const p = fakeProps();
    p.bot.hardware.jobs = { "job title": fakePercentJob() };
    const { container } = renderNavBar(p);
    const progressBar = container.querySelector(".jobs-button-progress-bar");
    expect(progressBar).toBeTruthy();
    expect(progressBar?.getAttribute("style") || "").toContain("99%");
  });

  it("uses MCU params when firmware config is missing", () => {
    const controlsPanelSpy = jest.spyOn(controlsPanelModule, "ControlsPanel");
    const p = fakeProps();
    p.firmwareConfig = undefined;
    p.appState.popups.controls = true;
    renderNavBar(p);
    const callWithMcuParams = controlsPanelSpy.mock.calls.find(([props]) =>
      !!props
      && typeof props == "object"
      && "firmwareSettings" in props
      && (props as { firmwareSettings: unknown }).firmwareSettings
      == p.bot.hardware.mcu_params);
    expect(callWithMcuParams).toBeTruthy();
    controlsPanelSpy.mockRestore();
  });

  it("maps and memoizes connected navbar state", () => {
    const state = fakeState();
    const device = fakeDevice();
    const wizardStepResult = fakeWizardStepResult();
    const peripheral = fakePeripheral();
    const sequence = fakeSequence();
    state.resources = buildResourceIndex([
      device,
      fakeUser(),
      fakeWebAppConfig(),
      fakeFbosConfig(),
      fakeFirmwareConfig(),
      wizardStepResult,
      fakeTelemetry(),
      fakeWebcamFeed(),
      peripheral,
      sequence,
    ]);

    const first = mapStateToProps(state);
    expect(first.dispatch).toBe(state.dispatch);
    expect(first.resources).toBe(state.resources.index);
    expect(first.designer).toBe(state.resources.consumers.farm_designer);
    expect(first.device.body.id).toEqual(device.body.id);
    expect(first.firmwareConfig).toEqual(expect.any(Object));
    expect(first.wizardStepResults.map(result => result.body.id))
      .toEqual([wizardStepResult.body.id]);
    expect(first.peripherals.map(result => result.body.id))
      .toEqual([peripheral.body.id]);
    expect(first.sequences.map(result => result.body.id))
      .toEqual([sequence.body.id]);
    expect(first.getConfigValue(BooleanSetting.three_d_garden)).toBeFalsy();

    const connectivityUpdate = {
      ...state,
      bot: { ...state.bot, connectivity: cloneDeep(state.bot.connectivity) },
    };
    const second = mapStateToProps(connectivityUpdate);
    expect(second.bot).toBe(first.bot);
    expect(second.peripherals).toBe(first.peripherals);

    const botUpdate = {
      ...connectivityUpdate,
      bot: { ...connectivityUpdate.bot, stepSize: state.bot.stepSize + 1 },
    };
    expect(mapStateToProps(botUpdate).bot).toBe(botUpdate.bot);
  });

});
