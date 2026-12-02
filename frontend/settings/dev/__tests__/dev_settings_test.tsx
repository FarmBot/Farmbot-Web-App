const mockDevSettings: { [key: string]: string } = {};
import React from "react";
import { render, fireEvent } from "@testing-library/react";
import {
  DevWidgetFERow, DevWidgetFBOSRow, DevWidgetDelModeRow,
  DevWidgetShowInternalEnvsRow,
  DevWidget3dCameraRow,
  DevWidgetAllOrderOptionsRow,
  Dev3dDebugSettings, DevSettingsRows,
} from "../dev_settings";
import { fakeState } from "../../../__test_support__/fake_state";
import { DevSettings } from "../dev_support";
import * as configStorageActions from "../../../config_storage/actions";
import * as crud from "../../../api/crud";
import {
  buildResourceIndex,
} from "../../../__test_support__/resource_index_builder";
import { fakeFarmwareEnv } from "../../../__test_support__/fake_state/resources";
import { store } from "../../../redux/store";
import * as ui from "../../../ui";
import { type FBSelectProps } from "../../../ui";
import { trackCurrentCamera } from "../../../three_d_garden/camera";
import * as cameraModule from "../../../three_d_garden/camera";
import { SurfaceDebugOption } from "../../../three_d_garden/config";

const mockState = fakeState();
let setWebAppConfigValueSpy: jest.SpyInstance;
let getWebAppConfigValueSpy: jest.SpyInstance;
let initSaveSpy: jest.SpyInstance;
let editSpy: jest.SpyInstance;
let saveSpy: jest.SpyInstance;
let originalDispatch: typeof store.dispatch;
let originalGetState: typeof store.getState;
const toggleButton = (container: HTMLElement) =>
  container.querySelector("button") as HTMLButtonElement;
const expectRemovedFromInternalUse = (key: string) => {
  const calls = setWebAppConfigValueSpy.mock.calls;
  const latestCall = calls[calls.length - 1] as [string, string];
  expect(latestCall?.[0]).toEqual("internal_use");
  const savedConfig = JSON.parse(latestCall?.[1] || "{}") as Record<string, string>;
  expect(savedConfig[key]).toBeUndefined();
};

beforeEach(() => {
  jest.clearAllMocks();
  Object.keys(mockDevSettings).forEach(key => delete mockDevSettings[key]);
  setWebAppConfigValueSpy = jest.spyOn(configStorageActions, "setWebAppConfigValue")
    .mockImplementation(() => () => { });
  getWebAppConfigValueSpy = jest.spyOn(configStorageActions, "getWebAppConfigValue")
    .mockImplementation(() => () => JSON.stringify(mockDevSettings));
  initSaveSpy = jest.spyOn(crud, "initSave").mockImplementation(jest.fn());
  editSpy = jest.spyOn(crud, "edit").mockImplementation(jest.fn());
  saveSpy = jest.spyOn(crud, "save").mockImplementation(jest.fn());
  originalDispatch = store.dispatch;
  originalGetState = store.getState;
  (store as unknown as { dispatch: typeof store.dispatch }).dispatch = jest.fn();
  (store as unknown as { getState: typeof store.getState }).getState = () => mockState;
});

afterEach(() => {
  setWebAppConfigValueSpy.mockRestore();
  getWebAppConfigValueSpy.mockRestore();
  initSaveSpy.mockRestore();
  editSpy.mockRestore();
  saveSpy.mockRestore();
  (store as unknown as { dispatch: typeof store.dispatch }).dispatch = originalDispatch;
  (store as unknown as { getState: typeof store.getState }).getState = originalGetState;
});

describe("<DevWidgetFBOSRow />", () => {
  it("changes override value", () => {
    const { container } = render(<DevWidgetFBOSRow />);
    const input = container.querySelector("input") as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "1.2.3" } });
    fireEvent.blur(input);
    expect(setWebAppConfigValueSpy).toHaveBeenCalledWith("internal_use",
      JSON.stringify({ [DevSettings.FBOS_VERSION_OVERRIDE]: "1.2.3" }));
    fireEvent.click(container.querySelector(".fa-times") as Element);
    expectRemovedFromInternalUse(DevSettings.FBOS_VERSION_OVERRIDE);
  });

  it("increases override value", () => {
    const { container } = render(<DevWidgetFBOSRow />);
    fireEvent.click(container.querySelector(".fa-angle-double-up") as Element);
    expect(setWebAppConfigValueSpy).toHaveBeenCalledWith("internal_use",
      JSON.stringify({ [DevSettings.FBOS_VERSION_OVERRIDE]: "1000.0.0" }));
    fireEvent.click(container.querySelector(".fa-times") as Element);
    expectRemovedFromInternalUse(DevSettings.FBOS_VERSION_OVERRIDE);
  });
});

