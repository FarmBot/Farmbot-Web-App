import React from "react";
import {
  mapStateToProps, RawCropCatalog as CropCatalog,
} from "../crop_catalog";
import { fireEvent, render, screen } from "@testing-library/react";
import { CropCatalogProps } from "../../farm_designer/interfaces";
import { Actions } from "../../constants";
import { fakeState } from "../../__test_support__/fake_state";
import { Path } from "../../internal_urls";
import { buildResourceIndex } from "../../__test_support__/resource_index_builder";
import { fakePlant } from "../../__test_support__/fake_state/resources";

describe("<CropCatalog />", () => {
  const fakeProps = (): CropCatalogProps => ({
    dispatch: jest.fn(),
    plant: undefined,
    bulkPlantSlug: undefined,
    hoveredPlant: { plantUUID: undefined },
    cropSearchQuery: "",
  });

  it("renders", () => {
    render(<CropCatalog {...fakeProps()} />);
    expect(screen.getByText("Choose a crop")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Search crops...")).toHaveFocus();
  });

  it("filters crops as you type and remembers the final query on exit", () => {
    const p = fakeProps();
    const { unmount } = render(<CropCatalog {...p} />);
    const input = screen.getByPlaceholderText("Search crops...");
    fireEvent.change(input, { target: { value: "mi" } });
    fireEvent.change(input, { target: { value: "mint" } });
    expect(input).toHaveValue("mint");
    expect(screen.getByRole("link", { name: "Mint" })).toBeInTheDocument();
    expect(p.dispatch).not.toHaveBeenCalled();
    unmount();
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.SEARCH_QUERY_CHANGE, payload: "mint",
    });
  });

  it("restores and clears a saved query", () => {
    const p = fakeProps();
    p.cropSearchQuery = "spinach";
    const { unmount } = render(<CropCatalog {...p} />);
    const input = screen.getByPlaceholderText("Search crops...");
    expect(input).toHaveValue("spinach");
    fireEvent.change(input, { target: { value: "" } });
    expect(screen.getByText("What do you want to grow?")).toBeInTheDocument();
    unmount();
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.SEARCH_QUERY_CHANGE, payload: "",
    });
  });

  it("goes back", () => {
    const { container } = render(<CropCatalog {...fakeProps()} />);
    const backArrow = container.querySelector(".fa-arrow-left");
    expect(backArrow).toBeTruthy();
    fireEvent.click(backArrow as Element);
    expect(mockNavigate).toHaveBeenCalledWith(Path.plants());
  });

  it("dispatches upon unmount", () => {
    const p = fakeProps();
    const { unmount } = render(<CropCatalog {...p} />);
    unmount();
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.SET_PLANT_TYPE_CHANGE_ID, payload: undefined,
    });
  });
});

describe("mapStateToProps()", () => {
  it("returns props", () => {
    const props = mapStateToProps(fakeState());
    expect(props.plant).toEqual(undefined);
  });

  it("returns props with plant", () => {
    const state = fakeState();
    const plant = fakePlant();
    plant.body.id = 1;
    state.resources = buildResourceIndex([plant]);
    state.resources.consumers.farm_designer.plantTypeChangeId = 1;
    const props = mapStateToProps(state);
    expect(props.plant).toEqual(plant);
  });
});
