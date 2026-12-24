module Regimens
  class Create < Mutations::Command
    include FarmEvents::FragmentHelpers
    include Regimens::Helpers

    using Sequences::CanonicalCeleryHelpers

    required do
      model :device, class: Device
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
      Regimen.transaction do
        Regimen.auto_sync_debounce do
          regimen = Regimen.create!(inputs.except(:body, :regimen_items))
          insert_items!(regimen)
          wrap_fragment_with(regimen)
        end
      end
    end
  end
end
