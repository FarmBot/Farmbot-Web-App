require "spec_helper"

describe "CeleryScript resource ownership" do
  let(:device) { FactoryBot.create(:device) }

  def checker_for(node)
    tree = CeleryScript::AstNode.new(**node)
    CeleryScript::Checker.new(tree, Sequence::Corpus, device)
  end

  ["owned", "foreign"].each do |ownership|
    context "with #{ownership} resources" do
      let(:resource_device) do
        if ownership == "owned"
          device
        else
          FactoryBot.create(:device)
        end
      end

      it "checks the sequence in an Execute step" do
        sequence = FakeSequence.create(device: resource_device)
        checker = checker_for(kind: "execute", args: { sequence_id: sequence.id })
        expect(checker.valid?).to eq(ownership == "owned")
      end

      it "checks the tool in a Move To step" do
        tool = FactoryBot.create(:tool, device: resource_device)
        checker = checker_for(
          kind: "move_absolute",
          args: {
            location: { kind: "tool", args: { tool_id: tool.id } },
            offset: { kind: "coordinate", args: { x: 0, y: 0, z: 0 } },
            speed: 100,
          },
        )
        expect(checker.valid?).to eq(ownership == "owned")
      end

      [:sensor, :peripheral].each do |factory|
        it "checks the #{factory} in a named pin" do
          pin = FactoryBot.create(factory, device: resource_device)
          checker = checker_for(
            kind: "read_pin",
            args: {
              pin_number: {
                kind: "named_pin",
                args: { pin_type: pin.class.name, pin_id: pin.id },
              },
              pin_mode: 0,
              label: "reading",
            },
          )
          expect(checker.valid?).to eq(ownership == "owned")
        end
      end

      {
        "Point" => :generic_pointer,
        "GenericPointer" => :generic_pointer,
        "Plant" => :plant,
        "ToolSlot" => :tool_slot,
        "Weed" => :weed,
        "Peripheral" => :peripheral,
        "Sensor" => :sensor,
        "Sequence" => nil,
      }.each do |resource_type, factory|
        it "checks a #{resource_type} referenced by Update Resource" do
          resource = if factory
                       FactoryBot.create(factory, device: resource_device)
                     else
                       FakeSequence.create(device: resource_device)
                     end
          checker = checker_for(
            kind: "update_resource",
            args: {
              resource: {
                kind: "resource",
                args: { resource_type: resource_type, resource_id: resource.id },
              },
            },
            body: [{ kind: "pair", args: { label: "name", value: "Changed" } }],
          )
          expect(checker.valid?).to eq(ownership == "owned")
        end
      end

      it "checks a point group used as a parameter value" do
        group = PointGroups::Create.run!(device: resource_device,
                                         name: "Group",
                                         point_ids: [])
        checker = checker_for(
          kind: "internal_farm_event",
          args: {},
          body: [{
            kind: "parameter_application",
            args: {
              label: "group",
              data_value: { kind: "point_group", args: { point_group_id: group.id } },
            },
          }],
        )
        expect(checker.valid?).to eq(ownership == "owned")
        if ownership == "foreign"
          expect(checker.error.message).to eq("Can't find PointGroup with id of #{group.id}")
        end
      end
    end
  end

  it "rejects a missing generic resource" do
    checker = checker_for(kind: "resource",
                          args: { resource_type: "Point", resource_id: -1 })
    expect(checker.valid?).to be(false)
    expect(checker.error.message).to eq("Can't find Point with id of -1")
  end

  ["BoxLed3", "BoxLed4"].each do |pin_type|
    it "allows the built-in #{pin_type} without a database resource" do
      checker = checker_for(kind: "named_pin", args: { pin_type: pin_type, pin_id: 4 })
      expect(checker.valid?).to be(true)
    end
  end

  it "normalizes Device resource references to the current device" do
    checker = checker_for(kind: "resource",
                          args: { resource_type: "Device", resource_id: -1 })
    expect(checker.valid?).to be(true)
    expect(checker.tree.args[:resource_id].value).to eq(device.id)
  end
end
