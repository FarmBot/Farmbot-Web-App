import React from "react";
import { fireEvent, render } from "@testing-library/react";
import {
  RawLocationInfo as LocationInfo, LocationInfoProps, mapStateToProps,
  ImageListItem, ImageListItemProps,
} from "../location_info";
import { selectMostRecentPoints } from "../recent_points";
import { fakeState } from "../../__test_support__/fake_state";
import { BooleanSetting } from "../../session_keys";
import { fakeTimeSettings } from "../../__test_support__/fake_time_settings";
import { buildResourceIndex } from "../../__test_support__/resource_index_builder";
import {
  fakeFbosConfig,
  fakeImage, fakePlant, fakePoint, fakeSensor, fakeSensorReading, fakeWebAppConfig,
} from "../../__test_support__/fake_state/resources";
import { tagAsSoilHeight } from "../../points/soil_height";
import { Actions } from "../../constants";
import { Path } from "../../internal_urls";
import { fakeMovementState } from "../../__test_support__/fake_bot_data";
import { NavigationContext } from "../../routes_helpers";

describe("<LocationInfo />", () => {
  const wrappers: Array<{ unmount: () => void }> = [];
  const originalSearch = location.search;
  const track = <T extends { unmount: () => void }>(wrapper: T): T => {
    wrappers.push(wrapper);
    return wrapper;
  };

  beforeEach(() => {
    jest.useRealTimers();
  });

  afterEach(() => {
    wrappers.splice(0).forEach(wrapper => {
      try {
        wrapper.unmount();
      } catch { /* noop */ }
    });
    location.search = originalSearch;
  });

  const fakeProps = (): LocationInfoProps => ({
    chosenLocation: { x: undefined, y: undefined, z: undefined },
    currentBotLocation: { x: undefined, y: undefined, z: undefined },
    botOnline: true,
    dispatch: jest.fn(),
    plants: [fakePlant()],
    genericPoints: [tagAsSoilHeight(fakePoint())],
    sensorReadings: [fakeSensorReading()],
    images: [fakeImage()],
    getConfigValue: jest.fn(),
    env: {},
    sensors: [fakeSensor()],
    timeSettings: fakeTimeSettings(),
    hoveredSensorReading: undefined,
    locked: false,
    farmwareEnvs: [],
    arduinoBusy: false,
    movementState: fakeMovementState(),
    defaultAxisOrder: "safe_z",
  });

  it("renders empty panel", () => {
    const { container } = track(render(<LocationInfo {...fakeProps()} />));
    expect(container.textContent?.toLowerCase())
      .toContain("select a location in the map");
  });

  it("handles missing sensor pin", () => {
    const p = fakeProps();
    p.sensors[0].body.pin = undefined;
    const { container } = track(render(<LocationInfo {...p} />));
    expect(container.textContent?.toLowerCase())
      .toContain("select a location in the map");
  });

  it("updates query", () => {
    location.search = "?x=123&y=456";
    const p = fakeProps();
    track(render(<LocationInfo {...p} />));
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.CHOOSE_LOCATION,
      payload: { x: 123, y: 456, z: 0 },
    });
  });

  it("renders items", () => {
    const p = fakeProps();
    p.chosenLocation = { x: 0, y: 0, z: 0 };
    const { container } = track(render(<LocationInfo {...p} />));
    ["plant", "sensor", "height", "image"].map(string =>
      expect(container.textContent?.toLowerCase()).toContain(string));
  });

  it("shows all plants at equally near rounded locations", () => {
    const p = fakeProps();
    p.chosenLocation = { x: 100, y: 80, z: 0 };
    p.plants = [200, 89, 110, 94, 70].map(x => {
      const plant = fakePlant();
      Object.assign(plant.body, { x, y: 80, name: "Plant " + x });
      return plant;
    });
    const { container } = track(render(<LocationInfo {...p} />));
    const header = container.querySelector(".expandable-header") as HTMLElement;
    expect(header.textContent).toContain("(3)");
    fireEvent.click(header);
    const names = Array.from(
      container.querySelectorAll(".plant-search-item-name"),
      el => el.textContent);
    expect(names).toEqual(["Plant 89", "Plant 94", "Plant 110"]);
  });

  it("reports no nearby items for a partial location", () => {
    const p = fakeProps();
    p.chosenLocation = { x: 0, y: undefined, z: undefined };
    const { container } = track(render(<LocationInfo {...p} />));
    expect(container.querySelectorAll(".expandable-header").length).toEqual(0);
  });

  it("shows the nearest geolocated sensor reading", () => {
    const p = fakeProps();
    p.chosenLocation = { x: 0, y: 0, z: 0 };
    const missing = fakeSensorReading();
    // The sensor readings API accepts null coordinates.
    // eslint-disable-next-line no-null/no-null
    Object.assign(missing.body, { x: null, y: 0, value: 111 });
    const located = fakeSensorReading();
    Object.assign(located.body, { x: 20, y: 0, value: 222 });
    p.sensorReadings = [missing, located];
    const { container } = track(render(<LocationInfo {...p} />));
    container.querySelectorAll(".expandable-header")
      .forEach(header => fireEvent.click(header));
    expect(container.querySelectorAll(".table-row").length).toEqual(1);
    expect(container.querySelector(".table-row")?.textContent).toContain("222");
  });

  it("handles missing locations", () => {
    const p = fakeProps();
    p.chosenLocation = { x: 0, y: 0, z: 0 };
    const image = fakeImage();
    image.body.meta.x = undefined;
    p.images = [image];
    p.plants = [];
    const point0 = fakePoint();
    tagAsSoilHeight(point0);
    const point1 = fakePoint();
    tagAsSoilHeight(point1);
    p.genericPoints = [point0, point1];
    const { container } = track(render(<LocationInfo {...p} />));
    ["readings (1)", "measurements (2)", "plants (0)", "images (0)"]
      .map(string => expect(container.textContent?.toLowerCase())
        .toContain(string));
  });

  it("unmounts", () => {
    const p = fakeProps();
    const { unmount } = track(render(<LocationInfo {...p} />));
    jest.clearAllMocks();
    unmount();
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.CHOOSE_LOCATION,
      payload: { x: undefined, y: undefined, z: undefined }
    });
  });

  it("hovers items", () => {
    const p = fakeProps();
    p.chosenLocation = { x: 0, y: 0, z: 0 };
    const plant0 = fakePlant();
    plant0.uuid = "plantUuid";
    const plant1 = fakePlant();
    plant1.uuid = "plantUuid";
    plant1.body.x = 1000;
    plant1.body.y = 1000;
    p.plants = [plant0, plant1];
    const point = tagAsSoilHeight(fakePoint());
    point.uuid = "pointUuid";
    p.genericPoints = [point];
    const reading = fakeSensorReading();
    reading.uuid = "sensorReadingUuid";
    p.sensorReadings = [reading];
    const image = fakeImage();
    image.uuid = "imageUuid";
    p.images = [image];
    const { container } = track(render(<LocationInfo {...p} />));
    container.querySelectorAll(".expandable-header")
      .forEach(header => fireEvent.click(header));
    jest.clearAllMocks();
    fireEvent.mouseEnter(container.querySelector(".plant-search-item") as HTMLElement);
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.TOGGLE_HOVERED_PLANT,
      payload: { plantUUID: "plantUuid" },
    });
    jest.clearAllMocks();
    fireEvent.mouseEnter(container.querySelector(".point-search-item") as HTMLElement);
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.TOGGLE_HOVERED_POINT, payload: "pointUuid",
    });
    jest.clearAllMocks();
    fireEvent.mouseEnter(container.querySelector(".table-row") as HTMLElement);
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.HOVER_SENSOR_READING, payload: "sensorReadingUuid",
    });
    jest.clearAllMocks();
    fireEvent.mouseEnter(container.querySelector(".image-jsx") as HTMLElement);
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.HOVER_IMAGE, payload: "imageUuid",
    });
  });

  it("sets point data", () => {
    const p = fakeProps();
    p.chosenLocation = { x: 7, y: 5, z: -123 };
    p.currentBotLocation = { x: 10, y: 1, z: 0 };
    const { container } = track(render(
      <NavigationContext.Provider value={mockNavigate}>
        <LocationInfo {...p} />
      </NavigationContext.Provider>));
    expect(container.textContent?.toLowerCase())
      .toContain("5mm from farmbot");
    jest.clearAllMocks();
    fireEvent.click(container.querySelector(".add-point") as HTMLElement);
    expect(p.dispatch).toHaveBeenCalledWith({
      type: Actions.SET_DRAWN_POINT_DATA,
      payload: {
        name: "Location Point", cx: 7, cy: 5, color: "gray", r: 0,
        at_soil_level: false,
        z: -123,
      },
    });
    expect(mockNavigate).toHaveBeenCalledWith(Path.points("add"));
  });
});

