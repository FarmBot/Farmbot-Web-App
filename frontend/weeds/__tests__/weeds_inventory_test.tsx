import axios from "axios";
import * as tracking from "../../connectivity/data_consistency";
import * as toasts from "../../toast_errors";
import React from "react";
import { range } from "lodash";
import { cleanup, fireEvent, render } from "@testing-library/react";
import {
  RawWeeds as Weeds,
  WeedsProps,
  mapStateToProps,
  WeedsSection,
  WeedsSectionProps,
} from "../weeds_inventory";
import { fakeState } from "../../__test_support__/fake_state";
import { ReduxAction } from "../../redux/interfaces";
import { resourceReducer } from "../../resources/reducer";
import { SpecialStatus, TaggedResource } from "farmbot";
import {
  fakeWeed,
  fakeWebAppConfig,
  fakePointGroup,
} from "../../__test_support__/fake_state/resources";
import { SearchField } from "../../ui/search_field";
import { PointSortMenu } from "../../farm_designer/sort_options";
import {
  buildResourceIndex,
} from "../../__test_support__/resource_index_builder";
import { BooleanSetting } from "../../session_keys";
import { PanelSection } from "../../plants/plant_inventory";
import * as pointGroupActions from "../../point_groups/actions";
import { DEFAULT_CRITERIA } from "../../point_groups/criteria/interfaces";
import { weedsPanelState } from "../../__test_support__/panel_state";
import { Actions } from "../../constants";
import { Path } from "../../internal_urls";
import * as deletePoints from "../../api/delete_points";
import { renderWithContext } from "../../__test_support__/mount_with_context";
import { API } from "../../api";
import { VisibilityToggle } from "../../farm_designer/designer_panel";
import {
  actRenderer,
  createRenderer,
  getRendererInstance,
  unmountRenderer,
} from "../../__test_support__/test_renderer";
import * as configStorageActions from "../../config_storage/actions";

const originalConfirm = window.confirm;
const wrappers: ReturnType<typeof createRenderer>[] = [];
const createWrapper = (element: React.ReactElement) => {
  const wrapper = createRenderer(element);
  wrappers.push(wrapper);
  return wrapper;
};
const getInstance = (wrapper: ReturnType<typeof createRenderer>) =>
  getRendererInstance<Weeds, WeedsProps>(wrapper, Weeds);

beforeEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
  window.confirm = originalConfirm;
  API.setBaseUrl("");
  jest.spyOn(tracking, "startTracking").mockImplementation(jest.fn());
  jest.spyOn(tracking, "stopTracking").mockImplementation(jest.fn());
  jest.spyOn(toasts, "toastErrors").mockImplementation(jest.fn());
  jest.spyOn(axios, "patch");
  jest.spyOn(axios, "post");
  jest.spyOn(deletePoints, "deletePointsByIds")
    .mockImplementation(jest.fn());
});

afterEach(() => {
  cleanup();
  while (wrappers.length > 0) {
    const wrapper = wrappers.pop();
    wrapper && unmountRenderer(wrapper);
  }
  window.confirm = originalConfirm;
});

