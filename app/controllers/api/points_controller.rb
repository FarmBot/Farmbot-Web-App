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
      render json: PointSerializer.collection(paginated(scope)).to_json
    end

    def show
      render json: points.find(params.expect(:id))
    end

    def search
      outcome = Points::Query.run(raw_json, points: points)
      return mutate(outcome) unless outcome.success?

      render json: PointSerializer.collection(outcome.result).to_json
    end

    def create
      # Serialize the point limit check with concurrent grid saves.
      mutate(current_device.with_lock { Points::Create.run(raw_json, device_params) })
    end

    # Return one result per input, preserving partial success for creates and edits.
    def batch
      rows = raw_json
      unless valid_batch?(rows)
        return sorry("Expected 1 to 100 labeled points.", 422)
      end

      request_id = Transport.current.current_request_id
      results = AutoSyncBatchJob.transaction { save_rows(rows) }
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

    def save_rows(rows)
      current_device.with_lock do
        curve_checks = {}
        if request.patch?
          ids = rows.map { |row| row[:body][:id] }
          existing = points.where(id: ids).order(:id).lock.index_by(&:id)
        else
          batch = Points::Create::Batch.new(current_device.points.count)
        end
        rows.map do |row|
          Transport.current.set_current_request_id(row[:label])
          body = row[:body]
          if body.key?(:meta) && !body[:meta].is_a?(Hash)
            next { error: { meta: "Expected an object." } }
          end

          if existing
            point = existing[body[:id]]
            next { error: { id: "Point not found." } } unless point

            save_row(Points::Update.new(body, { point: point }, device_params) { curve_checks })
          else
            save_row(Points::Create.new(body, device_params) { [batch, curve_checks] })
          end
        end
      end
    end

    def save_row(mutation)
      # A conflicting tool assignment must not roll back neighboring rows.
      result = Point.transaction(requires_new: mutation.tool_id.present?) { mutation.run }
      return { error: result.errors.message } unless result.success?

      result.result.force_serialization
    rescue ActiveRecord::RecordNotUnique
      raise if mutation.tool_id.blank?

      { error: { tool_id: ToolSlot::IN_USE } }
    rescue ActiveRecord::RecordInvalid => e
      { error: e.record.errors.to_hash.transform_values(&:first) }
    end

    def valid_batch?(rows)
      return false unless rows.is_a?(Array) && rows.size.between?(1, 100)

      valid = rows.all? do |row|
        row.is_a?(Hash) && row[:body].is_a?(Hash) &&
          row[:label].is_a?(String) && row[:label].size.between?(1, 100)
      end
      return valid unless valid && request.patch?

      ids = rows.map { |row| row[:body][:id] }
      ids.all? { |id| id.is_a?(Integer) && id.positive? } && ids.uniq.size == ids.size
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
