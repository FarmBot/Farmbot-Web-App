class ImageSerializer < ApplicationSerializer
  attributes :device_id, :attachment_processed_at, :attachment_url, :meta

  def self.collection(images)
    # URL generation only needs the blob, not one Attachment per image.
    blobs = ActiveStorage::Blob.joins(:attachments)
      .where(active_storage_attachments: { record: images, name: "attachment" })
      .select("active_storage_blobs.*, active_storage_attachments.record_id AS image_id")
      .index_by(&:image_id)
    images.map { |image| new(image, blob: blobs[image.id]).attributes }
  end

  def attachment_url
    return object.attachment_url unless instance_options.key?(:blob)

    object.attachment_url(file: instance_options[:blob])
  end
end
