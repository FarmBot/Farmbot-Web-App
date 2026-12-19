require "spec_helper"

describe Api::PointsController do
  include Devise::Test::ControllerHelpers
  let(:user) { FactoryBot.create(:user) }
  let(:plant) { { pointer_type: "Plant", x: 1, y: 2, name: "Mint" } }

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

  it "keeps successful points up to the device limit" do
    sign_in user
    stub_const("Points::Create::POINT_HARD_LIMIT", 1)
    rows = %w[first second].map { |label| { label: label, body: plant } }
    post :batch, body: rows.to_json, format: :json
    expect(json.first[:id]).to eq(user.device.points.sole.id)
    expect(json.last[:error]).to have_key(:point_limit)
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
