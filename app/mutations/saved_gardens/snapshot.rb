module SavedGardens
  class Snapshot < Mutations::Command
    required do
      model :device, class: Device
    end

    optional do
      string :name, default: "Untitled Garden"
      string :notes, empty: true
      boolean :include_templates, default: false
    end

    def execute
      AutoSyncBatchJob.transaction do
        @garden = SavedGarden.create!(inputs.except(:include_templates))
        templates = create_templates_from_plants
        include_templates ? { garden: @garden, templates: templates } : ""
      end
    end

    def create_templates_from_plants
      rows = PlantTemplate.plant_attributes(device.plants)
      rows.each do |row|
        row[:device_id] = device.id
        row[:saved_garden_id] = @garden.id
      end
      PlantTemplate.insert_all!(rows, returning: PlantTemplate.column_names).map do |row|
        PlantTemplate.instantiate(row).broadcast!
      end
    end
  end
end
