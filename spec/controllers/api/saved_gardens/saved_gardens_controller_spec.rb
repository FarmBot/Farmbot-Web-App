require "spec_helper"

describe Api::SavedGardensController do
  include Devise::Test::ControllerHelpers

  let(:user) { FactoryBot.create(:user) }
  let(:saved_gardens) {
    FactoryBot.create_list(:saved_garden,
                           3,
                           device: user.device,
                           notes: "notes")
  }

  describe "#index" do
    it "shows all saved_gardens" do
      sign_in user
      garden_size = saved_gardens.length
      get :index
      expect(response.status).to eq(200)
      expect(json.length).to be(garden_size)
      expect(json.first[:name]).to be_kind_of(String)
      expect(json.first[:notes]).to be_kind_of(String)
    end
  end

  describe "#create" do
    it "creates a saved_gardens" do
      sign_in user
      b4 = user.device.saved_gardens.count
      params = { name: Faker::Food.vegetables }
      post :create, params: { format: :json }, body: params.to_json
      expect(response.status).to eq(200)
      expect(json[:name]).to be_kind_of(String)
      expect(json[:name]).to eq(params[:name])
      expect(user.device.saved_gardens.count).to be > b4
    end
  end

  describe "#update" do
    it "updates attributes" do
      sign_in user
      garden = saved_gardens.first
      b4_name = garden.name
      b4_notes = garden.notes
      params = { name: Faker::Food.vegetables, notes: Faker::Food.vegetables }
      put :update, params: { format: :json, id: garden.id }, body: params.to_json
      expect(response.status).to eq(200)
      expect(json[:name]).to_not eq(b4_name)
      expect(json[:name]).to eq(params[:name])
      expect(json[:notes]).to_not eq(b4_notes)
      expect(json[:notes]).to eq(params[:notes])
    end
  end

  describe "#destroy" do
    it "publishes removals for each template and its garden with the request label" do
      sign_in user
      garden = saved_gardens.first
      templates = FactoryBot.create_list(:plant_template, 2, device: user.device, saved_garden: garden)
      request.headers["X-Farmbot-Rpc-Id"] = "clear-bed"
      Transport.current.connection.clear!
      delete :destroy, params: { id: garden.id }
      expect(PlantTemplate.where(saved_garden_id: garden.id)).to be_empty
      calls = Transport.current.connection.calls.fetch(:publish)
      expect(calls.map { |_, options| options[:routing_key] }).to eq(
        (templates + [garden]).map { |item| "bot.device_#{user.device_id}.#{item.chan_name}" })
      calls.each do |payload, _|
        expect(JSON.parse(payload)).to eq("args" => { "label" => "clear-bed" }, "body" => nil)
      end
    end

    it "destroys saved_gardens" do
      sign_in user
      garden = saved_gardens.first
      b4 = saved_gardens.length
      delete :destroy, params: { id: garden.id }
      expect(response.status).to eq(200)
      expect(user.device.saved_gardens.count).to be < b4
    end
  end

  describe "#snapshot" do
    it "transfers the plant identity, dimensions and location to a planned plant" do
      sign_in user
      fields = { name: "Red cabbage", openfarm_slug: "cabbage", radius: 37,
                 x: 123, y: 456, z: -20 }
      FactoryBot.create(:plant, device: user.device, plant_stage: "planted", **fields)
      post :snapshot, body: { name: "Brassicas", include_templates: true }.to_json
      expect(json[:templates].sole).to include(fields)
      patch :apply, params: { id: json[:garden][:id] }
      expect(response.status).to eq(200)
      added = user.device.plants.where(plant_stage: "planned").sole
      expect(added).to have_attributes(fields)
    end
    it "returns the new garden and only its templates when requested" do
      sign_in user
      plant = FactoryBot.create(:plant, device: user.device)
      FactoryBot.create(:plant)
      request.headers["X-Farmbot-Rpc-Id"] = "snapshot"
      Transport.current.connection.clear!
      post :snapshot, body: { name: "Bed", include_templates: true }.to_json
      expect(response.status).to eq(200)
      garden = user.device.saved_gardens.find_by!(name: "Bed")
      expect(json[:garden]).to include(id: garden.id, name: "Bed")
      expect(json[:templates]).to contain_exactly(
        include(id: garden.plant_templates.sole.id, saved_garden_id: garden.id,
                name: plant.name, x: plant.x, y: plant.y)
      )
      template = garden.plant_templates.sole
      payload, options = Transport.current.connection.calls.fetch(:publish).last
      expect(options[:routing_key]).to eq("bot.device_#{user.device_id}.#{template.chan_name}")
      expect(JSON.parse(payload)).to eq(JSON.parse(template.broadcast_payload("snapshot")))
    end

    it "creates a saved garden from an existing garden" do
      SavedGarden.destroy_all
      PlantTemplate.destroy_all
      sign_in user
      gardens_b4 = user.device.saved_gardens.count
      templates_b4 = user.device.plant_templates.count
      plants = FactoryBot.create_list(:plant, 3, device: user.device)
      post :snapshot, body: {}.to_json
      expect(response.body).to be_empty
      expect(response.status).to eq(200)
      expect(user.device.plant_templates.count).to eq(plants.length)
      expect(user.device.saved_gardens.count).to be > gardens_b4
      expect(user.device.plant_templates.count).to be > templates_b4
    end
  end

  describe "#apply" do
    it "rolls back replacement when a template cannot produce a valid plant" do
      garden = saved_gardens.first
      plant = FactoryBot.create(:plant, device: user.device)
      FactoryBot.create(:plant_template, device: user.device, saved_garden: garden,
                                         x: Point::MAX_AXIS_SIZE)
      expect do
        SavedGardens::Apply.run!(garden: garden, device: user.device, destructive: true)
      end.to raise_error(ActiveRecord::RecordInvalid)
      expect(user.device.plants.ids).to eq([plant.id])
    end

    it "syncs the persisted plant with its assigned id, defaults and request label" do
      sign_in user
      garden = saved_gardens.first
      FactoryBot.create(:plant_template, device: user.device, saved_garden: garden, x: 10.6)
      request.headers["X-Farmbot-Rpc-Id"] = "plant-bed"
      Transport.current.connection.clear!
      patch :apply, params: { id: garden.id }
      plant = user.device.plants.sole
      expect(plant).to have_attributes(x: 10.6, plant_stage: "planned")
      payload, options = Transport.current.connection.calls.fetch(:publish).sole
      expect(options[:routing_key]).to eq("bot.device_#{user.device_id}.sync.Point.#{plant.id}")
      expect(JSON.parse(payload)).to eq(JSON.parse(plant.broadcast_payload("plant-bed")))
    end

    it "converts plant templates to real plants" do
      SavedGarden.destroy_all
      Plant.destroy_all
      PlantTemplate.destroy_all
      sign_in user
      # Create a garden
      saved_garden = FactoryBot.create(:saved_garden, device: user.device)
      FactoryBot.create_list(:plant_template, 3, device: user.device, saved_garden: saved_garden)
      old_plant_count = user.device.plants.count
      patch :apply, params: { id: saved_garden.id }
      expect(response.status).to eq(200)
      expect(user.device.plants.count).to be > old_plant_count
    end

    it "prevents destructive application when plants in use." do
      SavedGarden.destroy_all
      Plant.destroy_all
      PlantTemplate.destroy_all
      sign_in user
      saved_garden = FactoryBot.create(:saved_garden, device: user.device)
      FactoryBot.create_list(:plant_template, 3, device: user.device,
                                                 saved_garden: saved_garden)
      plant = FactoryBot.create(:plant, device: user.device)
      FakeSequence.create(device: user.device,
                          body: [{ kind: "move_absolute",
                                  args: {
                            location: {
                              kind: "point",
                              args: { pointer_type: "Plant", pointer_id: plant.id },
                            },
                            speed: 100,
                            offset: { kind: "coordinate", args: { x: 0, y: 0, z: 0 } },
                          } }])

      old_plant_count = user.device.plants.count
      post :apply, params: { id: saved_garden.id }
      expect(response.status).to be(422)
      expect(user.device.plants.count).to eq(old_plant_count)
      expect(json[:whoops]).to include("Unable to remove the following plants from the garden")
      expect(json[:whoops]).to include("plant at (#{plant.x}, #{plant.y}, #{plant.z})")
    end

    it "performs 'destructive' garden application" do
      SavedGarden.destroy_all
      Plant.destroy_all
      PlantTemplate.destroy_all
      sign_in user
      saved_garden = FactoryBot.create(:saved_garden, device: user.device)
      plant = FactoryBot.create(:plant, device: user.device)
      FactoryBot.create_list(:plant_template, 3, device: user.device, saved_garden: saved_garden)
      old_plant_count = user.device.plants.count
      post :apply, params: { id: saved_garden.id }
      expect(response.status).to eq(200)
      expect(user.device.plants.count).to be > old_plant_count
      expect(Plant.exists?(plant.id)).to be false
    end
  end
end
