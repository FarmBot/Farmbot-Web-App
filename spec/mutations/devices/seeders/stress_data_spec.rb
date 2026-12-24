require "spec_helper"

describe Devices::Seeders::StressData do
  let(:device) { FactoryBot.create(:device) }

  it "maps stress product lines to row counts" do
    expect(described_class.count_for("genesis_xl_1.8_stress_250")).to eq(250)
    expect(described_class.count_for("genesis_xl_1.8_stress_500")).to eq(500)
    expect(described_class.count_for("genesis_xl_1.8_stress_750")).to eq(750)
    expect(described_class.count_for("genesis_xl_1.8_stress_1000")).to eq(1_000)
    expect(described_class.count_for("genesis_xl_1.8")).to be_nil
  end

  it "adds stress resources", :slow do
    device.web_app_config.update!(map_size_x: 5_900, map_size_y: 2_730)
    curve = FactoryBot.create(:curve, device: device, name: "Spinach water curve")

    seeder = Devices::Seeders::DemoAccountSeeder.new(device)
    seeder.point_groups_all_plants
    seeder.sequences_take_photo_of_plant

    described_class.new(device, 3).seed!

    plants = device.point_groups.find_by!(name: "All plants")
    photo = device.sequences.find_by!(name: "Take photo of plant")
    sequence = device.sequences.find_by!(name: "Stress test").body_as_json
    lua = sequence.dig(:body, 0, :args, :lua)
    expect(lua).to include("local group_id = #{plants.id}", "sequence(#{photo.id},")
    expect(sequence.dig(:args, :locals, :body, 0, :args, :data_value, :args, :number)).to eq(50)

    expect(device.plants.count).to eq(3)
    expect(device.plants.pluck(:water_curve_id)).to all(eq(curve.id))
    soil_height_points = device.generic_pointers.where(name: "Soil Height")
    expect(soil_height_points.count).to eq(3)
    expect(soil_height_points.pluck(:x, :y).flatten)
      .to all(satisfy { |coordinate| (coordinate % 10).zero? })
    weeds = device.points.where(pointer_type: "Weed")
    expect(weeds.count).to eq(3)
    expect(device.images.count).to eq(3)
    expect(device.images.first.meta).to include(
      x: be_a(Integer),
      y: be_a(Integer),
      z: 0,
      name: "Stress Image 1",
    )
    expect(device.images.all? { |image| image.attachment.attached? }).to be(true)
    expect(device.sensor_readings.count).to eq(3)
    expect(device.sensor_readings.pluck(:pin).uniq).to eq([59])
    expect(device.sensor_readings.pluck(:mode).uniq)
      .to eq([CeleryScriptSettingsBag::ANALOG])

    times = device.plants.order(:id).pluck(:planted_at)
    expect(times).to eq([times.first, times.first - 1, times.first - 2])
    expect(soil_height_points.order(:id).pluck(:created_at)).to eq(times)
    expect(weeds.order(:id).pluck(:updated_at)).to eq(times)
    expect(device.images.order(:id).pluck(:attachment_processed_at)).to eq(times)
    expect(device.sensor_readings.order(:id).pluck(:read_at)).to eq(times)
  end

  it "updates stress demo display settings" do
    described_class.new(device, 3).update_demo_settings

    expect(device.reload.max_images_count).to eq(3)
    expect(device.web_app_config.show_sensor_readings).to be(true)
    expect(device.web_app_config.show_moisture_interpolation_map).to be(true)
    expect(device.web_app_config.three_d_garden).to be(true)
  end
end
