require "spec_helper"

describe Api::PointGroupsController do
  include Devise::Test::ControllerHelpers
  let(:user) { FactoryBot.create(:user) }
  let(:device) { user.device }

  [{}, { page: 1, per: 10 }].each do |pagination|
    it "lists legacy criteria without duplicate JSON keys with params #{pagination}" do
      sign_in user
      group = PointGroups::Create.run!(device: device,
                                       name: "Legacy group",
                                       point_ids: [])
      criteria = {
        day: { op: ">", days_ago: 10 },
        string_eq: { pointer_type: ["GenericPointer"] },
        number_eq: {},
        number_lt: {},
        number_gt: {},
      }
      legacy_criteria = PointGroup::DEFAULT_CRITERIA.merge(criteria.deep_stringify_keys)
      group.update_column(:criteria, legacy_criteria)

      get :index, params: pagination

      expect(response.status).to eq(200)
      expect(json.fetch(0).fetch(:criteria)).to eq(criteria)
      expect(group.reload.criteria).to eq(legacy_criteria)
    end
  end

  it "keeps shared members and empty groups distinct on each page" do
    sign_in user
    first, second = FactoryBot.create_list(:plant, 2, device: device)
    groups = [[first.id], [first.id, second.id], []].map.with_index do |ids, i|
      PointGroups::Create.run!(device: device, name: "Bed #{i}", point_ids: ids)
    end
    FactoryBot.create(:device).point_groups.create!(name: "Other")

    get :index
    expected = {
      groups[0].id => [first.id],
      groups[1].id => [first.id, second.id],
      groups[2].id => [],
    }
    expect(json.to_h { |group| [group[:id], group[:point_ids].sort] }).to eq(expected)

    pages = [1, 2].map do |page|
      get :index, params: { page: page, per: 2 }
      json
    end
    expect(pages.map(&:size)).to eq([2, 1])
    expect(pages.flatten.to_h { |group| [group[:id], group[:point_ids].sort] }).to eq(expected)
  end

  it "lists all point groups" do
    sign_in user
    4.times do |n|
      point_ids = [:tool_slot, :generic_pointer, :plant].sample(rand(0..3))
        .map { |x| FactoryBot.create(x, device: device).id }
      PointGroups::Create.run!(device: device,
                               name: "PG test #{n}",
                               point_ids: point_ids)
    end
    get :index
    expect(json.length).to eq(4)
  end
end