describe("<DevWidgetFERow />", () => {
  it("enables unstable FE features", () => {
    const enabledSpy = jest.spyOn(DevSettings, "futureFeaturesEnabled")
      .mockReturnValue(false);
    const enableSpy = jest.spyOn(DevSettings, "enableFutureFeatures")
      .mockImplementation(jest.fn());
    const { container } = render(<DevWidgetFERow />);
    fireEvent.click(toggleButton(container));
    expect(enableSpy).toHaveBeenCalled();
    enabledSpy.mockRestore();
    enableSpy.mockRestore();
    delete mockDevSettings[DevSettings.FUTURE_FE_FEATURES];
  });

  it("disables unstable FE features", () => {
    const enabledSpy = jest.spyOn(DevSettings, "futureFeaturesEnabled")
      .mockReturnValue(true);
    const disableSpy = jest.spyOn(DevSettings, "disableFutureFeatures")
      .mockImplementation(jest.fn());
    const { container } = render(<DevWidgetFERow />);
    fireEvent.click(toggleButton(container));
    expect(disableSpy).toHaveBeenCalled();
    disableSpy.mockRestore();
    enabledSpy.mockRestore();
  });
});

describe("<DevWidget3dCameraRow />", () => {
  const MOCK_CAMERA_VALUE = "{\"position\": [0, 0, 0], \"target\": [0, 0, 0]}";

  it("changes dev camera value", () => {
    const { container } = render(<DevWidget3dCameraRow />);
    const input = container.querySelector("input") as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: MOCK_CAMERA_VALUE } });
    fireEvent.blur(input);
    expect(setWebAppConfigValueSpy).toHaveBeenCalledWith("internal_use",
      JSON.stringify({ [DevSettings.CAMERA3D]: MOCK_CAMERA_VALUE }));
    fireEvent.click(container.querySelector(".fa-times") as Element);
    expectRemovedFromInternalUse(DevSettings.CAMERA3D);
    delete mockDevSettings[DevSettings.CAMERA3D];
  });

  it("handles invalid dev camera value", () => {
    mockDevSettings[DevSettings.CAMERA3D] = "{";
    render(<DevWidget3dCameraRow />);
    delete mockDevSettings[DevSettings.CAMERA3D];
  });

  it("saves the current camera to the existing dev setting", () => {
    const camera = {
      position: [123.12345, -456.789, 789.00000001] as [number, number, number],
      target: [10.12345, 19.87654, 30.00000001] as [number, number, number],
    };
    const stopTracking = trackCurrentCamera(() => camera);
    stopTracking();
    const { container } = render(<DevWidget3dCameraRow />);
    fireEvent.click(container.querySelector(".fa-angle-double-up") as Element);
    expect(setWebAppConfigValueSpy).toHaveBeenCalledWith("internal_use",
      JSON.stringify({
        [DevSettings.CAMERA3D]: JSON.stringify({
          position: [123, -457, 789],
          target: [10, 20, 30],
        }),
      }));
    delete mockDevSettings[DevSettings.CAMERA3D];
  });

  it("preserves the saved camera when no current view is available", () => {
    const cameraSpy = jest.spyOn(cameraModule, "getCurrentCamera")
      .mockReturnValue(undefined);
    const { container } = render(<DevWidget3dCameraRow />);
    fireEvent.click(container.querySelector(".fa-angle-double-up") as Element);
    expect(setWebAppConfigValueSpy).not.toHaveBeenCalled();
    cameraSpy.mockRestore();
  });

  it("disables dev camera position", () => {
    mockDevSettings[DevSettings.CAMERA3D] = MOCK_CAMERA_VALUE;
    const { container } = render(<DevWidget3dCameraRow />);
    fireEvent.click(container.querySelector(".fa-times") as Element);
    expectRemovedFromInternalUse(DevSettings.CAMERA3D);
    delete mockDevSettings[DevSettings.CAMERA3D];
  });
});

