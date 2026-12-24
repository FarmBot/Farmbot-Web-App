require "spec_helper"

describe FlatCollection do
  it "applies the serializer's conditions, blocks and attribute methods" do
    serializer = Class.new(ActiveModel::Serializer) do
      attributes :id, :name
      attribute :x, if: -> { object.x.positive? }
      attribute(:y) { object.y.round }

      def name
        object.name.upcase
      end
    end
    rows = described_class.new(serializer)
    mint = FactoryBot.create(:plant, name: "Mint", x: 0, y: 3.7)
    thyme = FactoryBot.create(:plant, name: "Thyme", x: 9, y: 2.9)
    result = rows.serialize(Plant.where(id: [mint.id, thyme.id]).order(:id))

    expect(result).to eq([
      { id: mint.id, name: "MINT", y: 4 },
      { id: thyme.id, name: "THYME", x: 9, y: 3 },
    ])
  end
end
