require "spec_helper"

describe ImagePurgeJob do
  def blob
    ActiveStorage::Blob.create_and_upload!(
      io: StringIO.new("garden"), filename: "garden.txt")
  end

  it "retries the image and its variants when storage fails after the blob row is removed" do
    file = ActiveStorage::Blob.create_and_upload!(
      io: StringIO.new("photo"), filename: "photo.jpg", content_type: "image/jpeg", identify: false)
    variant = "variants/#{file.key}/thumb"
    file.service.upload(variant, StringIO.new("thumbnail"))
    attempts = 0
    allow(file.service).to receive(:delete).and_wrap_original do |delete, key|
      attempts += 1
      raise IOError, "storage offline" if attempts == 1

      delete.call(key)
    end
    described_class.perform_now([file.id])
    expect(attempts).to eq(2)
    expect(ActiveStorage::Blob.exists?(file.id)).to be(false)
    expect(file.service.exist?(file.key)).to be(false)
    expect(file.service.exist?(variant)).to be(false)
  end

  it "leaves a registered file alone during storage retries" do
    file = blob
    RetryImageDeleteJob.perform_now(file.key, file.service_name, file.content_type)
    expect(file.download).to eq("garden")
  end

  it "finishes independent purges and skips removed blobs on retry" do
    pending, other = blob, blob
    ids = [pending.id, other.id]
    attempts = []
    allow(ActiveStorage::PurgeJob).to receive(:perform_now).and_wrap_original do |purge, file|
      attempts << file.id
      raise IOError, "storage offline" if file == pending && attempts.count(file.id) == 1

      purge.call(file)
    end

    expect { described_class.perform_now(ids) }.to raise_error(IOError, "storage offline")
    expect(ActiveStorage::Blob.where(id: ids).ids).to eq([pending.id])
    described_class.perform_now(ids)
    expect(attempts).to match_array([pending.id, pending.id, other.id])
    expect(ActiveStorage::Blob.where(id: ids)).to be_empty
  end

  it "queues each detached file once in bounded groups" do
    device = FactoryBot.create(:device)
    files = [blob, blob, blob]
    (files + [files.first]).each { |file| device.images.create!.attachment.attach(file) }
    stub_const("ImagePurgeJob::BATCH_SIZE", 2)
    groups = []
    allow(described_class).to receive(:perform_later) { |ids| groups << ids }

    device.with_resource_cleanup {}
    expect(groups.map(&:length)).to eq([2, 1])
    expect(groups.flatten).to match_array(files.map(&:id))
  end
end
