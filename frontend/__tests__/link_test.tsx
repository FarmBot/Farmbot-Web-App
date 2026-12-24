import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Mode } from "../farm_designer/map/interfaces";
import { getMode } from "../farm_designer/map/util";
import { Path } from "../internal_urls";
import { Link } from "../link";

describe("<Link/>", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders child elements", () => {
    function Child(_: unknown) { return <p>Hey!</p>; }
    render(<Link to="/wherever"><Child /></Link>);
    expect(screen.getByText("Hey!")).toBeInTheDocument();
  });

  it("navigates", () => {
    const { container } = render(<Link to="/tools" />);
    const anchor = container.querySelector("a");
    expect(anchor).toBeTruthy();
    anchor && fireEvent.click(anchor);
    expect(mockNavigate).toHaveBeenCalledWith("/tools");
  });

  it("opens the map directly when there is no designer panel", () => {
    render(<Link to={Path.designer()}>Map</Link>);
    fireEvent.click(screen.getByText("Map"));
    expect(mockNavigate).toHaveBeenCalledWith(Path.designer());
  });

  it("doesn't navigate when disabled", () => {
    const { container } = render(<Link to="/tools" disabled={true} />);
    const anchor = container.querySelector("a");
    expect(anchor).toBeTruthy();
    anchor && fireEvent.click(anchor);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe("closing a designer panel", () => {
  const setup = () => {
    const { container } = render(<div className="farm-designer-panels" inert>
      <Link to={Path.designer()}>Map</Link>
    </div>);
    const panel = container.firstElementChild as HTMLElement;
    const slide = Promise.withResolvers<Animation>();
    const animation = {
      transitionProperty: "transform", finished: slide.promise,
    } as CSSTransition;
    const animations = jest.spyOn(panel, "getAnimations")
      .mockReturnValue([animation]);
    jest.spyOn(window, "requestAnimationFrame").mockImplementation(callback => {
      callback(0);
      return 1;
    });
    const close = () => fireEvent.click(screen.getByText("Map"));
    return { panel, close, slide, animation, animations };
  };

  beforeEach(() => { jest.clearAllMocks(); });
  afterEach(() => { jest.restoreAllMocks(); });

  it("navigates once the panel is offscreen", async () => {
    const { close, slide, animation } = setup();
    location.pathname = Path.points("add");
    close();
    expect(getMode()).toEqual(Mode.none);
    expect(mockNavigate).not.toHaveBeenCalled();
    slide.resolve(animation);
    await slide.promise;
    expect(mockNavigate).toHaveBeenCalledWith(Path.designer());
  });

  it("finishes repeated close requests only once", async () => {
    const { close, slide, animation } = setup();
    close();
    close();
    slide.resolve(animation);
    await slide.promise;
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it("keeps a reopened panel when the slide is cancelled", async () => {
    const { panel, close, slide } = setup();
    close();
    panel.removeAttribute("inert");
    slide.reject();
    await slide.promise.catch(() => undefined);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("navigates immediately when only panel height is transitioning", () => {
    const { close, animations } = setup();
    animations.mockReturnValue([
      { transitionProperty: "max-height" } as CSSTransition,
    ]);
    close();
    expect(mockNavigate).toHaveBeenCalledWith(Path.designer());
  });
});
