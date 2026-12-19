require "spec_helper"

describe Api::DemoAccountsController do
  include Devise::Test::ControllerHelpers

  describe "#create" do
    it "passes forced fallback through queued demo seeding", :slow do
      Transport.current.clear!
      allow(AutoSyncJob).to receive(:perform_later).and_call_original
      expect(SequenceVersion).not_to receive(:publicly_available)
      expect(Sequences::Install).not_to receive(:run!)
      expect(Rollbar).not_to receive(:error)
      params = {
        secret: SecureRandom.alphanumeric.downcase,
        product_line: "genesis_1.8",
        force_fallback_install: true,
      }

      run_jobs_now { post :create, body: params.to_json }

      expect(response.status).to eq(200)
      user = Transport.current.calls.fetch(:send_demo_token_to).last.first
      names = Devices::Seeders::Constants::PublicSequenceNames
      [names::GRID, names::MOUNT_TOOL, names::MOW_ALL_WEEDS].each do |name|
        sequence = user.device.sequences.find_by!(name: name)
        expect(sequence.sequence_version_id).to be_nil
        expect(Sequences::Show.run!(sequence: sequence).fetch(:body)).not_to be_empty
      end
      expect(user.device.reload.account_seeded_at).to be_present
      expect(AutoSyncJob).not_to have_received(:perform_later)
        .with(anything, user.device_id, /^sync\.Point\./, anything)
      plant = user.device.plants.first!
      plant.update!(name: "Basil")
      expect(AutoSyncJob).to have_received(:perform_later)
        .with(anything, user.device_id, "sync.Point.#{plant.id}", anything)
    end

    it "persists XL settings before a queued demo sends its login token", :slow do
      original_delay_jobs = Delayed::Worker.delay_jobs
      Delayed::Worker.delay_jobs = true
      params = {
        secret: SecureRandom.alphanumeric.downcase,
        product_line: "genesis_xl_1.9",
        force_fallback_install: true,
      }
      expect(Transport.current).to receive(:send_demo_token_to)
        .and_wrap_original do |method, user, secret|
          configs = WebAppConfig.where(device_id: user.device_id)
          expect(configs.count).to eq(1)
          config = configs.first!
          expect(config.map_size_x).to eq(5_900)
          expect(config.map_size_y).to eq(2_730)
          expect(config.discard_unsaved).to be(true)
          expect(user.device.reload.name).to eq("FarmBot Genesis XL")
          expect(user.device.plants.group(:name).count)
            .to eq("Spinach" => 112, "Broccoli" => 27, "Beet" => 114)
          method.call(user, secret)
        end

      post :create, body: params.to_json

      expect(response.status).to eq(200)
      job = Delayed::Job.order(:id).last!
      expect(job.payload_object.object).to be_a(Users::CreateDemo)
      job.payload_object.perform
    ensure
      Delayed::Worker.delay_jobs = original_delay_jobs
    end

    it "creates a guest account", :slow do
      Transport.current.clear!
      secret = SecureRandom.alphanumeric.downcase
      p = { secret: secret, product_line: "genesis_1.7" }
      run_jobs_now { post :create, body: p.to_json }
      user, secret_again = Transport
        .current
        .calls
        .fetch(:send_demo_token_to)
        .last
      expect(response.status).to eq(200)
      expect(json).to eq({})
      expect(secret_again).to eq(secret)
      expect(user).to be_kind_of(User)
      expect(user.name).to eq("Guest")
      expect(user.email).to include("@farmbot.guest")
      expect(user.agreed_to_terms_at).to be
      expect(user.confirmed_at).to be
      plants = user.device.plants
      expect(plants.group(:name).count).to eq("Spinach" => 26, "Broccoli" => 4, "Beet" => 54)
      %w[Spinach Broccoli].each do |name|
        curve = user.device.curves.find_by!(name: "#{name} water curve")
        crop = plants.where(name: name)
        expect(crop.distinct.pluck(:plant_stage, :water_curve_id)).to eq([["planted", curve.id]])
        expect(crop.pluck(:planted_at)).to all(be_present)
      end
      expect(plants.where(name: "Beet").distinct.pluck(:plant_stage, :planted_at, :water_curve_id))
        .to eq([["planned", nil, nil]])
      soil = user.device.generic_pointers.where(name: "Soil Height")
      expect(soil.count).to eq(16)
      expect(soil.first.meta).to include("color" => "gray", "at_soil_level" => "true")
      discard_unsaved = user
        .device
        .web_app_config
        .discard_unsaved
      expect(discard_unsaved).to be(true)
      version = user.device.fbos_version
      expect(version).to eq("100.0.0")
    end
  end
end
