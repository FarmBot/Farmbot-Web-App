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

  const mockObserver = () => {
    let notify: (entries: Partial<IntersectionObserverEntry>[]) => void;
    const disconnect = jest.fn();
    const observe = jest.fn();
    window.IntersectionObserver = jest.fn(callback => {
      notify = callback;
      return { observe, disconnect };
    }) as unknown as typeof IntersectionObserver;
    const intersect = (...states: boolean[]) =>
      act(() => notify(states.map(isIntersecting => ({ isIntersecting }))));
    return { observe, disconnect, intersect };
  };

  it("reserves space and reveals the current rows as they approach", () => {
    const { observe, disconnect, intersect } = mockObserver();
    const list = (items: number[]) =>
      <InventoryList items={items} renderItem={row} />;
    const { getByText, queryByText, rerender, unmount } = render(list(range(30)));
    expect(getByText("Row 0")).toBeInTheDocument();
    expect(observe.mock.calls[0][0].style.gridRow).toEqual("span 5");
    intersect(false);
    expect(queryByText("Row 29")).toBeNull();
    rerender(list(range(10, 40)));
    intersect(false, true);
    expect(getByText("Row 39")).toBeInTheDocument();
    intersect(false);
    expect(queryByText("Row 39")).toBeNull();
    expect(getByText("Row 10")).toBeInTheDocument();
    intersect(true);
    expect(getByText("Row 39")).toBeInTheDocument();
    unmount();
    expect(disconnect).toHaveBeenCalled();
  });

  it("keeps focused actions mounted when scrolling away", () => {
    const { intersect } = mockObserver();
    const list = (items: number[]) => <InventoryList items={items}
      renderItem={id => <button key={id}>Approve {id}</button>} />;
    const { getByText, queryByText, rerender } = render(list(range(30)));
    intersect(true);
    act(() => getByText("Approve 28").focus());
    intersect(false);
    expect(getByText("Approve 28")).toHaveFocus();
    act(() => getByText("Approve 29").focus());
    expect(getByText("Approve 29")).toHaveFocus();
    act(() => getByText("Approve 0").focus());
    expect(queryByText("Approve 29")).toBeNull();

    intersect(true);
    act(() => getByText("Approve 29").focus());
    rerender(list(range(29)));
    intersect(false);
    expect(queryByText("Approve 28")).toBeNull();
  });
});
