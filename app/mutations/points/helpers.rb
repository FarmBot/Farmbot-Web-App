module Points
  module Helpers
    CURVE_FIELDS = %i[water_curve_id spread_curve_id height_curve_id].freeze
    BAD_CURVE_ID = "Curve ID is not valid"

    def initialize(*args)
      @batch = yield if block_given?
      @curve_checks = @batch&.curve_checks
      super
    end

    def save_point(point)
      @batch ? @batch.save(point) : point.save!
      point
    end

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
