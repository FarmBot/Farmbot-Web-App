module Api
  class PointsController < Api::AbstractController
    # "?filter=all", "?filter=old", "?filter=kept"
    ARCHIVAL_SCOPES = {
      "all" => Point.all,
      "old" => Point.discarded,
      "kept" => Point.kept,
    }

    def index
      scope = points(params.fetch(:filter) { "kept" })
      render_flat_collection paginated(scope)
    end

    def show
      render json: points.find(params.expect(:id))
    end

    def search
      mutate Points::Query.run(raw_json, points: points)
    end

    def create
      # Serialize the point limit check with concurrent grid saves.
      mutate(current_device.with_lock { Points::Create.run(raw_json, device_params) })
    end

    # Return one result per input, preserving partial success at the point limit.
    def batch
      rows = raw_json
      unless valid_batch?(rows)
        return sorry("Expected 1 to 100 labeled points.", 422)
      end

      request_id = Transport.current.current_request_id
      results = current_device.with_lock do
        count = current_device.points.count
        curve_checks = {}
        rows.map.with_index do |row, index|
          Transport.current.set_current_request_id(row[:label])
          create_row(row[:body], count + index, curve_checks)
        end
      end
      render json: results
    ensure
      Transport.current.set_current_request_id(request_id) if request_id
    end

    def update
      save = proc { Points::Update.run(raw_json, { point: point }, device_params) }
      assigning = raw_json.is_a?(Hash) && raw_json.values_at(*Points::Helpers::CURVE_FIELDS).any?
      mutate(assigning ? current_device.with_lock(&save) : save.call)
    end

    def destroy
      # TODO: We don't need to do batch requests like this any more.
      # This should be removed when possible. -RC 1 AUG 2018
      ids = params.expect(:id).to_s.split(",").map(&:to_i)
      mutate Points::Destroy.run({ point_ids: ids }, device_params)
    end

    private

    def create_row(body, max_count, curve_checks)
      result = Points::Create.new(body, device_params) { [max_count, curve_checks] }.run
      return { error: result.errors.message } unless result.success?

      result.result.force_serialization
    rescue ActiveRecord::RecordInvalid => e
      { error: e.record.errors.to_hash.transform_values(&:first) }
    end

    def valid_batch?(rows)
      return false unless rows.is_a?(Array) && rows.size.between?(1, 100)

      rows.all? do |row|
        row.is_a?(Hash) && row[:body].is_a?(Hash) &&
          row[:label].is_a?(String) && row[:label].size.between?(1, 100)
      end
    end

    def point
      @point ||= points.find(params.expect(:id))
    end

    def points(filter = params[:filter])
      @points ||=
        ARCHIVAL_SCOPES.fetch(filter, Point.all).where(device_params)
          .where(discarded_at: [nil, Point::RETENTION.ago..])
    end

    def device_params
      @device_params ||= { device: current_device }
    end
  end
end
