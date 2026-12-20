module Points
  module Helpers
    CURVE_FIELDS = %i[water_curve_id spread_curve_id height_curve_id].freeze
    BAD_CURVE_ID = "Curve ID is not valid"

    def validate_curve_ids
      @curve_checks ||= {}
      CURVE_FIELDS.each do |field|
        id = inputs[field]
        next unless id

        @curve_checks[id] = device.curves.exists?(id) unless @curve_checks.key?(id)
        add_error field, field, BAD_CURVE_ID unless @curve_checks[id]
      end
    end
  end
end
