module PointGroups
  class Create < Mutations::Command
    include PointGroups::Helpers

    required do
      model :device, class: Device
      string :name
      array :point_ids, class: Integer
    end

    criteria

    optional do
      string :sort_type, default: "xy_ascending"
    end

    def validate
      validate_point_ids
      validate_sort_type
    end

    def execute
      attributes = {
        name: name, device: device, sort_type: sort_type,
        criteria: PointGroup::DEFAULT_CRITERIA.merge((criteria || {}).deep_symbolize_keys),
      }
      return PointGroup.create!(attributes) if point_ids.empty?

      PointGroup.transaction do
        PointGroup.auto_sync_debounce do
          group = PointGroup.create!(attributes)
          add_members(group, point_ids)
          group
        end
      end
    end
  end
end
