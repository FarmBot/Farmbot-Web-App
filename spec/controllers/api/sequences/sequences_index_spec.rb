require 'spec_helper'

describe Api::SequencesController do

  include Devise::Test::ControllerHelpers

  describe '#index' do
    before :each do
      request.headers["accept"] = 'application/json'
    end

    let(:user) { FactoryBot.create(:user) }

    it "streams each sequence's own steps for the signed-in device" do
      sign_in user
      FakeSequence.create
      steps = [100, 200].map do |ms|
        [{ kind: "wait", args: { milliseconds: ms } }]
      end
      sequences = steps.map { |body| FakeSequence.create(device: user.device, body: body) }

      get :index
      expect(json.pluck(:id)).to eq(sequences.map(&:id))
      expect(json.pluck(:body)).to eq(steps)
    end

    it 'lists all sequences for a user' do
      PinBinding.destroy_all
      Sequence.destroy_all
      sign_in user
      sequences = 0
                  .upto(1)
                  .map { FakeSequence.create(device: user.device).id }
                  .sort
      process :index, method: :get
      expect(response.status).to eq(200)
      expect(json.length).to eq(2)
      expect(json.map{ |s| s[:id] }.sort).to eq(sequences)
    end
  end
end
