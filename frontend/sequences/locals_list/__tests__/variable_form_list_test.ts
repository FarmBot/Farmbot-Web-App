import {
  variableFormList, dropDownName, formatTool, groups2Ddi, activeToolDDIs,
  sequences2Ddi, mapSelectionToDDI,
} from "../variable_form_list";
import {
  fakeToolSlot, fakeTool, fakePointGroup, fakeSequence, fakeWeed, fakePoint,
  fakePlant,
} from "../../../__test_support__/fake_state/resources";
import {
  buildResourceIndex,
} from "../../../__test_support__/resource_index_builder";
import { VariableType } from "../locals_list_support";
import { MountStage } from "farmbot/dist/resources/api_resources";

describe("variableFormList()", () => {
  it("returns dropdown list", () => {
    const pointGroup = fakePointGroup();
    pointGroup.body.id = 1;
    const weed = fakeWeed();
    weed.body.id = 5;
    weed.body.x = 15;
    weed.body.y = 25;
    weed.body.z = 35;
    const point = fakePoint();
    point.body.x = 10;
    point.body.y = 20;
    point.body.z = 30;
    const tool = fakeTool();
    tool.body.name = "Generic Tool";
    tool.body.id = 1;
    const plant0 = fakePlant();
    plant0.body.name = "Plant 1";
    plant0.body.id = 1;
    plant0.body.x = 1;
    plant0.body.y = 2;
    plant0.body.z = 3;
    const plant1 = fakePlant();
    plant1.body.name = "Dandelion";
    plant1.body.x = 100;
    plant1.body.y = 200;
    plant1.body.z = 300;
    const toolSlot = fakeToolSlot();
    toolSlot.body.tool_id = 1;
    toolSlot.body.x = 100;
    toolSlot.body.y = 200;
    toolSlot.body.z = 300;
    const resources = buildResourceIndex([
      weed,
      point,
      tool,
      plant0,
      plant1,
      toolSlot,
      pointGroup,
    ]).index;
    const list = variableFormList(resources, [], [], true);
    expect(list[0]).toEqual({
      headingId: "Coordinate",
      label: "Custom coordinates",
      value: "",
    });
    expect(list
      .filter(ddi => ddi.heading)
      .map(ddi => ddi.headingId))
      .toEqual(["Tool", "PointGroup", "Plant", "GenericPointer", "Weed"]);
    expect(list.find(ddi => ddi.label == "Generic Tool (100, 200, 300)"))
      .toEqual(expect.objectContaining({ headingId: "Tool" }));
    expect(list.find(ddi => ddi.label == "Dandelion (100, 200, 300)"))
      .toEqual(expect.objectContaining({ headingId: "Plant" }));
    expect(list.find(ddi => ddi.label == "Weed 1 (15, 25, 35)"))
      .toEqual(expect.objectContaining({ headingId: "Weed" }));
  });

  it("shares locations across steps and refreshes them on edits", () => {
    const plant = fakePlant();
    plant.body.id = 42;
    plant.body.name = "Carrot";
    const resources = buildResourceIndex([plant]).index;
    const offset = { label: "Offset", value: "offset" };
    const first = variableFormList(resources, [offset]);
    const second = variableFormList(resources, []);
    const item = (list: typeof first) => list.find(ddi => ddi.value === "42");
    expect(item(first)?.label).toContain("Carrot");
    expect(item(second)).toBe(item(first));
    expect(second).not.toContain(offset);
    const updated = { ...plant, body: { ...plant.body, name: "Radish" } };
    const next = buildResourceIndex([updated]).index;
    expect(item(variableFormList(next, []))?.label).toContain("Radish");
  });

  it("returns empty dropdown list", () => {
    const resources = buildResourceIndex([]).index;
    expect(variableFormList(resources, []))
      .toEqual([
        {
          headingId: "Coordinate",
          label: "Custom coordinates",
          value: "",
        },
        {
          headingId: "Tool",
          label: "Tools and Seed Containers",
          value: 0,
          heading: true,
        },
        {
          headingId: "Plant",
          label: "Plants",
          value: 0,
          heading: true,
        },
        {
          headingId: "GenericPointer",
          label: "Map Points",
          value: 0,
          heading: true,
        },
        {
          headingId: "Weed",
          label: "Weeds",
          value: 0,
          heading: true,
        },
      ]);
  });

  it("offers custom values and variables for number and text fields", () => {
    const resources = buildResourceIndex([fakePlant(), fakePoint()]).index;
    const variable = { label: "Dose", value: "dose", headingId: "Variable" };
    const list = (type: VariableType) =>
      variableFormList(resources, [], [variable], true, type);
    const heading = {
      label: "Variables", value: 0, heading: true, headingId: "Variable",
    };
    expect(list(VariableType.Number)).toEqual([
      { label: "Custom number", value: 0, headingId: "Numeric" },
      heading, variable,
    ]);
    expect(list(VariableType.Text)).toEqual([
      { label: "Custom text", value: "", headingId: "Text" },
      heading, variable,
    ]);
  });

  it("returns resource dropdown list", () => {
    const resources = buildResourceIndex([]).index;
    expect(variableFormList(resources, [], [], false, VariableType.Resource))
      .toEqual([]);
  });
});

