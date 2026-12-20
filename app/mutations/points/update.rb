module Points
  class Update < Mutations::Command
    include Points::Helpers

    required do
      model :device, class: Device
      model :point, class: Point
    end

    optional do
      integer :tool_id, nils: true, empty_is_nil: true
      float :x
      float :y
      float :z
      float :radius
      integer :depth, min: -2**31, max: 2**31 - 1
      string :name
      string :openfarm_slug, max_length: 280
      integer :pullout_direction, in: ToolSlot::PULLOUT_DIRECTIONS
      string :plant_stage, in: CeleryScriptSettingsBag::PLANT_STAGES
      time :planted_at, nils: true
      hstore :meta
      boolean :gantry_mounted
      integer :water_curve_id, nils: true
      integer :spread_curve_id, nils: true
      integer :height_curve_id, nils: true
      float :mount_offset_x
      float :mount_offset_y
      float :mount_offset_z
      integer :mount_stage, in: ToolSlot::MOUNT_STAGES
    end

    def initialize(*args)
      @curve_checks = yield if block_given?
      super
    end

    def validate
      validate_tool_id
      prevent_removal_of_in_use_tools
      validate_curve_ids
    end

    def execute
      Point.transaction { point.update!(update_params) && point }
    end

    private

    def validate_tool_id
      if tool_id && !device.tools.exists?(tool_id)
        add_error :tool_id, :not_found, Points::Create::BAD_TOOL_ID % tool_id
      end
    end

    def merged_meta_fields
      @merged_meta_fields ||= (point.meta || {}).merge(meta || {})
    end

    def update_params
      @update_params ||= inputs.except(:point).merge(meta: merged_meta_fields)
    end

    def new_tool_id?
      raw_inputs.key?("tool_id")
    end

    def prevent_removal_of_in_use_tools
      results = Points::ToolRemovalCheck.run(point: point,
                                             attempting_change: new_tool_id?,
                                             next_tool_id: tool_id)

      !results.success? && results
        .errors
        .values
        .map { |e| add_error e.symbolic, e.symbolic, e.message }
    end
  end
end
