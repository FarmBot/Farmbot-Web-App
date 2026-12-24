module SavedGardens
  class Apply < Mutations::Command
    DEP_ERROR_REPORT = "Unable to remove the following plants from the garden: %s"
    required do
      model :device, class: Device
      model :garden, class: SavedGarden
      boolean :destructive
    end

    def execute
      AutoSyncBatchJob.transaction do
        # Serialize replacements and point creation before reading the current garden.
        device.lock!
        garden.lock!
        if destructive && in_use_plants.any?
          next add_error(:whoops, :whoops, plant_error_message)
        end

        limit = Points::Create::POINT_HARD_LIMIT
        rows = PlantTemplate.plant_attributes(garden.plant_templates.limit(limit + 1))
        retained = destructive ? device.points.where.not(pointer_type: "Plant") : device.points
        if retained.count + rows.size > limit
          next add_error(:point_limit, :point_limit, Points::Create::TOO_MANY)
        end

        clean_out_plants if destructive
        convert_templates_to_plants(rows)
      end
      ""
    end

    private

    def convert_templates_to_plants(rows)
      rows.each do |attrs|
        attrs[:plant_stage] = "planned"
        Plant.new(attrs.merge(device: device)).validate!
        attrs[:device_id] = device.id
      end
      Plant.insert_all!(rows, returning: Plant.column_names).each do |row|
        Plant.instantiate(row).broadcast!
      end
    end

    def clean_out_plants
      Points::Destroy.run!(device: device, point_ids: device.plants.pluck(:id))
    end

    def plant_error_message
      @plant_error_message ||= DEP_ERROR_REPORT % in_use_plants.map(&:fancy_name).join(", ")
    end

    def in_use_plants
      @in_use_plants ||= device.in_use_points.where(pointer_type: "Plant")
    end
  end
end
