require "spec_helper"

describe Auth::FromJwt do
  let(:user) { FactoryBot.create(:user) }
  let!(:token) { SessionToken.issue_to(user).encoded }

  it "loads the user and device for an active token" do
    result = described_class.run!(jwt: "Bearer #{token}")
    expect(result).to eq(user)
    expect(Device.current).to eq(user.device)
    expect(RequestStore.store[:jwt][:sub]).to eq(user.id)
  end

  it "rejects a revoked issuance" do
    user.device.token_issuances.delete_all
    SessionToken.issue_to(user)
    expect(described_class.run(jwt: token)).not_to be_success
  end

  it "rejects password reset tokens without setting a session" do
    reset = PasswordResetToken.issue_to(user)
    expect(described_class.run(jwt: reset.encoded)).not_to be_success
    expect(RequestStore.store[:jwt]).to be_nil
    expect(Device.current).to be_nil
  end

  it "rejects a token whose issuance has expired" do
    user.device.token_issuances.update_all(exp: 1.minute.ago.to_i)
    expect(described_class.run(jwt: token)).not_to be_success
  end

  it "requires an issuance for the user's current device" do
    user.update!(device: FactoryBot.create(:device))
    expect(described_class.run(jwt: token)).not_to be_success
  end
end
