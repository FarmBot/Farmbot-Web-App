require "spec_helper"

describe Primitive do
  it "keeps fragment values off the device sync channel" do
    owner = FactoryBot.create(:farm_event)
    device = owner.device
    fragment = Fragment.create!(device: device, owner: owner)
    Transport.current.connection.clear!
    device.auto_sync_transaction { fragment.primitives.create!(value: 100) }
    expect(Transport.current.connection.calls[:publish]).to be_nil
  end

  it 'only allows primitive `value`s' do
    expect(Primitive.new(value: {}).valid?).to eq(false)
  end

  it 'has a max length' do
    lengthy = ("*" * Primitive::LENGTH_LIMIT) + "..."
    expect(Primitive.new(value: lengthy).valid?).to eq(false)
  end
end
