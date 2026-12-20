module Api
  class PointGroupsController < Api::AbstractController
    before_action :clean_expired_farm_events, only: [:destroy]

    def index
      groups = paginated(your_point_groups)
      # Load just the membership IDs for the requested page.
      members = Hash.new { |hash, id| hash[id] = [] }
      PointGroupItem.where(point_group_id: groups.map(&:id))
                    .pluck(:point_group_id, :point_id)
                    .each { |group, point| members[group] << point }
      render json: groups, members: members
    end

    def show
      render json: the_point_group
    end

    def create
      mutate PointGroups::Create.run(raw_json, point_group_params)
    end

    def update
      mutate PointGroups::Update.run(raw_json, point_group_params, point_group: the_point_group)
    end

    def destroy
      mutate PointGroups::Destroy.run(point_group: the_point_group, device: current_device)
    end

    private

    def the_point_group
      your_point_groups.find(params.expect(:id))
    end

    def your_point_groups
      PointGroup.where(point_group_params)
    end

    def point_group_params
      @point_group_params ||= { device: current_device }
    end
  end
end
