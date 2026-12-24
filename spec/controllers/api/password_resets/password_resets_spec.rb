require "spec_helper"
describe Api::PasswordResetsController do
  include Devise::Test::ControllerHelpers

  describe "#create" do
    let(:user) { FactoryBot.create(:user) }

    it "resets password for a user" do
      params = { email: " #{user.email.upcase} " }

      old_email_count = ActionMailer::Base.deliveries.length
      run_jobs_now do
        post :create, body: params.to_json
        expect(response.status).to eq(200)
        expect(ActionMailer::Base.deliveries.length).to be > old_email_count
        message = last_email.to_s
        expect(message).to include("password reset")
      end
    end

    it "resets password using a reset token" do
      params = { password: "xpassword123",
                password_confirmation: "xpassword123",
                fbos_version: Gem::Version.new("999.9.9"),
                id: PasswordResetToken
        .issue_to(user)
        .encoded }
      put :update, body: params.to_json, format: :json
      expect(user
        .reload
        .valid_password?(params[:password])).to eq(true)
      expect(response.status).to eq(200)
      expect(json.keys).to include(:token)
      expect(json.keys).to include(:user)
    end

    it "rejects a reset token after it has been used" do
      token = PasswordResetToken.issue_to(user).encoded
      params = { id: token, password: "first-password", password_confirmation: "first-password" }

      put :update, body: params.to_json, format: :json
      expect(response.status).to eq(200)

      params.merge!(password: "second-password", password_confirmation: "second-password")
      simulate_fbos_request("999.9.9")
      request.headers["Content-Type"] = "application/json"
      expect(controller).to receive(:puts) do |message|
        expect(message.include?(PasswordResets::Update::USED_TOKEN)).to be(true)
        expect(message.include?(params[:password])).to be(false)
        expect(message.include?(token)).to be(false)
      end

      put :update, body: params.to_json, format: :json

      expect(response.status).to eq(422)
      expect(json[:reset]).to eq(PasswordResets::Update::USED_TOKEN)
      expect(user.reload.valid_password?("first-password")).to be(true)
    end

    it "allows a retry when the password update fails" do
      token = PasswordResetToken.issue_to(user).encoded
      params = { id: token, password: "new-password", password_confirmation: "new-password" }
      allow(User).to receive(:find_by!).and_call_original
      allow(User).to receive(:find_by!).with(email: user.email).and_return(user)
      allow(user).to receive(:update!).and_raise(ActiveRecord::RecordInvalid.new(user))

      put :update, body: params.to_json, format: :json
      expect(response.status).to eq(422)
      expect(user.reload.valid_password?(params[:password])).to be(false)

      allow(user).to receive(:update!).and_call_original
      put :update, body: params.to_json, format: :json
      expect(response.status).to eq(200)
      expect(user.reload.valid_password?(params[:password])).to be(true)
    end

    it "allows only one concurrent redemption" do
      token = PasswordResetToken.issue_to(user).encoded
      start = Queue.new
      attempts = ["first-password", "second-password"].map do |password|
        Thread.new do
          start.pop
          User.connection_pool.with_connection do
            outcome = PasswordResets::Update.run(
              token: token, password: password, password_confirmation: password,
            )
            [password, outcome.success?]
          end
        end
      end
      attempts.size.times { start.push(true) }

      results = attempts.map(&:value)
      expect(results.map(&:last)).to contain_exactly(true, false)
      winning_password, = results.find(&:last)
      expect(user.reload.valid_password?(winning_password)).to be(true)
    end

    it "disallows short passwords" do
      params = { password: "xpass",
                password_confirmation: "xpass",
                fbos_version: Gem::Version.new("999.9.9"),
                id: PasswordResetToken
        .issue_to(user)
        .encoded }
      put :update, body: params.to_json, format: :json
      expect(user
        .reload
        .valid_password?(params[:password])).to eq(false)
      expect(response.status).to eq(422)
      expect(json[:password]).to include("too short")
    end

    it "handles token expiration" do
      token = PasswordResetToken
        .issue_to(user, **{ exp: Time.now.yesterday.to_i })
        .encoded

      params = { password: "xpassword123",
                 password_confirmation: "xpassword123",
                 id: token }

      put :update, body: params.to_json, format: :json
      expect(response.status).to eq(422)
      expect(user.reload.valid_password?(params[:password])).to eq(false)
      expect(json.to_json).to include(PasswordResets::Update::OLD_TOKEN)
    end

    it "does not reveal whether an email is registered" do
      expect(PasswordResetJob)
        .to receive(:perform_later)
        .with("bad@wrong.com")
      result = PasswordResets::Create.run(email: "bad@wrong.com")

      expect(result.success?).to eq(true)
      expect(result.result).to eq(status: "Check your email!")
    end
  end
end
