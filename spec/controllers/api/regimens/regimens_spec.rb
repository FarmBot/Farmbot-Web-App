require 'spec_helper'

describe Api::RegimensController do

  include Devise::Test::ControllerHelpers

  describe '#index' do
    let(:user) { FactoryBot.create(:user) }

    it "lists schedule items and variables with their owning regimen" do
      sign_in user
      sequence = FakeSequence.create(device: user.device)
      variables = [{
        kind: "variable_declaration",
        args: {
          label: "parent", data_value: { kind: "coordinate", args: { x: 1, y: 2, z: 3 } },
        },
      }]
      regimen = Regimens::Create.run!(device: user.device, name: "Sprouts", color: "green",
                                      body: variables, regimen_items: [
                                        { time_offset: 300000, sequence_id: sequence.id },
                                      ])
      empty = user.device.regimens.create!(name: "Greens")
      item = regimen.regimen_items.first

      get :index

      records = json.index_by { |row| row[:id] }
      expect(records.fetch(empty.id)).to include(body: [], regimen_items: [])
      expect(records.fetch(regimen.id)).to include(body: variables, regimen_items: [{
        id: item.id, regimen_id: regimen.id, sequence_id: sequence.id, time_offset: 300000,
        created_at: item.created_at.as_json, updated_at: item.updated_at.as_json,
      }])
    end

    it 'retrieves all regimens' do
      sign_in user
      regimen = Regimen.create!(name: SecureRandom.hex, device: user.device)
      fe      = FactoryBot.create(:farm_event, executable: regimen)
      process :index, method: :get
      expect(response.status).to eq(200)
      expect(json.count).to eq(1)
      expect(json.first[:id]).to eq(regimen.id)
    end

    it 'doesnt fetch other peoples regimens' do
      regimen = Regimen.create!(name: SecureRandom.hex, device: user.device)
      other_person = FactoryBot.create(:user)
      sign_in other_person
      process :index, method: :get
      expect(response.status).to eq(200)
      expect(json.count).to eq(0)
    end
  end
end
