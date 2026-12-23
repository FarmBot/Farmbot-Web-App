# Bound the number of storage calls each cleanup job can make.
class ImagePurgeJob < ApplicationJob
  BATCH_SIZE = 10
  queue_as { ActiveStorage.queues[:purge] }

  def perform(blob_ids)
    failure = nil
    ActiveStorage::Blob.where(id: blob_ids).find_each do |blob|
      ActiveStorage::PurgeJob.perform_now(blob)
    rescue StandardError => error
      if blob.destroyed?
        # Active Storage removes the row before contacting the file service.
        RetryImageDeleteJob.perform_later(blob.key, blob.service_name, blob.content_type)
      else
        # Finish the other purges. A retry skips blobs already removed.
        failure ||= error
      end
    end
    raise failure if failure
  end
end
