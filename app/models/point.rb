class Point < ApplicationRecord
  include Discard::Model

  RETENTION = 2.months

  MAX_AXIS_SIZE = 50_000 # No one has an
                         # axis value > 21k right now - RC
  # Using real constants instead of strings results
  # in circular dep. errors.
  POINTER_KINDS = %w[GenericPointer Plant ToolSlot Weed]
  self.inheritance_column = "pointer_type"

  belongs_to :device
  validates :device, presence: true
  has_many :point_group_items, dependent: :destroy

  after_discard :maybe_broadcast

  def self.purge_expired
    discarded.where(discarded_at: ...RETENTION.ago).in_batches(of: 100) do |batch|
      transaction do
        batch.lock.preload(:device).each do |point|
          point.device.auto_sync_transaction { point.destroy! }
        end
      end
    end
  end

  [:x, :y, :z].map do |axis|
    validates axis, numericality: { less_than: MAX_AXIS_SIZE }
  end

  def name_used_when_syncing
    "Point"
  end

  def fancy_name
    n = InUsePoint::FANCY_NAMES[pointer_type] ||
        InUsePoint::DEFAULT_NAME
    "#{n} at (#{x}, #{y}, #{z})"
  end
end
