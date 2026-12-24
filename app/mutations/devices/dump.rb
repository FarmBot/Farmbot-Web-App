module Devices
  class Dump < Mutations::Command
    RESOURCES = [:curves, :farmware_envs, :farm_events, :farmware_installations,
                 :folders, :images, :logs, :peripherals, :pin_bindings,
                 :plant_templates, :point_groups, :regimens, :saved_gardens,
                 :sensor_readings, :sensors, :sequences, :token_issuances, :telemetries,
                 :users, :webcam_feeds, :wizard_step_results, :ai_feedbacks,
                 :scene_objects]

    PRELOAD = {
      farm_events: [:fragment],
      regimens: [:fragment, :regimen_items],
    }

    FLAT_ROWS = {
      logs: FlatCollection.new(LogSerializer),
      sensor_readings: FlatCollection.new(SensorReadingSerializer),
      telemetries: FlatCollection.new(TelemetrySerializer),
    }

    required { model :device, class: Device }

    def execute
      RESOURCES.each do |name|
        output[name] = serialize(name, device.public_send(name))
      end
      output
    end

    private

    def serialize(name, records)
      if name == :point_groups
        members = PointGroupSerializer.members_for(records)
        return records.map { |group| PointGroupSerializer.new(group, members: members).as_json }
      end

      return Sequences::Show.each(records).to_a if name == :sequences
      return ImageSerializer.collection(records.to_a) if name == :images
      return PlantTemplate.collection(records).as_json if name == :plant_templates
      return FLAT_ROWS[name].serialize(records) if FLAT_ROWS.key?(name)

      records = records.preload(*PRELOAD[name]) if PRELOAD.key?(name)
      records.map(&:body_as_json)
    end

    def output
      @output ||= {
        export_created_at: Time.now.as_json,
        server_url: $API_URL,
        database_schema: ActiveRecord::Migrator.current_version,
        # Tools show up as "inactive" if you don't do this.
        tools: Tool.outer_join_slots(device.id).map(&:body_as_json),
        device: device.body_as_json,
        fbos_config: device.fbos_config,
        firmware_config: device.firmware_config,
        web_app_config: device.web_app_config,
        points: PointSerializer.collection(device.points),
      }
    end
  end
end
