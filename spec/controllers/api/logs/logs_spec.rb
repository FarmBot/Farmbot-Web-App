require "spec_helper"

describe Api::LogsController do
  include Devise::Test::ControllerHelpers

  let(:user) { FactoryBot.create(:user) }
  let!(:logs) { FactoryBot.create_list(:log, 5, device: user.device) }

  %i[index search].each do |action|
    it "returns serialized log fields from #{action}" do
      sign_in user
      user.device.web_app_config.update!(info_log: 2)
      log = FactoryBot.create(:log, device: user.device, type: "info", verbosity: 2,
                                    channels: %w[toast espeak], message: "Watering", x: 0, y: -10)
      other = FactoryBot.create(:log, type: "info", verbosity: 2)
      get action
      expect(json.pluck(:id)).not_to include(other.id)
      row = json.find { |entry| entry[:id] == log.id }
      expect(row).to include(message: "Watering", channels: %w[toast espeak], x: 0, y: -10,
                             type: "info", verbosity: 2, created_at: log.created_at.to_i)
      expect(row).not_to have_key(:device_id)
    end
  end

  describe "#index" do
    it "lists last x logs" do
      sign_in user
      allow(Delayed::Worker).to receive(:delay_jobs).and_return(true)
      expect { get :index }.not_to change(Delayed::Job, :count)
      expect(response.status).to eq(200)
      expect(json.length).to eq(logs.length)
      expect(json.first[:id]).to eq(logs.first.id)
      expect(json.first[:created_at]).to eq(logs.first.created_at.to_i)
      expect(json.last[:type]).to eq(logs.last.type)
    end
  end

  describe "#create" do
    it "allows `assertion` logs" do
      sign_in user
      body = {
        channels: [],
        major_version: 8,
        message: "HELLO",
        minor_version: 4,
        patch_version: 0,
        type: "assertion",
        verbosity: 1,
        x: 0,
        y: 0,
        z: 0,
      }
      post :create, body: body.to_json, params: { format: :json }
      expect(response.status).to eq(200)
    end

    it "creates one log (legacy format)" do
      sign_in user
      before_count = Log.count
      created_at = 37.3.hours.ago.to_i
      body = {
        created_at: created_at,
        meta: { x: 1, y: 2, z: 3, type: "info" },
        channels: ["toast"],
        message: "Hello, world!",
      }
      post :create, body: body.to_json, params: { format: :json }
      expect(response.status).to eq(200)
      expect(Log.count).to eq(before_count + 1)
      log = Log.last
      expect(log.message).to eq("Hello, world!")
      expect(log.device).to eq(user.device)
      expect(log.created_at.to_i).to eq(created_at)
      expect(log.created_at.utc_offset).to eq(0)
    end

    it "creates one log" do
      sign_in user
      before_count = Log.count
      body = {
        channels: [],
        major_version: 8,
        message: "HELLO",
        minor_version: 4,
        patch_version: 0,
        type: "success",
        verbosity: 1,
        x: 0,
        y: 0,
        z: 0,
      }
      post :create, body: body.to_json, params: { format: :json }
      expect(response.status).to eq(200)
      expect(Log.count).to be > before_count
      expect(json[:created_at]).to be_kind_of(Integer)
      body.keys.map do |key|
        actual = json[key]
        expected = body[key]

        expect(actual).to eq(expected)
      end
    end

    it "creates one log with only required fields" do
      sign_in user
      before_count = Log.count
      body = { message: "HELLO" }
      post :create, body: body.to_json, params: { format: :json }
      expect(response.status).to eq(200)
      expect(Log.count).to be > before_count
      expect(json[:message]).to eq("HELLO")
    end

    it "disallows excluded (sensitive) words in logs" do
      Log.destroy_all
      stub = { meta: { x: 1, y: 2, z: 3, type: "info" },
               channels: ["toast"],
               message: "my password is foo123!" }
      sign_in user
      post :create, body: stub.to_json, params: { format: :json }
      expect(json[:log]).to include(Logs::Create::BAD_WORDS)
      expect(response.status).to eq(422)
      expect(Log.count).to eq(0)
    end

    it "runs compaction when the logs pile up over max count" do
      Log.destroy_all
      100.times { Log.create!(device: user.device) }
      sign_in user
      user.device.update!(max_log_age_in_days: 100)
      user.device.update!(max_log_count: 15)
      get :index, params: { format: :json }
      expect(response.status).to eq(200)
      expect(json.length).to eq(user.device.max_log_count)
    end

    it "runs compaction when the logs pile up over max age" do
      Log.destroy_all
      50.times { Log.create!(device: user.device) }
      50.times { Log.create!(device: user.device, created_at: 2.days.ago) }
      sign_in user
      user.device.update!(max_log_age_in_days: 1)
      user.device.update!(max_log_count: 100)
      other = FactoryBot.create(:log, created_at: 2.days.ago)
      run_jobs_now { get :index, params: { format: :json } }
      expect(user.device.logs.count).to eq(50)
      expect(Log.exists?(other.id)).to be(true)
      expect(json.length).to eq(50)
    end

    it "clears only the signed-in device's logs" do
      sign_in user
      other = FactoryBot.create(:log)
      delete :destroy, params: { id: "all" }
      expect(response.status).to eq(200)
      expect(user.device.logs.reload).to be_empty
      expect(Log.exists?(other.id)).to be(true)
    end

    it "deletes specific log" do
      sign_in user
      before = user.device.logs.count
      delete :destroy, params: { id: logs.first.id }
      expect(response.status).to eq(200)
      expect(user.device.reload.logs.count).to be < before
      expect(user.device.logs.count).to eq(before - 1)
    end

    it "delivers emails for logs marked as `email`" do
      log = Log.create!(device: user.device, channels: ["email"])
      b4 = Log.where(sent_at: nil).count
      ldm = LogDeliveryMailer.new
      allow(ldm).to receive(:mail)
      ldm.log_digest(log.device)
      expect(Log.where(sent_at: nil).count).to be < b4
    end

    it "delivers emails for logs marked as `fatal_email`" do
      message = "KABOOOOMM - SYSTEM ERROR!"
      sign_in user
      empty_mail_bag
      body = { meta: { x: 1, y: 2, z: 3, type: "info" },
               channels: ["fatal_email"],
               message: message }.to_json
      run_jobs_now do
        post :create, body: body, params: { format: :json }
        expect(response.status).to eq(200)
        expect(last_email).to be
        expect(last_email.body.to_s).to include(message)
        expect(last_email.to).to include(user.email)
        expect(json[:verbosity]).to eq(1)
      end
    end
  end

  describe "#search" do
    let(:search_examples) { [1, 2, 3].product(%w[success busy warn error info fun debug]) }

    it "filters ALL logs based on log filtering settings in `WebAppConfig` " do
      sign_in user
      Log.destroy_all
      conf = user.device.web_app_config
      search_examples.each do |verbosity, type|
        FactoryBot.create(:log, device: user.device,
                                verbosity: verbosity,
                                type: type)
      end
      conf.update(success_log: 3,
                  busy_log: 3,
                  warn_log: 3,
                  error_log: 3,
                  info_log: 3,
                  fun_log: 3,
                  debug_log: 3)
      get :search
      expect(response.status).to eq(200)
      expect(json.length).to eq(search_examples.length)
    end

    it "filters NO logs based on log filtering settings in `WebAppConfig` " do
      sign_in user
      Log.destroy_all
      conf = user.device.web_app_config
      search_examples.each do |verbosity, type|
        FactoryBot.create(:log, device: user.device,
                                verbosity: verbosity,
                                type: type)
      end
      conf.update(success_log: 0,
                  busy_log: 0,
                  warn_log: 0,
                  error_log: 0,
                  info_log: 0,
                  fun_log: 0,
                  debug_log: 0)
      get :search
      expect(response.status).to eq(200)
      expect(json.length).to eq(0)
    end

    it "filters logs based on criteria" do
      sign_in user
      Log.destroy_all
      [-10.0, 0, 10, 20].map do |x|
        FactoryBot.create(:log,
                          device: user.device,
                          x: x,
                          message: "This is #{x}")
      end
      get :search, params: { x: -10 }
      expect(response.status).to eq(200)
      expect(json.length).to eq(1)
      expect(json.dig(0, :message)).to eq("This is -10.0")
    end
  end
end
