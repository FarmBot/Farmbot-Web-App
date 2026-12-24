import { mapStateToProps, mapResourcesToCalendar } from "../map_state_to_props";
import { fakeState } from "../../__test_support__/fake_state";
import {
  fakeSequence,
  fakeRegimen,
  fakeFarmEvent,
} from "../../__test_support__/fake_state/resources";
import {
  buildResourceIndex, fakeDevice,
} from "../../__test_support__/resource_index_builder";
import moment from "moment";
import { countBy } from "lodash";
import { TimeUnit } from "farmbot/dist/resources/api_resources";
import { fakeTimeSettings } from "../../__test_support__/fake_time_settings";

describe("mapStateToProps()", () => {
  function testState() {
    const sequence = fakeSequence();
    sequence.body.id = 1;
    sequence.body.name = "fake";
    sequence.body.body = [{ kind: "take_photo", args: {} }];
    const regimen = fakeRegimen();
    regimen.body.id = 1;
    regimen.body.name = "Foo";
    regimen.body.regimen_items = [{
      sequence_id: 1,
      time_offset: 28800000
    }];

    const sequenceFarmEvent = fakeFarmEvent("Sequence", sequence.body.id);
    sequenceFarmEvent.body.id = 1;
    sequenceFarmEvent.body.start_time = "2222-02-22T02:00:00.000Z";
    sequenceFarmEvent.body.end_time = "2222-02-22T02:03:00.000Z";
    sequenceFarmEvent.body.repeat = 0;
    sequenceFarmEvent.body.time_unit = "never";

    const regimenFarmEvent = fakeFarmEvent("Regimen", sequence.body.id);
    regimenFarmEvent.body.id = 2;
    regimenFarmEvent.body.start_time = "2222-02-23T02:00:00.000Z";
    regimenFarmEvent.body.end_time = "2222-02-23T02:03:00.000Z";

    const fakeResources = [
      sequence,
      regimen,
      sequenceFarmEvent,
      regimenFarmEvent,
    ];

    const state = fakeState();
    state.resources = buildResourceIndex(fakeResources);
    return state;
  }

  it("returns calendar rows", () => {
    const { calendarRows } = mapStateToProps(testState());

    expect(calendarRows).toEqual([
      {
        day: 22,
        items: [
          {
            executableId: 1,
            executableType: "Sequence",
            heading: "fake",
            id: 1,
            color: "red",
            mmddyy: "022222",
            sortKey: 7956842400,
            timeStr: "2:00am",
            variables: [],
          }],
        month: "Feb",
        sortKey: 7956842400,
        year: 22
      },
      {
        day: 23,
        items: [
          {
            executableId: 1,
            executableType: "Regimen",
            heading: "Foo",
            id: 2,
            color: "red",
            mmddyy: "022322",
            sortKey: 7956928800,
            subheading: "",
            timeStr: "2:00am",
            variables: [],
          },
          {
            executableId: 1,
            executableType: "Regimen",
            heading: "Foo",
            id: 2,
            color: "red",
            mmddyy: "022322",
            sortKey: 7956950400,
            subheading: expect.stringMatching(/^(fake|Pinned Sequence)$/),
            timeStr: "8:00am",
            variables: [],
          }],
        month: "Feb",
        sortKey: 7956928800,
        year: 22
      }]);
  });

  it("shares the current schedule until the clock or resources change", () => {
    const now = jest.spyOn(moment, "now")
      .mockReturnValue(Date.parse("2222-02-22T02:04:00Z"));
    try {
      const state = testState();
      const current = mapStateToProps(state);
      expect(current.calendarRows[0].items[0].heading).toEqual("fake");
      now.mockReturnValue(Date.parse("2222-02-22T02:04:00.500Z"));
      expect(mapStateToProps({ ...state })).toBe(current);
      const refreshed = testState();
      expect(mapStateToProps(refreshed).calendarRows).toEqual(current.calendarRows);
      now.mockReturnValue(Date.parse("2222-02-22T02:04:01Z"));
      expect(mapStateToProps(refreshed).calendarRows[0].items[0].heading)
        .toEqual("*Empty*");
      refreshed.resources = buildResourceIndex([]);
      expect(mapStateToProps(refreshed).calendarRows).toEqual([]);
    } finally {
      now.mockRestore();
    }
  });

  it("returns timezone status", () => {
    const state = testState();
    const device = fakeDevice();
    device.body.timezone = "fake timezone";
    state.resources = buildResourceIndex([device]);
    expect(mapStateToProps(state).timezoneIsSet).toBeTruthy();
  });
});

