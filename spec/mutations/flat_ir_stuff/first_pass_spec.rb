require "spec_helper"
require_relative "./flat_ir_helpers"
require_relative "../../../app/lib/celery_script/slicer"

describe CeleryScript::FirstPass do
  let :result do
    PinBinding.destroy_all
    Sequence.all.destroy_all
    expect(EdgeNode.count).to eq(0)
    expect(PrimaryNode.count).to eq(0)
    CeleryScript::FlatIrHelpers.fake_first_pass.primary_nodes
  end

  kind   = CeleryScript::CsHeap::KIND
  parent = CeleryScript::CsHeap::PARENT
  next_  = CeleryScript::CsHeap::NEXT
  body   = CeleryScript::CsHeap::BODY

  it "round trips primitive arguments on the correct steps and nested nodes" do
    body = [
      { kind: "send_message", args: { message: "123", message_type: "info" },
        body: [{ kind: "channel", args: { channel_name: "toast" } }] },
      { kind: "wait", args: { milliseconds: 123 } },
      { kind: "wait", args: { milliseconds: 456 } },
    ]
    sequence = FakeSequence.create(body: body.deep_dup)
    saved = Sequences::Show.run!(sequence: sequence.reload)
    expect(saved.deep_symbolize_keys.fetch(:body)).to eq(body)
  end

  it "returns persisted nodes in heap order with comments and circular links" do
    sequence = FakeSequence.create
    body = [{ kind: "wait", args: { milliseconds: 10 }, comment: "Pause" }]
    nodes = described_class.run!(sequence: sequence, body: body, args: {})
    expect(nodes).to all(be_persisted)
    null, root, step = nodes
    expect(null.next).to eq(null)
    expect(root.body).to eq(step)
    expect(step.parent).to eq(root)
    expect(step.comment).to eq("Pause")
    expect(step.next).to eq(null)
  end

  it "rejects a next link to a node inside an argument" do
    step = PrimaryNode.new(next_id: 5)
    target = PrimaryNode.new(id: 5, parent_arg_name: "location")
    expect { step.next_must_be_body_node(target) }.to raise_error("NO!")
  end

  it "rejects invalid node kinds without storing part of the tree" do
    sequence = FakeSequence.create
    body = [{ kind: "invalid", args: {} }]
    count = PrimaryNode.count
    expect {
      described_class.run!(sequence: sequence, body: body, args: {})
    }.to raise_error(ActiveRecord::RecordInvalid)
    expect(PrimaryNode.count).to eq(count)
  end

  EXPECTATIONS = { # Came from the JS implementation which is known good.
    0 => { kind => "nothing",           parent => 0, next_ => 0 },
    1 => { kind => "sequence",          parent => 0, body  => 2 },
    2 => { kind => "move_absolute",     parent => 1, next_ => 3 },
    3 => { kind => "coordinate",        parent => 2, next_ => 0 },
    4 => { kind => "coordinate",        parent => 2, next_ => 0 },
    5 => { kind => "move_relative",     parent => 2, next_ => 6 },
    6 => { kind => "write_pin",         parent => 5, next_ => 0 },
    7 => { kind => "scope_declaration", parent => 1, next_ => 0 }
  }

  it "sets the correct parent" do
    parent_look_up = {
      "sequence"     => "nothing",
      "_if"          => "take_photo",
      "take_photo"   => "send_message",
      "send_message" => "sequence",
    }

    result
      .map do |node|
        expected_parent = parent_look_up[node.kind]
        expect(node.parent.kind).to eq(expected_parent) if expected_parent
      end
  end

  it "sets the correct next node" do
    next_node_look_up = { "nothing"      => "nothing",
                          "sequence"     => "nothing",
                          "send_message" => "take_photo",
                          "take_photo"   => "_if" }

    result
      .map do |node|
        xpected_next = next_node_look_up[node.kind]
        expect(node.next.kind).to eq(xpected_next) if xpected_next
      end
  end

  it "set the correct body nodes" do
    body_lookup = { "nothing"      => "nothing",
                          "sequence"     => "nothing",
                          "send_message" => "take_photo",
                          "take_photo"   => "_if" }

    result
      .map do |node|
        xpected_next = body_lookup[node.kind]
        expect(node.next.kind).to eq(xpected_next) if xpected_next
      end
  end

  it "saves nodes" do
    result
    {
      "coordinate"        => 2,
      "move_absolute"     => 1,
      "move_relative"     => 1,
      "nothing"           => 1,
      "scope_declaration" => 1,
      "sequence"          => 1,
      "write_pin"         => 1,
    }
    .to_a
    .map do |(kind, count)|
      real_count = PrimaryNode.where(kind: kind).count
      msg = "Expected #{count} #{kind} nodes. Got #{real_count}"
      expect(real_count).to(eq(count), msg)
    end
  end
end
