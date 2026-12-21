import { Navigate } from "react-router";
import React from "react";
import { render } from "@testing-library/react";
import { Path } from "../internal_urls";
import { last } from "lodash";
import {
  CHILD_ROUTES, DesignerPage, panel, preloadPanel, ROUTE_DATA,
} from "../route_config";

describe("ROUTE_DATA", () => {
  it("can start loading each page independently", () => {
    const routes = ROUTE_DATA.flatMap(r => [r, ...r.children || []])
      .filter(route => !("load" in route))
      .filter(({ element }) =>
        React.isValidElement(element) && element.type != Navigate);
    const editor = (page?: React.ReactElement) =>
      <React.Suspense fallback={<span>Starting</span>}>
        <DesignerPage editor={page} />
      </React.Suspense>;
    const direct = render(editor(<span>Editor</span>));
    expect(direct.container.textContent).toEqual("Editor");
    direct.rerender(editor());
    expect(direct.container.textContent).toContain("Starting");
    direct.unmount();

    const { container, unmount } = render(<>{routes.map(({ element }, i) =>
      <React.Suspense key={i} fallback={<span />}>
        {element}
      </React.Suspense>)}</>);
    expect(container.querySelectorAll("span")).toHaveLength(routes.length);
    unmount();
  });

  it("keeps edits until the resource ID changes", async () => {
    const Editor = () => <input defaultValue={Path.getLastChunk()} />;
    const route = panel(() => Promise.resolve({ default: Editor }), true);
    await route.load();
    window.location.pathname = Path.mock(Path.tools(12));
    const { getByRole, rerender } = render(route.element);
    const input = () => getByRole("textbox") as HTMLInputElement;
    input().value = "draft";
    rerender(React.cloneElement(route.element));
    expect(input().value).toEqual("draft");
    window.location.pathname = Path.mock(Path.tools(13));
    rerender(React.cloneElement(route.element));
    expect(input().value).toEqual("13");
  });

  it("opens the logs shortcut inside the designer", () => {
    const logs = ROUTE_DATA.find(route => route.path == Path.logs());
    const designer = ROUTE_DATA.find(route => route.path == Path.designer());
    expect(React.isValidElement(logs?.element)).toBe(true);
    expect(logs?.element).toEqual(designer?.element);
    expect(logs?.children?.[0].path).toEqual("");
  });

  it("has 404", () => {
    const lastRoute = last(ROUTE_DATA);
    if (lastRoute) {
      expect(lastRoute.path).toEqual("*");
    }
  });
});

describe("panel()", () => {
  it("renders a preloaded destination on the first render", async () => {
    const load = jest.fn(() => Promise.resolve({ default: () => <input /> }));
    const route = panel(load);
    await route.load();
    const { getByRole } = render(<React.Suspense>
      {route.element}
    </React.Suspense>);
    expect(getByRole("textbox")).toBeVisible();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("allows navigation after a failed preload", async () => {
    const load = jest.fn(() => Promise.resolve({ default: () => <input /> }))
      .mockRejectedValueOnce(new Error("offline"));
    const route = panel(load);
    await expect(route.load()).rejects.toThrow("offline");
    const { findByRole } = render(<React.Suspense>
      {route.element}
    </React.Suspense>);
    expect(await findByRole("textbox")).toBeVisible();
  });
});

describe("preloadPanel()", () => {
  it("loads a component for every designer panel", async () => {
    for (const route of CHILD_ROUTES) {
      if (route.path == "*") { continue; }
      expect((await route.load?.())?.default).toBeDefined();
    }
  });

  it("matches the destination, including static routes before IDs", async () => {
    expect(await preloadPanel(Path.plants(12)))
      .toBe(await import("../plants/plant_info"));
    expect(await preloadPanel(Path.plants("select")))
      .toBe(await import("../plants/select_plants"));
    expect(await preloadPanel(Path.designerSequences("watering")))
      .toBe(await import("../sequences/panel/editor"));
    expect(await preloadPanel(Path.designerSequences()))
      .toBe(await import("../sequences/panel/list"));
    expect(await preloadPanel(Path.regimens("a")))
      .toBe(await import("../regimens/editor/editor"));
    expect(preloadPanel(Path.designer())).toBeUndefined();
  });
});
