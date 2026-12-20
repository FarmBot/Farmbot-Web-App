import { Navigate } from "react-router";
import React from "react";
import { render } from "@testing-library/react";
import { Panel } from "../farm_designer/panel_header";
import { Path } from "../internal_urls";
import { panelLoaders, preloadPanel } from "../panel_loaders";
import { last } from "lodash";
import { ROUTE_DATA } from "../route_config";

describe("ROUTE_DATA", () => {
  it("can start loading each route independently", () => {
    const routes = ROUTE_DATA.flatMap(r => [r, ...r.children || []])
      .filter(({ element }) =>
        React.isValidElement(element) && element.type != Navigate);
    const { container, unmount } = render(<>{routes.map(({ element }, i) =>
      <React.Suspense key={i} fallback={<span />}>
        {element}
      </React.Suspense>)}</>);
    expect(container.querySelectorAll("span")).toHaveLength(routes.length);
    unmount();
  });

  it("has 404", () => {
    const lastRoute = last(ROUTE_DATA);
    if (lastRoute) {
      expect(lastRoute.path).toEqual("*");
    }
  });
});

describe("panel loaders", () => {
  it("loads the default components for navigation", async () => {
    const modules = await Promise.all(Object.values(panelLoaders)
      .map(load => load()));
    modules.forEach(module => expect(module.default).toBeDefined());
  });

  it("preloads the current editor or list destination", async () => {
    expect(await preloadPanel(Panel.Sequences, Path.designerSequences("a")))
      .toBe(await panelLoaders.SequenceEditor());
    expect(await preloadPanel(Panel.Regimens, Path.regimens("b")))
      .toBe(await panelLoaders.RegimenEditor());
    expect(await preloadPanel(Panel.Sequences, Path.designerSequences()))
      .toBe(await panelLoaders.Sequences());
  });
});
