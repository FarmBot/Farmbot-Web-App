require 'spec_helper'

describe Regimens::Update do
  let(:sequence) { FakeSequence.create() }
  let(:device) { sequence.device }

  it "reports an item validation failure and restores the original regimen items" do
    existing = Regimens::Create.run!(device: device,
                                     name: "Original",
                                     color: "purple",
                                     regimen_items: [{ time_offset: 0, sequence_id: sequence.id }])
    original_items = existing.regimen_items.pluck(:id, :time_offset, :sequence_id)
    replacement = FakeSequence.create(device: device)
    command = Regimens::Update.new(
      device: device,
      regimen: existing,
      name: "Changed",
      color: "red",
      regimen_items: [{ time_offset: 100, sequence_id: replacement.id }],
    )

    # Simulate the referenced sequence disappearing after ownership validation.
    expect(command.has_errors?).to be(false)
    replacement.destroy!
    result = command.run

    expect(result.success?).to be(false)
    error = result.errors.message[:regimen_items]
    expect(error).to include(Regimens::Update::BAD_RECORD)
    expect(error).to include(replacement.id.to_s)
    expect(existing.reload.name).to eq("Original")
    expect(existing.color).to eq("purple")
    expect(existing.regimen_items.pluck(:id, :time_offset, :sequence_id)).to eq(original_items)
    expect(Regimen.auto_sync_paused).to be_falsey
  end

  it 'updates an existing regimen' do
    existing_reg = Regimens::Create.run!({
      device: device,
      name: "TESTME",
      color: "purple",
      regimen_items: []
    })

    new_reg_params = {
        device: device,
        regimen: existing_reg,
        name: "NEW NAME",
        color: "red",
        regimen_items: [
            {
                time_offset: 518700000,
                sequence_id: sequence.id
            },
            {
                time_offset: 864300000,
                sequence_id: sequence.id
            }
       ]}
    result = Regimens::Update.run!(new_reg_params).reload
    expect(result.name).to eq(new_reg_params[:name])
    expect(result.color).to eq(new_reg_params[:color])
    expect(result.regimen_items.count).to eq(new_reg_params[:regimen_items].count)
  end
end
