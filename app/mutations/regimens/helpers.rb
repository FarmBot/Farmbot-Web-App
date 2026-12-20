module Regimens
  module Helpers
    ITEM_LIMIT = 500
    TOO_MANY_ITEMS = "Regimens can't have more than #{ITEM_LIMIT} items"
    BAD_SEQUENCE_IDS = "Regimen items must reference sequences owned by your device."

    def validate_regimen_items!
      if regimen_items.count > ITEM_LIMIT
        add_error(:regimen_items, :too_many, TOO_MANY_ITEMS)
      end
    end

    # No foreign key protects regimen_items.sequence_id. Recheck ownership
    # inside the write transaction and hold the sequences through the insert.
    def insert_items!(target)
      ids = regimen_items.pluck(:sequence_id).uniq
      found = device.sequences.where(id: ids).lock("FOR KEY SHARE").pluck(:id)
      missing = (ids - found).first
      if missing
        item = RegimenItem.new(regimen_items.find { |i| i[:sequence_id] == missing })
        item.errors.add(:sequence, :invalid)
        raise ActiveRecord::RecordInvalid, item
      end
      target.regimen_items.insert_all!(regimen_items, returning: false)
    end

    def validate_sequence_ids
      sequence_ids = regimen_items.pluck(:sequence_id).uniq
      owned_ids = device.sequences.where(id: sequence_ids).pluck(:id)
      unless (sequence_ids - owned_ids).empty?
        add_error :regimen_items, :sequence_id, BAD_SEQUENCE_IDS
      end
    end
  end
end
