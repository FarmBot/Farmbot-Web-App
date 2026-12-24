require 'spec_helper'

describe FarmEvents::CleanExpired do
  let(:device)     { FactoryBot.create(:device, timezone: "America/Chicago") }
  let(:seq)        { FakeSequence.create(device: device) }
  let(:regimen)    do
    Regimens::Create.run!(device: device,
                          name:  "Test case 1",
                          color: "red",
                          regimen_items: [
                            { time_offset: 12, sequence_id: seq.id }
                          ])
  end
  let!(:farm_event) do
    FactoryBot.create(:farm_event,
                      start_time: 4.years.ago,
                      executable: regimen,
                      device:     device)
  end

  it "deletes expired farm events" do
    old_count = device.farm_events.count
    FarmEvents::CleanExpired.run!(device: device)
    expect(device.farm_events.count).to be < old_count
  end

  it "uses each regimen's last offset from local midnight and keeps future starts" do
    start = 2.days.ago
    regimen.regimen_items.create!(sequence: seq, time_offset: 4.days.in_milliseconds)
    active = FactoryBot.create(:farm_event, device: device, executable: regimen, start_time: start)
    empty = device.regimens.create!(name: "Empty", color: "red")
    FactoryBot.create(:farm_event, device: device, executable: empty, start_time: start)
    future = FactoryBot.create(:farm_event, device: device, executable: empty, start_time: 1.hour.from_now)

    FarmEvents::CleanExpired.run!(device: device)
    expect(device.farm_events.reload).to match_array([active, future])
  end
end
