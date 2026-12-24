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

  it "rolls back the model change when the queue refuses a batch" do
    device = FactoryBot.create(:device)
    allow(described_class.queue_adapter).to receive(:enqueue)
      .and_raise(ActiveJob::EnqueueError, "queue unavailable")
    expect do
      described_class.transaction { FactoryBot.create(:plant, device: device) }
    end.to raise_error(ActiveJob::EnqueueError, "queue unavailable")
    expect(device.plants).to be_empty
  end

  it "delivers only changes less than two minutes old across both sync paths" do
    session = Transport.current.connection
    session.clear!
    allow(Time).to receive(:now).and_return(Time.utc(2026, 1, 1))
    AutoSyncJob.perform_now("expired", 1, "sync.Point.1", now - 120)
    described_class.perform_now([
      ["stale", 1, "sync.Point.2", now - 3600],
      ["fresh", 1, "sync.Point.3", now - 119],
    ])
    expect(session.calls.fetch(:publish)).to eq([
      ["fresh", { routing_key: "bot.device_1.sync.Point.3" }],
    ])
  end

  it "fails the batch when an undelivered change cannot be queued for retry" do
    allow(Transport.current).to receive(:amqp_send).and_raise(IOError)
    allow(AutoSyncJob).to receive(:perform_later).and_return(false)

    expect do
      described_class.perform_now([["plant", 1, "sync.Point.1", now]])
    end.to raise_error(ActiveJob::EnqueueError, /AutoSyncJob/)
  end

  it "retries a failed message independently and delivers the rest" do
    allow(Transport.current).to receive(:amqp_send)
    allow(Transport.current).to receive(:amqp_send).with("b", 2, "sync.Point.2").and_raise(IOError)
    allow(AutoSyncJob).to receive(:perform_later).and_return(true)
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
