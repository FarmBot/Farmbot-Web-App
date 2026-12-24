class ImageSerializer < ApplicationSerializer
  attributes :device_id, :attachment_processed_at, :attachment_url, :meta, :attachment_info

  def self.collection(images)
    # URL generation only needs the blob, not one Attachment per image.
    blobs = ActiveStorage::Blob.joins(:attachments)
      .where(active_storage_attachments: { record: images, name: "attachment" })
      .select("active_storage_blobs.*, active_storage_attachments.record_id AS image_id")
      .index_by(&:image_id)
    images.map { |image| new(image, blob: blobs[image.id]).attributes }
  end

  def attachment_url
    object.attachment_url(file: blob)
  end

  def attachment_info
    file = blob
    return unless file

    file.metadata.slice("width", "height").merge(content_type: file.content_type)
  end

  private

  def blob
    instance_options.fetch(:blob) { object.attachment.blob }
  end
end
