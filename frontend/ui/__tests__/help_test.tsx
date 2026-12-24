import React from "react";
import { fireEvent, render } from "@testing-library/react";
import { Help, HelpProps } from "../help";
import * as popover from "../popover";
import { PopoverInteractionKind } from "@blueprintjs/core";

let popoverSpy: jest.SpyInstance;

beforeEach(() => {
  popoverSpy = jest.spyOn(popover, "Popover").mockImplementation(
    jest.fn(({ target, content }: {
      target: React.ReactElement;
      content: React.ReactElement;
    }) => <div>{target}{content}</div>) as never);
});

afterEach(() => {
  popoverSpy.mockRestore();
});

describe("<Help />", () => {
  const fakeProps = (): HelpProps => ({
    text: "tip",
  });

  it("opens a click tip on the first click", () => {
    const { container } = render(<Help {...fakeProps()} />);
    expect(popoverSpy).not.toHaveBeenCalled();
    fireEvent.click(container.querySelector(".help-icon") as Element);
    expect(popoverSpy).toHaveBeenCalledWith(
      expect.objectContaining({ defaultIsOpen: true }), undefined);
    expect(container.textContent).toContain("tip");
  });

  it("renders externally managed tips on mount", () => {
    render(<Help {...fakeProps()} isOpen={false} />);
    expect(popoverSpy).toHaveBeenCalledWith(
      expect.objectContaining({ isOpen: false }), undefined);
  });

  it("opens help on hover when requested", () => {
    render(<Help {...fakeProps()} onHover={true} />);

    expect(popoverSpy).toHaveBeenCalledWith(
      expect.objectContaining({ interactionKind: PopoverInteractionKind.HOVER }),
      undefined,
    );
  });

  it("returns help markdown", () => {
    const p = fakeProps();
    p.enableMarkdown = true;
    p.text = "# title";
    const { container } = render(<Help {...p} />);
    fireEvent.click(container.querySelector(".help-icon") as Element);
    expect(container.textContent?.toLowerCase()).toContain("title");
  });

  it("forwards portal configuration", () => {
    const { getByRole } = render(<Help {...fakeProps()} usePortal={false} />);
    fireEvent.click(getByRole("tooltip"));
    expect(popoverSpy).toHaveBeenCalledWith(
      expect.objectContaining({ usePortal: false }),
      undefined,
    );
  });

  it("supports a keyboard-accessible trigger", () => {
    const setOpen = jest.fn();
    const { getByRole } = render(<Help {...fakeProps()}
      focusable={true}
      setOpen={setOpen} />);
    const trigger = getByRole("button");
    expect(trigger).toHaveAttribute("tabindex", "0");
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(setOpen).toHaveBeenCalled();
  });
});
