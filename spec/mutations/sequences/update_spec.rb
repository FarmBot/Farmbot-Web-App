describe Sequences::Update do
  it "does not allow you to modify other peoples sequences" do
    theirs      = FakeSequence.create()
    you         = FactoryBot.create(:device)
    K           = Sequences::Update
    evil_params = {sequence: theirs, device: you, name: "impossible", body: []}
    expect { K.run!(evil_params) }.to raise_error(Errors::Forbidden)
  end

  it "rolls back the complete sequence if an argument cannot be stored" do
    sequence = FakeSequence.with_parameters(body: [{ kind: "wait", args: { milliseconds: 12 } }])
    original = Sequences::Show.run!(sequence: sequence)
    Transport.current.connection.clear!
    allow(EdgeNode).to receive(:insert_all!).and_raise(ActiveRecord::StatementInvalid)
    expect do
      Sequences::Update.run!(sequence: sequence,
                             device: sequence.device,
                             name: "New name",
                             args: Sequence::DEFAULT_ARGS,
                             body: [{ kind: "wait", args: { milliseconds: 50 } }])
    end.to raise_error(ActiveRecord::StatementInvalid)
    expect(Sequences::Show.run!(sequence: sequence.reload)).to eq(original)
    expect(Sequence.auto_sync_paused).to be_falsey
    expect(Transport.current.connection.calls.fetch(:publish, [])).to be_empty
  end

  it "updates sequence folder_id" do
    device = FactoryBot.create(:device)
    folder = Folder.create!(name: "My Folder",
                            color: "green",
                            device: device)
    sequence = FakeSequence.create(device: device)
    result = Sequences::Update.run!(sequence: sequence,
                                    name: "My Sequence",
                                    device: device,
                                    folder_id: folder.id,
                                    body: [])
    expect(sequence.folder_id).to equal(folder.id)
  end
end
