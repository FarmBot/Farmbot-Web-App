require "spec_helper"

describe Api::RegimensController do
  include Devise::Test::ControllerHelpers

  describe "#update" do
    let(:user) { FactoryBot.create(:user) }
    let(:sequence) { FakeSequence.create(device: user.device) }

    it "clears the schedule variables from storage, the response and sync" do
      sign_in user
      attrs = { name: "Bed", color: "green", regimen_items: [] }
      body = %w[first second].map do |label|
        { kind: "variable_declaration", args: {
          label: label, data_value: { kind: "coordinate", args: { x: 5, y: 5, z: 5 } },
        } }
      end
      record = Regimens::Create.run!(attrs, device: user.device, body: body)
      fragment = record.reload.fragment
      expect(fragment.serialize.deep_symbolize_keys.fetch(:body)).to eq(body)
      expect(fragment.primitives.map(&:value)).to match_array(["first", "second", 5])
      other = Regimens::Create.run!(attrs.merge(name: "Other"), device: user.device, body: body)
      Transport.current.connection.clear!

      put :update, params: { id: record.id }, body: attrs.merge(body: []).to_json, format: :json

      expect(response.status).to eq(200)
      expect(json.fetch(:body)).to eq([])
      expect(record.reload.fragment).to be_nil
      [Node, PrimitivePair, StandardPair, Primitive, ArgSet].each do |model|
        expect(model.where(fragment_id: fragment.id)).to be_empty
      end
      expect(Fragments::Show.run!(owner: other.reload).deep_symbolize_keys.fetch(:body)).to eq(body)
      calls = Transport.current.connection.calls.fetch(:publish)
      expect(calls.length).to eq(1)
      expect(JSON.parse(calls.first.first, symbolize_names: true).fetch(:body)).to eq(json)
    end

    it "updates an old regimen" do
      sign_in user

      existing = Regimens::Create.run!(device: user.device, name: "x", color: "red", regimen_items: [])
      payload = {
        "id" => existing.id,
        "name" => "something new",
        "color" => "blue",
        "regimen_items" => [
          {
            "time_offset" => 1555500000,
            "sequence_id" => sequence.id,
          },
          {
            "time_offset" => 864300000,
            "sequence_id" => sequence.id,
          },
          {
            "time_offset" => 950700000,
            "sequence_id" => sequence.id,
          },
        ],
      }
      Transport.current.connection.clear!
      put :update, body: payload.to_json, params: { id: existing.id }
      expect(response.status).to eq(200)
      calls = Transport.current.connection.calls.fetch(:publish)
      expect(calls.length).to eq(1)
      expect(JSON.parse(calls.first.first, symbolize_names: true).fetch(:body)).to eq(json)
      expect(json[:regimen_items].pluck(:time_offset)).to match_array(payload["regimen_items"].pluck("time_offset"))
      expect(existing.reload.regimen_items.count).to eq(payload["regimen_items"].length)
      expect(json[:name]).to eq("something new")
      expect(existing.name).to eq("something new")
    end

    it "clears all items without removing their sequences" do
      sign_in user
      attrs = { name: "Bed", color: "green" }
      item = { sequence_id: sequence.id, time_offset: 0 }
      regimen = Regimens::Create.run!(attrs.merge(device: user.device, regimen_items: [item]))
      put :update, body: attrs.merge(regimen_items: []).to_json, params: { id: regimen.id }
      expect(response.status).to eq(200)
      expect(json[:regimen_items]).to eq([])
      expect(regimen.regimen_items.reload).to be_empty
      expect(Sequence.exists?(sequence.id)).to be(true)
    end

    it "changes variable assignments in `body`" do
      sequence = FakeSequence.with_parameters
      user = FactoryBot.create(:user, device: sequence.device)
      sign_in user

      var_declr = [
        {
          kind: "parameter_application",
          args: {
            label: "parent",
            data_value: {
              kind: "coordinate",
              args: { x: 0, y: 0, z: 0 },
            },
          },
        },
      ]
      existing = Regimens::Create.run!(device: user.device,
                                       name: "x",
                                       color: "red",
                                       regimen_items: [],
                                       body: var_declr)
      payload = {
        id: existing.id,
        name: "something new",
        color: "blue",
        body: [
          {
            kind: "parameter_application",
            args: {
              label: "parent",
              data_value: {
                kind: "tool",
                args: {
                  tool_id: FactoryBot.create(:tool, device: sequence.device).id,
                },
              },
            },
          },
        ],
        regimen_items: [
          {
            time_offset: 950700000,
            sequence_id: sequence.id,
          },
        ],
      }
      old_timestamp = existing.created_at.as_json
      put :update,
          body: payload.to_json,
          format: :json,
          params: { id: existing.id }
      expect(response.status).to eq(200)
      path = [:body, 0, :args, :data_value, :kind]
      expect(json.dig(*path)).to eq(payload.dig(*path))
      expect(json.fetch(:updated_at)).to_not eq(old_timestamp)
    end

    it "catches bad regimen_items" do
      sign_in user
      existing = Regimens::Create.run!(device: user.device, name: "x", color: "red", regimen_items: [])
      payload = {
        "id" => existing.id,
        "name" => "something new",
        "color" => "blue",
        "regimen_items" => [{ "time_offset" => 950700000, "sequence_id" => 0 }],
      }
      put :update, body: payload.to_json, params: { id: existing.id }, format: :json
      expect(response.status).to eq(422)
      expect(json[:regimen_items]).to be
      expect(json[:regimen_items]).to eq(Regimens::Helpers::BAD_SEQUENCE_IDS)
    end

    it "rejects a foreign sequence without changing the regimen or its items" do
      existing = Regimens::Create.run!(device: user.device,
                                       name: "Original",
                                       color: "red",
                                       regimen_items: [{ time_offset: 0, sequence_id: sequence.id }])
      original_items = existing.regimen_items.pluck(:id, :time_offset, :sequence_id)
      other_sequence = FakeSequence.create
      payload = {
        name: "Changed",
        color: "blue",
        regimen_items: [
          { time_offset: 0, sequence_id: sequence.id },
          { time_offset: 100, sequence_id: other_sequence.id },
        ],
      }
      sign_in user
      put :update, body: payload.to_json, params: { id: existing.id }, format: :json

      expect(response.status).to eq(422)
      expect(json[:regimen_items]).to eq(Regimens::Helpers::BAD_SEQUENCE_IDS)
      expect(existing.reload.name).to eq("Original")
      expect(existing.color).to eq("red")
      expect(existing.regimen_items.pluck(:id, :time_offset, :sequence_id)).to eq(original_items)
    end

    it "limits the number of regimen items" do
      sign_in user
      color = %w(blue green yellow orange purple pink gray red).sample

      name = (1..3).map { Faker::Games::Pokemon.name }.join(" ")
      existing = Regimens::Create.run!(device: user.device, name: "x", color: "red", regimen_items: [])
      payload = {
        name: name,
        color: color,
        regimen_items: [
          { time_offset: 123, sequence_id: sequence.id },
          { time_offset: 456, sequence_id: sequence.id },
        ],
      }

      const_reassign(Regimens::Helpers, :ITEM_LIMIT, 1) do
        put :update, body: payload.to_json, params: { id: existing.id }, format: :json
      end

      expect(response.status).to eq(422)
      expect(json).to eq(regimen_items: "Regimens can't have more than 500 items")
    end
  end
end
