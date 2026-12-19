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
      mutate Points::Create.run(raw_json, device_params)
    end

    def update
      mutate Points::Update.run(raw_json, { point: point }, device_params)
    end

    def destroy
      # TODO: We don't need to do batch requests like this any more.
      # This should be removed when possible. -RC 1 AUG 2018
      ids = params.expect(:id).to_s.split(",").map(&:to_i)
      mutate Points::Destroy.run({ point_ids: ids }, device_params)
    end

    private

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