describe("<DevWidgetDelModeRow />", () => {
  it("enables delete mode", () => {
    const { container } = render(<DevWidgetDelModeRow />);
    fireEvent.click(toggleButton(container));
    expect(setWebAppConfigValueSpy).toHaveBeenCalledWith("internal_use",
      JSON.stringify({ [DevSettings.QUICK_DELETE_MODE]: "true" }));
    delete mockDevSettings[DevSettings.QUICK_DELETE_MODE];
  });

  it("disables delete mode", () => {
    const enabledSpy = jest.spyOn(DevSettings, "quickDeleteEnabled")
      .mockReturnValue(true);
    const disableSpy = jest.spyOn(DevSettings, "disableQuickDelete")
      .mockImplementation(jest.fn());
    const { container } = render(<DevWidgetDelModeRow />);
    fireEvent.click(toggleButton(container));
    expect(disableSpy).toHaveBeenCalled();
    disableSpy.mockRestore();
    enabledSpy.mockRestore();
  });
});

describe("<DevWidgetShowInternalEnvsRow />", () => {
  it("enables show internal envs", () => {
    const enabledSpy = jest.spyOn(DevSettings, "showInternalEnvsEnabled")
      .mockReturnValue(false);
    const enableSpy = jest.spyOn(DevSettings, "enableShowInternalEnvs")
      .mockImplementation(jest.fn());
    const { container } = render(<DevWidgetShowInternalEnvsRow />);
    fireEvent.click(toggleButton(container));
    expect(enableSpy).toHaveBeenCalled();
    enableSpy.mockRestore();
    enabledSpy.mockRestore();
  });

  it("disables show internal envs", () => {
    mockDevSettings[DevSettings.SHOW_INTERNAL_ENVS] = "true";
    const enabledSpy = jest.spyOn(DevSettings, "showInternalEnvsEnabled")
      .mockReturnValue(true);
    const { container } = render(<DevWidgetShowInternalEnvsRow />);
    fireEvent.click(toggleButton(container));
    expectRemovedFromInternalUse(DevSettings.SHOW_INTERNAL_ENVS);
    enabledSpy.mockRestore();
    delete mockDevSettings[DevSettings.SHOW_INTERNAL_ENVS];
  });
});

describe("<DevWidgetAllOrderOptionsRow />", () => {
  it("enables all order options", () => {
    const { container } = render(<DevWidgetAllOrderOptionsRow />);
    fireEvent.click(toggleButton(container));
    expect(setWebAppConfigValueSpy).toHaveBeenCalledWith("internal_use",
      JSON.stringify({ [DevSettings.ALL_ORDER_OPTIONS]: "true" }));
    delete mockDevSettings[DevSettings.ALL_ORDER_OPTIONS];
  });

  it("disables all order options", () => {
    mockDevSettings[DevSettings.ALL_ORDER_OPTIONS] = "true";
    const { container } = render(<DevWidgetAllOrderOptionsRow />);
    fireEvent.click(toggleButton(container));
    expectRemovedFromInternalUse(DevSettings.ALL_ORDER_OPTIONS);
    delete mockDevSettings[DevSettings.ALL_ORDER_OPTIONS];
  });
});

describe("<DevSettingsRows />", () => {
  it("renders without the obsolete movement chunking control", () => {
    const { container } = render(<DevSettingsRows />);
    expect(container.textContent).toContain("Demo Queue Length");
    expect(container.textContent).not.toContain("Demo movement chunking");
  });
});

