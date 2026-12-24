module Sequences
  class Create < Mutations::Command
    include CeleryScriptValidators

    using CanonicalCeleryHelpers

    required do
      model :device, class: Device
      string :name
      body
    end

    optional do
      color
      args
      integer :folder_id
      boolean :pinned
      string :description
    end

    def validate
      validate_sequence
    end

    def execute
      Sequence.transaction do
        attributes = inputs.except(:body, :args, :folder_id)
        attributes[:folder] = device.folders.find_by(id: folder_id) if folder_id
        sequence = Sequence.create!(attributes)
        CeleryScript::FirstPass.run!(sequence: sequence, args: args || {}, body: body || [])
        sequence.sync_and_serialize
      end
    end
  end
end
