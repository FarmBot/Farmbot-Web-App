import React from "react";
import * as ReactDOM from "react-dom";
import { fireEvent, render } from "@testing-library/react";
import { LuaTextArea, LuaTextAreaProps } from "../tile_lua_support";
import { Lua } from "farmbot";
import { Editor as _Editor } from "@monaco-editor/react";
import { fakeStepParams } from "../../../__test_support__/fake_sequence_step_data";
import { StateToggleKey } from "../../step_ui";
import { Path } from "../../../internal_urls";

describe("<LuaTextArea />", () => {
  const fakeProps = (): LuaTextAreaProps<Lua> => ({
    ...fakeStepParams({ kind: "lua", args: { lua: "lua" } }),
    stateToggles: {},
  });

  const fakeComponent = (p = fakeProps()) => {
    const component = new LuaTextArea<Lua>(p);
    component.setState = ((state, callback) => {
      const update = typeof state == "function"
        ? state(component.state, component.props)
        : state;
      Object.assign(component.state, update);
      callback?.();
    });
    return component;
  };

  it("preloads the editor assets when enabling Monaco", () => {
    const preload = jest.spyOn(ReactDOM, "preload").mockImplementation(() => {});
    try {
      const p = fakeProps();
      const { container, rerender } = render(<LuaTextArea {...p} />);
      expect(preload).not.toHaveBeenCalled();
      p.stateToggles[StateToggleKey.monacoEditor] =
        { enabled: true, toggle: jest.fn() };
      const key = `lua_code_${p.index}`;
      localStorage.setItem(key, "partial");
      rerender(<LuaTextArea {...p} />);
      expect(container.querySelector("textarea")?.value).toEqual("partial");
      expect(preload).not.toHaveBeenCalled();

      localStorage.removeItem(key);
      rerender(<LuaTextArea {...p} />);
      expect(preload).toHaveBeenCalledWith(
        "/assets/monaco/loader.js", { as: "script" });
      expect(preload).toHaveBeenCalledWith(
        "/assets/monaco/editor/editor.main.js", { as: "script" });
      expect(preload).toHaveBeenCalledWith(
        "/assets/monaco/editor/editor.main.css", { as: "style" });
    } finally {
      preload.mockRestore();
    }
  });

  it("changes lua", () => {
    const p = fakeProps();
    p.stateToggles[StateToggleKey.monacoEditor] =
      { enabled: true, toggle: jest.fn() };
    const component = fakeComponent(p);
    const updateStep = Object.assign(jest.fn(), { cancel: jest.fn(), flush: jest.fn() });
    component.updateStep = updateStep;
    expect(component.state.lua).toEqual("lua");
    component.onChange("123");
    expect(updateStep).toHaveBeenCalledWith("123");
    expect(component.state.lua).toEqual("123");
  });

  it("handles undefined value", () => {
    const p = fakeProps();
    p.stateToggles[StateToggleKey.monacoEditor] =
      { enabled: true, toggle: jest.fn() };
    const component = fakeComponent(p);
    const updateStep = Object.assign(jest.fn(), { cancel: jest.fn(), flush: jest.fn() });
    component.updateStep = updateStep;
    component.onChange(undefined);
    expect(updateStep).toHaveBeenCalledWith("");
    expect(component.state.lua).toEqual("");
  });

  it("updates the step", () => {
    const p = fakeProps();
    const component = fakeComponent(p);
    component.updateStep("new lua");
    component.updateStep.flush?.();
    expect(p.dispatch).toHaveBeenCalledTimes(1);
    const action = (p.dispatch as jest.Mock).mock.calls[0][0];
    expect(action.payload.update.body[p.index].args.lua).toEqual("new lua");
  });

  it("doesn't update the step when read-only", () => {
    const p = fakeProps();
    p.readOnly = true;
    const component = fakeComponent(p);
    component.updateStep("new lua");
    component.updateStep.flush?.();
    expect(p.dispatch).not.toHaveBeenCalled();
  });

  it("makes change in fallback editor", () => {
    const p = fakeProps();
    const component = fakeComponent(p);
    const updateStep = Object.assign(
      jest.fn(),
      { cancel: jest.fn(), flush: jest.fn() });
    component.updateStep = updateStep;
    const fallback = component.FallbackEditor({}) as React.ReactElement<{
      onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
      onBlur: () => void;
    }>;
    fallback.props.onChange({
      currentTarget: { value: "123" }
    } as React.ChangeEvent<HTMLTextAreaElement>);
    expect(component.state.lua).toEqual("123");
    fallback.props.onBlur();
    expect(updateStep).toHaveBeenCalledWith("123");
  });

  it("doesn't make changes when read-only", () => {
    const p = fakeProps();
    p.readOnly = true;
    const component = fakeComponent(p);
    const updateStep = Object.assign(
      jest.fn(),
      { cancel: jest.fn(), flush: jest.fn() });
    component.updateStep = updateStep;
    const fallback = component.FallbackEditor({}) as React.ReactElement<{
      onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
      onBlur: () => void;
    }>;
    fallback.props.onChange({
      currentTarget: { value: "123" }
    } as React.ChangeEvent<HTMLTextAreaElement>);
    expect(component.state.lua).toEqual("lua");
    fallback.props.onBlur();
    expect(updateStep).toHaveBeenCalledWith("lua");
  });

  it("renders for designer", () => {
    location.pathname = Path.mock(Path.designer());
    const { container } = render(<LuaTextArea {...fakeProps()} />);
    expect(container.querySelector(".lua-editor.full")).toBeNull();
  });

  it("renders full editor", () => {
    location.pathname = Path.mock(Path.sequencePage());
    const { container } = render(<LuaTextArea {...fakeProps()} />);
    expect(container.querySelector(".lua-editor.full")).not.toBeNull();
  });

  it("renders as loading", () => {
    const fallback = fakeComponent().FallbackEditor({ loading: true }) as
      React.ReactElement<{ className: string }>;
    expect(fallback.props.className).toEqual("");
  });

  it("renders expanded", () => {
    location.pathname = Path.mock(Path.sequencePage());
    const p = fakeProps();
    p.stateToggles[StateToggleKey.luaExpanded] =
      { enabled: true, toggle: jest.fn() };
    const { container } = render(<LuaTextArea {...p} />);
    expect(container.querySelector(".lua-editor.expanded")).not.toBeNull();
  });

  it("keeps editor keyboard events local", () => {
    const onKeyDown = jest.fn();
    window.addEventListener("keydown", onKeyDown);
    const { container } = render(<LuaTextArea {...fakeProps()} />);
    fireEvent.keyDown(container.querySelector("textarea")!, { key: "p" });
    window.removeEventListener("keydown", onKeyDown);
    expect(onKeyDown).not.toHaveBeenCalled();
  });
});
