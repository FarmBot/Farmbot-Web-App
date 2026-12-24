module PointGroups
  class Update < Mutations::Command
    include PointGroups::Helpers

    EXCLUDED_FIELDS = [:device, :point_ids, :point_group]

    required do
      model :device, class: Device
      model :point_group, class: PointGroup
    end

    criteria

    optional do
      string :name
      array :point_ids, class: Integer
      string :sort_type
    end

    def validate
      validate_point_ids if point_ids.present?
      validate_sort_type
    end

    def execute
      PointGroup.auto_sync_debounce do
        PointGroup.transaction do
          maybe_reconcile_points
          point_group.update!(update_attributes)
          point_group.reload
        end
      end
    end

    private

    def update_attributes
      @update_attributes ||= inputs
        .except(*EXCLUDED_FIELDS)
        .merge(criteria: criteria || point_group.criteria)
    end

    def maybe_reconcile_points
      # Nil means "ignore"
      # []  means "reset"
      return if point_ids.nil?

      items = point_group.point_group_items
      current_ids = items.pluck(:point_id)
      removed = current_ids - point_ids
      items.where(point_id: removed).delete_all if removed.any?
      add_members(point_group, point_ids - current_ids)
    end
  end
end
