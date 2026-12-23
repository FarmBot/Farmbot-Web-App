class RetryImageDeleteJob < ApplicationJob
  queue_as { ActiveStorage.queues[:purge] }

  def perform(key, service_name, content_type)
    return if ActiveStorage::Blob.exists?(key: key)

    # Use Active Storage's file and variant cleanup without recreating the row.
    ActiveStorage::Blob.new(key: key, service_name: service_name, content_type: content_type).delete
  end
end