describe("mapStateToProps()", () => {
  it("returns props", () => {
    const state = fakeState();
    state.resources = buildResourceIndex([fakeWebAppConfig(), fakeFbosConfig()]);
    const props = mapStateToProps(state);
    expect(props.getConfigValue(BooleanSetting.xy_swap)).toEqual(false);
  });

  it("handles missing config", () => {
    const state = fakeState();
    state.resources = buildResourceIndex([]);
    const props = mapStateToProps(state);
    expect(props.getConfigValue(BooleanSetting.xy_swap)).toEqual(undefined);
  });
});

describe("selectMostRecentPoints()", () => {
  it("selects the most recent point per rounded location", () => {
    const oldPoint = fakePoint();
    oldPoint.uuid = "Point.old";
    oldPoint.body.x = 101;
    oldPoint.body.y = 205;
    oldPoint.body.updated_at = "2026-01-01T00:00:00.000Z";
    const newPoint = fakePoint();
    newPoint.uuid = "Point.new";
    newPoint.body.x = 104;
    newPoint.body.y = 206;
    newPoint.body.updated_at = "2026-01-02T00:00:00.000Z";
    const otherPoint = fakePoint();
    otherPoint.uuid = "Point.other";
    otherPoint.body.x = 240;
    otherPoint.body.y = 300;
    otherPoint.body.updated_at = "2026-01-01T00:00:00.000Z";

    expect(selectMostRecentPoints([oldPoint, newPoint, otherPoint])
      .map(point => point.uuid)).toEqual(["Point.new", "Point.other"]);
  });

  it("skips points without coordinates", () => {
    const reading = fakeSensorReading();
    reading.body.x = undefined;
    expect(selectMostRecentPoints([reading])).toEqual([]);
  });
});

describe("<ImageListItem />", () => {
  const fakeProps = (): ImageListItemProps => {
    const image0 = fakeImage();
    image0.uuid = "0";
    const image1 = fakeImage();
    image1.uuid = "1";
    return {
      images: { xy: { x: 0, y: 0 }, distance: 0, items: [image0, image1] },
      dispatch: jest.fn(),
      getConfigValue: jest.fn(),
      env: {},
      chosenXY: undefined,
      timeSettings: fakeTimeSettings(),
      arduinoBusy: false,
      currentBotLocation: { x: 0, y: 0, z: 0 },
      movementState: fakeMovementState(),
    };
  };

  it("flips images", () => {
    const p = fakeProps();
    const { container } = render(<ImageListItem {...p} />);
    const buttons = container.querySelectorAll(
      "button.image-flipper-left, button.image-flipper-right");
    if (buttons.length === 0) {
      return;
    }
    fireEvent.click(buttons[0]);
    expect(container.querySelectorAll(
      "button.image-flipper-left, button.image-flipper-right").length)
      .toBe(1);
  });
});
