import { matchRoutes } from "react-router";
import { Provider } from "react-redux";
import { createStore } from "redux";
import { fakeState } from "../__test_support__/fake_state";
import { RawFarmDesigner } from "../farm_designer";
import EditTool from "../tools/edit_tool";
import GroupDetail from "../point_groups/group_detail";
import PlantInfo from "../plants/plant_info";
import SelectPlants from "../plants/select_plants";
import SequenceEditor from "../sequences/panel/editor";
import SequenceList from "../sequences/panel/list";
import RegimenEditor from "../regimens/editor/editor";
import React from "react";
import { render } from "@testing-library/react";
import { Path } from "../internal_urls";
import { last } from "lodash";
import {
  CHILD_ROUTES, DesignerPage, ResourceEditor, ROUTE_DATA,
} from "../route_config";

describe("ROUTE_DATA", () => {
  it("provides an element for every panel", () => {
    CHILD_ROUTES.forEach(({ element }) => {
      expect(React.isValidElement(element) && element.type).toBeTruthy();
    });
  });

  it("matches panel URLs and gives static paths priority over IDs", () => {
    const destination = (url: string) =>
      matchRoutes(CHILD_ROUTES, url)?.[0].route.element;
    expect(destination(Path.tools(12)))
      .toEqual(<ResourceEditor Editor={EditTool} />);
    expect(destination(Path.groups(12)))
      .toEqual(<ResourceEditor Editor={GroupDetail} />);
    expect(destination(Path.plants(12))).toEqual(<PlantInfo />);
    expect(destination(Path.plants("select"))).toEqual(<SelectPlants />);
    expect(destination(Path.designerSequences("watering")))
      .toEqual(<SequenceEditor />);
    expect(destination(Path.designerSequences())).toEqual(<SequenceList />);
    expect(destination(Path.regimens("a"))).toEqual(<RegimenEditor />);
  });

  it("mounts the garden on first visit and retains it in fullscreen", () => {
    const state = fakeState();
    const store = { ...createStore(() => state), dispatch: jest.fn() };
    const view = (editor?: React.ReactElement) => <Provider store={store}>
      <DesignerPage editor={editor} />
    </Provider>;
    const garden = jest.spyOn(RawFarmDesigner.prototype, "render")
      .mockReturnValue(<div>Garden</div>);
    try {
      const { container, rerender } = render(view(<span>Editor</span>));
      expect(container.textContent).toEqual("Editor");
      rerender(view());
      const mounted = container.firstChild;
      expect(container.textContent).toEqual("Garden");
      rerender(view(<span>Editor</span>));
      expect(container.firstChild).toBe(mounted);
    } finally {
      garden.mockRestore();
    }
  });

  it("keeps edits until the resource ID changes", () => {
    const Editor = () => <input defaultValue={Path.getLastChunk()} />;
    window.location.pathname = Path.mock(Path.tools(12));
    const { getByRole, rerender } = render(<ResourceEditor Editor={Editor} />);
    const input = () => getByRole("textbox") as HTMLInputElement;
    input().value = "draft";
    rerender(<ResourceEditor Editor={Editor} />);
    expect(input().value).toEqual("draft");
    window.location.pathname = Path.mock(Path.tools(13));
    rerender(<ResourceEditor Editor={Editor} />);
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
