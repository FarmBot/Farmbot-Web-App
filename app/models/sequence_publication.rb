# Support class for Fragment. Please see fragment.rb for documentation.
class SequencePublication < ApplicationRecord
  has_many :sequence_versions, dependent: :destroy

  has_many :available_versions, -> { where(withdrawn_at: nil).select(:id, :sequence_publication_id) },
           class_name: "SequenceVersion"

  def broadcast?
    false
  end
end
