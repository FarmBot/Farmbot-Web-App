require "spec_helper"

describe Api::DevicesController do
  include Devise::Test::ControllerHelpers

  let(:user) { FactoryBot.create(:user) }

  describe "#bootstrap" do
    it "returns the signed-in device's initial resources with public fields" do
      FactoryBot.create(:user)
      sign_in user
      get :bootstrap
      expect(json.keys).to match_array(%i[User Device FirmwareConfig FarmwareEnv
                                         FarmwareInstallation WebAppConfig SavedGarden Curve])
      expect(json[:User].pluck(:id)).to eq([user.id])
      expect(json[:User].first.keys).to match_array(%i[id created_at updated_at name email language])
      expect(json[:Device][:id]).to eq(user.device_id)
      expect(json[:WebAppConfig][:id]).to eq(user.device.web_app_config.id)
      expect(json[:FirmwareConfig][:id]).to eq(user.device.firmware_config.id)
      expect(json[:SavedGarden]).to eq([])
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
