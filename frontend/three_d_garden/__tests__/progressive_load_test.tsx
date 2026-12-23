import React from "react";
import * as reactSpring from "@react-spring/three";
import * as fiber from "@react-three/fiber";
import * as drei from "@react-three/drei";
import TestRenderer from "react-test-renderer";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { BoxGeometry, Mesh, MeshBasicMaterial, Object3D } from "three";
import {
  FallInGroup, GridRevealGroup, LoadStepReady, PopInGroup,
  THREE_D_LOAD_PROGRESS_FADE_MS, THREE_D_LOAD_STEPS,
  ThreeDLoadProgressOverlay, useThreeDLoadProgress,
} from "../progressive_load";

describe("<PopInGroup />", () => {
  it("renders children inside a named load-in group", () => {
    const { container } = render(<PopInGroup name={"bed-load-in"}>
      <span>content</span>
    </PopInGroup>);

    expect(container.innerHTML).toContain("bed-load-in");
    expect(screen.getByText("content")).toBeTruthy();
  });

  it("keeps children mounted without resting before reveal", () => {
    const onRest = jest.fn();
    const { rerender } = render(<PopInGroup
      name={"bed-load-in"}
      reveal={false}
      onRest={onRest}>
      <span>content</span>
    </PopInGroup>);

    expect(screen.getByText("content")).toBeTruthy();
    expect(onRest).not.toHaveBeenCalled();

    rerender(<PopInGroup
      name={"bed-load-in"}
      reveal={true}
      onRest={onRest}>
      <span>content</span>
    </PopInGroup>);

    expect(onRest).toHaveBeenCalled();
  });

  it("hides the group after its exit animation rests", () => {
    let springProps: { onRest(): void } | undefined;
    const useSpringSpy = jest.spyOn(reactSpring, "useSpring")
      .mockImplementationOnce(props => {
        springProps = props as typeof springProps;
        return {
          position: [0, 0, 0],
          scale: 1,
        } as never;
      });
    let view: TestRenderer.ReactTestRenderer | undefined;
    TestRenderer.act(() => {
      view = TestRenderer.create(
        <PopInGroup
          name={"bed-load-out"}
          reveal={false}
          animateExit={true}
          hideAfterExit={true}>
          <span>content</span>
        </PopInGroup>,
      );
    });

    TestRenderer.act(() => springProps?.onRest());

    expect(view?.root.findAllByProps({ name: "bed-load-out" })
      .some(node => node.props.visible === false)).toEqual(true);
    useSpringSpy.mockRestore();
    TestRenderer.act(() => view?.unmount());
  });
});