describe("<Dev3dDebugSettings />", () => {
  const toggleFor = (container: HTMLElement, key: string) => {
    const keyLabel = Array.from(container.querySelectorAll("label"))
      .find(label => label.textContent?.trim() === key);
    if (!keyLabel) {
      throw new Error(`Unable to locate row for ${key}`);
    }
    const sibling = keyLabel.nextElementSibling;
    const button = sibling?.tagName.toLowerCase() === "button"
      ? sibling
      : sibling?.querySelector<HTMLButtonElement>("button");
    if (!(button instanceof HTMLButtonElement)) {
      throw new Error(`Unable to locate toggle for ${key}`);
    }
    return button;
  };

  it("adds env", () => {
    mockState.resources = buildResourceIndex([]);
    const { container } = render(<Dev3dDebugSettings />);
    const toggle = toggleFor(container, "3D_eventDebug");
    fireEvent.click(toggle);
    expect(initSaveSpy).toHaveBeenCalledWith("FarmwareEnv", {
      key: "3D_eventDebug",
      value: 1,
    });
    expect(editSpy).not.toHaveBeenCalled();
    expect(saveSpy).not.toHaveBeenCalled();
  });

  it("adds the tool debug setting", () => {
    mockState.resources = buildResourceIndex([]);
    const { container } = render(<Dev3dDebugSettings />);
    fireEvent.click(toggleFor(container, "3D_toolDebug"));
    expect(initSaveSpy).toHaveBeenCalledWith("FarmwareEnv", {
      key: "3D_toolDebug",
      value: 1,
    });
  });

  it("shows the prefixed camera-fit debug setting", () => {
    mockState.resources = buildResourceIndex([]);
    const { container } = render(<Dev3dDebugSettings />);
    expect(toggleFor(container, "3D_cameraFitDebug")).toBeDefined();
  });

  it("edits env", () => {
    const env = fakeFarmwareEnv();
    env.body.key = "3D_eventDebug";
    env.body.value = 0;
    mockState.resources = buildResourceIndex([env]);
    const { container } = render(<Dev3dDebugSettings />);
    const toggle = toggleFor(container, "3D_eventDebug");
    fireEvent.click(toggle);
    expect(initSaveSpy).not.toHaveBeenCalled();
    expect(editSpy).toHaveBeenCalledWith(env, { value: 1 });
    expect(saveSpy).toHaveBeenCalledWith(env.uuid);
  });

  it("turns off setting", () => {
    const env = fakeFarmwareEnv();
    env.body.key = "3D_eventDebug";
    env.body.value = 1;
    mockState.resources = buildResourceIndex([env]);
    const { container } = render(<Dev3dDebugSettings />);
    const toggle = toggleFor(container, "3D_eventDebug");
    fireEvent.click(toggle);
    expect(initSaveSpy).not.toHaveBeenCalled();
    expect(editSpy).toHaveBeenCalledWith(env, { value: 0 });
    expect(saveSpy).toHaveBeenCalledWith(env.uuid);
  });

  it("adds the surface debug env from a dropdown", () => {
    mockState.resources = buildResourceIndex([]);
    const fbSelectProps: FBSelectProps[] = [];
    const fbSelectSpy = jest.spyOn(ui, "FBSelect")
      .mockImplementation(((props: FBSelectProps) => {
        fbSelectProps.push(props);
        return <div />;
      }) as never);

    render(<Dev3dDebugSettings />);
    const surfaceDebugSelect = fbSelectProps[0];
    expect(surfaceDebugSelect.list).toEqual([
      { label: "None", value: SurfaceDebugOption.none },
      { label: "Normals", value: SurfaceDebugOption.normals },
      { label: "Height", value: SurfaceDebugOption.height },
      { label: "Blank", value: SurfaceDebugOption.blank },
    ]);
    expect(surfaceDebugSelect.selectedItem)
      .toEqual({ label: "None", value: SurfaceDebugOption.none });

    surfaceDebugSelect.onChange({
      label: "Normals",
      value: SurfaceDebugOption.normals,
    });
    expect(initSaveSpy).toHaveBeenCalledWith("FarmwareEnv", {
      key: "3D_surfaceDebug",
      value: SurfaceDebugOption.normals,
    });
    fbSelectSpy.mockRestore();
  });

  it("edits the surface debug env from a dropdown", () => {
    const env = fakeFarmwareEnv();
    env.body.key = "3D_surfaceDebug";
    env.body.value = SurfaceDebugOption.blank;
    mockState.resources = buildResourceIndex([env]);
    const fbSelectProps: FBSelectProps[] = [];
    const fbSelectSpy = jest.spyOn(ui, "FBSelect")
      .mockImplementation(((props: FBSelectProps) => {
        fbSelectProps.push(props);
        return <div />;
      }) as never);

    render(<Dev3dDebugSettings />);
    const surfaceDebugSelect = fbSelectProps[0];
    expect(surfaceDebugSelect.selectedItem)
      .toEqual({ label: "Blank", value: SurfaceDebugOption.blank });
    surfaceDebugSelect.onChange({
      label: "Height",
      value: SurfaceDebugOption.height,
    });

    expect(editSpy).toHaveBeenCalledWith(env, {
      value: SurfaceDebugOption.height,
    });
    expect(saveSpy).toHaveBeenCalledWith(env.uuid);
    fbSelectSpy.mockRestore();
  });
});
