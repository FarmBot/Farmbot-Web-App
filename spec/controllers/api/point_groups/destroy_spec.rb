require "spec_helper"

describe Api::PointGroupsController do
  include Devise::Test::ControllerHelpers
  let(:user) { FactoryBot.create(:user) }
  let(:device) { user.device }

  it "deletes only the selected group and its memberships" do
    sign_in user
    ids = FactoryBot.create_list(:plant, 2, device: device).map(&:id)
    pg = PointGroups::Create.run!(device: device, name: "Bed", point_ids: ids)
    other = PointGroups::Create.run!(device: device, name: "Crop", point_ids: ids)
    delete :destroy, params: { id: pg.id }
    expect(response.body).to eq("")
    expect(response.status).to eq(200)
    expect(PointGroup.exists?(pg.id)).to be(false)
    expect(pg.point_group_items.reload).to be_empty
    expect(other.point_group_items.pluck(:point_id)).to match_array(ids)
    expect(Point.where(id: ids).count).to eq(2)
  end
end
