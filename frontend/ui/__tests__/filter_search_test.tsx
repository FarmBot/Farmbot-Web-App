import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { range } from "lodash";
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

  const manyOptions = () => {
    const p = fakeProps();
    p.items = range(180).map(value => fakeItem({ value, label: `Item ${value}` }));
    return p;
  };

  it("searches every page and skips the heading on Enter", async () => {
    const p = manyOptions();
    p.items[0] = fakeItem({ heading: true, headingId: "Plant", label: "Plants" });
    p.items[118].headingId = "Plant";
    render(<FilterSearch {...p} />);
    fireEvent.click(screen.getByText(p.selectedItem.label));
    const search = await screen.findByRole("combobox");
    fireEvent.change(search, { target: { value: "missing" } });
    expect(screen.getByText("No results.")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "Item 118" } });
    expect(screen.getByText("Plants")).toBeInTheDocument();
    fireEvent.keyDown(search, { key: "Enter" });
    fireEvent.keyUp(search, { key: "Enter" });
    expect(p.onChange).toHaveBeenCalledWith(p.items[118]);
  });

  it("loads options for scrolling and keyboard wraparound", async () => {
    const original = window.IntersectionObserver;
    const notify: IntersectionObserverCallback[] = [];
    const observer = (callback: IntersectionObserverCallback) => {
      notify.push(callback);
      return { observe: jest.fn(), disconnect: jest.fn() };
    };
    window.IntersectionObserver =
      jest.fn(observer) as unknown as typeof IntersectionObserver;
    try {
      const p = manyOptions();
      p.items[75].heading = true;
      render(<FilterSearch {...p} />);
      fireEvent.click(screen.getByText(p.selectedItem.label));
      const search = await screen.findByRole("combobox");
      expect(screen.queryByText("Item 60")).toBeNull();
      expect(screen.queryByText("Item 179")).toBeNull();
      act(() => notify[0]([{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver));
      expect(screen.getByText("Item 60")).toBeInTheDocument();
      fireEvent.keyDown(search, { key: "ArrowUp" });
      expect(screen.queryByText("Item 110")).toBeNull();
      expect(screen.getByText("Item 179")).toBeInTheDocument();
      fireEvent.keyDown(search, { key: "Enter" });
      fireEvent.keyUp(search, { key: "Enter" });
      expect(p.onChange).toHaveBeenCalledWith(p.items[179]);
    } finally {
      window.IntersectionObserver = original;
    }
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