describe("<FallInGroup />", () => {
  it.each([true, false])("restores the gantry (during entry: %s)", midEntry => {
    let spring: {
      onChange(result: { value: { opacity: number } }): void;
      onRest(): void;
    };
    jest.spyOn(reactSpring, "useSpring").mockImplementation(props => {
      spring = props as typeof spring;
      return { position: [0, 0, 0], scale: 1 } as never;
    });
    const view = (pending: boolean) =>
      <FallInGroup name={"bot-load-in"} fadeIn={true}
        dimmedGroup={pending ? "bot-gantry" : undefined}>
        <span>bot</span>
      </FallInGroup>;
    const { container, rerender } = render(view(false));
    const root = new Object3D();
    const gantry = new Object3D();
    gantry.name = "bot-gantry";
    const shared = new MeshBasicMaterial();
    const rail = new Mesh(new BoxGeometry(), shared);
    const utm = new Mesh(new BoxGeometry(), shared);
    gantry.add(utm);
    root.add(rail, gantry);
    Object.assign(container.querySelector("[name=bot-load-in]")!, {
      traverse: root.traverse.bind(root),
      getObjectByName: root.getObjectByName.bind(root),
    });

    rerender(view(true));
    act(() => spring.onChange({ value: { opacity: 0.6 } }));
    expect(utm.material.opacity).toEqual(0.3);
    expect(rail.material.opacity).toEqual(0.6);
    if (!midEntry) {
      act(() => spring.onRest());
      expect(utm.material.opacity).toEqual(0.5);
      expect(utm.material.transparent).toBe(true);
      expect(rail.material).toBe(shared);
    }
    rerender(view(false));
    expect(utm.material.opacity).toEqual(midEntry ? 0.6 : 1);
    act(() => spring.onRest());
    expect(utm.material).toBe(shared);
    expect(utm.material.opacity).toEqual(1);
    expect(utm.material.transparent).toBe(false);
  });

  it("renders children inside a named load-in group", () => {
    const { container } = render(<FallInGroup name={"bot-load-in"}>
      <span>bot</span>
    </FallInGroup>);

    expect(container.innerHTML).toContain("bot-load-in");
    expect(screen.getByText("bot")).toBeTruthy();
  });

  it("applies fade-in opacity during the load-in spring", () => {
    let springProps: {
      onChange(result: { value: { opacity?: number } }): void;
    } | undefined;
    const useSpringSpy = jest.spyOn(reactSpring, "useSpring")
      .mockImplementationOnce(props => {
        springProps = props as typeof springProps;
        return {
          position: [0, 0, 0],
          scale: 1,
        } as never;
      });

    const root = new Object3D();
    root.add(new Mesh(new BoxGeometry(), new MeshBasicMaterial()));
    let view: TestRenderer.ReactTestRenderer | undefined;

    TestRenderer.act(() => {
      view = TestRenderer.create(
        <FallInGroup name={"bot-load-in"} fadeIn={true}>
          <span>bot</span>
        </FallInGroup>,
        { createNodeMock: node => node.type == "group" ? root : {} },
      );
    });
    TestRenderer.act(() =>
      springProps?.onChange({ value: { opacity: 0.5 } }));

    expect(useSpringSpy).toHaveBeenCalled();
    TestRenderer.act(() => view?.unmount());
  });
});

describe("<GridRevealGroup />", () => {
  it("renders children inside a named load-in group", () => {
    const { container } = render(<GridRevealGroup name={"grid-load-in"}>
      <span>grid</span>
    </GridRevealGroup>);

    expect(container.innerHTML).toContain("grid-load-in");
    expect(screen.getByText("grid")).toBeTruthy();
  });

  it("fades from transparent to fully visible while revealing", () => {
    let springProps: {
      from: { opacity: number };
      to: { opacity: number };
    } | undefined;
    const useSpringSpy = jest.spyOn(reactSpring, "useSpring")
      .mockImplementationOnce(props => {
        springProps = props as typeof springProps;
        return {
          position: [0, 0, 0],
          scale: 1,
        } as never;
      });

    let view: TestRenderer.ReactTestRenderer | undefined;
    TestRenderer.act(() => {
      view = TestRenderer.create(
        <GridRevealGroup name={"grid-load-in"}>
          <span>grid</span>
        </GridRevealGroup>,
        { createNodeMock: () => new Object3D() },
      );
    });

    expect(springProps?.from.opacity).toEqual(0);
    expect(springProps?.to.opacity).toEqual(1);
    useSpringSpy.mockRestore();
    TestRenderer.act(() => view?.unmount());
  });
});

