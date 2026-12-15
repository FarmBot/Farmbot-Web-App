module Configs
  class Update < Mutations::Command
    HOTFIX = [:encoder_scaling_x, :encoder_scaling_y, :encoder_scaling_z]
    BAD = 56
    GOOD = 5556
    BAD_BOOT_SEQUENCE_ID = "Boot sequence must belong to your device."
    INVALID_BOOT_SEQUENCE_ID = "Boot sequence ID must be an integer or null."

    required do
      duck :target, methods: [:update!]
      duck :update_attrs, methods: [:deep_symbolize_keys]
    end

    def validate
      return unless target.is_a?(FbosConfig)

      sequence_id = sliced_attrs[:boot_sequence_id]
      return if sequence_id.nil?

      unless sequence_id.is_a?(Integer)
        add_error :boot_sequence_id, :invalid, INVALID_BOOT_SEQUENCE_ID
        return
      end

      unless target.device.sequences.exists?(id: sequence_id)
        add_error :boot_sequence_id, :not_found, BAD_BOOT_SEQUENCE_ID
      end
    end

    def execute
      target.assign_attributes(sliced_attrs)
      # Remove HOTFIX after November 12, 2019 - RC
      HOTFIX.map do |attr|
        target.assign_attributes(attr => GOOD) if target.try(attr) == BAD
      end
      target.save!
      target
    end

    def sliced_attrs
      allowed = target.class.column_names.map(&:to_sym)
      updates = update_attrs
        .deep_symbolize_keys
        .except(:device_id, :id, :created_at)
      updates = updates.slice(*allowed)
      updates[:boot_sequence_id] = nil if updates[:boot_sequence_id] == ""
      updates
    end
  end
end
