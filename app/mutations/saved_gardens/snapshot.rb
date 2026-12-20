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
      SavedGarden.transaction do
        @garden = SavedGarden.create!(inputs.except(:include_templates))
        templates = create_templates_from_plants
        include_templates ? { garden: @garden, templates: templates } : ""
      end
    end

    def create_templates_from_plants
      PlantTemplate.create!(device
        .plants
        .map do |plant|
          { saved_garden_id: @garden.id,
            device_id: device.id,
            radius: plant.radius,
            x: plant.x,
            y: plant.y,
            z: plant.z,
            name: plant.name,
            openfarm_slug: plant.openfarm_slug }
        end)
    end
  end
end
