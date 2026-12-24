module FarmEvents
  class CleanExpired < Mutations::Command
    include FarmEvents::ExecutableHelpers

    required do
      model :device, class: Device
    end

    def execute
      if device.timezone
        clean_regular_events
        clean_regimen_events
      end
    end

    private

    def clean_regular_events
      device
        .farm_events
        .where
        .not(executable_type: "Regimen")
        .where(end_time: ...DateTime.now)
        .map(&:destroy!)
    end

    def timezone
      @timezone ||= device.timezone or raise "Set Timezone Please"
    end

    def now
      @now ||= DateTime.now.in_time_zone(timezone)
    end

    def clean_regimen_events
      events = device.farm_events.where(executable_type: "Regimen")
      offsets = RegimenItem.where(regimen_id: events.map(&:executable_id))
                           .group(:regimen_id).maximum(:time_offset)
      events.each do |event|
        local_start = event.start_time.in_time_zone(timezone)
        last_offset = offsets[event.executable_id].to_i / 1000
        event.destroy! if local_start < now && local_start.midnight + last_offset < now
      end
    end
  end
end
