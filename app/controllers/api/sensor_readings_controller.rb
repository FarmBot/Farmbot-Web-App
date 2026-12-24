module Api
  class SensorReadingsController < Api::AbstractController
    ROWS = FlatCollection.new(SensorReadingSerializer)

    after_action :clean_old

    def create
      mutate SensorReadings::Create.run(raw_json, device: current_device)
    end

    def index
      render json: ROWS.serialize(paginated(readings)).to_json
    end

    def show
      render json: reading
    end

    def destroy
      reading.destroy!
      render json: ""
    end

    def destroy_selected
      ids = raw_json[:ids] if raw_json.is_a?(Hash)
      unless ids.is_a?(Array) && ids.size.between?(1, Device::DEFAULT_MAX_SENSOR_READINGS) &&
             ids.all? { |id| id.is_a?(Integer) && id.positive? }
        return sorry("Provide a list of sensor reading IDs.")
      end

      # The retention job may have trimmed some IDs since the panel opened.
      SensorReading.where(id: ids).delete_all_and_sync(current_device)
      render json: ""
    end

    private

    def clean_old
      return unless current_device.sensor_readings.offset(Device::DEFAULT_MAX_SENSOR_READINGS).exists?

      current_device.delay.trim_excess_sensor_readings
    end

    def readings
      @readings ||= SensorReading
        .where(device: current_device)
        .order(created_at: :desc)
        .limit(Device::DEFAULT_MAX_SENSOR_READINGS)
    end

    def reading
      @reading ||= readings.find(params.expect(:id))
    end
  end
end
