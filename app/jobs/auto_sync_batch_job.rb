# Keep individual sync messages on the wire, but share a queue entry for
# changes made together in one database transaction.
class AutoSyncBatchJob < ApplicationJob
  BATCH_SIZE = 100

  def self.transaction
    previous = RequestStore.store[:sync_batch]
    return yield if previous

    messages = RequestStore.store[:sync_batch] = []
    ApplicationRecord.transaction do
      result = yield
      messages.each_slice(BATCH_SIZE) { |batch| perform_later(batch) }
      result
    end
  ensure
    RequestStore.store[:sync_batch] = previous
  end

  def self.push(*message)
    messages = RequestStore.store[:sync_batch]
    return AutoSyncJob.perform_later(*message) unless messages

    messages << message
  end

  def perform(messages)
    messages.each do |message|
      AutoSyncJob.perform_now(*message)
    rescue StandardError
      # Retry only the failed message, without replaying successful changes.
      AutoSyncJob.perform_later(*message)
    end
  end
end
