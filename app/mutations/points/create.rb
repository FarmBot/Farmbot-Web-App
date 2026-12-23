module Points
  class Create < Mutations::Command
    include Points::Helpers

    # WHY 1000?:
    #  * This limit is placed for _technical_
    #    reasons, not business reasons. If it were
    #    reasonable to have that many points, we
    #    would certainly allow it. Real world use
    #    has shown that devices cannot support this
    #    many points (CPU limits).
    #  * 2019 RPis + Frontend UI cannot reliably
    #    handle > 1000 points.
    #  * Bots with > 800 points are outliers. Most
    #    users simply don't have that many plants
    #  * An XL bot at 100% capacity and 1000
    #    evenly space plants = 5 inch point grid.
    #    Smaller bed = higher resolution.
    POINT_HARD_LIMIT = 1000 # Can't exceed this.
    POINT_SOFT_LIMIT = (POINT_HARD_LIMIT * 0.8).to_i
    BAD_TOOL_ID = "Can't find tool with id %s"
    DEFAULT_NAME = "Untitled %s"
    KINDS = Point::POINTER_KINDS
    GETTING_CLOSE = "Your account is " \
    "approaching the allowed point limit of " \
    "#{POINT_HARD_LIMIT}. Consider deleting old" \
    " points to avoid adverse performance."
    TOO_MANY = "Your device has hit the " \
    "max limit for point usage (currently " \
    "#{POINT_HARD_LIMIT}). Please delete unused" \
    " map points and plants to create more "
    BAD_POINTER_TYPE =
      "Please provide a JSON object with a `poin" \
      "ter_type` that matches one of the followi" \
      "ng values: #{KINDS.join(", ")}"

    required do
      float :x
      float :y
      float :z, default: 0
      model :device, class: Device
      string :pointer_type
    end

    optional do
      hstore :meta
      float :radius, default: 25
      integer :depth, min: -2**31, max: 2**31 - 1, default: 0
      integer :pullout_direction, in: ToolSlot::PULLOUT_DIRECTIONS
      integer :tool_id, empty: true
      string :name
      string :openfarm_slug, max_length: 280, default: "not-set"
      string :plant_stage,
             in: CeleryScriptSettingsBag::PLANT_STAGES
      time :planted_at
      boolean :gantry_mounted
      integer :water_curve_id
      integer :spread_curve_id
      integer :height_curve_id
      float :mount_offset_x, default: 0
      float :mount_offset_y, default: 0
      float :mount_offset_z, default: 0
      integer :mount_stage, in: ToolSlot::MOUNT_STAGES
    end

    # Shared only within a device-locked batch, never taken from request data.
    Batch = Struct.new(:point_count, :purge_checked, :warned)

    def initialize(*args)
      @batch, @curve_checks = yield if block_given?
      super
    end

    def validate
      return unless safe_pointer_kind? # Security critical always goes first.

      validate_resource_count
      validate_tool
      validate_curve_ids
    end

    def execute
      inputs[:plant_stage] ||= "active" if pointer_type == "Weed"
      normalize_plant_date
      point = klass_.create!(inputs)
      @batch.point_count += 1 if @batch
      point
    end

    private

    # A date selected without a time means midnight at the device's current
    # offset, matching the plant date editor. Explicit timestamps stay intact.
    def normalize_plant_date
      date = raw_inputs[:planted_at]
      return unless pointer_type == "Plant" && date.is_a?(String)
      return unless date.match?(/\A\d{4}-\d{2}-\d{2}\z/)

      year, month, day = date.split("-").map(&:to_i)
      inputs[:planted_at] = Time.new(year, month, day, 0, 0, 0,
                                     device.tz_offset_hrs * 3600)
    end

    def validate_resource_count
      actual = @batch&.point_count || device.points.count
      case actual
      when POINT_SOFT_LIMIT
        return if @batch&.warned

        purge_discarded
        @batch.warned = true if @batch
        device.tell(format(GETTING_CLOSE, actual: actual), ["fatal_email"])
      when POINT_HARD_LIMIT...nil
        purge_discarded
        add_error(:point_limit, :point_limit, TOO_MANY)
      end
    end

    def purge_discarded
      return if @batch&.purge_checked

      removed = device.points.discarded.delete_all
      return unless @batch

      @batch.point_count -= removed
      @batch.purge_checked = true
    end

    # Security critical code!
    # Prevent malicious `.constantize` calls.
    def safe_pointer_kind?
      if Point::POINTER_KINDS.include?(pointer_type) && klass_
        true
      else
        add_error :pointer_type, :bad_pointer_type, BAD_POINTER_TYPE
        false
      end
    end

    def klass_
      @klass_ ||= pointer_type.constantize
    end

    def bad_tool_id?
      tool_id.present? && device.tools.where(id: tool_id).none?
    end

    def validate_tool
      add_error :tool_id, :not_found, BAD_TOOL_ID % tool_id if bad_tool_id?
    end
  end
end
