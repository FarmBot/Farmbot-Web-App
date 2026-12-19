require "spec_helper"

describe Point do
  it "purges expired points and syncs each deletion to the owning device" do
    kept = FactoryBot.create(:generic_pointer)
    recent = FactoryBot.create(:generic_pointer, discarded_at: 1.month.ago)
    expired = FactoryBot.create_list(:generic_pointer, 2, discarded_at: 3.months.ago)
    expired.each do |point|
      expect(AutoSyncJob).to receive(:perform_later)
        .with(anything, point.device_id, "sync.Point.#{point.id}", anything)
    end

    Point.purge_expired
    expect(Point.where(id: expired.map(&:id))).to be_empty
    expect(Point.where(id: [kept.id, recent.id]).count).to eq(2)
  end
end
