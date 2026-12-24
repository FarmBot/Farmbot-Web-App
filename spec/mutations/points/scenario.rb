module Points
  # A sequence depends on a tool mounted in a slot on the same device.
  class Scenario
    attr_reader :device, :tool, :tool_slot, :sequence

    def initialize
      @device = FactoryBot.create(:device)
      @tool = Tools::Create.run!(device: device, name: "Scenario Tool", type: "none")
      @tool_slot = Points::Create.run!(device: device,
                                      name: "Scenario Tool Slot",
                                      x: 0, y: 0, z: 0,
                                      pointer_type: "ToolSlot")
      @sequence = Sequences::Create.run!(device: device,
                                        body: body,
                                        name: "Scenario Sequence")
      Points::Update.run!(device: device, point: tool_slot, tool_id: tool.id)
      tool_slot.reload
    end

    private

    def body
      [{
        kind: "move_absolute",
        args: {
          location: { kind: "tool", args: { tool_id: tool.id } },
          offset: { kind: "coordinate", args: { x: 0, y: 0, z: 0 } },
          speed: 100,
        },
      }]
    end
  end
end
