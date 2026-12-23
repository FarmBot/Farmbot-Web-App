module SavedGardens
  class Apply < Mutations::Command
    DEP_ERROR_REPORT = "Unable to remove the following plants from the garden: %s"
    required do
      model :device, class: Device
      model :garden, class: SavedGarden
      boolean :destructive # Not yet implemented. RC 4/20/18
    end

    def validate
      plant_safety_check if destructive
    end

    def execute
      AutoSyncBatchJob.transaction do
        clean_out_plants if destructive
        convert_templates_to_plants
      end
      ""
    end

    private

    def convert_templates_to_plants
      rows = garden.plant_templates.map do |template|
        attrs = template.slice(:name, :openfarm_slug, :radius, :x, :y, :z)
        attrs[:plant_stage] = "planned"
        Plant.new(attrs.merge(device: device)).validate!
        attrs.merge(device_id: device.id)
      end
      Plant.insert_all!(rows, returning: Plant.column_names).each do |row|
        Plant.instantiate(row).broadcast!
      end
    end

    def clean_out_plants
      Points::Destroy.run!(device: device, point_ids: device.plants.pluck(:id))
    end

    def plant_safety_check
      add_error :whoops,
                :whoops,
                plant_error_message if in_use_plants.any?
    end

    def plant_error_message
      @plant_error_message ||= DEP_ERROR_REPORT % in_use_plants.map(&:fancy_name).join(", ")
    end

    def in_use_plants
      @in_use_plants ||= device.in_use_points.where(pointer_type: "Plant")
    end
  end
end