describe("3D load progress", () => {
  const ProgressHarness = () => {
    const progress = useThreeDLoadProgress();
    const currentStep = progress.currentStep;
    return <div>
      <ThreeDLoadProgressOverlay progress={progress} />
      <p data-testid={"current-step"}>{currentStep?.id || "complete"}</p>
      <p data-testid={"progress"}>{progress.progress}</p>
      <p data-testid={"bed-allowed"}>
        {"" + progress.isStepAllowed("bed")}
      </p>
      <p data-testid={"grid-allowed"}>
        {"" + progress.isStepAllowed("grid")}
      </p>
      <p data-testid={"plants-allowed"}>
        {"" + progress.isStepAllowed("plants")}
      </p>
      <p data-testid={"weeds-allowed"}>
        {"" + progress.isStepAllowed("weeds")}
      </p>
      <p data-testid={"points-allowed"}>
        {"" + progress.isStepAllowed("points")}
      </p>
      <p data-testid={"farmbot-allowed"}>
        {"" + progress.isStepAllowed("farmbot")}
      </p>
      <p data-testid={"details-allowed"}>
        {"" + progress.isStepAllowed("details")}
      </p>
      <button onClick={() => currentStep && progress.markStep(currentStep.id)}>
        advance
      </button>
      <button onClick={() => progress.markStep("environment")}>
        mark environment
      </button>
      <button onClick={() => progress.markStep("bed")}>
        mark bed
      </button>
      <button onClick={() => progress.markStep("grid")}>
        mark grid
      </button>
      <button onClick={() => progress.markStep("farmbot")}>
        mark FarmBot
      </button>
    </div>;
  };

  it("marks ready steps and hides the progress bar when complete", () => {
    jest.useFakeTimers();
    const consoleLog = jest.spyOn(console, "log").mockImplementation(jest.fn());
    render(<ProgressHarness />);

    expect(screen.getByTestId("current-step").textContent)
      .toEqual("environment");
    expect(screen.getByTestId("progress").textContent).toEqual("0");
    expect(screen.getByTestId("bed-allowed").textContent).toEqual("false");
    expect(screen.getByTestId("grid-allowed").textContent).toEqual("false");
    expect(screen.getByTestId("plants-allowed").textContent).toEqual("false");
    expect(screen.getByTestId("weeds-allowed").textContent).toEqual("false");
    expect(screen.getByTestId("points-allowed").textContent).toEqual("false");
    expect(screen.getByTestId("farmbot-allowed").textContent).toEqual("false");
    expect(screen.getByTestId("details-allowed").textContent).toEqual("false");
    expect(document.querySelector(".three-d-load-progress")).toBeTruthy();
    THREE_D_LOAD_STEPS.forEach(step => {
      expect(screen.getByTestId("current-step").textContent).toEqual(step.id);
      fireEvent.click(screen.getByText("advance"));
    });

    expect(screen.getByTestId("current-step").textContent).toEqual("complete");
    expect(screen.getByTestId("progress").textContent).toEqual("100");
    expect(screen.getByText("Enjoy!")).toBeTruthy();
    expect(document.querySelector(".three-d-load-progress-complete"))
      .toBeTruthy();
    act(() => {
      jest.advanceTimersByTime(THREE_D_LOAD_PROGRESS_FADE_MS);
    });
    expect(document.querySelector(".three-d-load-progress")).toBeFalsy();
    expect(consoleLog).not.toHaveBeenCalled();
    consoleLog.mockRestore();
    jest.useRealTimers();
  });

  it("logs load timing when perf logging is enabled", () => {
    jest.useFakeTimers();
    localStorage.setItem("FB_PERF_BENCHMARK", "true");
    const consoleLog = jest.spyOn(console, "log").mockImplementation(jest.fn());
    render(<ProgressHarness />);

    THREE_D_LOAD_STEPS.forEach(() => {
      fireEvent.click(screen.getByText("advance"));
    });

    expect(consoleLog).toHaveBeenCalledWith(expect.stringContaining("Total"));
    consoleLog.mockRestore();
    localStorage.clear();
    jest.useRealTimers();
  });

  it("reveals the grid, plant layers and FarmBot together on the bed", () => {
    render(<ProgressHarness />);

    fireEvent.click(screen.getByText("mark environment"));
    expect(screen.getByTestId("bed-allowed").textContent).toEqual("true");
    expect(screen.getByTestId("grid-allowed").textContent).toEqual("false");
    expect(screen.getByTestId("plants-allowed").textContent).toEqual("false");
    expect(screen.getByTestId("weeds-allowed").textContent).toEqual("false");
    expect(screen.getByTestId("points-allowed").textContent).toEqual("false");
    expect(screen.getByTestId("farmbot-allowed").textContent).toEqual("false");

    fireEvent.click(screen.getByText("mark bed"));
    expect(screen.getByTestId("grid-allowed").textContent).toEqual("true");
    expect(screen.getByTestId("plants-allowed").textContent).toEqual("true");
    expect(screen.getByTestId("weeds-allowed").textContent).toEqual("true");
    expect(screen.getByTestId("points-allowed").textContent).toEqual("true");
    expect(screen.getByTestId("farmbot-allowed").textContent).toEqual("true");
    expect(screen.getByTestId("details-allowed").textContent).toEqual("false");

    expect(screen.getByTestId("current-step").textContent).toEqual("grid");
  });

  it.each([
    ["grid", "FarmBot"],
    ["FarmBot", "grid"],
  ])("allows details once %s and then %s finish", (first, second) => {
    render(<ProgressHarness />);
    fireEvent.click(screen.getByText("mark environment"));
    fireEvent.click(screen.getByText("mark bed"));
    fireEvent.click(screen.getByText("mark " + first));
    expect(screen.getByTestId("details-allowed").textContent).toEqual("false");

    fireEvent.click(screen.getByText("mark " + second));
    expect(screen.getByTestId("details-allowed").textContent).toEqual("true");
    expect(screen.getByTestId("progress").textContent).toEqual("50");
    expect(screen.getByTestId("current-step").textContent).toEqual("plants");
  });

  it("marks one step ready", () => {
    const markStep = jest.fn();
    render(<LoadStepReady step={"plants"} markStep={markStep} />);
    expect(markStep).toHaveBeenCalledWith("plants");
  });

  it("can hide before all progress steps are ready", () => {
    jest.useFakeTimers();
    const CompleteHarness = ({ complete }: { complete: boolean }) => {
      const progress = useThreeDLoadProgress();
      return <ThreeDLoadProgressOverlay
        progress={progress}
        complete={complete} />;
    };

    const { rerender } = render(<CompleteHarness complete={false} />);
    expect(document.querySelector(".three-d-load-progress")).toBeTruthy();

    rerender(<CompleteHarness complete={true} />);

    expect(screen.getByText("Enjoy!")).toBeTruthy();
    expect(document.querySelector(".three-d-load-progress-complete"))
      .toBeTruthy();
    act(() => {
      jest.advanceTimersByTime(THREE_D_LOAD_PROGRESS_FADE_MS);
    });
    expect(document.querySelector(".three-d-load-progress")).toBeFalsy();
    jest.useRealTimers();
  });

  it("keeps the same portal target when Canvas events connect", () => {
    const eventWrapper = document.createElement("div");
    const canvasWrapper = document.createElement("div");
    const canvas = document.createElement("canvas");
    eventWrapper.appendChild(canvasWrapper);
    canvasWrapper.appendChild(canvas);
    const state = {
      gl: { domElement: canvas },
      events: { connected: undefined as HTMLElement | undefined },
    };
    jest.spyOn(fiber, "useThree").mockImplementation(selector => {
      return selector?.(state as never);
    });
    const html = jest.spyOn(drei, "Html").mockImplementation(props =>
      <div>{props.children}</div>);
    const progress = {
      readyStepTimes: {},
      currentStep: THREE_D_LOAD_STEPS[0],
      progress: 0,
      complete: false,
      markStep: jest.fn(),
      isStepAllowed: jest.fn(),
    };
    const { rerender } = render(
      <ThreeDLoadProgressOverlay progress={progress} />);
    const portal = html.mock.calls[0][0].portal;
    expect(portal?.current).toBe(eventWrapper);

    state.events.connected = eventWrapper;
    rerender(<ThreeDLoadProgressOverlay
      progress={{ ...progress, progress: 12.5 }} />);
    const calls = html.mock.calls;
    expect(calls[calls.length - 1][0].portal).toBe(portal);
    expect(calls[calls.length - 1][0].portal?.current).toBe(eventWrapper);
  });

  it("doesn't block clicks outside the progress bar", () => {
    render(<ProgressHarness />);

    const html = document.querySelector(".html") as HTMLElement;
    expect(html.style.pointerEvents).toEqual("none");
  });
});
