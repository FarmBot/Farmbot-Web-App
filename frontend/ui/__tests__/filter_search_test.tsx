import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  filterItems, FilterSearch, FilterSearchProps,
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

  it("selects a matching location from the filtered choices", async () => {
    const p = fakeProps();
    const mint = fakeItem({ label: "Mint (110, 230, 0)", value: 1 });
    const basil = fakeItem({ label: "Basil (20, 50, 0)", value: 2 });
    const other = fakeItem({ label: "Mint (230, 20, 0)", value: 3 });
    p.items = [mint, basil, other, p.nullChoice];
    p.itemListFilter = (items, query) =>
      query ? items.filter(item => item !== other) : items;
    render(<FilterSearch {...p} />);
    fireEvent.click(screen.getByText(p.selectedItem.label));
    const search = await screen.findByRole("combobox");
    fireEvent.change(search, { target: { value: "230" } });
    expect(screen.queryByText(basil.label)).not.toBeInTheDocument();
    expect(screen.queryByText(other.label)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText(mint.label));
    expect(p.onChange).toHaveBeenCalledWith(mint);
  });
});

describe("filterItems()", () => {
  const plants = { heading: true, headingId: "Plant", label: "Plants", value: "" };
  const mint = { headingId: "Plant", label: "Mint", value: 1 };
  const basil = { headingId: "Plant", label: "Basil", value: 2 };
  const tools = { heading: true, headingId: "Tool", label: "Tools", value: "" };
  const planter = { headingId: "Tool", label: "Planter", value: 3 };
  const items = [plants, mint, basil, tools, planter];

  it("matches plural section names and labels in the original order", () => {
    expect(filterItems("PLANTS", items)).toEqual(items);
  });

  it("shows only the headings of matching options", () => {
    expect(filterItems("mint", items)).toEqual([plants, mint]);
    expect(filterItems("Tools", items)).toEqual([tools, planter]);
    expect(filterItems("carrot", items)).toEqual([]);
  });

  it("includes ungrouped options and excludes empty sections", () => {
    const none = { label: "None", value: "" };
    const choices = [none, plants, mint, tools];
    expect(filterItems("NONE", choices)).toEqual([none]);
    expect(filterItems("", choices)).toEqual([none, plants, mint]);
  });
});
