require "spec_helper"

describe Api::PointsController do
  include Devise::Test::ControllerHelpers
  describe "#update" do
    let(:device) { FactoryBot.create(:device) }
    let(:user) { FactoryBot.create(:user, device: device) }
    let!(:point) { FactoryBot.create(:generic_pointer, device: device) }
    let(:slot) {
      ToolSlot.create!(x: 0,
                       y: 0,
                       z: 0,
                       radius: 1,
                       pointer_type: "ToolSlot",
                       device_id: user.device.id)
    }

    it "updates a point" do
      sign_in user
      body = { x: 99,
               y: 87,
               z: 33,
               radius: 55,
               meta: { foo: "BAR" } }
      put :update, body: body.to_json, params: { format: :json, id: point.id }
      expect(response.status).to eq(200)
      expect(json[:x]).to eq(body[:x])
      expect(json[:y]).to eq(body[:y])
      expect(json[:z]).to eq(body[:z])
      expect(json[:radius]).to eq(body[:radius])
      expect(json[:meta][:foo]).to eq(body[:meta][:foo])
      expect(Point.last.device).to eq(device)
    end

    it "updates a plant" do
      point = Plant.create!(x: 0,
                            y: 0,
                            z: 0,
                            radius: 1,
                            openfarm_slug: "lettuce",
                            device: user.device,
                            pointer_type: "Plant")
      sign_in user
      curve = FactoryBot.create(:curve, device: device)
      p = { id: point.id,
            water_curve_id: curve.id,
            x: 23,
            y: 45,
            name: "My Lettuce",
            openfarm_slug: "limestone-lettuce" }
      put :update, body: p.to_json, params: { format: :json, id: point.id }
      expect(response.status).to eq(200)
      point.reload
      expect(point.water_curve_id).to eq(curve.id)
      expect(point.x).to eq(p[:x])
      expect(point.y).to eq(p[:y])
      expect(point.name).to eq(p[:name])
      expect(point.openfarm_slug).to eq(p[:openfarm_slug])
      p.keys.each do |key|
        expect(json).to have_key(key)
      end
    end

    it "updates a tool with an invalid pullout direction (and fails)" do
      bad_dir = 99
      slot
      sign_in user
      put :update,
        body: { pullout_direction: bad_dir }.to_json,
        params: { id: slot.id, format: :json }
      expect(response.status).to eq(422)
      expect(slot.reload.pullout_direction).not_to eq(bad_dir)
    end

    it "updates a tool slot with an valid pullout direction" do
      direction = 1
      slot
      sign_in user
      put :update, body: { pullout_direction: direction }.to_json,
                   params: { id: slot.id, format: :json }
      expect(response.status).to eq(200)
      expect(slot.reload.pullout_direction).to eq(direction)
    end

    it "updates tool slot mounting attributes" do
      body = { mount_offset_x: 1.5,
               mount_offset_y: 2.5,
               mount_offset_z: 3.5,
               mount_stage: ToolSlot::MOUNT_STAGE_Z }
      slot
      sign_in user
      put :update, body: body.to_json,
                   params: { id: slot.id, format: :json }
      expect(response.status).to eq(200)
      body.each { |key, value| expect(json[key]).to eq(value) }
    end

    it "assigns an owned tool to a tool slot" do
      tool = FactoryBot.create(:tool, device: device)
      sign_in user
      put :update, body: { tool_id: tool.id }.to_json,
                   params: { id: slot.id, format: :json }
      expect(response.status).to eq(200)
      expect(slot.reload.tool_id).to eq(tool.id)
    end

    ["foreign", "missing"].each do |kind|
      it "rejects a #{kind} tool without changing the slot" do
        original_tool = FactoryBot.create(:tool, device: device)
        slot.update!(tool: original_tool)
        other_tool = FactoryBot.create(:tool)
        tool_id = other_tool.id
        other_tool.destroy! if kind == "missing"

        sign_in user
        put :update, body: { tool_id: tool_id, x: 99 }.to_json,
                     params: { id: slot.id, format: :json }

        expect(response.status).to eq(422)
        expect(json[:tool_id]).to include("Can't find tool")
        expect(slot.reload.tool_id).to eq(original_tool.id)
        expect(slot.x).to eq(0)
      end
    end

    it "clears an unused tool from a slot" do
      slot.update!(tool: FactoryBot.create(:tool, device: device))
      sign_in user
      put :update, body: { tool_id: nil }.to_json,
                   params: { id: slot.id, format: :json }
      expect(response.status).to eq(200)
      expect(slot.reload.tool_id).to be_nil
    end

    it "logs failed updates" do
      ua = "FarmbotOS/17.0.0 (host) host ()"
      allow(request).to receive(:user_agent).and_return(ua)
      sign_in user
      request.env["HTTP_USER_AGENT"] = ua
      # request.headers["Authorization"] = "bearer #{auth_token}"
      p = FactoryBot.create(:generic_pointer, device: device)
      expectation = [
        "FBOS received a 422 error ",
        "{\"x\":\"X is invalid\"} ",
        "ERRORS: ",
        "{\"id\":\"#{p.id}\",\"format\":\"json\",",
        "\"controller\":\"api/points\",\"action",
        "\":\"update\"} PARAMS: Api::PointsController\n",
      ].join("")
      expect do
        body = { x: "Q" }.to_json
        put :update, body: body, params: { id: p.id, format: :json }
      end.to output(expectation).to_stdout
      expect(response.status).to eq(422)
    end
  end
end
