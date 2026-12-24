require 'spec_helper'

describe Api::PointsController do
  include Devise::Test::ControllerHelpers
  describe '#search' do
    let(:device) { FactoryBot.create(:device) }
    let(:user)   { FactoryBot.create(:user, device: device) }

    it "returns type-specific attributes for mixed results" do
      sign_in user
      plant = FactoryBot.create(:plant, device: device, x: 10.6, openfarm_slug: "mint")
      point = FactoryBot.create(:generic_pointer, device: device, meta: { color: "red" })
      post :search, body: {}.to_json, format: :json
      expect(json).to match_array([
        include(id: plant.id, x: 11, openfarm_slug: "mint"),
        include(id: point.id, meta: { color: "red" }),
      ])
    end

    it "reports invalid filters" do
      sign_in user
      post :search, body: { pointer_type: "Invalid" }.to_json, format: :json
      expect(response).to have_http_status(422)
      expect(json).to have_key(:pointer_type)
    end

    it 'queries points' do
      sign_in user
      FactoryBot.create(:generic_pointer, device: device, meta: {foo1: 1})
      FactoryBot.create(:generic_pointer, device: device, meta: {foo1: 1},
                         discarded_at: 3.months.ago)
      FactoryBot.create(:generic_pointer, device: device, meta: {bar2: 2})
      post :search,
           body: {meta: {foo1: 1}}.to_json,
           params: {format: :json }
      expect(response.status).to eq(200)
      expect(json.length).to eq(1)
      expect(json.first[:meta].keys).to include(:foo1)

    end

    it 'queries fields other than meta' do
      sign_in user
      GenericPointer.destroy_all
      FactoryBot.create(:generic_pointer, device: device, x: 23)
      FactoryBot.create(:generic_pointer, device: device, x: 98)
      post :search, body: {x: 23}.to_json, params: {format: :json }
      expect(response.status).to eq(200)
      expect(json.length).to eq(1)
      expect(json.first[:x]).to eq(23)
    end

    it 'allows non-exact matches' do
      sign_in user
      GenericPointer.destroy_all
      created_by = { created_by: "plant-detection" }
      a = FactoryBot.create(:generic_pointer,
                          device: device,
                          meta: created_by)
      b = FactoryBot.create(:generic_pointer,
                          device: device,
                          meta: created_by.merge({color: "red"}))
      c = FactoryBot.create(:generic_pointer,
                          device: device,
                          meta: {})
      post :search, body: { meta: created_by }.to_json, params: {format: :json }
      expect(response.status).to eq(200)
      expect(json).to be_kind_of(Array)
      expect(json.length).to eq(2)
      ids = json.map{ |x| x[:id] }
      expect(ids).to     include(a.id)
      expect(ids).to     include(b.id)
      expect(ids).to_not include(c.id)
    end

    it 'handles result sets where size = 0' do
      sign_in user
      post :search,
            body: { created_by: "plant-detection" }.to_json,
            params: {format: :json }
      expect(response.status).to eq(200)
      expect(json).to be_kind_of(Array)
      expect(json.length).to eq(0)
    end

    it 'filters by point_type' do
      sign_in user
      d = user.device
      tool_slot       = FactoryBot.create(:tool_slot,       device: d)
      plant           = FactoryBot.create(:plant,           device: d)
      generic_pointer = FactoryBot.create(:generic_pointer, device: d)
      post :search,
            body: { pointer_type: "Plant" }.to_json,
            params: {format: :json }
      expect(response.status).to eq(200)
      expect(json).to be_kind_of(Array)
      expect(json.length).to eq(1)
      expect(json.first[:pointer_type]).to eq("Plant")
    end

    it 'filters by openfarm_slug' do
      sign_in user
      d = user.device
      tomato = FactoryBot.create(:plant, device: d, openfarm_slug: "tomato")
      potato = FactoryBot.create(:plant, device: d, openfarm_slug: "potato")
      post :search,
            body: { openfarm_slug: "tomato" }.to_json,
            params: {format: :json }
      expect(response.status).to eq(200)
      expect(json).to be_kind_of(Array)
      expect(json.length).to eq(1)
      expect(json.first[:openfarm_slug]).to eq("tomato")
    end

    it 'filters by plant_stage' do
      sign_in user
      d = user.device
      tomato = FactoryBot.create(:plant, device: d, plant_stage: "planted")
      potato = FactoryBot.create(:plant, device: d, plant_stage: "harvested")
      post :search,
            body: { plant_stage: "harvested" }.to_json,
            params: {format: :json }
      expect(response.status).to eq(200)
      expect(json).to be_kind_of(Array)
      expect(json.length).to eq(1)
      expect(json.first[:plant_stage]).to eq("harvested")
    end
  end
end
