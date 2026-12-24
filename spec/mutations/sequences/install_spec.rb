require "spec_helper"

describe Sequences::Install do
  let(:user) { FactoryBot.create(:user) }
  let(:device) { user.device }
  let(:other_device) { FactoryBot.create(:user).device }
  let(:sequence) { FakeSequence.with_parameters(device: device, body: body) }

  it "installs a specific sequence version" do
    pub_seq = FakeSequence.with_parameters(device: other_device, color: "red", name: "---")
    sv = Sequences::Publish
      .run!(device: other_device, sequence: pub_seq, copyright: "FarmBot, Inc.")
      .sequence_versions
      .first
    priv_seq = Sequences::Install.run!(device: device, sequence_version: sv)
    expect(priv_seq[:name]).to eq(pub_seq.name)
    expect(priv_seq[:color]).to eq(pub_seq.color)
    expect(priv_seq[:forked]).to eq(false)
    expect(priv_seq[:sequence_version_id]).to eq(sv.id)
  end

  it "does not allow installation of unpublished sequeces" do
    pub_seq = FakeSequence.with_parameters(device: other_device, color: "red", name: "---")
    Sequences::Publish.run!(device: other_device,
                            sequence: pub_seq,
                            copyright: "FarmBot, Inc. 2021")
    publication = Sequences::Unpublish.run!(device: other_device, sequence: pub_seq)
    sv = publication.sequence_versions.sample
    Sequences::Publish.run!(device: other_device,
                            sequence: pub_seq,
                            copyright: "FarmBot, Inc. 2021")
    expect(publication.reload.published).to be(true)
    priv_seq = Sequences::Install.run(device: device, sequence_version: sv)
    msg = "Can't install unpublished sequences"
    expect(priv_seq.errors["sequence_version"].message).to eq(msg)
  end

  it "keeps installed versions usable after withdrawal" do
    body = [{ kind: "wait", args: { milliseconds: 1000 } }]
    pub_seq = FakeSequence.with_parameters(device: other_device, body: body)
    publication = Sequences::Publish.run!(
      device: other_device,
      sequence: pub_seq,
      copyright: "FarmBot, Inc.")
    installed_version = publication.sequence_versions.last
    Sequences::Install.run!(device: device, sequence_version: installed_version)

    Sequences::Unpublish.run!(device: other_device, sequence: pub_seq)
    Sequences::Update.run!(sequence: pub_seq, device: other_device,
                           name: pub_seq.name, args: Sequence::DEFAULT_ARGS,
                           body: [{ kind: "wait", args: { milliseconds: 500 } }])
    republished = Sequences::Publish.run!(
      device: other_device,
      sequence: pub_seq,
      copyright: "FarmBot, Inc.")
    available_version = republished.sequence_versions.last
    rendered = Sequences::Show.each(device.sequences).to_a.sole

    expect(rendered[:body].map(&:deep_symbolize_keys)).to eq(body)
    expect(rendered[:sequence_version_id]).to eq(installed_version.id)
    expect(rendered[:sequence_versions]).to eq([available_version.id])
  end

  it "lists the local steps and upstream versions for a fork" do
    source = FakeSequence.create(device: other_device)
    publication = Sequences::Publish.run!(device: other_device,
                                          sequence: source, copyright: "FarmBot, Inc.")
    version = publication.sequence_versions.sole
    installed = Sequences::Install.run!(device: device, sequence_version: version)
    body = [{ kind: "wait", args: { milliseconds: 20 } }]
    Sequences::Update.run!(sequence: device.sequences.find(installed[:id]),
                           device: device, name: "Fork", forked: true,
                           args: Sequence::DEFAULT_ARGS, body: body)

    rendered = Sequences::Show.each(device.sequences).to_a.sole

    expect(rendered[:forked]).to be(true)
    expect(rendered[:body].map(&:deep_symbolize_keys)).to eq(body)
    expect(rendered[:sequence_versions]).to eq([version.id])
  end
end