describe("formatTool()", () => {
  it("returns ddi for tool", () => {
    const ddi = formatTool(fakeTool(), fakeToolSlot());
    expect(ddi.label).toEqual("Foo (0, 0, 0)");
  });

  it("returns ddi for tool mounted to the X stage", () => {
    const toolSlot = fakeToolSlot();
    toolSlot.body.mount_stage = MountStage.X;
    const ddi = formatTool(fakeTool(), toolSlot);
    expect(ddi.label).toEqual("Foo (X axis, 0, 0)");
  });
});

describe("mapSelectionToDDI()", () => {
  it("returns map object dropdown items", () => {
    const plant = fakePlant();
    plant.body.id = 1;
    const point = fakePoint();
    point.body.id = 2;
    const weed = fakeWeed();
    weed.body.id = 3;
    const resources = buildResourceIndex([plant, point, weed]).index;
    const coordinate = { x: 10, y: 20, z: 30 };
    expect(mapSelectionToDDI({
      selection: { kind: "plant", id: 1 }, coordinate,
    }, resources).headingId).toEqual("Plant");
    expect(mapSelectionToDDI({
      selection: { kind: "point", id: 2 }, coordinate,
    }, resources).headingId).toEqual("GenericPointer");
    expect(mapSelectionToDDI({
      selection: { kind: "weed", id: 3 }, coordinate,
    }, resources).headingId).toEqual("Weed");
  });

  it("returns the tool in a selected slot", () => {
    const slot = fakeToolSlot();
    slot.body.id = 123;
    slot.body.tool_id = 456;
    const tool = fakeTool();
    tool.body.id = 456;
    const resources = buildResourceIndex([slot, tool]).index;
    expect(mapSelectionToDDI({
      selection: { kind: "slot", id: 123 },
      coordinate: { x: 1, y: 2, z: 3 },
    }, resources)).toEqual({
      label: "Foo (0, 0, 0)", value: "456", headingId: "Tool",
    });
  });

  it.each([
    { kind: "location" as const, x: 1, y: 2, z: 3 },
    { kind: "sceneObject" as const, id: 1 },
    { kind: "slot" as const, id: 1 },
  ])("returns coordinates for $kind", selection => {
    expect(mapSelectionToDDI({
      selection,
      coordinate: { x: 1, y: 2, z: 3 },
    }, buildResourceIndex().index)).toEqual({
      label: "Coordinate (1, 2, 3)",
      value: JSON.stringify({ x: 1, y: 2, z: 3 }),
      headingId: "Coordinate",
    });
  });
});

describe("dropDownName()", () => {
  it("returns label", () => {
    const label = dropDownName("Plant 1", { x: 10, y: 20, z: 30 });
    expect(label).toEqual("Plant 1 (10, 20, 30)");
  });

  it("returns untitled label", () => {
    const label = dropDownName("", { x: 10, y: 20, z: 30 });
    expect(label).toEqual("Untitled (10, 20, 30)");
  });

  it("returns label with undefined coordinates", () => {
    const label = dropDownName("Plant 1",
      { x: undefined, y: undefined, z: undefined });
    expect(label).toEqual("Plant 1 (---, ---, ---)");
  });

  it.each([
    [MountStage.X, "Tool (X axis, 20, 30)"],
    [MountStage.Y, "Tool (Y axis, Y axis, 30)"],
    [MountStage.Z, "Tool (Z axis, Z axis, Z axis)"],
  ])("returns mount-stage label: %s", (mountStage, expected) => {
    const label = dropDownName(
      "Tool", { x: 10, y: 20, z: 30 }, mountStage);
    expect(label).toEqual(expected);
  });
});

describe("groups2Ddi", () => {
  it("excludes unsaved groups", () => {
    const fakes = [fakePointGroup(), fakePointGroup()];
    fakes[0].body.id = 1;
    fakes[0].body.member_count = undefined;
    fakes[1].body.id = undefined;
    fakes[1].body.member_count = 1;
    const result = groups2Ddi(fakes);
    expect(result.length).toEqual(1);
    expect(result[0].label).toEqual(fakes[0].body.name + " (0)");
    expect(result[0].value).toEqual("1");
  });
});

describe("sequences2Ddi()", () => {
  it("returns items", () => {
    const fakes = [fakeSequence(), fakeSequence()];
    fakes[0].body.id = 1;
    fakes[1].body.id = undefined;
    const result = sequences2Ddi(fakes);
    expect(result.length).toEqual(1);
    expect(result[0].label).toEqual(fakes[0].body.name);
    expect(result[0].value).toEqual("1");
  });
});

describe("activeToolDDIs()", () => {
  it("returns active tools", () => {
    const toolSlot = fakeToolSlot();
    toolSlot.body.tool_id = 1;
    const tool = fakeTool();
    tool.body.name = undefined;
    tool.body.id = 1;
    const resourceIndex = buildResourceIndex([toolSlot, tool]).index;
    expect(activeToolDDIs(resourceIndex)).toEqual([
      { label: "Untitled tool (0, 0, 0)", value: "1", headingId: "Tool" },
    ]);
  });

  it("doesn't return inactive tools", () => {
    const toolSlot1 = fakeToolSlot();
    toolSlot1.body.tool_id = undefined;
    const toolSlot2 = fakeToolSlot();
    toolSlot2.body.tool_id = -1;
    const tool = fakeTool();
    tool.body.id = -1;
    const resourceIndex = buildResourceIndex([toolSlot1, toolSlot2, tool]).index;
    expect(activeToolDDIs(resourceIndex)).toEqual([]);
  });
});
