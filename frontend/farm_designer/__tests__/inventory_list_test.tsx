import React from "react";
import { act, render } from "@testing-library/react";
import { range } from "lodash";
import { InventoryList } from "../inventory_list";

describe("<InventoryList />", () => {
  const original = window.IntersectionObserver;
  afterEach(() => { window.IntersectionObserver = original; });

  const row = (id: number) => <span key={id}>Row {id}</span>;

  it("renders the full list without an observer", () => {
    Object.assign(window, { IntersectionObserver: undefined });
    const { container } = render(
      <InventoryList items={range(60)} renderItem={row} />);
    expect(container.querySelectorAll("span")).toHaveLength(60);
  });

  it("reserves space and reveals the current rows as they approach", () => {
    let notify: (entries: Partial<IntersectionObserverEntry>[]) => void;
    const disconnect = jest.fn();
    const observe = jest.fn();
    window.IntersectionObserver = jest.fn(callback => {
      notify = callback;
      return { observe, disconnect };
    }) as unknown as typeof IntersectionObserver;
    const list = (items: number[]) =>
      <InventoryList items={items} renderItem={row} />;
    const { getByText, queryByText, rerender } = render(list(range(30)));
    expect(getByText("Row 0")).toBeInTheDocument();
    expect(observe.mock.calls[0][0].style.gridRow).toEqual("span 5");
    act(() => notify([{ isIntersecting: false }]));
    expect(queryByText("Row 29")).toBeNull();
    rerender(list(range(10, 40)));
    act(() => notify([{ isIntersecting: false }, { isIntersecting: true }]));
    expect(getByText("Row 39")).toBeInTheDocument();
    expect(disconnect).toHaveBeenCalled();
  });
});
