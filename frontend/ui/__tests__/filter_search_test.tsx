import React from "react";
import { render } from "@testing-library/react";
import {
  allMatchedItems, FilterSearch, FilterSearchProps,
} from "../filter_search";
import { DropDownItem } from "../fb_select";
import type { ItemRendererProps } from "@blueprintjs/select";

describe("<FilterSearch />", () => {
  const fakeItem = (extra?: Partial<DropDownItem>): DropDownItem =>
    Object.assign({ label: "label", value: "value" }, extra);

  const fakeProps = (): FilterSearchProps => ({
    items: [],
    selectedItem: fakeItem(),
    onChange: jest.fn(),
    nullChoice: fakeItem(),
  });

  const createInstance = (p = fakeProps()) => {
    const instance = new FilterSearch(p);
    jest.spyOn(instance, "setState").mockImplementation(update => {
      Object.assign(instance.state, update);
    });
    return instance;
  };

  it("selects item", () => {
    const p = fakeProps();
    const instance = createInstance(p);
    const item = fakeItem();
    instance["handleValueChange"](item);
    expect(p.onChange).toHaveBeenCalledWith(item);
  });

  it("doesn't select item", () => {
    const p = fakeProps();
    const instance = createInstance(p);
    instance["handleValueChange"](undefined);
    expect(p.onChange).not.toHaveBeenCalled();
  });

  it("doesn't select header", () => {
    const p = fakeProps();
    const instance = createInstance(p);
    const item = fakeItem({ heading: true });
    instance["handleValueChange"](item);
    expect(p.onChange).not.toHaveBeenCalled();
  });

  it("handles empty selection", () => {
    const instance = createInstance();
    instance.state.item = undefined;
    expect(JSON.stringify(instance.render()).toLowerCase())
      .toContain("no selection");
  });

  it("handles empty item", () => {
    const renderItem = createInstance()["default"];
    const item = { label: "label", value: "" };
    const renderProps = {
      handleClick: jest.fn(),
      index: 0,
      modifiers: { active: false, disabled: false, matchesPredicate: true },
      query: "",
      ref: jest.fn(),
    } as ItemRendererProps<HTMLLIElement>;
    const el = renderItem?.(item, renderProps);
    expect(el?.props.text).toEqual("label");
    const emptyEl = renderItem?.(undefined, renderProps);
    expect(emptyEl?.props.text).toEqual("");
  });

  it("filters list with the search query", () => {
    const p = fakeProps();
    p.items = [
      fakeItem({ label: "Genesis v1.8 XL" }),
      fakeItem({ label: "Stress 1000" }),
    ];
    const itemListFilter = jest.fn((items, query) =>
      query.toLowerCase().includes("stress") ? items : items.slice(0, 1));
    const instance = createInstance({ ...p, itemListFilter });

    instance.render();
    expect(itemListFilter).toHaveBeenCalledWith(p.items, "");
    instance.state.query = "stress";
    instance.render();
    expect(itemListFilter).toHaveBeenLastCalledWith(p.items, "stress");
  });

  it("shows a new selectedItem passed in after mount", () => {
    const p = fakeProps();
    p.selectedItem = fakeItem({ label: "Planned", value: "planned" });
    const { container, rerender } = render(<FilterSearch {...p} />);
    expect(container.textContent).toContain("Planned");
    rerender(<FilterSearch {...p}
      selectedItem={fakeItem({ label: "Planted", value: "planted" })} />);
    expect(container.textContent).toContain("Planted");
    expect(container.textContent).not.toContain("Planned");
  });

  it("updates the selected label when the value stays the same", () => {
    const p = fakeProps();
    p.selectedItem = fakeItem({ label: "Morning watering", value: "1" });
    const { container, rerender } = render(<FilterSearch {...p} />);
    expect(container.textContent).toContain("Morning watering");
    rerender(<FilterSearch {...p}
      selectedItem={{ ...p.selectedItem, label: "Evening watering" }} />);
    expect(container.textContent).toContain("Evening watering");
    expect(container.textContent).not.toContain("Morning watering");
  });

  it("keeps a picked item while selectedItem is unchanged", () => {
    const p = fakeProps();
    const instance = createInstance(p);
    const picked = fakeItem({ label: "picked", value: "picked" });
    instance["handleValueChange"](picked);
    instance.componentDidUpdate({ ...p, selectedItem: fakeItem() });
    expect(instance.state.item).toEqual(picked);
  });

  it("updates the search query", () => {
    const instance = createInstance();
    instance["handleQueryChange"]("mint");
    expect(instance.state.query).toEqual("mint");
  });

  it("matches the popover width to the target", () => {
    const p = fakeProps();
    p.matchTargetWidth = true;
    const element = createInstance(p).render();
    expect(element.props.popoverProps.matchTargetWidth).toBeTruthy();
  });

  it("shows section headings only when a child item matches", () => {
    const instance = createInstance();
    const items = [
      fakeItem({ label: "--- Plants", heading: true, headingId: "Plant" }),
      fakeItem({ label: "Mint", headingId: "Plant" }),
    ];
    const filter = instance["filter"](items);

    expect(filter("plants", items[0])).toBeTruthy();
    expect(filter("tools", items[0])).toBeFalsy();
  });
});

describe("allMatchedItems()", () => {
  it("matches singulars with plural query", () => {
    expect(allMatchedItems([
      { label: "--- Plants", value: "", headingId: "Plant", heading: true },
      { label: "plant", value: "", headingId: "Plant" },
      { label: "mint", value: "", headingId: "Plant" },
      { label: "--- Tools", value: "", headingId: "Tool", heading: true },
      { label: "tool", value: "", headingId: "Tool" },
      { label: "for plants", value: "", headingId: "Tool" },
    ], "plants")).toEqual([
      { label: "plant", value: "", headingId: "Plant" },
      { label: "mint", value: "", headingId: "Plant" },
      { label: "for plants", value: "", headingId: "Tool" },
    ]);
  });

  it("handles missing headingId and uppercase", () => {
    expect(allMatchedItems([
      { label: "Easy", value: "" },
      { label: "easy", value: "" },
    ], "Easy")).toEqual([
      { label: "Easy", value: "" },
      { label: "easy", value: "" },
    ]);
  });
});
