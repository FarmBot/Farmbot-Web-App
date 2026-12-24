require 'spec_helper'

describe Api::SequencesController do
  before :each do
    request.headers["accept"] = 'application/json'
  end

  include Devise::Test::ControllerHelpers

  describe '#show' do

    let(:user) { FactoryBot.create(:user) }

    it 'shows sequence' do
      sign_in user
      steps = [{ kind: "wait", args: { milliseconds: 450 } }]
      id = FakeSequence.create(device: user.device, body: steps).id
      get :show, params: { id: id }
      expect(response.status).to eq(200)
      expect(json[:id]).to eq(id)
      expect(json[:body]).to eq(steps)
      expect(json.fetch(:sequence_version_id)).to be_nil
    end

    it "only shows sequences on the current device" do
      sign_in user
      get :show, params: { id: FakeSequence.create.id }
      expect(response.status).to eq(404)
    end
  end
end
