require "spec_helper"

describe Api::DevicesController do
  include Devise::Test::ControllerHelpers

  let(:user) { FactoryBot.create(:user) }

  describe "#bootstrap" do
    it "returns the signed-in device's initial resources with public fields" do
      other = FactoryBot.create(:user)
      FactoryBot.create(:tool, device: other.device)
      FactoryBot.create(:peripheral, device: other.device)
      FactoryBot.create(:curve, device: other.device)
      curve = FactoryBot.create(:curve, device: user.device)
      env = FactoryBot.create(:farmware_env, device: user.device)
      tool = FactoryBot.create(:tool, device: user.device)
      FactoryBot.create(:tool_slot, device: user.device, tool: tool)
      peripheral = FactoryBot.create(:peripheral, device: user.device)
      sign_in user
      get :bootstrap
      expect(json.keys).to match_array(%i[User Device FirmwareConfig FarmwareEnv
                                          FarmwareInstallation WebAppConfig SavedGarden Curve
                                          Peripheral Sensor Tool Alert Folder
                                          WebcamFeed WizardStepResult])
      expect(json[:User].pluck(:id)).to eq([user.id])
      expect(json[:User].first.keys).to match_array(%i[id created_at updated_at name email language])
      expect(json[:Device][:id]).to eq(user.device_id)
      expect(json[:WebAppConfig][:id]).to eq(user.device.web_app_config.id)
      expect(json[:FirmwareConfig][:id]).to eq(user.device.firmware_config.id)
      expect(json[:SavedGarden]).to eq([])
      expect(json[:FarmwareEnv]).to match([include(key: env.key, value: env.value)])
      expect(json[:Curve]).to match([include(id: curve.id, data: { "1": 1, "100": 100 })])
      expect(json[:Peripheral].pluck(:id)).to eq([peripheral.id])
      expect(json[:Tool]).to match([include(id: tool.id, status: "active")])
    end

    it "requires authentication" do
      get :bootstrap
      expect(response.status).to eq(401)
    end
  end

  describe "#show" do
    it "has expected keys" do
      sign_in user
      get :show, params: {}, session: { format: :json }
      { id: Integer,
        name: String }.each do |name, klass|
        expect(json[name]).to be_an_instance_of(klass)
      end
    end

    it "reminds users to agree to TOS" do
      b4 = User::ENFORCE_TOS
      const_reassign(User, :ENFORCE_TOS, "http://farm.bot/tos")
      user.update!(agreed_to_terms_at: nil)
      sign_in user
      get :show, params: {}, session: { format: :json }
      const_reassign(User, :ENFORCE_TOS, b4)
      expect(response.status).to be(451)
    end
  end
end
