# Bound the number of storage calls each cleanup job can make.
class ImagePurgeJob < ApplicationJob
  BATCH_SIZE = 10
  queue_as { ActiveStorage.queues[:purge] }

  # Inline jobs delete files immediately, so defer them until rollback is impossible.
  def self.enqueue_after_transaction_commit
    queue_adapter.is_a?(ActiveJob::QueueAdapters::InlineAdapter)
  end

  def perform(files)
    # Jobs already in the queue may contain a plain array of IDs.
    files = JSON.parse(files) if files.is_a?(String)
    ids = files.map { |id,| id }
    blobs = ActiveStorage::Blob.where(id: ids).index_by(&:id)
    failure = nil
    files.each do |id, key, service, content_type|
      blob = blobs[id]
      if blob
        ActiveStorage::PurgeJob.perform_now(blob)
      elsif key
        RetryImageDeleteJob.perform_now(key, service, content_type)
      end
    rescue StandardError => error
      if blob&.destroyed?
        # Active Storage removes the row before contacting the file service.
        RetryImageDeleteJob.perform_later!(blob.key, blob.service_name, blob.content_type)
      else
        # Finish the other purges before retrying the batch.
        failure ||= error
      end
    end
    raise failure if failure
  end
end
