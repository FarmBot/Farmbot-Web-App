require "spec_helper"

describe Api::PointsController do
  include Devise::Test::ControllerHelpers
  let(:user) { FactoryBot.create(:user) }
  let(:plant) { { pointer_type: "Plant", x: 1, y: 2, name: "Mint" } }

  it "accepts a token without a user agent and preserves FBOS metadata" do
    device = user.device
    device.update!(fbos_version: "15.5.3", last_saw_api: 1.day.ago)
    last_seen = device.reload.last_saw_api
    request.headers["Authorization"] = "bearer #{SessionToken.issue_to(user).encoded}"
    request.env.delete("HTTP_USER_AGENT")
    post :batch, body: [{ label: "mint", body: plant }].to_json, format: :json

    expect(response.status).to eq(200)
    expect(json.first[:id]).to eq(device.points.sole.id)
    expect(device.reload.last_saw_api).to eq(last_seen)
    expect(device.fbos_version).to eq("15.5.3")
  end

  it "returns results in order and syncs each saved point with its label" do
    sign_in user
    other = FactoryBot.create(:device)
    rows = [
      { label: "one", body: plant.merge(device_id: other.id) },
      { label: "two", body: plant.merge(pointer_type: "Invalid") },
      { label: "outside", body: plant.merge(x: Point::MAX_AXIS_SIZE) },
      { label: "three", body: plant.merge(x: 15) },
    ]
    allow(AutoSyncJob).to receive(:perform_later).and_call_original
    post :batch, body: rows.to_json, format: :json

    expect(response.status).to eq(200)
    expect(json.pluck(:x)).to eq([1, nil, nil, 15])
    expect(json[1][:error]).to have_key(:pointer_type)
    expect(json[2][:error]).to have_key(:x)
    expect(user.device.points.pluck(:id)).to match_array([json[0][:id], json[3][:id]])
    expect(other.points).to be_empty
    [0, 3].each do |i|
      expect(AutoSyncJob).to have_received(:perform_later)
        .with(include(rows[i][:label]), user.device_id, "sync.Point.#{json[i][:id]}", anything)
    end
  end

  it "checks shared curves against the device and reports errors by row" do
    sign_in user
    water = FactoryBot.create(:curve, device: user.device)
    height = FactoryBot.create(:curve, type: "height", device: user.device)
    other = FactoryBot.create(:curve, type: "spread")
    valid = plant.merge(water_curve_id: water.id, height_curve_id: height.id)
    invalid = valid.merge(spread_curve_id: other.id)
    rows = [valid, invalid, invalid, valid].map.with_index { |body, i| { label: i.to_s, body: body } }
    post :batch, body: rows.to_json, format: :json

    expect(response.status).to eq(200)
    expect(json.pluck(:water_curve_id)).to eq([water.id, nil, nil, water.id])
    expect(json.pluck(:height_curve_id)).to eq([height.id, nil, nil, height.id])
    expect(json[1][:error]).to eq(spread_curve_id: Points::Helpers::BAD_CURVE_ID)
    expect(json[2][:error]).to eq(json[1][:error])
    expect(user.device.points.count).to eq(2)
  end

  it "keeps successful points up to the device limit" do
    sign_in user
    stub_const("Points::Create::POINT_HARD_LIMIT", 1)
    rows = %w[first second].map { |label| { label: label, body: plant } }
    post :batch, body: rows.to_json, format: :json
    expect(json.first[:id]).to eq(user.device.points.sole.id)
    expect(json.last[:error]).to have_key(:point_limit)
  end

  it "uses the live count near limits after errors and discarded point cleanup" do
    sign_in user
    stub_const("Points::Create::POINT_SOFT_LIMIT", 2)
    stub_const("Points::Create::POINT_HARD_LIMIT", 3)
    discarded = FactoryBot.create(:generic_pointer, device: user.device, discarded_at: 1.day.ago)
    rows = [plant.merge(x: Point::MAX_AXIS_SIZE), plant, plant, plant, plant.merge(max_count: 0)]
      .map.with_index { |body, i| { label: i.to_s, body: body } }
    post :batch, body: rows.to_json, format: :json
    expect(json.first[:error]).to have_key(:x)
    expect(json.last[:error]).to have_key(:point_limit)
    expect(user.device.points.pluck(:id)).to match_array(json[1..3].pluck(:id))
    expect(Point.exists?(discarded.id)).to be(false)
  end

  it "rejects malformed and oversized batches before creating points" do
    sign_in user
    row = { label: "one", body: plant }
    [[], [row, {}], Array.new(101, row)].each do |rows|
      post :batch, body: rows.to_json, format: :json
      expect(response.status).to eq(422)
    end
    expect(user.device.points).to be_empty
  end
end
