require "spec_helper"

describe AutoSyncBatchJob do
  let(:now) { Time.now.utc.to_i }

  it "queues bounded groups in order, including nested changes" do
    stub_const("AutoSyncBatchJob::BATCH_SIZE", 2)
    groups = []
    allow(described_class).to receive(:perform_later) { |messages| groups << messages }
    result = described_class.transaction do
      described_class.push("a", 1, "sync.Point.1", now)
      described_class.transaction { described_class.push("b", 2, "sync.Point.2", now) }
      described_class.push("c", 1, "sync.Point.3", now)
      :done
    end
    expect(result).to eq(:done)
    expect(groups).to eq([
      [["a", 1, "sync.Point.1", now], ["b", 2, "sync.Point.2", now]],
      [["c", 1, "sync.Point.3", now]],
    ])
  end

  it "discards pending changes on rollback and restores independent delivery" do
    stub_const("AutoSyncBatchJob::BATCH_SIZE", 1)
    allow(Transport.current).to receive(:amqp_send)
    described_class.transaction do
      described_class.push("a", 1, "sync.Point.1", now)
      raise ActiveRecord::Rollback
    end
    described_class.push("b", 2, "sync.Point.2", now)
    expect(Transport.current).to have_received(:amqp_send).once
    expect(Transport.current).to have_received(:amqp_send).once.with("b", 2, "sync.Point.2")
  end

  it "commits the queue entries in the same transaction as the changes" do
    original = described_class.queue_adapter
    described_class.queue_adapter = :delayed_job
    stub_const("AutoSyncBatchJob::BATCH_SIZE", 1)
    before = Delayed::Job.count
    ApplicationRecord.transaction(requires_new: true) do
      described_class.transaction do
        described_class.push("a", 1, "sync.Point.1", now)
        described_class.push("b", 1, "sync.Point.2", now)
      end
      expect(Delayed::Job.count).to eq(before + 2)
      raise ActiveRecord::Rollback
    end
    expect(Delayed::Job.count).to eq(before)
  ensure
    described_class.queue_adapter = original
  end

  it "delivers individual and batched payloads to their device channels" do
    Transport.current.connection.clear!
    AutoSyncJob.perform_now("one", 1, "sync.Point.10", now)
    described_class.perform_now([["two", 2, "sync.Point.20", now]])
    expect(Transport.current.connection.calls.fetch(:publish)).to eq([
      ["one", { routing_key: "bot.device_1.sync.Point.10" }],
      ["two", { routing_key: "bot.device_2.sync.Point.20" }],
    ])
  end

  it "retries a failed message independently and delivers the rest" do
    allow(Transport.current).to receive(:amqp_send)
    allow(Transport.current).to receive(:amqp_send).with("b", 2, "sync.Point.2").and_raise(IOError)
    allow(AutoSyncJob).to receive(:perform_later)
    described_class.perform_now([
      ["a", 1, "sync.Point.1", now],
      ["b", 2, "sync.Point.2", now],
      ["c", 1, "sync.Point.3", now],
    ])
    expect(AutoSyncJob).to have_received(:perform_later).once.with("b", 2, "sync.Point.2", now)
    expect(Transport.current).to have_received(:amqp_send).once.with("a", 1, "sync.Point.1")
    expect(Transport.current).to have_received(:amqp_send).once.with("c", 1, "sync.Point.3")
  end
end
