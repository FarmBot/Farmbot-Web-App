import { mapStateToProps, regimenStateEqual } from "../state_to_props";
import { fakeState } from "../../../__test_support__/fake_state";
import { TaggedResource } from "farmbot";
import {
  buildResourceIndex,
} from "../../../__test_support__/resource_index_builder";
import { newTaggedResource } from "../../../sync/actions";
import * as selectors from "../../../resources/selectors";
import { fakeVariableNameSet } from "../../../__test_support__/fake_variables";
import {
  fakeRegimen, fakeSequence,
} from "../../../__test_support__/fake_state/resources";

describe("regimenStateEqual()", () => {
  it("tracks schedule inputs independently of bot telemetry", () => {
    const state = fakeState();
    expect(regimenStateEqual({ ...state, bot: fakeState().bot }, state))
      .toBe(true);
    expect(regimenStateEqual({ ...state, resources: { ...state.resources } },
      state)).toBe(false);
    expect(regimenStateEqual({ ...state, dispatch: jest.fn() }, state))
      .toBe(false);
  });
});

describe("mapStateToProps()", () => {
  it("returns props: no regimen selected", () => {
    const state = fakeState();
    state.resources = buildResourceIndex([]);
    state.resources.consumers.regimens.currentRegimen = undefined;
    const props = mapStateToProps(state);
    expect(props.current).toEqual(undefined);
    expect(props.calendar).toEqual([]);
  });

  it("returns props: active regimen", () => {
    const state = fakeState();
    const fakeResources: TaggedResource[] = [
      ...newTaggedResource("Regimen", {
        id: 10000,
        name: "Test Regimen",
        color: "gray",
        regimen_items: [
          { id: 1, regimen_id: 10000, sequence_id: 20000, time_offset: 1000 },
        ]
      }),
      ...newTaggedResource("Sequence", {
        id: 20000,
        name: "Test Sequence",
        color: "gray",
        body: [{ kind: "wait", args: { milliseconds: 100 } }],
        args: { version: 4, locals: { kind: "scope_declaration", args: {} } },
        kind: "sequence"
      }),
    ];
    const { index } = buildResourceIndex(fakeResources);
    state.resources.index = index;
    const { uuid } = selectors.selectAllRegimens(index)[0];
    state.resources.consumers.regimens.currentRegimen = uuid;
    const props = mapStateToProps(state);
    props.current ? expect(props.current.uuid).toEqual(uuid) : fail;
    expect(props.calendar[0].items[0].item.time_offset).toEqual(1000);
  });

  it("returns variableData", () => {
    const reg = fakeRegimen();
    const seq = fakeSequence();
    seq.body.id = 123;
    reg.body.regimen_items = [{
      sequence_id: 123, time_offset: 1000
    }];
    const state = fakeState();
    state.resources = buildResourceIndex([reg, seq]);
    state.resources.consumers.regimens.currentRegimen = reg.uuid;
    const varData = fakeVariableNameSet();
    state.resources.index.sequenceMetas[seq.uuid] = varData;
    const findSequenceByIdSpy = jest.spyOn(selectors, "findSequenceById")
      .mockReturnValue(seq);
    try {
      const props = mapStateToProps(state);
      expect(props.variableData).toEqual(expect.objectContaining(varData));
    } finally {
      findSequenceByIdSpy.mockRestore();
    }
  });

  it("doesn't return variableData", () => {
    const reg = fakeRegimen();
    const seq = fakeSequence();
    seq.body.id = 123;
    reg.body.regimen_items = [{
      sequence_id: 123, time_offset: 1000
    }];
    const state = fakeState();
    state.resources = buildResourceIndex([reg, seq]);
    state.resources.consumers.regimens.currentRegimen = reg.uuid;
    state.resources.index.sequenceMetas[seq.uuid] = undefined;
    const props = mapStateToProps(state);
    expect(props.variableData).toEqual({});
  });

  it("returns calendar rows", () => {
    const reg = fakeRegimen();
    const seq = fakeSequence();
    seq.body.body = [{
      kind: "move_absolute", args: {
        location: { kind: "identifier", args: { label: "variable" } },
        offset: { kind: "coordinate", args: { x: 0, y: 0, z: 0 } },
        speed: 100,
      }
    }];
    seq.body.args.locals.body = [{
      kind: "parameter_declaration",
      args: {
        label: "variable",
        default_value: { kind: "coordinate", args: { x: 1, y: 2, z: 3 } }
      }
    }];
    reg.body.regimen_items = [{
      sequence_id: seq.body.id || 0, time_offset: 1000
    }];
    const state = fakeState();
    state.resources = buildResourceIndex([reg, seq]);
    state.resources.consumers.regimens.currentRegimen = reg.uuid;
    const props = mapStateToProps(state);
    expect(props.calendar).toEqual([{
      day: "1",
      items: [expect.objectContaining({
        item: reg.body.regimen_items[0],
        sortKey: 1000, variables: ["variable"],
      })]
    }]);
  });

  it("returns calendar rows: no variables, multiple days", () => {
    const reg = fakeRegimen();
    const seq = fakeSequence();
    seq.body.body = [{ kind: "wait", args: { milliseconds: 100 } }];
    seq.body.args.locals.body = undefined;
    reg.body.regimen_items = [
      { sequence_id: seq.body.id || 0, time_offset: 1000 },
      { sequence_id: seq.body.id || 0, time_offset: 100000000 },
    ];
    const state = fakeState();
    state.resources = buildResourceIndex([reg, seq]);
    state.resources.consumers.regimens.currentRegimen = reg.uuid;
    const props = mapStateToProps(state);
    expect(props.calendar).toEqual([
      {
        day: "1",
        items: [expect.objectContaining({
          item: reg.body.regimen_items[0],
          sortKey: 1000, variables: [],
        })]
      },
      {
        day: "2",
        items: [expect.objectContaining({
          item: reg.body.regimen_items[1],
          sortKey: 100000000, variables: [],
        })]
      },
    ]);
  });
});
