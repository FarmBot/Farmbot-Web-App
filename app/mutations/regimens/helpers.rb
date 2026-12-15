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

    def validate_sequence_ids
      sequence_ids = regimen_items.pluck(:sequence_id).uniq
      owned_ids = device.sequences.where(id: sequence_ids).pluck(:id)
      unless (sequence_ids - owned_ids).empty?
        add_error :regimen_items, :sequence_id, BAD_SEQUENCE_IDS
      end
    end
  end
end
