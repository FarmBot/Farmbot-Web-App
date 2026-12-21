let mockElapsedTime = 0;

jest.mock("lodash", () => {
  const actual = jest.requireActual("lodash");
  return {
    ...actual,
    debounce: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
  };
});

const mockSetColor = jest.fn();

import React, * as ReactModule from "react";
import type { ThreeEvent } from "@react-three/fiber";
import * as threeFiber from "@react-three/fiber";
import { render } from "@testing-library/react";
import {
  BoxGeometry, Group, LineSegments, Mesh, MeshStandardMaterial, PerspectiveCamera,
  Scene, WebGLRenderer,
} from "three";
import {
  actRenderer,
  createRenderer,
} from "../../../__test_support__/test_renderer";
import { ElectronicsBoxModel, IColor, Model, setZForAllInGroup } from "../model";
import {
  buildResourceIndex,
} from "../../../__test_support__/resource_index_builder";
import {
  StandardPinBinding,
} from "farmbot/dist/resources/api_resources";
import {
  fakePinBinding, fakeSequence,
} from "../../../__test_support__/fake_state/resources";
import { bot } from "../../../__test_support__/fake_state/bot";
import * as deviceActions from "../../../devices/actions";
import { ButtonPin } from "../list_and_label_support";
import { BoxTopBaseProps } from "../interfaces";
import { FirmwareHardware } from "farmbot";
import * as ui from "../../../ui";

describe("setZForAllInGroup()", () => {
  it("sets z", () => {
    const e = {
      object: {
        parent: {
          children: [
            { name: "button-center", position: { z: 0 }, children: [] },
          ]
        }
      }
    } as unknown as ThreeEvent<PointerEvent>;
    setZForAllInGroup(e, 100);
    expect(e.object.parent?.children[0].position.z).toEqual(100);
  });
});