describe("<Weeds> />", () => {
  let createGroupSpy: jest.SpyInstance;

  beforeEach(() => {
    createGroupSpy = jest.spyOn(pointGroupActions, "createGroup")
      .mockImplementation(jest.fn());
  });

  afterEach(() => {
    createGroupSpy.mockRestore();
  });

  const fakeProps = (): WeedsProps => ({
    weeds: [],
    dispatch: jest.fn(),
    hoveredPoint: undefined,
    getConfigValue: jest.fn(),
    groups: [],
    allPoints: [],
    weedsPanelState: weedsPanelState(),
  });

  it.each([true, false])("toggles weed layer from %s", show => {
    const setConfig = jest.spyOn(configStorageActions, "setWebAppConfigValue")
      .mockImplementation(jest.fn());
    const p = fakeProps();
    p.getConfigValue = jest.fn(() => show);
    const { container } = render(<Weeds {...p} />);

    fireEvent.click(container.querySelector(
      show ? ".fa-eye" : ".fa-eye-slash") as Element);

    expect(setConfig).toHaveBeenCalledWith(
      BooleanSetting.show_weeds, !show);
    setConfig.mockRestore();
  });

  it("renders no points", () => {
    const { container } = render(<Weeds {...fakeProps()} />);
    expect(container.textContent).toContain("No weeds yet.");
  });

  it("renders pending weeds", () => {
    const p = fakeProps();
    const weed = fakeWeed();
    weed.body.plant_stage = "pending";
    p.weeds = [weed];
    const { container } = render(<Weeds {...p} />);
    expect(container.textContent).not.toContain("No pending weeds.");
  });

  it("renders no active weeds", () => {
    const p = fakeProps();
    const weed = fakeWeed();
    weed.body.plant_stage = "removed";
    p.weeds = [weed];
    const { container } = render(<Weeds {...p} />);
    expect(container.textContent).toContain("No active weeds.");
  });

  it("renders no removed weeds", () => {
    const p = fakeProps();
    const weed = fakeWeed();
    weed.body.plant_stage = "active";
    p.weeds = [weed];
    const { container } = render(<Weeds {...p} />);
    expect(container.textContent).toContain("No removed weeds.");
  });

  it("renders groups", () => {
    const p = fakeProps();
    const group1 = fakePointGroup();
    group1.body.name = "Weed Group";
    group1.body.criteria.string_eq = { pointer_type: ["Weed"] };
    const group2 = fakePointGroup();
    group2.body.name = "Plant Group";
    group2.body.criteria.string_eq = { pointer_type: ["Plant"] };
    p.groups = [group1, group2];
    const { container } = render(<Weeds {...p} />);
    expect(container.textContent).toContain("Groups (1)");
  });

  it("changes search term", () => {
    const wrapper = createWrapper(<Weeds {...fakeProps()} />);
    actRenderer(() => {
      wrapper.root.findByType(SearchField).props.onChange("0");
    });
    expect(getInstance(wrapper).state.searchTerm).toEqual("0");
  });

  it("closes section", () => {
    const p = fakeProps();
    const wrapper = createWrapper(<Weeds {...p} />);
    getInstance(wrapper).toggleOpen("pending")();
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.TOGGLE_WEEDS_PANEL_OPTION,
      payload: "pending",
    });
  });

  it("navigates to group", () => {
    const wrapper = createWrapper(<Weeds {...fakeProps()} />);
    const instance = getInstance(wrapper);
    instance.navigate = jest.fn();
    instance.navigateById(1)();
    expect(instance.navigate).toHaveBeenCalledWith(Path.groups(1));
  });

  it("adds new weed", () => {
    const wrapper = renderWithContext(<Weeds {...fakeProps()} />);
    fireEvent.click(wrapper.container.querySelector(".plus-weed") as Element);
    expect(mockNavigate).toHaveBeenCalledWith(Path.weeds("add"));
  });

  it("adds new group", () => {
    const wrapper = createWrapper(<Weeds {...fakeProps()} />);
    wrapper.root.findByType(PanelSection).props.addNew();
    expect(pointGroupActions.createGroup).toHaveBeenCalledWith({
      criteria: { ...DEFAULT_CRITERIA, string_eq: { pointer_type: ["Weed"] } },
      navigate: expect.anything(),
    });
  });

  it("changes sort term", () => {
    const wrapper = createWrapper(<Weeds {...fakeProps()} />);
    const menu = wrapper.root.findByType(SearchField).props.customLeftIcon;
    const menuWrapper = createWrapper(<div>{menu}</div>);
    expect(getInstance(wrapper).state.sortBy).toEqual("radius");
    expect(getInstance(wrapper).state.reverse).toEqual(true);
    actRenderer(() => {
      menuWrapper.root.findByType(PointSortMenu).props.onChange({
        sortBy: undefined,
        reverse: false,
      });
    });
    expect(getInstance(wrapper).state.sortBy).toEqual(undefined);
    expect(getInstance(wrapper).state.reverse).toEqual(false);
  });

  it("filters a long weed list and opens the last match in size order", () => {
    location.pathname = Path.mock(Path.weeds());
    const p = fakeProps();
    p.weeds = range(1, 141).map(id => {
      const weed = fakeWeed();
      weed.body.id = id;
      weed.body.radius = id;
      weed.body.name = `Weed ${id}`;
      weed.body.plant_stage = "active";
      return weed;
    });
    const { container, getByPlaceholderText } = render(<Weeds {...p} />);
    const rows = () => [...container.querySelectorAll(".weed-search-item-name")];
    expect(rows()).toHaveLength(25);
    fireEvent.change(getByPlaceholderText("Search your weeds..."),
      { target: { value: "Weed 9" } });
    const matches = rows();
    expect(matches.map(el => el.textContent)).toEqual(p.weeds
      .map(weed => weed.body.name).filter(name => name.includes("Weed 9"))
      .reverse());
    fireEvent.click(matches[matches.length - 1]);
    expect(mockNavigate).toHaveBeenCalledWith(Path.weeds(9));
  });

  it("filters points", () => {
    const p = fakeProps();
    p.weeds = [fakeWeed(), fakeWeed()];
    p.weeds[0].body.name = "weed 0";
    p.weeds[0].body.plant_stage = "removed";
    p.weeds[1].body.name = "weed 1";
    const wrapper = createWrapper(<Weeds {...p} />);
    actRenderer(() => getInstance(wrapper).setState({ searchTerm: "0" }));
    const text = JSON.stringify(wrapper.toJSON()).toLowerCase();
    expect(text).toContain("weed 0");
    expect(text).not.toContain("weed 1");
  });
});

