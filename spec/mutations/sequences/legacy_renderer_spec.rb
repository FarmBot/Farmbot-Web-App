require "spec_helper"

describe Sequences::LegacyRenderer do
  it "keeps the order and comments of steps with equal values and nested arguments" do
    body = ["First", "Second"].map do |comment|
      { kind: "wait", args: { milliseconds: 100 }, comment: comment }
    end
    sequence = FakeSequence.with_parameters(body: body)
    tree = described_class.new(sequence).run.deep_symbolize_keys

    expect(tree[:body]).to eq(body)
    expect(tree.dig(:args, :locals, :body, 0, :args, :default_value)).to eq(
      kind: "coordinate", args: { x: 4, y: 4, z: 4 })
  end

  it "includes the body of an empty sequence" do
    expect(described_class.new(FakeSequence.create).run.fetch(:body)).to eq([])
  end
end
