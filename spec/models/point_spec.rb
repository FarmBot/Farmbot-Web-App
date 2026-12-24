require "spec_helper"

describe Point do
  it "purges expired points and syncs each deletion to the owning device" do
    kept = FactoryBot.create(:generic_pointer)
    recent = FactoryBot.create(:generic_pointer, discarded_at: 1.month.ago)
    expired = FactoryBot.create_list(:generic_pointer, 2, discarded_at: 3.months.ago)
    allow(AutoSyncJob).to receive(:perform_later).and_call_original

    Point.purge_expired

    expect(Point.where(id: expired.map(&:id))).to be_empty
    expect(Point.where(id: [kept.id, recent.id]).count).to eq(2)
    expired.each do |point|
      expect(AutoSyncJob).to have_received(:perform_later)
        .with(anything, anything, "sync.Point.#{point.id}", anything).once do |payload, device_id, *|
          expect(device_id).to eq(point.device_id)
          expect(JSON.parse(payload).fetch("body")).to be_nil
        end
    end
    [kept, recent].each do |point|
      expect(AutoSyncJob).not_to have_received(:perform_later)
        .with(anything, anything, "sync.Point.#{point.id}", anything)
    end
  end
end