describe("mapResourcesToCalendar(): sequence farm events", () => {
  interface EventData {
    start_time: string;
    end_time: string;
    repeat?: number;
    time_unit?: TimeUnit;
  }

  function fakeSeqFEResources(props: EventData) {
    const sequence = fakeSequence();
    sequence.body.id = 1;
    sequence.body.name = "fake";
    sequence.body.body = [{ kind: "take_photo", args: {} }];

    const sequenceFarmEvent = fakeFarmEvent("Sequence", sequence.body.id);
    sequenceFarmEvent.body.id = 1;
    sequenceFarmEvent.body.start_time = props.start_time;
    sequenceFarmEvent.body.end_time = props.end_time;
    sequenceFarmEvent.body.repeat = props.repeat ?? 0;
    sequenceFarmEvent.body.time_unit = props.time_unit || "never";

    return buildResourceIndex([sequence, sequenceFarmEvent]);
  }

  const fakeSequenceFE = [{
    day: expect.any(Number),
    items: [{
      executableId: 1,
      executableType: "Sequence",
      heading: "fake",
      id: 1,
      color: "red",
      mmddyy: expect.stringContaining("17"),
      sortKey: expect.any(Number),
      timeStr: expect.stringContaining("02"),
      variables: [],
    }],
    month: "Dec",
    sortKey: expect.any(Number),
    year: 17
  }];

  it("returns calendar rows: single event", () => {
    const eventData: EventData = {
      start_time: "2017-12-20T01:02:00.000Z",
      end_time: "2017-12-20T01:05:00.000Z"
    };
    const testTime = moment("2017-12-15T01:00:00.000Z");
    const calendar = mapResourcesToCalendar(
      fakeSeqFEResources(eventData).index, fakeTimeSettings(), testTime);
    expect(calendar.getAll()).toEqual(fakeSequenceFE);
  });

  it("returns calendar rows: hidden items", () => {
    const eventData: EventData = {
      start_time: "2017-12-20T01:02:00.000Z",
      end_time: "2017-12-20T04:05:00.000Z",
      repeat: 1,
      time_unit: "minutely"
    };
    const testTime = moment("2017-12-15T01:00:00.000Z");
    const calendar = mapResourcesToCalendar(
      fakeSeqFEResources(eventData).index, fakeTimeSettings(), testTime);
    const dayOneItems = calendar.getAll()[0].items;
    expect(countBy(dayOneItems, "heading")).toEqual({
      "fake": 59,
      "+ 123 more: fake": 1
    });
  });

  it("returns calendar rows: empty", () => {
    const eventData: EventData = {
      start_time: "2017-12-20T01:02:00.000Z",
      end_time: "2019-12-20T01:05:00.000Z",
      repeat: 100,
      time_unit: "yearly"
    };
    const testTime = moment("2017-12-30T01:00:00.000Z");
    const calendar = mapResourcesToCalendar(
      fakeSeqFEResources(eventData).index, fakeTimeSettings(), testTime);
    const dayOneItems = calendar.getAll()[0].items;
    expect(countBy(dayOneItems, "heading")).toEqual({ "*Empty*": 1 });
  });
});

describe("mapResourcesToCalendar(): regimen farm events", () => {
  function fakeRegFEResources() {
    const sequence = fakeSequence();
    sequence.body.id = 1;
    sequence.body.name = "fake";
    sequence.body.body = [{ kind: "take_photo", args: {} }];

    const regimen = fakeRegimen();
    regimen.body.id = 1;
    regimen.body.name = "Foo";
    regimen.body.regimen_items = [{
      sequence_id: 1,
      time_offset: 288660000
    }];

    const regimenFarmEvent = fakeFarmEvent("Regimen", sequence.body.id);
    regimenFarmEvent.body.id = 2;
    regimenFarmEvent.body.start_time = "2017-12-20T01:02:00.000Z";
    regimenFarmEvent.body.end_time = "2017-12-20T01:05:00.000Z";

    return buildResourceIndex([sequence, regimen, regimenFarmEvent]);
  }

  it("returns calendar rows", () => {
    const testTime = moment("2017-12-15T01:00:00.000Z");
    const calendar = mapResourcesToCalendar(
      fakeRegFEResources().index, fakeTimeSettings(), testTime);
    const rows = calendar.getAll();
    expect(rows.length).toEqual(2);
    rows.map(row => {
      expect(row.month).toEqual("Dec");
      expect(row.year).toEqual(17);
      expect(row.items.length).toEqual(1);
      expect(row.items[0]).toEqual(expect.objectContaining({
        executableId: 1,
        executableType: "Regimen",
        heading: "Foo",
        id: 2,
        color: "red",
        mmddyy: expect.stringContaining("17"),
        sortKey: expect.any(Number),
        timeStr: expect.any(String),
        variables: [],
      }));
    });
    expect(rows[0].items[0].subheading).toEqual("");
    expect(rows[1].items[0].subheading).toEqual(expect.any(String));
    expect(rows[1].items[0].subheading?.length).toBeGreaterThan(0);
  });

  it("returns '*Empty*' calendar row after event is over", () => {
    const testTime = moment("2017-12-27T01:00:00.000Z");
    const calendar = mapResourcesToCalendar(
      fakeRegFEResources().index, fakeTimeSettings(), testTime);
    expect(calendar.getAll()).toEqual([{
      "day": expect.any(Number),
      "items": [expect.objectContaining({ "heading": "*Empty*" })],
      "month": "Dec",
      "sortKey": expect.any(Number),
      "year": 17
    }]);
  });
});
