require "spec_helper"

describe Api::PointsController do
  include Devise::Test::ControllerHelpers
  let(:user) { FactoryBot.create(:user) }
  let(:plant) { { pointer_type: "Plant", x: 1, y: 2, name: "Mint" } }

  def expect_point_sync(rows, saved)
    published = Transport.current.connection.calls.fetch(:publish)
    expect(published.size).to eq(saved.size)
    saved.zip(published).each do |index, (payload, options)|
      point = json[index]
      expect(options[:routing_key]).to eq("bot.device_#{user.device_id}.sync.Point.#{point[:id]}")
      expect(JSON.parse(payload, symbolize_names: true)).to eq(args: { label: rows[index][:label] }, body: point)
    end
  end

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
    Transport.current.connection.clear!
    post :batch, body: rows.to_json, format: :json

    expect(response.status).to eq(200)
    expect(json.pluck(:x)).to eq([1, nil, nil, 15])
    expect(json[1][:error]).to have_key(:pointer_type)
    expect(json[2][:error]).to have_key(:x)
    expect(user.device.points.pluck(:id)).to match_array([json[0][:id], json[3][:id]])
    expect(other.points).to be_empty
    expect_point_sync(rows, [0, 3])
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

  it "updates only owned points, preserving row order, metadata and sync labels" do
    sign_in user
    device = user.device
    first, second, invalid = Array.new(3) do
      device.points.create!(plant.merge(meta: { note: "Keep" }))
    end
    other = FactoryBot.create(:device).points.create!(plant.merge(radius: 22))
    rows = [
      { label: "two", body: { id: second.id, radius: 40, device_id: other.device_id } },
      { label: "other", body: { id: other.id, radius: 10 } },
      { label: "bad", body: { id: invalid.id, x: Point::MAX_AXIS_SIZE } },
      { label: "one", body: { id: first.id, meta: { color: "blue" } } },
    ]
    Transport.current.connection.clear!
    patch :batch, body: rows.to_json, format: :json

    expect(response.status).to eq(200)
    expect(json.pluck(:id)).to eq([second.id, nil, nil, first.id])
    expect(json[1][:error]).to have_key(:id)
    expect(json[2][:error]).to have_key(:x)
    expect(other.reload.radius).to eq(22)
    expect(invalid.reload.x).to eq(1)
    expect(second.reload.radius).to eq(40)
    expect(second.device_id).to eq(device.id)
    expect(first.reload.meta).to include("color" => "blue", "note" => "Keep")
    expect_point_sync(rows, [0, 3])
  end

  it "returns the saved values for mixed point types with distinct sync labels" do
    sign_in user
    rows = [
      { label: "plant", body: plant.merge(meta: { color: "red" }, depth: 4) },
      { label: "weed", body: plant.merge(pointer_type: "Weed", x: 1.25) },
      { label: "mark", body: plant.merge(pointer_type: "GenericPointer", z: 0.5) },
      { label: "slot", body: plant.merge(pointer_type: "ToolSlot", pullout_direction: 2) },
    ]
    Transport.current.connection.clear!
    post :batch, body: rows.to_json, format: :json

    expect(response.status).to eq(200)
    expect(json.pluck(:pointer_type)).to eq(%w[Plant Weed GenericPointer ToolSlot])
    expect(json[1][:plant_stage]).to eq("active")
    expect_point_sync(rows, [0, 1, 2, 3])
    json.each do |row|
      saved = user.device.points.find(row.fetch(:id))
      expect(JSON.parse(saved.force_serialization.to_json, symbolize_names: true)).to eq(row)
    end
  end

  it "saves all points when sync is paused for one kind" do
    sign_in user
    allow(Plant).to receive(:auto_sync_paused).and_return(true)
    rows = [
      { label: "plant", body: plant },
      { label: "weed", body: plant.merge(pointer_type: "Weed") },
    ]
    Transport.current.connection.clear!
    post :batch, body: rows.to_json, format: :json
    expect(user.device.points.ids).to match_array(json.pluck(:id))
    expect_point_sync(rows, [1])
  end

  it "leaves unchanged edits alone and syncs removals for discarded points" do
    sign_in user
    first, second, third = Array.new(3) { user.device.points.create!(plant.merge(meta: {})) }
    second.discard!
    third.discard!
    rows = [
      { label: "same", body: { id: first.id, name: first.name } },
      { label: "old", body: { id: second.id, x: 42 } },
      { label: "gone", body: { id: third.id, name: third.name } },
    ]
    Transport.current.connection.clear!
    expect do
      patch :batch, body: rows.to_json, format: :json
    end.not_to change { [first.reload.updated_at, third.reload.updated_at] }

    expect(json.pluck(:id)).to eq([first.id, second.id, third.id])
    expect(second.reload.x).to eq(42)
    calls = Transport.current.connection.calls.fetch(:publish)
    expect(calls.size).to eq(2)
    calls.zip(rows.drop(1)).each do |(payload, options), row|
      expect(options[:routing_key]).to eq("bot.device_#{user.device_id}.sync.Point.#{row[:body][:id]}")
      expect(JSON.parse(payload, symbolize_names: true)).to eq(args: { label: row[:label] }, body: nil)
    end
  end

  it "reports out-of-range fields without losing valid edits" do
    sign_in user
    points = Array.new(3) { user.device.points.create!(plant) }
    edits = [{ depth: 10 }, { depth: 2**31 }, { openfarm_slug: "a" * 281 }]
    rows = points.zip(edits).map do |point, edit|
      { label: point.id.to_s, body: edit.merge(id: point.id) }
    end
    patch :batch, body: rows.to_json, format: :json

    expect(points.first.reload.depth).to eq(10)
    expect(json[1][:error]).to have_key(:depth)
    expect(json[2][:error]).to have_key(:openfarm_slug)
  end

  it "isolates invalid metadata and conflicting tool assignments" do
    sign_in user
    tool = FactoryBot.create(:tool, device: user.device)
    points = Array.new(4) { user.device.points.create!(plant) }
    edits = [{ tool_id: tool.id }, { tool_id: tool.id }, { meta: [1] }, { x: 12 }]
    rows = points.zip(edits).map do |point, edit|
      { label: point.id.to_s, body: edit.merge(id: point.id) }
    end
    patch :batch, body: rows.to_json, format: :json

    expect(points.first.reload.tool_id).to eq(tool.id)
    expect(json[1][:error]).to have_key(:tool_id)
    expect(json[2][:error]).to have_key(:meta)
    expect(points.last.reload.x).to eq(12)
  end

  it "checks each curve against the editing device" do
    sign_in user
    water = FactoryBot.create(:curve, device: user.device)
    foreign = FactoryBot.create(:curve)
    points = Array.new(3) { user.device.points.create!(plant) }
    rows = points.zip([water, foreign, water]).map do |point, curve|
      { label: point.id.to_s, body: { id: point.id, water_curve_id: curve.id } }
    end
    patch :batch, body: rows.to_json, format: :json

    expect(json.pluck(:water_curve_id)).to eq([water.id, nil, water.id])
    expect(json[1][:error]).to have_key(:water_curve_id)
    expect(points[1].reload.water_curve_id).to be_nil
  end

  it "requires distinct positive integer point IDs for edits" do
    sign_in user
    point = user.device.points.create!(plant)
    [nil, 0, -1, "2", point.id].each do |id|
      rows = [{ label: "one", body: { id: point.id, x: 10 } },
              { label: "two", body: { id: id, x: 20 } }]
      patch :batch, body: rows.to_json, format: :json
      expect(response.status).to eq(422)
      expect(point.reload.x).to eq(1)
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

  it "counts a purge and a conflicting tool assignment independently" do
    sign_in user
    stub_const("Points::Create::POINT_SOFT_LIMIT", 2)
    stub_const("Points::Create::POINT_HARD_LIMIT", 3)
    device = user.device
    tool = FactoryBot.create(:tool, device: device)
    FactoryBot.create(:tool_slot, device: device, tool: tool)
    FactoryBot.create(:generic_pointer, device: device, discarded_at: 1.day.ago)
    duplicate = plant.merge(tool_id: tool.id)
    rows = [duplicate, plant, plant, plant].map.with_index { |body, i| { label: i.to_s, body: body } }

    Transport.current.connection.clear!
    post :batch, body: rows.to_json, format: :json
    published = Transport.current.connection.calls.fetch(:publish)
    expect(published.count { |_, options| options[:routing_key] == "bot.device_#{device.id}.logs" }).to eq(1)
    expect(json.first[:error]).to have_key(:tool_id)
    expect(json[1..2].pluck(:id)).to match_array(device.plants.ids)
    expect(json.last[:error]).to have_key(:point_limit)
    expect(device.points.count).to eq(3)
  end

  it "rechecks capacity after purging discarded points at the limit" do
    sign_in user
    stub_const("Points::Create::POINT_HARD_LIMIT", 1)
    FactoryBot.create(:generic_pointer, device: user.device, discarded_at: 1.day.ago)
    rows = %w[first second third fourth].map { |label| { label: label, body: plant } }
    post :batch, body: rows.to_json, format: :json
    expect(json[1][:id]).to eq(user.device.points.sole.id)
    expect(json.values_at(0, 2, 3).pluck(:error)).to all(have_key(:point_limit))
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
