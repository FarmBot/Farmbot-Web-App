module Regimens
  class Update < Mutations::Command
    include FarmEvents::FragmentHelpers
    include Regimens::Helpers

    using Sequences::CanonicalCeleryHelpers
    BAD_RECORD = "Failed to instantiate nested RegimenItem. Offending item: "

    required do
      model :device, class: Device
      model :regimen, class: Regimen
      string :name
      string :color, in: Sequence::COLORS
      array :regimen_items do
        hash do
          integer :time_offset
          integer :sequence_id
        end
      end
    end

    optional { body }

    def validate
      validate_regimen_items!
      validate_sequence_ids
    end

    def execute
      regimen.with_lock do
        Regimen.auto_sync_debounce do
          regimen.regimen_items.delete_all
          insert_items!(regimen)
          handle_body_field
          regimen.update!(inputs.slice(:name, :color))
          regimen
        end
      end
    rescue ActiveRecord::RecordInvalid => e
      offender = e.record.as_json.slice("time_offset", "sequence_id").to_s
      add_error :regimen_items, :probably_bad, BAD_RECORD + offender
    end
  end
end