describe("mapStateToProps()", () => {
  it("shares weed lists across highlights and refreshes them after edits", () => {
    const state = fakeState();
    const weed = fakeWeed();
    weed.body.plant_stage = "removed";
    state.resources = buildResourceIndex([weed, fakePointGroup()]);
    const first = mapStateToProps(state);
    expect(first.weeds).toEqual([weed]);
    state.resources.consumers.farm_designer.hoveredPoint = weed.uuid;
    const next = mapStateToProps(state);
    expect(next.hoveredPoint).toBe(weed.uuid);
    expect(next.weeds).toBe(first.weeds);
    expect(next.groups).toBe(first.groups);
    state.resources = buildResourceIndex([]);
    expect(mapStateToProps(state).weeds).toEqual([]);
  });

  it("returns value", () => {
    const state = fakeState();
    const config = fakeWebAppConfig();
    config.body.id = 1;
    config.body.show_weeds = true;
    state.resources = buildResourceIndex([config]);
    const props = mapStateToProps(state);
    expect(typeof props.getConfigValue).toEqual("function");
    expect(props.getConfigValue(BooleanSetting.show_weeds)).toEqual(true);
  });
});

describe("<WeedsSection />", () => {
  const fakeProps = (): WeedsSectionProps => ({
    category: "pending",
    sectionTitle: "title",
    emptyStateText: "none",
    open: false,
    hoveredPoint: undefined,
    clickOpen: jest.fn(),
    items: [fakeWeed(), fakeWeed(), fakeWeed()],
    dispatch: jest.fn(),
  });

  it("renders as closed", () => {
    const p = fakeProps();
    p.open = false;
    const { container } = render(<WeedsSection {...p} />);
    expect(container.innerHTML).toContain("fa-caret-down");
  });

  const approve = async (p: WeedsSectionProps, records: TaggedResource[],
    state = fakeState()) => {
    if (!records.some(r => r.kind == "WebAppConfig")) {
      records = [...records, fakeWebAppConfig()];
    }
    state.resources = buildResourceIndex(records);
    const dispatch = jest.fn();
    const { container } = render(<WeedsSection {...p} open={true}
      dispatch={dispatch} />);
    fireEvent.click(container.querySelector(".fb-button.green") as Element);
    const thunk = dispatch.mock.calls[0][0];
    await thunk((action: ReduxAction<unknown>) => {
      state.resources = resourceReducer(state.resources, action);
    }, () => state);
    return state.resources.index.references;
  };

  it("approves visible pending weeds with their current data", async () => {
    const p = fakeProps();
    const [first, second, active] = p.items;
    const saving = fakeWeed();
    saving.specialStatus = SpecialStatus.SAVING;
    saving.body.plant_stage = "pending";
    saving.body.id = undefined;
    p.items.push(saving);
    const hidden = fakeWeed();
    first.body.plant_stage = second.body.plant_stage = "pending";
    hidden.body.plant_stage = "pending";
    const current = { ...first, body: { ...first.body, radius: 85 } };
    const patch = jest.spyOn(axios, "patch").mockImplementation((_url, rows) =>
      Promise.resolve({ data: Array.isArray(rows) && rows.map(r => r.body) }));
    const records = await approve(p, [current, second, active, hidden, saving]);
    expect(records[saving.uuid]).toEqual(saving);
    expect(records[first.uuid]?.body)
      .toEqual({ ...current.body, plant_stage: "active" });
    expect(records[second.uuid]?.specialStatus).toEqual(SpecialStatus.SAVED);
    expect(records[hidden.uuid]?.body).toEqual(hidden.body);
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch.mock.calls[0][1]).toEqual([current, second].map(weed => ({
      label: expect.any(String),
      body: { ...weed.body, plant_stage: "active" },
    })));
  });

  it("returns only unchanged failed approvals to Pending", async () => {
    const p = fakeProps();
    const [saved, retry, edited] = p.items;
    p.items.forEach(weed => { weed.body.plant_stage = "pending"; });
    const failure = { error: { plant_stage: "Approval failed" } };
    const state = fakeState();
    const patch = jest.spyOn(axios, "patch").mockImplementationOnce(() => {
      state.resources = resourceReducer(state.resources, {
        type: Actions.EDIT_RESOURCE,
        payload: { uuid: edited.uuid, update: { radius: 81 } },
      });
      return Promise.resolve({ data: [
        { ...saved.body, plant_stage: "active" }, failure, failure,
      ] });
    });
    const records = await approve(p, p.items, state);
    expect(patch.mock.calls[0][1]).toHaveLength(3);
    expect(records[saved.uuid]?.specialStatus).toEqual(SpecialStatus.SAVED);
    expect(records[saved.uuid]?.body).toMatchObject({ plant_stage: "active" });
    expect(records[retry.uuid]).toEqual(retry);
    expect(records[edited.uuid]?.body).toMatchObject({
      plant_stage: "active", radius: 81,
    });
  });

  it("skips missing weeds", async () => {
    await approve(fakeProps(), []);
    expect(axios.patch).not.toHaveBeenCalled();
    expect(axios.post).not.toHaveBeenCalled();
  });

  it("leaves pending weeds untouched in read-only mode", async () => {
    const p = fakeProps();
    const weed = p.items[0];
    weed.body.plant_stage = "pending";
    const config = fakeWebAppConfig();
    config.body.user_interface_read_only_mode = true;
    const records = await approve(p, [weed, config]);
    expect(records[weed.uuid]?.body).toEqual(weed.body);
    expect(axios.patch).not.toHaveBeenCalled();
    expect(axios.post).not.toHaveBeenCalled();
  });

  it("rejects all", () => {
    window.confirm = () => true;
    const p = fakeProps();
    p.open = true;
    const { container } = render(<WeedsSection {...p} />);
    fireEvent.click(container.querySelector(".fb-button.red") as Element);
    expect(deletePoints.deletePointsByIds).toHaveBeenCalledWith(
      "weeds",
      p.items.map(x => x.body.id),
    );
  });

  it("renders", () => {
    const p = fakeProps();
    p.open = true;
    const { container } = render(<WeedsSection {...p} />);
    ["(3)", "title", "all"].map(string =>
      expect(container.textContent?.toLowerCase()).toContain(string));
    expect(container.textContent?.toLowerCase()).not.toContain("none");
  });

  it("toggles layer", () => {
    const p = fakeProps();
    p.open = true;
    p.dispatch = jest.fn();
    p.layerValue = true;
    p.layerSetting = BooleanSetting.show_weeds;
    p.layerDisabled = false;
    const wrapper = createWrapper(<WeedsSection {...p} />);
    wrapper.root.findByType(VisibilityToggle).props.click({
      stopPropagation: jest.fn(),
    });
    expect(p.dispatch).toHaveBeenCalled();
  });

  it("closes section", () => {
    const p = fakeProps();
    p.open = true;
    const { container } = render(<WeedsSection {...p} />);
    fireEvent.click(container.querySelector(".fa-caret-up") as Element);
    expect(p.clickOpen).toHaveBeenCalled();
  });
});
