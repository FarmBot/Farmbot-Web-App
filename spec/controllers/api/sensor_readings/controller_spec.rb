require "spec_helper"

describe Api::SensorReadingsController do
  include Devise::Test::ControllerHelpers

  describe "CRUD actions" do
    let(:user) { FactoryBot.create(:user) }
    let (:reading) { FactoryBot.create(:sensor_reading, device: user.device) }

    it "sets a default `read_at` value" do
      sign_in user
      before = SensorReading.count
      read_at = Time.now - 5.hours
      post :create,
        body: {
          pin: 13,
          value: 128,
          x: nil,
          y: 1,
          z: 2,
          mode: 1,
        }.to_json,
        params: { format: :json }

      expect(response.status).to eq(200)
      created_at_result = Time.parse(json[:created_at])
      read_at_result = Time.parse(json[:read_at])
      expect((created_at_result - read_at_result).abs).to be < 0.1
    end

    it "skips cleanup at the device limit regardless of readings on other devices" do
      stub_const("Device::DEFAULT_MAX_SENSOR_READINGS", 1)
      sign_in user
      reading
      FactoryBot.create(:sensor_reading)
      allow(Delayed::Worker).to receive(:delay_jobs).and_return(true)
      expect { get :index }.not_to change(Delayed::Job, :count)
    end

    it "trims the oldest reading when a new one exceeds the limit" do
      stub_const("Device::DEFAULT_MAX_SENSOR_READINGS", 1)
      sign_in user
      FactoryBot.create(:sensor_reading, device: user.device, created_at: 1.minute.ago)
      run_jobs_now do
        post :create, body: { pin: 13, value: 128, x: nil, y: 1, z: 2 }.to_json, format: :json
      end
      expect(user.device.sensor_readings.sole.id).to eq(json.fetch(:id))
    end

    it "makes a sensor reading" do
      sign_in user
      before = SensorReading.count
      read_at = Time.now - 5.hours
      post :create,
        body: {
          pin: 13,
          value: 128,
          x: nil,
          y: 1,
          z: 2,
          mode: 1,
          read_at: read_at,
        }.to_json,
        params: { format: :json }

      expect(response.status).to eq(200)
      expect(json[:id]).to be_kind_of(Integer)
      expect(json[:created_at]).to be_kind_of(String)
      expect(json[:value]).to eq(128)
      expect(json[:device_id]).to eq(nil) # Use the serializer, not as_json.
      expect(json[:x]).to eq(nil)
      expect(json[:y]).to eq(1)
      expect(json[:z]).to eq(2)
      expect(json[:pin]).to eq(13)
      expect(json[:mode]).to eq(1)
      expect((Time.parse(json[:read_at]) - read_at).abs).to be < 0.1
      expect(before < SensorReading.count).to be_truthy
    end

    it "shows one reading" do
      sign_in user
      SensorReading.destroy_all
      id = reading.id
      get :show, params: { format: :json, id: id }
      expect(json).to be_kind_of(Hash)
      reading.reload
      [:id, :value, :x, :y, :z, :pin, :mode].map do |attr|
        expect(json[attr]).to eq(reading.send(attr))
      end
    end

    it "shows all readings" do
      sign_in user
      SensorReading.destroy_all
      id = reading.id
      get :index, params: { format: :json }
      expect(json).to be_kind_of(Array)
      expect(json.length).to eq(user.device.sensor_readings.length)
      keys = json.first.keys
      expect(json.map { |x| x[:id] }).to include(id)
      expect(keys).to include(:x, :y, :z, :value, :pin)
    end

    it "uses the creation time for readings without a recorded time" do
      sign_in user
      reading.update!(read_at: nil)
      get :index
      expect(json.first[:read_at]).to eq(json.first[:created_at])
    end

    it "returns the recorded time and coordinates when present" do
      sign_in user
      other = FactoryBot.create(:sensor_reading)
      reading.update!(read_at: 1.day.ago.change(usec: 0), x: 3.25, y: nil)
      get :index
      expect(json.pluck(:id)).not_to include(other.id)
      row = json.find { |entry| entry[:id] == reading.id }
      expect(row).to include(x: 3.25, y: nil, read_at: reading.read_at.as_json)
      expect(row).not_to have_key(:device_id)
    end

    it "paginates sensor readings" do
      sign_in user
      SensorReading.destroy_all
      FactoryBot.create_list(:sensor_reading, 30, device: user.device)
      get :index, params: { format: :json, page: 2, per: 5 }
      expect(json.length).to eq(5)
    end

    it "destroys a reading" do
      sign_in user
      SensorReading.destroy_all
      id = reading.id
      before = SensorReading.count
      expect(before).to eq(1)
      delete :destroy, params: { format: :json, id: id }
      expect(SensorReading.where(id: id).count).to eq(0)
      expect(before).to be > SensorReading.count
    end

    it "deletes just the selected readings and syncs each removal" do
      sign_in user
      a, b, other = FactoryBot.create_list(:sensor_reading, 3, device: user.device)
      Transport.current.connection.clear!
      delete :destroy_selected, body: { ids: [a.id, b.id, a.id] }.to_json

      expect(response.status).to eq(200)
      expect(user.device.sensor_readings.pluck(:id)).to eq([other.id])
      messages = Transport.current.connection.calls.fetch(:publish)
      expect(messages.size).to eq(2)
      messages.zip([a, b]).each do |(payload, options), selected|
        expect(options[:routing_key]).to eq("bot.device_#{user.device_id}.#{selected.chan_name}")
        expect(JSON.parse(payload).fetch("body")).to be_nil
      end
    end

    it "ignores trimmed readings and excludes other devices" do
      sign_in user
      other = FactoryBot.create(:sensor_reading)
      trimmed = FactoryBot.create(:sensor_reading, device: user.device)
      ids = [reading.id, other.id, trimmed.id]
      trimmed.delete
      delete :destroy_selected, body: { ids: ids }.to_json
      expect(response.status).to eq(200)
      expect(SensorReading.where(id: ids).pluck(:id)).to eq([other.id])
    end

    it "requires a bounded list of positive reading IDs" do
      sign_in user
      id = reading.id
      [[], {}, { ids: [] }, { ids: [id, 0] }, { ids: ["#{id}x"] },
       { ids: [id] * (Device::DEFAULT_MAX_SENSOR_READINGS + 1) }].each do |body|
        delete :destroy_selected, body: body.to_json
        expect(response.status).to eq(422)
      end
      expect(SensorReading.exists?(id)).to be(true)
    end

    it "requires logged in user" do
      post :create, body: {}.to_json
      expect(response.status).to eq(401)
    end

    it "cleans up excess sensor readings" do
      const_reassign(Device, :DEFAULT_MAX_SENSOR_READINGS, 5)
      sign_in user
      10.times do |n|
        FactoryBot.create(:sensor_reading,
                          device: user.device,
                          created_at: n.minutes.ago)
      end
      expect(user.device.sensor_readings.count).to eq(10)
      run_jobs_now do
        get :index, params: { format: :json }
      end
      expect(json.count).to eq(5)
      expect(user.device.sensor_readings.count).to eq(5)
      const_reassign(Device, :DEFAULT_MAX_SENSOR_READINGS, 2500)
      first = (json.first[:created_at])
      last = (json.last[:created_at])
      expect(first).to be > last
    end
  end
end