describe("<ElectronicsBoxModel />", () => {
  const nextFrame = jest.fn();
  let execSequenceSpy: jest.SpyInstance;
  let useFrameSpy: jest.SpyInstance;
  let reactUseRefSpy: jest.SpyInstance;
  let fbSelectSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    reactUseRefSpy = jest.spyOn(ReactModule, "useRef")
      .mockImplementation(() => ({
        current: {
          material: { color: { set: mockSetColor } },
          setOptions: jest.fn(),
        }
      }));
    useFrameSpy = jest.spyOn(threeFiber, "useFrame")
      .mockImplementation(((callback, _renderPriority) => {
        callback({
          invalidate: nextFrame,
          clock: { getElapsedTime: jest.fn(() => mockElapsedTime) }
        } as never, 0, undefined);
        // eslint-disable-next-line no-null/no-null
        return null;
      }));
    execSequenceSpy = jest.spyOn(deviceActions, "execSequence")
      .mockImplementation(jest.fn());
    fbSelectSpy = jest.spyOn(ui, "FBSelect")
      .mockImplementation((() => <div />) as never);
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    reactUseRefSpy.mockRestore();
    useFrameSpy.mockRestore();
    fbSelectSpy.mockRestore();
  });

  const fakeProps = (): BoxTopBaseProps => {
    const binding = fakePinBinding();
    binding.body.pin_num = ButtonPin.estop;
    (binding.body as StandardPinBinding).sequence_id = 1;
    const sequence = fakeSequence();
    sequence.body.id = 1;
    sequence.body.name = "e-stop";
    return {
      isEditing: false,
      dispatch: jest.fn(),
      resources: buildResourceIndex([binding, sequence]).index,
      botOnline: true,
      bot,
      firmwareHardware: "farmduino_k17",
    };
  };

  const fakeEvent = () => ({
    object: {
      parent: {
        children: [
          { name: "button-center", position: { z: 0 }, children: [] },
        ]
      }
    }
  });

  it("renders model edges inside the electronics preview canvas", () => {
    const canvas = jest.spyOn(threeFiber, "Canvas");
    const lid = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
    const scene = new Scene().add(lid);
    const state = { scene, invalidate: jest.fn() } as unknown as
      threeFiber.RootState;
    const useThree = jest.spyOn(threeFiber, "useThree").mockImplementation(
      (selector = value => value) => selector(state));
    try {
      const { container, unmount } = render(<ElectronicsBoxModel {...fakeProps()} />);
      expect(canvas.mock.calls[0][0].frameloop).toEqual("demand");
      expect(container.querySelector(".electronics-box-3d-model"))
        .toBeInTheDocument();
      scene.onBeforeRender({} as WebGLRenderer, scene, new PerspectiveCamera(),
        lid.geometry, lid.material, new Group());
      expect(scene.children[1]).toBeInstanceOf(LineSegments);
      unmount();
      expect(scene.children).toEqual([lid]);
    } finally {
      canvas.mockRestore();
      useThree.mockRestore();
    }
  });

  it("mounts button and LED labels when the canvas connects", () => {
    const state = { events: {}, invalidate: jest.fn() } as unknown as
      threeFiber.RootState;
    const useThree = jest.spyOn(threeFiber, "useThree").mockImplementation(
      (selector = value => value) => selector(state));
    try {
      const props = fakeProps();
      const { container, rerender } = render(<Model {...props} />);
      const labels = () => container.querySelectorAll(".btn-label, .led-label");
      expect(labels()).toHaveLength(0);
      state.events.connected = container;
      rerender(<Model {...props} />);
      expect(container.querySelector(".btn-label")).toBeInTheDocument();
      expect(container.querySelector(".led-label")).toBeInTheDocument();
      rerender(<Model {...props} isEditing={true} />);
      expect(container.querySelector(".btn-label")).toBeNull();
      expect(container.querySelector(".led-label")).toBeInTheDocument();
    } finally {
      useThree.mockRestore();
    }
  });

  it("preserves scale in a short viewport", () => {
    const p = fakeProps();
    p.shortViewport = true;
    const wrapper = createRenderer(<Model {...p} />);
    const camera = wrapper.root.findByProps({ name: "camera" });
    expect(camera.props.fov).toEqual(20);
    expect(camera.props.position).toEqual([-130, 0, 300]);
  });

  it("redraws status lights as their inputs change", () => {
    const invalidate = threeFiber.useThree(state => state.invalidate);
    const p = fakeProps();
    const info = p.bot.hardware.informational_settings;
    info.locked = false;
    info.sync_status = "synced";
    const { rerender } = render(<Model {...p} />);
    rerender(<Model {...p} />);
    expect(invalidate).toHaveBeenCalledTimes(1);
    p.botOnline = false;
    rerender(<Model {...p} />);
    expect(invalidate).toHaveBeenCalledTimes(2);
    info.locked = true;
    rerender(<Model {...p} />);
    expect(invalidate).toHaveBeenCalledTimes(3);
    info.sync_status = "syncing";
    rerender(<Model {...p} />);
    expect(invalidate).toHaveBeenCalledTimes(4);
  });

  it("redraws the button on press and release", () => {
    const invalidate = threeFiber.useThree(state => state.invalidate);
    const wrapper = createRenderer(<Model {...fakeProps()} />);
    const group = (name: string) =>
      wrapper.root.findAll(node => node.props.name == name)[0].props;
    const e = fakeEvent();
    expect(nextFrame).not.toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledTimes(1);
    actRenderer(() => group("action-group").onPointerDown(e));
    expect(e.object.parent.children[0].position.z).toEqual(128);
    expect(invalidate).toHaveBeenCalledTimes(2);
    actRenderer(() => group("button-group").onPointerUp(e));
    expect(e.object.parent.children[0].position.z).toEqual(131);
    expect(invalidate).toHaveBeenCalledTimes(3);
  });

  it("triggers binding", () => {
    const e = fakeEvent();
    const p = fakeProps();
    p.isEditing = false;
    p.botOnline = true;
    const wrapper = createRenderer(<Model {...p} />);
    const actionGroups = wrapper.root.findAll(node => node.props.name == "action-group");
    actRenderer(() => {
      actionGroups[0]?.props.onPointerDown(e);
    });
    jest.runOnlyPendingTimers();
    expect(execSequenceSpy).toHaveBeenCalledWith(1);
  });

  it("hovers button", () => {
    const e = fakeEvent();
    const wrapper = createRenderer(<Model {...fakeProps()} />);
    const btnBefore = wrapper.root.findAll(node => node.props.name == "button-center")[0];
    expect(btnBefore?.props["material-color"]).toEqual(13421772);
    const actionGroups = wrapper.root.findAll(node => node.props.name == "action-group");
    actRenderer(() => {
      actionGroups[0]?.props.onPointerOver(e);
    });
    const btnAfter = wrapper.root.findAll(node => node.props.name == "button-center")[0];
    expect(btnAfter?.props["material-color"]).toEqual(14540253);
    expect(e.object.parent?.children[0].position.z).toEqual(0);
  });

  it("un-hovers button", () => {
    const e = fakeEvent();
    const setCanvasCursor = jest.fn();
    const wrapper = createRenderer(<Model {...fakeProps()}
      setCanvasCursor={setCanvasCursor} />);
    const actionGroups = wrapper.root.findAll(node => node.props.name == "action-group");
    actRenderer(() => {
      actionGroups[0]?.props.onPointerOver(e);
    });
    expect(setCanvasCursor).toHaveBeenCalledWith("pointer");
    actRenderer(() => {
      actionGroups[0]?.props.onPointerOut(e);
    });
    expect(e.object.parent?.children[0].position.z).toEqual(131);
    expect(setCanvasCursor).toHaveBeenCalledWith("");
  });

  it("resets z", () => {
    const e = fakeEvent();
    const wrapper = createRenderer(<Model {...fakeProps()} />);
    const buttonGroups = wrapper.root.findAll(node => node.props.name == "button-group");
    actRenderer(() => {
      buttonGroups[0]?.props.onPointerUp(e);
    });
    expect(e.object.parent?.children[0].position.z).toEqual(131);
  });

  it("changes cursor: bound", () => {
    const setCanvasCursor = jest.fn();
    const wrapper = createRenderer(<Model {...fakeProps()}
      setCanvasCursor={setCanvasCursor} />);
    const actionGroups = wrapper.root.findAll(node => node.props.name == "action-group");
    actRenderer(() => {
      actionGroups[0]?.props.onPointerMove();
    });
    expect(setCanvasCursor).toHaveBeenCalledWith("pointer");
  });

  it("changes cursor: unbound", () => {
    const setCanvasCursor = jest.fn();
    const wrapper = createRenderer(<Model {...fakeProps()}
      setCanvasCursor={setCanvasCursor} />);
    const actionGroups = wrapper.root.findAll(node => node.props.name == "action-group");
    actRenderer(() => {
      actionGroups[actionGroups.length - 1]?.props.onPointerMove();
    });
    expect(setCanvasCursor).toHaveBeenCalledWith("not-allowed");
  });

  it("renders: off", () => {
    const p = fakeProps();
    p.isEditing = true;
    p.botOnline = false;
    p.bot.hardware.informational_settings.locked = false;
    p.bot.hardware.informational_settings.sync_status = "booting";
    const sequence = fakeSequence();
    p.resources = buildResourceIndex([sequence]).index;
    createRenderer(<Model {...p} />);
    expect(mockSetColor).toHaveBeenCalledWith(IColor.estop.off);
  });

  it("renders: on", () => {
    const p = fakeProps();
    p.botOnline = true;
    p.bot.hardware.informational_settings.locked = false;
    p.bot.hardware.informational_settings.busy = false;
    createRenderer(<Model {...p} />);
    expect(mockSetColor).toHaveBeenCalledWith(IColor.estop.on);
  });

  it("renders: blinking on", () => {
    mockElapsedTime = 0;
    const p = fakeProps();
    p.isEditing = true;
    p.bot.hardware.informational_settings.locked = true;
    p.bot.hardware.informational_settings.sync_status = "syncing";
    createRenderer(<Model {...p} />);
    expect(nextFrame).toHaveBeenCalled();
    expect(mockSetColor).toHaveBeenCalledWith(IColor.unlock.on);
  });

  it("renders: blinking off", () => {
    mockElapsedTime = 1;
    const p = fakeProps();
    p.bot.hardware.informational_settings.locked = true;
    p.bot.hardware.informational_settings.sync_status = "syncing";
    createRenderer(<Model {...p} />);
    expect(mockSetColor).toHaveBeenCalledWith(IColor.unlock.off);
  });

  it("renders: express", () => {
    mockElapsedTime = 1;
    const p = fakeProps();
    p.bot.hardware.informational_settings.locked = true;
    p.bot.hardware.informational_settings.sync_status = "syncing";
    p.firmwareHardware = "express_k10";
    createRenderer(<Model {...p} />);
    expect(mockSetColor).not.toHaveBeenCalledWith(IColor.unlock.on);
  });

  it.each<[FirmwareHardware, number]>([
    ["express_k11", 1],
    ["farmduino_k17", 5],
    ["farmduino_k18", 3],
  ])("renders: %s", (firmwareHardware, count) => {
    const p = fakeProps();
    p.firmwareHardware = firmwareHardware;
    const wrapper = createRenderer(<Model {...p} />);
    const buttons = wrapper.root.findAll(node => node.props.name == "button-center");
    expect(buttons.length).toEqual(count * 2);
  });
});
