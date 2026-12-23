require "spec_helper"

describe Api::TokensController do
  include Devise::Test::ControllerHelpers

  describe "#destroy" do
    let(:user) { FactoryBot.create(:user, password: "password") }
    let(:auth_token) do
      SessionToken.issue_to(user,
                            iat: Time.now.to_i,
                            exp: 40.days.from_now.to_i)
    end

    it "destroys a token" do
      request.headers["Authorization"] = "bearer #{auth_token.encoded}"
      issuance = user.device.token_issuances.find_by!(jti: auth_token.unencoded.fetch(:jti))
      expect { delete :destroy }.to change { TokenIssuance.exists?(issuance.id) }.to(false)
      expect(response.status).to eq(204)
    end

    it "denies bad tokens" do
      request.headers["Authorization"] = "bearer nope"
      delete :destroy
      expect(response.status).to eq(401)
    end
  end
end
